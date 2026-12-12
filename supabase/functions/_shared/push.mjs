// O que vai no push de cada mensagem nova. O aviso passa pelos servidores do Google (FCM),
// então só leva texto que já é público: manchete do Jornalista e jogo do Gamer. Vagas e alertas
// de segurança viram um texto genérico; o detalhe só aparece dentro do app, com login.
// Independente do Deno para poder ser testado no Node.

const MAX_TITLE = 120;
const MAX_BODY = 240;
const MAX_URL = 1000;

const clip = (value, max) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
};
const httpsUrl = (value) => (typeof value === 'string' && value.startsWith('https://') && value.length <= MAX_URL ? value : '');

/** Datas como "termina amanhã" ficam para o app; aqui só o dia, em português. */
function endsText(iso) {
  if (!iso) return 'Grátis por tempo limitado';
  const date = new Date(iso);
  if (Number.isNaN(date.valueOf())) return 'Grátis por tempo limitado';
  const day = date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });
  return `Grátis até ${day}`;
}

/**
 * Dados do push (todos texto, como o FCM exige) ou null quando a mensagem não avisa.
 * O relatório diário do Sentinela não avisa: os alertas dele avisam um a um.
 * @param {{ bot: string, kind: string, title: string, summary?: string, priority?: string, payload?: Record<string, any> }} message
 * @param {string} id
 */
export function pushData(message, id) {
  const base = { message_id: String(id), bot: message.bot, kind: message.kind, priority: message.priority ?? 'normal' };
  const payload = message.payload ?? {};

  switch (message.kind) {
    case 'news': {
      const image = Array.isArray(payload.media) ? payload.media.find((item) => item?.type !== 'video') : null;
      return { ...base, title: clip(message.title, MAX_TITLE), body: clip(message.summary, MAX_BODY), image: httpsUrl(image?.url) };
    }
    case 'game': {
      const discount = payload.offer === 'discount';
      const body = discount
        ? [
          payload.price ? `${payload.price}${payload.discount ? ` (-${payload.discount}%)` : ''}` : 'Em promoção',
          payload.store ? `na ${payload.store}` : '',
          payload.historical_low ? '· menor preço já visto' : payload.rating ? `· ${payload.rating}% positivas` : ''
        ].filter(Boolean).join(' ')
        : `${endsText(payload.ends_at)}${payload.store ? ` na ${payload.store}` : ''}`;
      return {
        ...base,
        title: clip(message.title, MAX_TITLE),
        body: clip(body, MAX_BODY),
        image: httpsUrl(payload.thumbnail),
        // Link público da oferta, para o botão "Resgatar" (ou "Ver oferta") da notificação.
        url: httpsUrl(payload.url),
        offer: discount ? 'discount' : 'free'
      };
    }
    case 'job':
      return { ...base, title: 'Nova vaga do Secretário', body: 'Toque para ver a vaga e os textos prontos.', image: '' };
    case 'security_alert':
      return {
        ...base,
        title: message.priority === 'high'
          ? 'Alerta de segurança importante'
          : payload.alert_count > 1 ? `${payload.alert_count} alertas novos do Sentinela` : 'Novo alerta do Sentinela',
        body: 'Toque para ver o alerta no app.',
        image: ''
      };
    default:
      return null;
  }
}

const BOT_NAMES = { jornalista: 'Jornalista', gamer: 'Gamer', sentinela: 'Sentinela', secretario: 'Secretário' };

/** Aviso do canal "Saúde dos bots" quando uma execução falha. Não leva detalhe do erro. */
export function failureData(bot) {
  const name = BOT_NAMES[bot];
  if (!name) return null;
  return {
    message_id: '', bot, kind: 'bot_failure', priority: 'normal',
    title: `O Alfredo ${name} falhou`, body: 'A última execução deu erro. Toque para abrir o painel.', image: ''
  };
}

/**
 * Texto completo de vaga ou alerta, entregue direto ao aparelho pela função `device` (HTTPS, sem
 * passar pelo Google). O celular mostra isso desbloqueado; bloqueado, fica o texto genérico.
 */
export function previewText(message) {
  const payload = message.payload ?? {};
  switch (message.kind) {
    case 'job': {
      const details = [payload.company, payload.score !== undefined ? `aderência ${payload.score}/10` : '', payload.work_mode].filter(Boolean).join(' · ');
      return { title: clip(message.title, MAX_TITLE), body: clip(details || message.summary, MAX_BODY) };
    }
    case 'security_alert': {
      if (payload.alert_count > 1) {
        return { title: clip(message.title, MAX_TITLE), body: clip(message.summary, MAX_BODY) };
      }
      const details = [payload.repository, payload.severity && payload.severity !== 'UNKNOWN' ? payload.severity : '', payload.dependency].filter(Boolean).join(' · ');
      return { title: clip(message.title, MAX_TITLE), body: clip(details || message.summary, MAX_BODY) };
    }
    default:
      return { title: clip(message.title, MAX_TITLE), body: clip(message.summary, MAX_BODY) };
  }
}

/** Alertas importantes e vagas chegam na hora; notícias podem esperar o celular acordar. */
export const urgentPush = (data) => data.priority === 'high' || data.kind !== 'news';
