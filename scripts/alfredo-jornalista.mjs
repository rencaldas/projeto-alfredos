import { loadHistory, markSent, saveHistory, uniqueUnsent } from './history.mjs';
import { optionalEnv } from './env.mjs';
import { generateStructuredReport } from './gemini.mjs';
import { opinionsPrompt } from './opinioes.mjs';
import { collectNews, findArticleImage, hasExcludedWord, loadNoticiasConfig } from './noticias.mjs';
import { createInbox } from './app-inbox.mjs';
import { buildNewsMessage } from './jornalista-inbox.mjs';
import { createStateStore } from './state-store.mjs';
import { applyCuration, recentPublished, rememberPublished } from './jornalista-curadoria.mjs';
import { CATEGORIAS_DEV, newsPrompt } from './jornalista-prompt.mjs';
import { accountsWith, newsConfigFor } from './configuracoes.mjs';
import { runForAccounts } from './contas.mjs';

const CONFIG_PATH = 'config/noticias.json';
const LEGACY_HISTORY = '.github/state/news-history.json';
const AGENT_NAME = 'Alfredo Jornalista';
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash';

const geminiApiKey = optionalEnv(
  'ALFREDO_NEWS_GEMINI_API_KEY',
  optionalEnv('ALFREDO_SECRETARIO_GEMINI_API_KEY', process.env.GEMINI_API_KEY)
);
const geminiModel = optionalEnv('GEMINI_MODEL', DEFAULT_GEMINI_MODEL);
const dryRun = ['1', 'true', 'sim', 'yes'].includes(optionalEnv('ALFREDO_NEWS_DRY_RUN', '').toLowerCase());

const ownerConfig = await loadNoticiasConfig(CONFIG_PATH);
const maxPorExecucao = Number(optionalEnv('NEWS_MAX_ITEMS', String(ownerConfig.maxNoticiasPorExecucao ?? 5)));

await runForAccounts({
  owner: { config: ownerConfig, legacy: true },
  others: () => accountsWith(createStateStore('jornalista'), (settings) => {
    const config = newsConfigFor(ownerConfig, settings);
    return config && { config };
  }),
  run: runAccount
});

async function runAccount({ account, config, legacy = false }) {
  const store = createStateStore('jornalista', { dryRun, account });
  const history = await loadHistory(store, 'noticias-avaliadas', legacy ? LEGACY_HISTORY : undefined);
  const recentes = recentPublished(await store.load('noticias-publicadas'));
  const inbox = createInbox('jornalista', { dryRun, account });
  await inbox.startRun();

  try {
    const summary = await publishNews({ config, store, history, recentes, inbox });
    await inbox.finishRun('success', summary);
  } catch (error) {
    await inbox.finishRun('failure');
    throw error;
  } finally {
    await saveHistory(history);
  }
}

async function publishNews(context) {
  const { config, store, history, recentes, inbox } = context;
  const found = await collectNews(config);
  const unseen = uniqueUnsent(
    found.filter((item) => !hasExcludedWord(item, config.palavrasExcluidas)),
    history,
    (item) => item.id
  ).sort((a, b) => b.publishedAt - a.publishedAt);
  const toEvaluate = unseen.slice(0, config.maxNoticiasParaAvaliar ?? 40);

  console.log(
    `[${AGENT_NAME}] ${found.length} notícia(s) recente(s) nas fontes, ${unseen.length} inédita(s), ${toEvaluate.length} para avaliar.${dryRun ? ' (modo teste)' : ''}`
  );

  if (toEvaluate.length === 0) {
    return { evaluated: 0, published: 0, skipped: 0 };
  }

  const good = geminiApiKey ? await curateWithGemini(toEvaluate, context) : withoutCuration(toEvaluate);
  const selected = good.slice(0, maxPorExecucao);

  console.log(`[${AGENT_NAME}] ${good.length} notícia(s) relevante(s); enviando ${selected.length}.`);

  for (const item of selected) {
    if (!item.image) item.image = await findArticleImage(item.link);
    const message = buildNewsMessage(item);
    if (dryRun) {
      const others = item.outrasFontes?.length ? `\nTambém em: ${item.outrasFontes.map((other) => other.source).join(', ')}` : '';
      console.log(`\n----- [modo teste] ${message.title}\n${message.summary}\n${message.payload.url}${others}`);
      continue;
    }
    await inbox.publish(message);
    markSent(history, item.id);
    for (const other of item.outrasFontes ?? []) markSent(history, other.id);
    rememberPublished(recentes, message);
    await saveHistory(history);
    await store.save('noticias-publicadas', { itens: recentes });
  }

  if (inbox.enabled) {
    console.log(`[app] ${inbox.stats.created} nova(s), ${inbox.stats.errors} erro(s).`);
  }

  return { evaluated: toEvaluate.length, published: inbox.stats.created, skipped: selected.length - inbox.stats.published };
}

async function curateWithGemini(items, { config, store, history, recentes }) {
  const notaMinima = config.notaMinima ?? 7;
  const scores = await scoreNews(items, { config, store, recentes, notaMinima });
  const { good, discarded } = applyCuration(items, scores, { notaMinima });
  for (const item of discarded) markSent(history, item.id);
  const grouped = good.reduce((total, item) => total + item.outrasFontes.length, 0);
  if (grouped) console.log(`[${AGENT_NAME}] ${grouped} notícia(s) repetida(s) de outras fontes viraram links extras.`);
  return good;
}

function withoutCuration(items) {
  console.warn(
    `[${AGENT_NAME}] Sem chave do Gemini: enviando sem curadoria e sem o Hacker News. Configure ALFREDO_NEWS_GEMINI_API_KEY.`
  );
  return items.filter((item) => !item.points);
}

async function scoreNews(items, { config, store, recentes, notaMinima }) {
  const categorias = config.categorias ?? CATEGORIAS_DEV;
  const opinions = opinionsPrompt(await store.opinions(), { subject: 'notícias' });
  const listing = items
    .map((item, index) =>
      [
        `### n${index + 1}`,
        `Fonte: ${item.source}${item.points ? ` (${item.points} pontos, ${item.comments} comentários)` : ''}`,
        `Título: ${item.title}`,
        `Link: ${item.link}`,
        item.categories?.length ? `Categorias: ${item.categories.slice(0, 6).join(', ')}` : '',
        item.summary ? `Trecho: ${item.summary}` : ''
      ]
        .filter(Boolean)
        .join('\n')
    )
    .join('\n\n');

  const prompt = newsPrompt({ publico: config.publico, interesses: config.interesses, notaMinima, opinions, recentes, listing });

  const schema = {
    type: 'OBJECT',
    properties: {
      avaliacoes: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            id: { type: 'STRING' },
            mesmoFatoQue: { type: 'STRING' },
            nota: { type: 'INTEGER' },
            categoria: { type: 'STRING', enum: categorias },
            titulo: { type: 'STRING' },
            resumo: { type: 'STRING' },
            porQueImporta: { type: 'STRING' }
          },
          propertyOrdering: ['id', 'mesmoFatoQue', 'nota', 'categoria', 'titulo', 'resumo', 'porQueImporta'],
          required: ['id', 'mesmoFatoQue', 'nota', 'categoria', 'titulo', 'resumo', 'porQueImporta']
        }
      }
    },
    required: ['avaliacoes']
  };

  const result = await generateWithFallback({ prompt, schema, fallbacks: config.modelosReserva });
  const scores = new Map();

  for (const avaliacao of result.avaliacoes ?? []) {
    scores.set(String(avaliacao.id).trim(), {
      mesmoFatoQue: String(avaliacao.mesmoFatoQue || '').trim(),
      nota: Math.max(0, Math.min(10, Number(avaliacao.nota) || 0)),
      categoria: categorias.includes(avaliacao.categoria) ? avaliacao.categoria : 'Outros',
      titulo: String(avaliacao.titulo || '').trim(),
      resumo: String(avaliacao.resumo || '').trim(),
      porQueImporta: String(avaliacao.porQueImporta || '').trim()
    });
  }

  return scores;
}

async function generateWithFallback({ prompt, schema, fallbacks = [] }) {
  const models = [...new Set([geminiModel, ...fallbacks])];
  let lastError;

  for (const model of models) {
    try {
      return await generateStructuredReport({ apiKey: geminiApiKey, model, prompt, schema, maxRetries: 2 });
    } catch (error) {
      lastError = error;
      if (![404, 429, 500, 503].includes(error.status)) throw error;
      console.warn(`[${AGENT_NAME}] Modelo ${model} indisponível (${error.status}); tentando o próximo.`);
    }
  }

  throw lastError;
}
