import { STEAM_ART } from '../supabase/functions/_shared/contract.mjs';
import { ITEMS_URL } from './biblioteca.mjs';
import { formatMoney, itadOffers } from './wishlist.mjs';

const SEARCH_URL = 'https://store.steampowered.com/search/results/?query&cc=br&l=brazilian&infinite=1&ndl=1&count=100';
/** O que a busca traz (category1): jogos ou DLCs. */
const GAMES = 998;
const DLCS = 21;
/** Categorias da Steam: cooperativo on-line, cooperativo na mesma tela e Remote Play Together. */
const ONLINE = 38;
const LOCAL = 39;
const REMOTE_PLAY = 44;
/** Em promoção agora, os mais vendidos em promoção e os mais vendidos (que podem estar em promoção só em outra loja). */
const SEARCHES = ['&specials=1', '&specials=1&filter=topsellers', '&filter=topsellers'];
const ITEMS_BATCH = 50;
/** Só as marcas mais votadas contam: no fim da lista há marca que pouca gente deu. */
const TOP_TAGS = 10;
const ADULT_ONLY = [3, 4];

export const COOP_RULES = Object.freeze({ minReviews: 1000, minRating: 80, minDiscount: 20, maxGames: 150, maxOffers: 5, minGames: 10 });
/** DLC recebe bem menos avaliações que jogo, e notas mais duras: os limites são menores. */
export const DLC_RULES = Object.freeze({ minReviews: 50, minRating: 70, minDiscount: 20, maxGames: 200, maxPerGame: 10, maxOffers: 5, minGames: 10 });
/** A busca devolve até 100 por página, e só uma parte das DLCs passa nos limites: são precisas várias páginas. */
const DLC_PAGES = [0, 100, 200, 300];
/** Tipo "DLC" no catálogo da Steam. Algumas trilhas sonoras e livros de arte antigos também estão nele. */
const DLC_TYPE = 4;
const NOT_PLAYABLE = /\b(soundtrack|ost|trilha sonora|art ?book|livro de arte|wallpapers?)\b/i;

/** Marcas da loja Steam (tagid) que levam a cada estilo. */
const STYLE_TAGS = {
  survival: [1662, 1100689],
  horror: [1667, 1721, 3978],
  shooter: [1774, 1663, 3814],
  rpg: [122, 4231, 4434],
  building: [1643, 7332, 1702],
  party: [7178, 1719],
  puzzle: [1664, 5537],
  platform: [1625, 5379, 5395],
  roguelike: [1716, 3959, 42804],
  fighting: [1743, 4158],
  strategy: [9, 1676, 1741],
  racing: [699, 701],
  adventure: [21, 4106],
  cozy: [97376, 1654]
};

export function parseSearch(payload) {
  const html = typeof payload?.results_html === 'string' ? payload.results_html : '';
  return [...html.matchAll(/data-ds-appid="(\d{1,10})"/g)].map((match) => Number(match[1]));
}

export function stylesFrom(tagids) {
  const top = new Set((Array.isArray(tagids) ? tagids : []).slice(0, TOP_TAGS));
  return Object.keys(STYLE_TAGS).filter((style) => STYLE_TAGS[style].some((tag) => top.has(tag)));
}

const cents = (value) => (/^\d{1,9}$/.test(String(value ?? '')) ? Number(value) : null);

function steamOffer(item, minDiscount) {
  const option = item.best_purchase_option;
  const price = cents(option?.final_price_in_cents);
  const regular = cents(option?.original_price_in_cents);
  if (!price || !regular || !Number.isInteger(option.discount_pct) || option.discount_pct < minDiscount) return null;
  const end = Math.max(0, ...(option.active_discounts ?? []).map((discount) => Number(discount?.discount_end_date) || 0));
  return {
    store: 'Steam',
    priceInt: price,
    price: formatMoney(price / 100),
    regular: formatMoney(regular / 100),
    discount: Math.min(100, option.discount_pct),
    url: `https://store.steampowered.com/app/${item.appid}/`,
    expiry: end ? new Date(end * 1000).toISOString() : null
  };
}

const storeItems = (payload) => (Array.isArray(payload?.response?.store_items) ? payload.response.store_items : []);
const nameOf = (item) => (typeof item?.name === 'string' ? item.name.trim().slice(0, 200) : '');

/** O que todo card precisa. Fica de fora o de graça, o mal avaliado, o pouco conhecido e o adulto. */
function baseItem(item, rules) {
  const appid = Number(item?.appid);
  const title = nameOf(item);
  const reviews = item?.reviews?.summary_filtered;
  if (!Number.isInteger(appid) || appid <= 0 || !title || item.is_free) return null;
  if (!(reviews?.review_count >= rules.minReviews) || !(reviews.percent_positive >= rules.minRating)) return null;
  if ((item.content_descriptorids ?? []).some((id) => ADULT_ONLY.includes(id))) return null;
  const cover = String(item.assets?.header ?? '').split('?')[0];
  return {
    appid,
    title,
    ...(cover.includes('/') && STEAM_ART.test(cover) && { cover }),
    modes: [],
    styles: [],
    rating: reviews.percent_positive,
    reviews: reviews.review_count,
    steam: steamOffer({ ...item, appid }, rules.minDiscount)
  };
}

/** Os jogos cooperativos bem avaliados, com o preço da Steam (se estiver em promoção lá). */
export function parseCoopItems(payload, rules = COOP_RULES) {
  return storeItems(payload).flatMap((item) => {
    const players = item?.categories?.supported_player_categoryids ?? [];
    const features = item?.categories?.feature_categoryids ?? [];
    const local = players.includes(LOCAL);
    const modes = [players.includes(ONLINE) && 'online', local && 'local', local && features.includes(REMOTE_PLAY) && 'remote'].filter(Boolean);
    const base = modes.length ? baseItem(item, rules) : null;
    return base ? [{ ...base, modes, styles: stylesFrom(item.tagids) }] : [];
  });
}

/** As DLCs bem avaliadas, cada uma com o appid do jogo dela. O nome do jogo vem depois. */
export function parseDlcItems(payload, rules = DLC_RULES) {
  return storeItems(payload).flatMap((item) => {
    const parent = Number(item?.related_items?.parent_appid);
    const base = item?.type === DLC_TYPE && Number.isInteger(parent) && parent > 0 ? baseItem(item, rules) : null;
    return base && !NOT_PLAYABLE.test(base.title) ? [{ ...base, parent: { appid: parent } }] : [];
  });
}

async function searchStore(queries, getJson, log) {
  const found = new Set();
  await Promise.all(queries.map(async (query) => {
    try {
      for (const appid of parseSearch(await getJson(`${SEARCH_URL}${query}`))) found.add(appid);
    } catch (error) {
      log.warn(`[vitrines] uma busca da Steam falhou: ${error.message}`);
    }
  }));
  return [...found];
}

async function readItems(appids, getJson, parse) {
  const found = [];
  for (let start = 0; start < appids.length; start += ITEMS_BATCH) {
    const input = {
      ids: appids.slice(start, start + ITEMS_BATCH).map((appid) => ({ appid })),
      context: { language: 'brazilian', country_code: 'BR' },
      data_request: { include_tag_count: 20, include_reviews: true, include_assets: true }
    };
    found.push(...parse(await getJson(`${ITEMS_URL}?input_json=${encodeURIComponent(JSON.stringify(input))}`)));
  }
  return found;
}

/** Jogo com dezenas de DLCs (simuladores, por exemplo) não toma a vitrine: ficam só as mais avaliadas dele. */
function perGame(max) {
  const seen = new Map();
  return ({ parent }) => {
    if (!parent || !max) return true;
    const count = (seen.get(parent.appid) ?? 0) + 1;
    seen.set(parent.appid, count);
    return count <= max;
  };
}

/**
 * Põe o preço de todas as lojas e grava a vitrine. O IsThereAnyDeal, com a chave, traz a promoção de cada loja;
 * sem ele, vale o preço da Steam. Com poucos itens (a Steam mudou a busca ou falhou), a vitrine guardada não é trocada.
 */
async function saveCatalog(name, games, { store, itadKey, postJson, rules, log }) {
  let all = { offers: new Map(), lows: new Set() };
  if (itadKey && games.length) {
    try {
      all = await itadOffers(games.map((game) => String(game.appid)), { key: itadKey, postJson, minDiscount: rules.minDiscount });
    } catch (error) {
      log.warn(`[vitrines] ${name}: sem as outras lojas nesta rodada, só a Steam: ${error.message}`);
    }
  }

  const catalog = games.flatMap(({ steam, ...game }) => {
    const id = String(game.appid);
    const offers = all.offers.get(id) ?? (steam ? [steam] : []);
    if (!offers.length) return [];
    const [best] = offers;
    return [{
      ...game,
      price_cents: best.priceInt,
      ...(best.regular && { regular_price: best.regular }),
      ...(all.lows.has(id) && { historical_low: true }),
      ...(best.expiry && { ends_at: best.expiry }),
      offers: offers.slice(0, rules.maxOffers).map(({ store: shop, price, discount, url }) => ({ store: shop, price, discount, url }))
    }];
  }).sort((a, b) => b.reviews - a.reviews).filter(perGame(rules.maxPerGame)).slice(0, rules.maxGames);

  if (catalog.length < rules.minGames) {
    log.warn(`[vitrines] ${name}: só ${catalog.length} encontrado(s): mantendo a vitrine anterior.`);
    return { found: games.length, saved: 0 };
  }
  await store.putCatalog(name, catalog);
  return { found: games.length, saved: catalog.length };
}

/** Vitrines de jogos cooperativos. A Steam diz quais são cooperativos e o estilo de cada um. */
export async function syncCoop({ store, itadKey = '', getJson, postJson, rules = COOP_RULES, log = console }) {
  const queries = [ONLINE, LOCAL].flatMap((category) => SEARCHES.map((extra) => `&category1=${GAMES}&start=0&category3=${category}${extra}`));
  const games = await readItems(await searchStore(queries, getJson, log), getJson, (payload) => parseCoopItems(payload, rules));
  return saveCatalog('coop', games, { store, itadKey, postJson, rules, log });
}

/** Vitrine de DLCs. O jogo de cada uma entra junto, para o app destacar as dos jogos que a pessoa tem. */
export async function syncDlc({ store, itadKey = '', getJson, postJson, rules = DLC_RULES, log = console }) {
  const queries = SEARCHES.flatMap((extra) => DLC_PAGES.map((start) => `&category1=${DLCS}&start=${start}${extra}`));
  const dlcs = await readItems(await searchStore(queries, getJson, log), getJson, (payload) => parseDlcItems(payload, rules));
  const parents = [...new Set(dlcs.map((dlc) => dlc.parent.appid))];
  const names = new Map(await readItems(parents, getJson, (payload) => storeItems(payload).map((item) => [Number(item.appid), nameOf(item)])));
  const named = dlcs.flatMap((dlc) => {
    const title = names.get(dlc.parent.appid);
    return title ? [{ ...dlc, parent: { ...dlc.parent, title } }] : [];
  });
  return saveCatalog('dlc', named, { store, itadKey, postJson, rules, log });
}
