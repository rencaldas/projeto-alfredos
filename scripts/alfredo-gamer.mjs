// Alfredo Gamer: jogos grátis (Epic, Steam e GOG, pela GamerPower) e promoções boas de jogos
// famosos na Steam. Tudo vai para o app; o estado fica em .github/state/ (games-app.json e
// game-deals.json) e é versionado pelo workflow.

import { boolEnv, optionalEnv } from './env.mjs';
import { createInbox } from './app-inbox.mjs';
import { loadAppState, saveAppState, syncGamesToApp } from './gamer-inbox.mjs';
import { loadDealsState, rulesFromEnv, saveDealsState, syncDeals } from './game-deals.mjs';

// Jogos grátis da Epic, da Steam e da GOG (a GamerPower aceita várias plataformas separadas por ponto).
const DEFAULT_GAMERPOWER_URL = 'https://www.gamerpower.com/api/filter?platform=epic-games-store.steam.gog&type=game';
const APP_STATE_PATH = '.github/state/games-app.json';
const DEALS_STATE_PATH = '.github/state/game-deals.json';
const USER_AGENT = 'Projeto Alfredo GitHub Actions Gamer Bot';

const gamerPowerUrl = optionalEnv('GAMERPOWER_URL', DEFAULT_GAMERPOWER_URL);
// Promoções boas de jogos famosos. DEALS_ENABLED=false desliga.
const dealsOn = boolEnv('DEALS_ENABLED', true);

const inbox = createInbox('gamer');
await inbox.startRun();

try {
  const summary = await run();
  await inbox.finishRun('success', summary);
} catch (error) {
  await inbox.finishRun('failure');
  throw error;
}

async function run() {
  const giveaways = await activeGiveaways();
  const appState = await loadAppState(APP_STATE_PATH);
  let free;
  try {
    free = await syncGamesToApp({ inbox, giveaways, state: appState });
  } finally {
    // O que já foi publicado fica registrado mesmo se uma publicação no meio falhar.
    await saveAppState(appState);
  }
  console.log(`[grátis] ${giveaways.length} ativo(s), ${free.published} novo(s), ${inbox.stats.expired} encerrado(s).`);

  let deals = { evaluated: 0, published: 0, expired: 0, skipped: 0 };
  if (dealsOn) {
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
    evaluated: free.evaluated + deals.evaluated,
    published: free.published + deals.published,
    skipped: free.skipped + deals.skipped
  };
}

/** Ofertas ativas da GamerPower, já com o id estável (historyId) que vira a source_key. */
async function activeGiveaways() {
  const response = await fetch(gamerPowerUrl, {
    headers: { 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(60000)
  });
  if (!response.ok) {
    throw new Error(`Falha ao buscar GamerPower (${response.status}): ${response.statusText}`);
  }

  const payload = await response.json();
  return (Array.isArray(payload) ? payload : [])
    .map((game) => ({ ...game, historyId: giveawayId(game), publishedAt: parseDate(game.published_date) }))
    .filter((game) => game.historyId && game.title && game.thumbnail && game.open_giveaway)
    .filter((game) => !game.status || String(game.status).toLowerCase() === 'active')
    .sort((a, b) => a.publishedAt - b.publishedAt);
}

function giveawayId(game) {
  if (game.id !== undefined && game.id !== null && String(game.id).trim() !== '') return String(game.id).trim();
  return typeof game.open_giveaway === 'string' ? game.open_giveaway.trim() : '';
}

function parseDate(value) {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.valueOf()) ? date : new Date(0);
}
