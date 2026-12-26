import { MAX_GAMES, STEAM_ART } from '../supabase/functions/_shared/contract.mjs';
import { titleKey } from './opinioes.mjs';

const OWNED_URL = 'https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/';
export const ITEMS_URL = 'https://api.steampowered.com/IStoreBrowseService/GetItems/v1/';
/** Jogos por pergunta à Steam, e o máximo por lista em cada rodada (os primeiros: mais jogados ou o topo da lista). */
const ART_BATCH = 200;
const ART_LIMIT = 1000;

const clean = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Jogos da conta da Steam, mais jogados primeiro. A Steam só manda a lista com "Detalhes dos jogos" público. */
export function parseOwnedGames(payload) {
  const games = Array.isArray(payload?.response?.games) ? payload.response.games : [];
  return games
    .filter((game) => Number.isInteger(game?.appid) && game.appid > 0)
    .map((game) => {
      const lastPlayed = Number.isInteger(game.rtime_last_played) && game.rtime_last_played > 0
        ? new Date(game.rtime_last_played * 1000).toISOString()
        : undefined;
      return {
        appid: game.appid,
        title: clean(game.name, 200),
        minutes: Number.isInteger(game.playtime_forever) && game.playtime_forever > 0 ? game.playtime_forever : 0,
        ...(lastPlayed && { last_played_at: lastPlayed })
      };
    })
    .sort((a, b) => b.minutes - a.minutes || a.appid - b.appid)
    .slice(0, MAX_GAMES);
}

/**
 * O final do endereço da arte de cada jogo, só quando ele tem código (jogos de 2024 em diante).
 * Os outros funcionam no endereço antigo, montado pelo app, e não precisam ser gravados.
 */
export function parseSteamArt(payload) {
  const art = new Map();
  const items = Array.isArray(payload?.response?.store_items) ? payload.response.store_items : [];
  const pick = (value) => {
    const path = typeof value === 'string' ? value.split('?')[0] : '';
    return path.includes('/') && STEAM_ART.test(path) ? path : undefined;
  };
  for (const item of items) {
    const appid = Number(item?.appid ?? item?.id);
    if (!Number.isInteger(appid) || appid <= 0) continue;
    const cover = pick(item?.assets?.header);
    const poster = pick(item?.assets?.library_capsule);
    if (cover || poster) art.set(appid, { ...(cover && { cover }), ...(poster && { poster }) });
  }
  return art;
}

/** Pergunta à Steam a arte dos jogos, em lotes. Não precisa de chave. Lote que falha só fica sem capa nesta rodada. */
export async function fetchSteamArt(appids, getJson, log = console) {
  const art = new Map();
  const list = [...new Set(appids.map(Number).filter((appid) => Number.isInteger(appid) && appid > 0))].slice(0, ART_LIMIT);
  for (let start = 0; start < list.length; start += ART_BATCH) {
    const input = {
      ids: list.slice(start, start + ART_BATCH).map((appid) => ({ appid })),
      context: { language: 'brazilian', country_code: 'BR' },
      data_request: { include_assets: true }
    };
    try {
      for (const [appid, found] of parseSteamArt(await getJson(`${ITEMS_URL}?input_json=${encodeURIComponent(JSON.stringify(input))}`))) art.set(appid, found);
    } catch (error) {
      log.warn(`[capas] a Steam não mandou a arte de alguns jogos: ${error.message}`);
    }
  }
  return art;
}

/** Junta a arte aos jogos antes de gravar a lista. */
export async function withArt(games, getJson, log = console) {
  const art = await fetchSteamArt(games.map((game) => game.appid), getJson, log);
  return games.map((game) => ({ ...game, ...art.get(Number(game.appid)) }));
}

/** A chave vai na URL, como a Steam pede: por isso o erro só mostra o domínio (ver fetchJson). */
export async function fetchOwnedGames(steamid, key, getJson) {
  const params = new URLSearchParams({ key, steamid, include_appinfo: '1', include_played_free_games: '1', format: 'json' });
  return parseOwnedGames(await getJson(`${OWNED_URL}?${params}`));
}

/** Appids e títulos (no formato de titleKey) do que a conta já tem, para o bot não avisar. */
export function ownedSets(library) {
  const appids = new Set();
  const titles = new Set();
  for (const game of Array.isArray(library) ? library : []) {
    if (Number.isInteger(game?.appid) && game.appid > 0) appids.add(String(game.appid));
    const key = titleKey(game?.title);
    if (key) titles.add(key);
  }
  return { appids, titles };
}

/**
 * Atualiza a biblioteca da Steam guardada para o app e devolve tudo o que a conta tem, com os jogos resgatados no app.
 * Sem chave, sem perfil ou com a lista vazia (perfil privado), a biblioteca guardada não é apagada.
 */
export async function syncLibrary({ store, steamid = '', key = '', getJson, log = console }) {
  let steam = [];
  if (key && steamid) {
    try {
      steam = await fetchOwnedGames(steamid, key, getJson);
      if (steam.length) await store.putGames('library', await withArt(steam, getJson, log));
      else log.warn('[biblioteca] a Steam não mandou os jogos: deixe "Detalhes dos jogos" público no perfil.');
    } catch (error) {
      log.warn(`[biblioteca] não consegui atualizar pela Steam: ${error.message}`);
    }
  }
  const library = await store.library();
  const owned = ownedSets(library.length ? library : steam);
  return { steam: steam.length, total: Math.max(library.length, steam.length), ...owned };
}

/** Quantas outras contas querem cada jogo. `wishlists` é a lista de appids de cada conta. */
export function sharedCounts(wishlists) {
  const counts = new Map();
  for (const list of wishlists) {
    for (const appid of new Set(list ?? [])) counts.set(appid, (counts.get(appid) ?? 0) + 1);
  }
  return (appid) => Math.max(0, (counts.get(appid) ?? 0) - 1);
}
