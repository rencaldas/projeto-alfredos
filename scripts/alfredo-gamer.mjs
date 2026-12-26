import { boolEnv, optionalEnv } from './env.mjs';
import { createInbox } from './app-inbox.mjs';
import { runForAccounts } from './contas.mjs';
import { createStateStore } from './state-store.mjs';
import { loadAppState, saveAppState, syncGamesToApp } from './gamer-inbox.mjs';
import { fetchJson, loadDealsState, rulesFromEnv, saveDealsState, syncDeals } from './game-deals.mjs';
import { rejectedTitles } from './opinioes.mjs';
import { fetchText, fetchWishlist, loadWishlistState, postJson, resolveSteamId, saveWishlistState, syncWishlist } from './wishlist.mjs';
import { syncCoop, syncDlc } from './vitrines.mjs';
import { sharedCounts, syncLibrary, withArt } from './biblioteca.mjs';

const DEFAULT_GAMERPOWER_URL = 'https://www.gamerpower.com/api/filter?platform=epic-games-store.steam.gog&type=game';
const LEGACY_APP_STATE = '.github/state/games-app.json';
const LEGACY_DEALS_STATE = '.github/state/game-deals.json';
const USER_AGENT = 'Projeto Alfredo GitHub Actions Gamer Bot';

const gamerPowerUrl = optionalEnv('GAMERPOWER_URL', DEFAULT_GAMERPOWER_URL);
const dealsOn = boolEnv('DEALS_ENABLED', true);
const steamProfile = optionalEnv('STEAM_PERFIL', '');
const itadKey = optionalEnv('ITAD_API_KEY', '');
const steamKey = optionalEnv('STEAM_API_KEY', '');

// A lista de jogos grátis é a mesma para todos: é buscada uma vez, antes da primeira conta.
let giveaways;

const accounts = [
  { steamProfile, legacy: true },
  ...(await createStateStore('gamer').accounts()).map((item) => ({ account: item.account, steamProfile: item.steam_id ?? '' }))
];

// As listas de desejos de todas as contas vêm antes, para cada uma saber o que as outras também querem.
for (const item of accounts) {
  if (!item.steamProfile) continue;
  try {
    item.wishlist = await fetchWishlist(item.steamProfile, { getJson: fetchJson, getText: fetchText });
  } catch (error) {
    item.wishlistError = error;
  }
}
const sharedWith = sharedCounts(accounts.map((item) => item.wishlist?.appids ?? []));

// As vitrines de jogos para jogar com amigos são iguais para todo mundo. Uma falha aqui não para o resto.
if (dealsOn) {
  try {
    const coop = await syncCoop({ store: createStateStore('gamer'), itadKey, getJson: fetchJson, postJson });
    console.log(`[vitrines] ${coop.found} jogo(s) cooperativo(s) bem avaliado(s), ${coop.saved} em promoção na vitrine.`);
  } catch (error) {
    console.warn(`[vitrines] não foi possível atualizar: ${error.message}`);
  }
  try {
    const dlc = await syncDlc({ store: createStateStore('gamer'), itadKey, getJson: fetchJson, postJson });
    console.log(`[vitrines] ${dlc.found} DLC(s) bem avaliada(s), ${dlc.saved} em promoção na vitrine.`);
  } catch (error) {
    console.warn(`[vitrines] não foi possível atualizar as DLCs: ${error.message}`);
  }
}

await runForAccounts({ owner: accounts[0], others: async () => accounts.slice(1), run: runAccount });

async function runAccount({ account, steamProfile, legacy = false, wishlist, wishlistError }) {
  if (account && !giveaways) throw new Error('sem a lista de jogos grátis nesta execução');
  const inbox = createInbox('gamer', { account });
  const store = createStateStore('gamer', { account });
  await inbox.startRun();
  try {
    giveaways ??= await activeGiveaways();
    await inbox.finishRun('success', await sync({ inbox, store, steamProfile, legacy, prefetched: wishlist, wishlistError }));
  } catch (error) {
    await inbox.finishRun('failure');
    throw error;
  }
}

async function sync({ inbox, store, steamProfile, legacy, prefetched, wishlistError }) {
  let owned = { steam: 0, total: 0, appids: new Set(), titles: new Set() };
  try {
    const steamid = prefetched?.steamid ?? (steamKey && steamProfile ? await resolveSteamId(steamProfile, fetchText) : '');
    owned = await syncLibrary({ store, steamid, key: steamKey, getJson: fetchJson });
  } catch (error) {
    console.warn(`[biblioteca] não foi possível atualizar: ${error.message}`);
  }
  const libraryWhere = steamKey ? 'Steam e resgatados no app' : 'só os resgatados no app (sem STEAM_API_KEY)';
  console.log(`[biblioteca] ${owned.total} jogo(s) (${libraryWhere}); o Gamer não avisa os que você já tem.`);

  // Jogo que você já tem conta como recusado: não chega de novo como grátis nem em promoção.
  const rejected = new Set([...rejectedTitles(await store.opinions()), ...owned.titles]);
  const appState = await loadAppState(store, 'jogos-gratis', legacy ? LEGACY_APP_STATE : undefined);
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
      if (wishlistError) throw wishlistError;
      wishlist = await syncWishlist({
        inbox, state: wishlistState, profile: steamProfile, itadKey, getJson: fetchJson, getText: fetchText, postJson,
        prefetched, sharedWith, saveList: async (games) => store.putGames('wishlist', await withArt(games, fetchJson))
      });
    } catch (error) {
      console.warn(`[lista de desejos] não foi possível atualizar: ${error.message}`);
    }
    await saveWishlistState(wishlistState);
    const where = itadKey ? 'todas as lojas' : 'só Steam (sem ITAD_API_KEY)';
    console.log(`[lista de desejos] ${wishlist.wishlist} jogo(s), ${wishlist.onSale} em promoção (${where}), ${wishlist.published} novo(s), ${wishlist.expired} encerrado(s).`);
  }

  let deals = { evaluated: 0, published: 0, expired: 0, skipped: 0 };
  if (dealsOn) {
    const dealsState = await loadDealsState(store, 'promocoes', legacy ? LEGACY_DEALS_STATE : undefined);
    try {
      deals = await syncDeals({ inbox, state: dealsState, rules: rulesFromEnv(process.env), exclude: new Set([...wishlist.appids, ...owned.appids]), rejected });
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
