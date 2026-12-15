import { boolEnv, optionalEnv } from './env.mjs';
import { createInbox } from './app-inbox.mjs';
import { createStateStore } from './state-store.mjs';
import { loadAppState, saveAppState, syncGamesToApp } from './gamer-inbox.mjs';
import { fetchJson, loadDealsState, rulesFromEnv, saveDealsState, syncDeals } from './game-deals.mjs';
import { rejectedTitles } from './opinioes.mjs';
import { fetchText, loadWishlistState, postJson, saveWishlistState, syncWishlist } from './wishlist.mjs';

const DEFAULT_GAMERPOWER_URL = 'https://www.gamerpower.com/api/filter?platform=epic-games-store.steam.gog&type=game';
const LEGACY_APP_STATE = '.github/state/games-app.json';
const LEGACY_DEALS_STATE = '.github/state/game-deals.json';
const USER_AGENT = 'Projeto Alfredo GitHub Actions Gamer Bot';

const gamerPowerUrl = optionalEnv('GAMERPOWER_URL', DEFAULT_GAMERPOWER_URL);
const dealsOn = boolEnv('DEALS_ENABLED', true);
const steamProfile = optionalEnv('STEAM_PERFIL', '');
const itadKey = optionalEnv('ITAD_API_KEY', '');

const inbox = createInbox('gamer');
const store = createStateStore('gamer');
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
  const rejected = rejectedTitles(await store.opinions());
  const appState = await loadAppState(store, 'jogos-gratis', LEGACY_APP_STATE);
  let free;
  try {
    free = await syncGamesToApp({ inbox, giveaways, state: appState, rejected });
  } finally {
    await saveAppState(appState);
  }
  console.log(`[grátis] ${giveaways.length} ativo(s), ${free.published} novo(s), ${inbox.stats.expired} encerrado(s).`);

  let wishlist = { wishlist: 0, onSale: 0, published: 0, expired: 0, appids: new Set() };
  if (steamProfile) {
    const wishlistState = await loadWishlistState(store, 'lista-de-desejos');
    try {
      wishlist = await syncWishlist({ inbox, state: wishlistState, profile: steamProfile, itadKey, getJson: fetchJson, getText: fetchText, postJson });
    } catch (error) {
      console.warn(`[lista de desejos] não foi possível atualizar: ${error.message}`);
    }
    await saveWishlistState(wishlistState);
    const where = itadKey ? 'todas as lojas' : 'só Steam (sem ITAD_API_KEY)';
    console.log(`[lista de desejos] ${wishlist.wishlist} jogo(s), ${wishlist.onSale} em promoção (${where}), ${wishlist.published} novo(s), ${wishlist.expired} encerrado(s).`);
  }

  let deals = { evaluated: 0, published: 0, expired: 0, skipped: 0 };
  if (dealsOn) {
    const dealsState = await loadDealsState(store, 'promocoes', LEGACY_DEALS_STATE);
    try {
      deals = await syncDeals({ inbox, state: dealsState, rules: rulesFromEnv(process.env), exclude: wishlist.appids, rejected });
    } catch (error) {
      console.warn(`[promoções] não foi possível atualizar: ${error.message}`);
    }
    await saveDealsState(dealsState);
    console.log(`[promoções] ${deals.evaluated} candidata(s), ${deals.published} nova(s), ${deals.expired} encerrada(s).`);
  }

  return {
    evaluated: free.evaluated + deals.evaluated,
    published: free.published + wishlist.published + deals.published,
    skipped: free.skipped + deals.skipped
  };
}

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
