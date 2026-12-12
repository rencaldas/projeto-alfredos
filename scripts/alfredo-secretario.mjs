import { loadHistory, markSent, saveHistory, wasSent } from './history.mjs';
import { optionalEnv, requireEnv, sendTelegramMessage, telegramEnabled } from './telegram.mjs';
import { generateStructuredReport } from './gemini.mjs';
import { searchGupyJobs } from './gupy.mjs';
import { filterJobs, hashJobId, loadVagasConfig, trimAtSentence, workplaceLabel } from './vagas.mjs';
import { sleep, withRetry } from './retry.mjs';
import { createInbox } from './app-inbox.mjs';
import { buildJobMessage } from './secretario-inbox.mjs';

const CONFIG_PATH = 'config/vagas.json';
const HISTORY_PATH = '.github/state/secretario-vagas-history.json';
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash';
const TIMEZONE = 'America/Sao_Paulo';
const TELEGRAM_SAFE_LIMIT = 3900;
const SOBRE_VOCE_LIMIT = 1500;
const DESCRIPTION_CHARS_FOR_SCORING = 1200;
const DESCRIPTION_CHARS_FOR_TEXTS = 8000;
const PAUSE_BETWEEN_GEMINI_CALLS_MS = 4000;

const botToken = optionalEnv('ALFREDO_SECRETARIO_BOT_TOKEN', process.env.TELEGRAM_BOT_TOKEN);
const chatId = optionalEnv('ALFREDO_SECRETARIO_BOT_CHAT_ID', process.env.TELEGRAM_CHAT_ID);
const geminiApiKey = optionalEnv('ALFREDO_SECRETARIO_GEMINI_API_KEY', process.env.GEMINI_API_KEY);
const geminiModel = optionalEnv('GEMINI_MODEL', DEFAULT_GEMINI_MODEL);
const perfil = optionalEnv('ALFREDO_SECRETARIO_PERFIL', '');
const dryRun = boolEnv('ALFREDO_SECRETARIO_DRY_RUN', false);
const telegramOn = telegramEnabled();
// O histórico guarda HMACs dos ids das vagas. A chave sempre foi o token do bot; para poder
// apagar o token depois do corte do Telegram, ALFREDO_SECRETARIO_HASH_KEY assume com o mesmo valor.
const hashKey = optionalEnv('ALFREDO_SECRETARIO_HASH_KEY', botToken);

if (!hashKey) requireEnv('ALFREDO_SECRETARIO_HASH_KEY');
if (telegramOn && !botToken) requireEnv('ALFREDO_SECRETARIO_BOT_TOKEN');
if (telegramOn && !chatId) requireEnv('ALFREDO_SECRETARIO_BOT_CHAT_ID');
if (!geminiApiKey) requireEnv('ALFREDO_SECRETARIO_GEMINI_API_KEY');
if (!perfil) requireEnv('ALFREDO_SECRETARIO_PERFIL');

// O repositório é público: os logs mostram só contagens, nunca títulos, empresas ou textos gerados.
console.log(`[Alfredo Secretário] Iniciando busca de vagas. Modelo Gemini: ${geminiModel}.${dryRun ? ' (modo teste)' : ''}`);

const config = await loadVagasConfig(CONFIG_PATH);
const history = await loadHistory(HISTORY_PATH);
const historyKey = (job) => hashJobId(job.id, hashKey);

// Modo duplo: o Telegram segue como canal principal e o app recebe uma cópia de cada vaga
// enviada; falhas do app só geram aviso anônimo. Com TELEGRAM_ENABLED=false o app é o único
// canal e falhar nele derruba a execução (ver app-inbox.mjs). No modo teste o app fica de fora.
if (!dryRun && !telegramOn) console.log('[telegram] desligado (TELEGRAM_ENABLED=false); o app é o único canal.');
const inbox = createInbox('secretario', dryRun ? { env: {} } : { strict: !telegramOn });
await inbox.startRun();

try {
  const summary = await run();
  await inbox.finishRun('success', summary);
} catch (error) {
  await inbox.finishRun('failure');
  throw error;
} finally {
  if (!dryRun) {
    await saveHistory(history);
  }
}

// ---------- Fluxo principal ----------

async function run() {
  const found = await collectJobs();
  const unseen = filterJobs(found, config).filter((job) => !wasSent(history, historyKey(job)));
  const toEvaluate = unseen.slice(0, config.maxVagasParaAvaliar ?? 40);

  console.log(
    `[Alfredo Secretário] ${found.length} resultado(s) na busca, ${unseen.length} vaga(s) nova(s) após os filtros, ${toEvaluate.length} enviada(s) para avaliação.`
  );

  if (toEvaluate.length === 0) {
    await sendTelegram(buildIntroMessage({ evaluated: 0, good: [], detailed: [] }));
    return { evaluated: 0, published: 0, skipped: 0 };
  }

  const scores = await scoreJobs(toEvaluate);
  const notaMinima = config.notaMinima ?? 7;
  const good = toEvaluate
    .map((job) => ({ job, ...(scores.get(job.id) ?? { nota: 0, motivo: 'Sem avaliação.' }) }))
    .filter((item) => item.nota >= notaMinima)
    .sort((a, b) => b.nota - a.nota);
  const detailed = good.slice(0, config.maxVagasComTextos ?? 5);
  const extras = good.slice(detailed.length);

  console.log(`[Alfredo Secretário] ${good.length} vaga(s) com nota >= ${notaMinima}. ${detailed.length} receberão textos.`);

  // Vagas avaliadas e descartadas não precisam ser avaliadas de novo amanhã.
  // As boas só entram no histórico depois que forem enviadas ao Telegram.
  const goodIds = new Set(good.map((item) => item.job.id));
  for (const job of toEvaluate) {
    if (!goodIds.has(job.id)) {
      markSent(history, historyKey(job));
    }
  }

  await sendTelegram(buildIntroMessage({ evaluated: toEvaluate.length, good, detailed }));

  for (const item of detailed) {
    const texts = await generateTextsSafely(item.job);
    await sendJobMessages(buildJobSections({ ...item, texts }));
    // Publica antes de marcar: sem Telegram, uma falha aqui não pode tirar a vaga da fila.
    await inbox.publish(buildJobMessage({ ...item, texts }, historyKey(item.job)));
    markSent(history, historyKey(item.job));
  }

  if (extras.length > 0) {
    await sendTelegram(buildExtrasMessage(extras));
    for (const item of extras) {
      await inbox.publish(buildJobMessage(item, historyKey(item.job)));
      markSent(history, historyKey(item.job));
    }
  }

  console.log('[Alfredo Secretário] Execução concluída.');
  if (inbox.enabled) {
    console.log(`[app] ${inbox.stats.created} nova(s), ${inbox.stats.errors} erro(s).`);
  }
  return { evaluated: toEvaluate.length, published: inbox.stats.created, skipped: good.length - inbox.stats.published };
}

// A busca sem filtro devolve no máximo 100 vagas do Brasil inteiro, e as do Rio se perdem
// no meio. Por isso cada termo é buscado duas vezes: no estado configurado (presencial e
// híbrido, refinado por cidade nos filtros locais) e só remotas (qualquer lugar).
function searchScopes() {
  return [{ state: config.local.estado }, { workplaceType: 'remote' }];
}

async function collectJobs() {
  const results = [];
  let failures = 0;

  for (const term of config.termosDeBusca) {
    try {
      for (const filters of searchScopes()) {
        results.push(...(await searchGupyJobs({ term, limit: config.resultadosPorTermo ?? 50, filters })));
      }
    } catch (error) {
      failures += 1;
      console.warn(`[Alfredo Secretário] Busca de um termo falhou: ${error.message}`);
    }
  }

  if (failures === config.termosDeBusca.length) {
    throw new Error('Todas as buscas na Gupy falharam. Verifique se a API mudou ou está fora do ar.');
  }

  return results;
}

// ---------- Gemini: triagem ----------

async function scoreJobs(jobs) {
  const listing = jobs
    .map((job, index) =>
      [
        `### Vaga ${index + 1}`,
        `id: ${job.id}`,
        `Título: ${job.title}`,
        `Empresa: ${job.company}`,
        `Tipo: ${job.typeLabel}`,
        `Modelo/local: ${workplaceLabel(job)}`,
        `Descrição (trecho): ${job.description.slice(0, DESCRIPTION_CHARS_FOR_SCORING)}`
      ].join('\n')
    )
    .join('\n\n');

  const prompt = [
    'Você é um recrutador técnico experiente ajudando o candidato abaixo a decidir em quais vagas vale a pena se candidatar.',
    'Dê uma nota inteira de 0 a 10 de aderência para cada vaga, considerando nesta ordem:',
    '1. Se o candidato cumpre os requisitos obrigatórios com experiência que ESTÁ no perfil. Ferramenta ou tecnologia exigida como central (ex.: em nível avançado) que o perfil não cita derruba a nota para 4 ou menos.',
    '2. Se o nível é compatível com o momento do candidato. Vagas para profissionais experientes, pleno com muitos anos exigidos ou sênior recebem nota baixa.',
    '3. Se a vaga tem relação com o trabalho atual do candidato e com o objetivo de carreira descrito no perfil.',
    'Use apenas o que está escrito no perfil. Não presuma experiências que não estão lá.',
    'O "motivo" deve ter uma frase curta e direta, citando o principal ponto a favor ou contra.',
    'Responda exclusivamente no formato JSON do schema, avaliando todas as vagas, usando o mesmo "id" recebido.',
    '',
    '## Perfil do candidato',
    perfil,
    '',
    '## Vagas',
    listing
  ].join('\n');

  const schema = {
    type: 'OBJECT',
    properties: {
      avaliacoes: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            id: { type: 'STRING' },
            nota: { type: 'INTEGER' },
            motivo: { type: 'STRING' }
          },
          required: ['id', 'nota', 'motivo']
        }
      }
    },
    required: ['avaliacoes']
  };

  const result = await generateStructuredReport({ apiKey: geminiApiKey, model: geminiModel, prompt, schema });
  const scores = new Map();

  for (const avaliacao of result.avaliacoes ?? []) {
    const nota = Math.max(0, Math.min(10, Number(avaliacao.nota) || 0));
    scores.set(String(avaliacao.id), { nota, motivo: String(avaliacao.motivo || '').trim() });
  }

  return scores;
}

// ---------- Gemini: textos da candidatura ----------

async function generateTextsSafely(job) {
  await sleep(PAUSE_BETWEEN_GEMINI_CALLS_MS);

  try {
    return await generateTexts(job);
  } catch (error) {
    console.warn(`[Alfredo Secretário] Não foi possível gerar os textos de uma vaga: ${error.message}`);
    return null;
  }
}

async function generateTexts(job) {
  const prompt = [
    'Você é um especialista em recrutamento e escreve textos de candidatura para o candidato abaixo, prontos para colar no formulário da vaga na Gupy.',
    '',
    'Os textos têm dois leitores, e precisam funcionar para os dois:',
    '- A triagem automática da plataforma, que compara os termos do candidato com os da vaga. Por isso, use os termos EXATOS da vaga (nome de ferramentas, atividades, área) sempre que o perfil sustentar aquela experiência.',
    '- O recrutador, que lê dezenas de candidaturas e decide nas primeiras linhas. Por isso, a primeira frase de cada texto precisa mostrar de cara por que o candidato serve para ESTA vaga, e cada qualidade precisa vir com uma prova (um fato, uma ação, um número).',
    '',
    'Antes de escrever, preencha "analiseDaVaga": identifique o desafio principal da vaga, os requisitos que o perfil realmente atende e as palavras-chave da vaga que podem ser usadas com honestidade. Escreva os textos a partir dessa análise.',
    '',
    'Regras obrigatórias:',
    '- NUNCA invente. Use apenas fatos, ferramentas, números e experiências que estão no perfil. Não atribua ao candidato experiência com ferramentas que o perfil não cita, nem para "cobrir" um requisito da vaga.',
    '- Requisitos da vaga que o perfil não cobre ficam FORA dos textos e entram em "pontosDeAtencao".',
    '- Ajuste a ênfase à vaga: priorize as experiências do perfil que batem com as atribuições e omita o que não ajuda (ex.: detalhes de desenvolvimento numa vaga de suporte).',
    '- Não mencione o desejo de mudar de área se isso destoar da vaga.',
    '- Português do Brasil impecável (ortografia, acentuação, concordância), registro profissional mas natural, frases curtas e diretas.',
    '- Mostre, não declare: em vez de adjetivos soltos ("proativo", "comunicativo", "dedicado", "focado em resultados"), descreva o que o candidato fez. Prefira verbos de ação ("criei", "assumi", "automatizei", "resolvi", "reduzi") quando o perfil sustentar isso.',
    '- Proibido: aberturas genéricas ("Olá, meu nome é", "Sou uma pessoa", "Venho por meio deste"), clichês ("apaixonado por desafios", "sinergia", "sair da zona de conforto", "agregar valor", "vestir a camisa"), bajulação da empresa, exageros, emojis, marcadores de lista e copiar frases inteiras da descrição da vaga.',
    '- O resumo e o "sobre você" se complementam: não repita as mesmas frases nos dois.',
    '',
    'Campos:',
    '- "resumoProfissional": resumo para o currículo, entre 450 e 750 caracteres, em um único parágrafo, em primeira pessoa sem usar "eu". Estrutura: (1) posicionamento: área de atuação e foco, usando o nome da área ou cargo da vaga quando for compatível; (2) principais competências e ferramentas do perfil que a vaga pede, com os termos da vaga; (3) uma conquista ou responsabilidade concreta, com número quando houver.',
    '- "areasDeInteresse": de 4 a 6 áreas separadas por vírgula, usando os termos da vaga quando forem compatíveis com o perfil, da mais para a menos relevante para a vaga.',
    `- "sobreVoce": resposta para "Fale sobre você e sua trajetória profissional, contando como pode ajudar a empresa no desafio descrito na vaga", em primeira pessoa, com no máximo 1400 caracteres contando espaços. Escreva em 3 parágrafos curtos separados por uma linha em branco: (1) quem o candidato é hoje profissionalmente, já conectado à vaga; (2) uma ou duas experiências concretas do perfil ligadas às atribuições da vaga, contando o que ele fez e o resultado, com número quando houver; (3) por que o candidato escolheu esta empresa e esta vaga, e como a bagagem dele ajuda no desafio, citando a empresa pelo nome, com um fechamento objetivo (sem frases feitas). O motivo da escolha deve ser específico e ligar algo concreto da descrição da vaga (o produto, o setor, o tipo de cliente, a missão ou o desafio descrito) ao objetivo de carreira do perfil. Nunca invente fatos sobre a empresa que não estejam na descrição. Se a descrição não trouxer nada específico sobre a empresa, baseie o motivo no desafio da vaga, sem elogios genéricos ("empresa referência no mercado", "sempre admirei a empresa").`,
    '- "pontosDeAtencao": até 3 frases curtas sobre requisitos da vaga que o perfil não cobre (para estudar antes da entrevista) ou trechos dos textos que dependem de confirmação do candidato (por exemplo, se o motivo da escolha da empresa reflete o que ele realmente pensa). Lista vazia se não houver nada.',
    '',
    'Antes de responder, revise: toda afirmação está no perfil? A primeira frase de cada texto já conecta o candidato à vaga? O desafio da vaga e o nome da empresa aparecem no "sobre você"? Há pelo menos um exemplo concreto? Os limites de caracteres foram respeitados? O texto está livre de erros e clichês?',
    '',
    'Responda exclusivamente no formato JSON do schema.',
    '',
    '## Perfil do candidato',
    perfil,
    '',
    '## Vaga',
    `Título: ${job.title}`,
    `Empresa: ${job.company}`,
    `Tipo: ${job.typeLabel}`,
    `Modelo/local: ${workplaceLabel(job)}`,
    'Descrição:',
    job.description.slice(0, DESCRIPTION_CHARS_FOR_TEXTS)
  ].join('\n');

  const schema = {
    type: 'OBJECT',
    properties: {
      // Gerada primeiro (propertyOrdering) para o modelo planejar antes de escrever. Não vai para o Telegram.
      analiseDaVaga: {
        type: 'OBJECT',
        properties: {
          desafioPrincipal: { type: 'STRING' },
          requisitosAtendidos: { type: 'ARRAY', items: { type: 'STRING' } },
          palavrasChave: { type: 'ARRAY', items: { type: 'STRING' } }
        },
        propertyOrdering: ['desafioPrincipal', 'requisitosAtendidos', 'palavrasChave'],
        required: ['desafioPrincipal', 'requisitosAtendidos', 'palavrasChave']
      },
      resumoProfissional: { type: 'STRING' },
      areasDeInteresse: { type: 'STRING' },
      sobreVoce: { type: 'STRING' },
      pontosDeAtencao: { type: 'ARRAY', items: { type: 'STRING' } }
    },
    propertyOrdering: ['analiseDaVaga', 'resumoProfissional', 'areasDeInteresse', 'sobreVoce', 'pontosDeAtencao'],
    required: ['analiseDaVaga', 'resumoProfissional', 'areasDeInteresse', 'sobreVoce', 'pontosDeAtencao']
  };

  const result = await generateStructuredReport({ apiKey: geminiApiKey, model: geminiModel, prompt, schema });

  return {
    resumoProfissional: String(result.resumoProfissional || '').trim(),
    areasDeInteresse: String(result.areasDeInteresse || '').trim(),
    sobreVoce: trimAtSentence(result.sobreVoce, SOBRE_VOCE_LIMIT),
    pontosDeAtencao: (result.pontosDeAtencao ?? []).map((item) => String(item).trim()).filter(Boolean).slice(0, 3)
  };
}

// ---------- Telegram ----------

function buildIntroMessage({ evaluated, good, detailed }) {
  const lines = ['🗂️ <b>Alfredo Secretário</b>', `<i>Vagas de ${formatDate(new Date())}</i>`, ''];

  if (evaluated === 0) {
    lines.push('Nenhuma vaga nova dentro dos filtros hoje.');
  } else if (good.length === 0) {
    lines.push(`Avaliei ${evaluated} vaga(s) nova(s), mas nenhuma atingiu a nota mínima de aderência hoje.`);
  } else {
    lines.push(
      `Avaliei ${evaluated} vaga(s) nova(s) e ${good.length} têm boa aderência com o seu perfil.`,
      `Seguem as ${detailed.length} melhores com os textos prontos. Toque no bloco para copiar.`
    );
  }

  return lines.join('\n');
}

function buildJobSections({ job, nota, motivo, texts }) {
  const header = [
    `💼 <b>${escapeHtml(job.title)}</b>`,
    `🏢 ${escapeHtml(job.company)}`,
    `📍 ${escapeHtml(workplaceLabel(job))}`,
    `🧾 ${escapeHtml(job.typeLabel)}${job.publishedAt ? ` · publicada em ${formatDate(new Date(job.publishedAt))}` : ''}`,
    `⭐ Aderência ${nota}/10: ${escapeHtml(motivo)}`,
    job.url ? `🔗 <a href="${escapeHtml(job.url)}">Abrir vaga</a>` : ''
  ]
    .filter(Boolean)
    .join('\n');

  if (!texts) {
    return [`${header}\n\n⚠️ Não consegui gerar os textos desta vaga hoje. Me mande o link para ajustar manualmente.`];
  }

  const sections = [header];

  if (texts.pontosDeAtencao.length > 0) {
    sections.push(['⚠️ <b>Antes de enviar</b>', ...texts.pontosDeAtencao.map((item) => `- ${escapeHtml(item)}`)].join('\n'));
  }

  sections.push(
    copyBlock('Resumo profissional', texts.resumoProfissional),
    copyBlock('Áreas de interesse', texts.areasDeInteresse),
    copyBlock(`Sobre você (${texts.sobreVoce.length} caracteres)`, texts.sobreVoce)
  );

  return sections;
}

function buildExtrasMessage(extras) {
  const lines = ['📌 <b>Outras vagas com boa aderência</b> (sem textos, para não estourar a cota do Gemini):', ''];

  for (const { job, nota } of extras) {
    const title = `${escapeHtml(job.title)} · ${escapeHtml(job.company)}`;
    lines.push(job.url ? `- ${nota}/10 <a href="${escapeHtml(job.url)}">${title}</a>` : `- ${nota}/10 ${title}`);
  }

  return lines.join('\n');
}

function copyBlock(title, text) {
  return `<b>${escapeHtml(title)}</b>\n<pre>${escapeHtml(text)}</pre>`;
}

/**
 * Manda a vaga numa mensagem só quando cabe; senão, uma mensagem por seção,
 * para nunca quebrar um bloco <pre> no meio (o que invalidaria o HTML do Telegram).
 */
async function sendJobMessages(sections) {
  const joined = sections.join('\n\n');

  if (joined.length <= TELEGRAM_SAFE_LIMIT) {
    await sendTelegram(joined);
    return;
  }

  for (const section of sections) {
    await sendTelegram(section);
  }
}

async function sendTelegram(text) {
  if (dryRun) {
    console.log(`\n----- [modo teste] mensagem do Telegram -----\n${text}\n`);
    return;
  }
  if (!telegramOn) return;

  await withRetry(() => sendTelegramMessage({ botToken, chatId, text }), {
    retries: 3,
    baseDelayMs: 2000,
    maxDelayMs: 15000,
    // Token inválido, chat errado ou HTML malformado não se resolvem tentando de novo.
    shouldRetry: (error) => !/unauthorized|forbidden|bad request|chat not found/i.test(error.message),
    onRetry: ({ error, attempt, delay }) => {
      console.warn(`[Alfredo Secretário] Telegram: tentativa ${attempt + 1} falhou (${error.message}). Nova tentativa em ${Math.round(delay / 1000)}s.`);
    }
  });
}

// ---------- Utilitários ----------

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(date) {
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: TIMEZONE }).format(date);
}

function boolEnv(name, fallback) {
  const value = optionalEnv(name, '');
  if (!value) return fallback;
  return ['1', 'true', 'sim', 'yes'].includes(value.toLowerCase());
}
