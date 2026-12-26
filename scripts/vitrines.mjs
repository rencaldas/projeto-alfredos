import { STEAM_ART } from '../supabase/functions/_shared/contract.mjs';
import { ITEMS_URL } from './biblioteca.mjs';
import { formatMoney, itadOffers } from './wishlist.mjs';

const SEARCH_URL = 'https://store.steampowered.com/search/results/?query&category1=998&cc=br&l=brazilian&infinite=1&ndl=1&start=0&count=100';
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

/** Os jogos cooperativos bem avaliados, com o preço da Steam (se estiver em promoção lá). */
export function parseCoopItems(payload, rules = COOP_RULES) {
  const items = Array.isArray(payload?.response?.store_items) ? payload.response.store_items : [];
  return items.flatMap((item) => {
    const appid = Number(item?.appid);
    const title = typeof item?.name === 'string' ? item.name.trim().slice(0, 200) : '';
    const reviews = item?.reviews?.summary_filtered;
    const players = item?.categories?.supported_player_categoryids ?? [];
    const features = item?.categories?.feature_categoryids ?? [];
    if (!Number.isInteger(appid) || appid <= 0 || !title || item.is_free) return [];
    if (!(reviews?.review_count >= rules.minReviews) || !(reviews.percent_positive >= rules.minRating)) return [];
    if ((item.content_descriptorids ?? []).some((id) => ADULT_ONLY.includes(id))) return [];

    const local = players.includes(LOCAL);
    const modes = [players.includes(ONLINE) && 'online', local && 'local', local && features.includes(REMOTE_PLAY) && 'remote'].filter(Boolean);
    if (!modes.length) return [];

    const cover = String(item.assets?.header ?? '').split('?')[0];
    return [{
      appid,
      title,
      ...(cover.includes('/') && STEAM_ART.test(cover) && { cover }),
      modes,
      styles: stylesFrom(item.tagids),
      rating: reviews.percent_positive,
      reviews: reviews.review_count,
      steam: steamOffer({ ...item, appid }, rules.minDiscount)
    }];
  });
}

async function searchCoop(getJson, log) {
  const found = new Set();
  await Promise.all([ONLINE, LOCAL].flatMap((category) => SEARCHES.map(async (extra) => {
    try {
      for (const appid of parseSearch(await getJson(`${SEARCH_URL}&category3=${category}${extra}`))) found.add(appid);
    } catch (error) {
      log.warn(`[vitrines] uma busca da Steam falhou: ${error.message}`);
    }
  })));
  return [...found];
}

async function coopItems(appids, getJson, rules) {
  const games = [];
  for (let start = 0; start < appids.length; start += ITEMS_BATCH) {
    const input = {
      ids: appids.slice(start, start + ITEMS_BATCH).map((appid) => ({ appid })),
      context: { language: 'brazilian', country_code: 'BR' },
      data_request: { include_tag_count: 20, include_reviews: true, include_assets: true }
    };
    games.push(...parseCoopItems(await getJson(`${ITEMS_URL}?input_json=${encodeURIComponent(JSON.stringify(input))}`), rules));
  }
  return games;
}

/**
 * Atualiza as vitrines de jogos cooperativos. A Steam diz quais jogos são cooperativos e o estilo de cada um;
 * o IsThereAnyDeal, com a chave, traz a promoção de todas as lojas. Sem ele, vale o preço da Steam.
 * Com poucos jogos (a Steam mudou a busca ou falhou), a vitrine guardada não é trocada.
 */
export async function syncCoop({ store, itadKey = '', getJson, postJson, rules = COOP_RULES, log = console }) {
  const games = await coopItems(await searchCoop(getJson, log), getJson, rules);

  let all = { offers: new Map(), lows: new Set() };
  if (itadKey && games.length) {
    try {
      all = await itadOffers(games.map((game) => String(game.appid)), { key: itadKey, postJson, minDiscount: rules.minDiscount });
    } catch (error) {
      log.warn(`[vitrines] sem as outras lojas nesta rodada, só a Steam: ${error.message}`);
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
      offers: offers.slice(0, rules.maxOffers).map(({ store: name, price, discount, url }) => ({ store: name, price, discount, url }))
    }];
  }).sort((a, b) => b.reviews - a.reviews).slice(0, rules.maxGames);

  if (catalog.length < rules.minGames) {
    log.warn(`[vitrines] só ${catalog.length} jogo(s) encontrados: mantendo a vitrine anterior.`);
    return { found: games.length, saved: 0 };
  }
  await store.putCatalog('coop', catalog);
  return { found: games.length, saved: catalog.length };
}
