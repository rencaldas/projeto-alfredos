import { loadHistory, markSent, saveHistory, uniqueUnsent } from './history.mjs';
import { loadDailyLog, recordActivity, saveDailyLog } from './daily-log.mjs';
import {
  findNewlyExpiredGames,
  loadGameMessages,
  markExpiredNotified,
  recordGameMessages,
  saveGameMessages
} from './games-messages.mjs';
import {
  deleteTelegramMessage,
  editTelegramCaption,
  optionalEnv,
  requireEnv,
  sendTelegramPhoto,
  telegramEnabled
} from './telegram.mjs';
import { createInbox } from './app-inbox.mjs';
import { loadAppState, saveAppState, storeFrom, syncGamesToApp } from './gamer-inbox.mjs';
import { loadDealsState, rulesFromEnv, saveDealsState, syncDeals } from './game-deals.mjs';

// Jogos grátis da Epic, da Steam e da GOG (a GamerPower aceita várias plataformas separadas por ponto).
const DEFAULT_GAMERPOWER_URL = 'https://www.gamerpower.com/api/filter?platform=epic-games-store.steam.gog&type=game';
const DEFAULT_MAX_ITEMS = 10;
const HISTORY_PATH = '.github/state/games-history.json';
const DAILY_LOG_PATH = '.github/state/daily-log.json';
const GAME_MESSAGES_PATH = '.github/state/games-messages.json';
const APP_STATE_PATH = '.github/state/games-app.json';
const DEALS_STATE_PATH = '.github/state/game-deals.json';
const AGENT_NAME = 'Alfredo Gamer';

const botToken = optionalEnv(
  'ALFREDO_GAMER_BOT_TOKEN',
  optionalEnv('TELEGRAM_GAMER_BOT_TOKEN', process.env.TELEGRAM_BOT_TOKEN)
);
const chatId = optionalEnv(
  'ALFREDO_GAMER_BOT_CHAT_ID',
  optionalEnv('TELEGRAM_GAMER_CHAT_ID', process.env.TELEGRAM_CHAT_ID)
);
const extraChatIds = (optionalEnv('ALFREDO_GAMER_BOT_EXTRA_CHAT_IDS', '') || '')
  .split(',')
  .map((id) => id.trim())
  .filter(Boolean);
const gamerPowerUrl = optionalEnv('GAMERPOWER_URL', DEFAULT_GAMERPOWER_URL);
const maxItems = Number(optionalEnv('GAMES_MAX_ITEMS', String(DEFAULT_MAX_ITEMS)));
const telegramOn = telegramEnabled();
// Promoções boas de jogos famosos (só no app). DEALS_ENABLED=false desliga.
const dealsOn = !/^(false|0|off|no|nao)$/i.test(optionalEnv('DEALS_ENABLED', 'true') || 'true');

if (telegramOn && !botToken) {
  requireEnv('ALFREDO_GAMER_BOT_TOKEN');
}

if (telegramOn && !chatId) {
  requireEnv('ALFREDO_GAMER_BOT_CHAT_ID');
}

const chatIds = telegramOn ? [...new Set([chatId, ...extraChatIds])] : [];

// Modo duplo: o Telegram segue como canal principal e o app recebe uma cópia; falhas do app só
// geram aviso. Com TELEGRAM_ENABLED=false o app é o único canal e falhar nele derruba a execução
// (ver app-inbox.mjs). O histórico do Telegram continua sendo marcado, para religar sem enxurrada.
if (!telegramOn) console.log('[telegram] desligado (TELEGRAM_ENABLED=false); o app é o único canal.');
const inbox = createInbox('gamer', { strict: !telegramOn });
await inbox.startRun();

try {
  const summary = await run();
  await inbox.finishRun('success', summary);
} catch (error) {
  await inbox.finishRun('failure');
  throw error;
}

async function run() {
  const gameMessages = await loadGameMessages(GAME_MESSAGES_PATH);

  // Antes de buscar jogos novos, avisa sobre promocoes ja enviadas que encerraram
  // desde a ultima execucao, para o usuario nao ver jogos que nao da mais pra resgatar.
  await notifyExpiredGiveaways(gameMessages, botToken);
  await saveGameMessages(gameMessages);

  const response = await fetch(gamerPowerUrl, {
    headers: {
      'user-agent': 'Projeto Alfredo GitHub Actions Gamer Bot'
    },
    signal: AbortSignal.timeout(60000)
  });

  if (!response.ok) {
    throw new Error(`Falha ao buscar GamerPower (${response.status}): ${response.statusText}`);
  }

  const payload = await response.json();
  const history = await loadHistory(HISTORY_PATH);
  const dailyLog = await loadDailyLog(DAILY_LOG_PATH);
  const giveaways = Array.isArray(payload) ? payload : [];
  const sortedActiveGiveaways = giveaways
    .map((game) => ({
      ...game,
      historyId: getGiveawayId(game),
      publishedAt: parseGiveawayDate(game.published_date)
    }))
    .filter((game) => game.historyId && game.title && game.thumbnail && game.open_giveaway)
    .filter((game) => !game.status || String(game.status).toLowerCase() === 'active')
    .sort((a, b) => a.publishedAt - b.publishedAt);

  const activeGiveaways = uniqueUnsent(sortedActiveGiveaways, history, (game) => game.historyId).slice(0, maxItems);

  if (activeGiveaways.length === 0) {
    await saveHistory(history);
    await saveDailyLog(dailyLog);
    console.log('Nenhum jogo gratuito inedito encontrado na GamerPower.');
  }

  for (const game of activeGiveaways) {
    const caption = `Resgatar jogo GRATUITO na ${storeFrom(game.platforms) ?? 'loja'}
${game.title}

Resgatar: ${game.open_giveaway}

Plataformas: ${game.platforms || 'Nao informado'}
Status: ${game.status || 'Nao informado'}!

Data de envio: ${game.published_date || 'Nao informado'}
Termina em: ${game.end_date || 'Nao informado'}`;

    const sentMessages = [];

    // Sem Telegram, chatIds fica vazio e o laço não envia nada.
    for (const [chatIndex, recipientChatId] of chatIds.entries()) {
      const result = await sendTelegramPhoto({
        botToken,
        chatId: recipientChatId,
        photoUrl: game.thumbnail,
        caption
      });

      const messageId = result?.result?.message_id;
      if (messageId !== undefined) {
        sentMessages.push({ chatIndex, messageId });
      }
    }

    markSent(history, game.historyId);
    await saveHistory(history);

    recordGameMessages(gameMessages, game.historyId, {
      title: game.title,
      endDate: game.end_date,
      messages: sentMessages
    });
    await saveGameMessages(gameMessages);

    recordActivity(dailyLog, {
      agent: AGENT_NAME,
      title: game.title,
      summary: `Plataformas: ${game.platforms || 'Nao informado'}. Termina em: ${game.end_date || 'Nao informado'}.`,
      link: game.open_giveaway,
      meta: { status: game.status, thumbnail: game.thumbnail }
    });
    await saveDailyLog(dailyLog);

    console.log(telegramOn ? `Jogo enviado: ${game.title}` : `Jogo registrado: ${game.title}`);
  }

  const appState = await loadAppState(APP_STATE_PATH);
  const appSummary = await syncGamesToApp({ inbox, giveaways: sortedActiveGiveaways, state: appState });
  await saveAppState(appState);
  if (inbox.enabled) {
    console.log(`[app] ${appSummary.published} nova(s), ${inbox.stats.published} sincronizada(s), ${inbox.stats.expired} encerrada(s), ${inbox.stats.errors} erro(s).`);
  }

  let deals = { evaluated: 0, published: 0, expired: 0, skipped: 0 };
  if (dealsOn && inbox.enabled) {
    const dealsState = await loadDealsState(DEALS_STATE_PATH);
    try {
      deals = await syncDeals({ inbox, state: dealsState, rules: rulesFromEnv(process.env) });
    } catch (error) {
      // Promoção é extra: falha nela não derruba os jogos grátis.
      console.warn(`[promoções] não foi possível atualizar: ${error.message}`);
    }
    await saveDealsState(dealsState);
    console.log(`[promoções] ${deals.evaluated} candidata(s), ${deals.published} nova(s), ${deals.expired} encerrada(s).`);
  }

  return {
    evaluated: appSummary.evaluated + deals.evaluated,
    published: appSummary.published + deals.published,
    skipped: appSummary.skipped + deals.skipped
  };
}

/**
 * Varre o registro de mensagens ja enviadas atras de jogos cuja promocao
 * encerrou (end_date no passado) e ainda nao foram notificados. Para cada
 * mensagem, tenta apagar (so funciona se enviada ha menos de 48h, limite do
 * proprio Telegram) e, se nao der, edita a legenda deixando claro que o jogo
 * nao esta mais disponivel. Jogos enviados antes desta funcionalidade existir
 * nao tem mensagem registrada e por isso nao sao afetados.
 */
async function notifyExpiredGiveaways(store, token) {
  const newlyExpired = findNewlyExpiredGames(store);

  for (const [gameId, entry] of newlyExpired) {
    const caption = buildExpiredCaption(entry.title);

    for (const message of telegramOn ? entry.messages : []) {
      await notifyExpiredMessage({
        botToken: token,
        chatId: chatIds[message.chatIndex],
        messageId: message.messageId,
        caption
      });
    }

    markExpiredNotified(store, gameId);
    console.log(`Jogo marcado como encerrado: ${entry.title || gameId}`);
  }
}

async function notifyExpiredMessage({ botToken: token, chatId: recipientChatId, messageId, caption }) {
  if (!recipientChatId) return;
  try {
    await deleteTelegramMessage({ botToken: token, chatId: recipientChatId, messageId });
    return;
  } catch {
    console.warn('Nao foi possivel apagar uma mensagem antiga.');
  }

  try {
    await editTelegramCaption({ botToken: token, chatId: recipientChatId, messageId, caption });
  } catch {
    console.warn('Nao foi possivel editar uma mensagem antiga.');
  }
}

function buildExpiredCaption(title) {
  const safeTitle = title || 'Este jogo';
  return `🔒 Não está mais disponível
${safeTitle}

Essa promoção da Epic Games Store já encerrou.`;
}

function getGiveawayId(game) {
  if (game.id !== undefined && game.id !== null && String(game.id).trim() !== '') {
    return String(game.id).trim();
  }

  return typeof game.open_giveaway === 'string' ? game.open_giveaway.trim() : '';
}

function parseGiveawayDate(value) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.valueOf()) ? date : new Date(0);
}
