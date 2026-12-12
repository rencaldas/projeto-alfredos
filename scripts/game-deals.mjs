// Alfredo Gamer: promoções boas de jogos famosos na Steam, além dos jogos grátis.
//
// 1. O CheapShark (API pública, sem chave) lista as promoções da Steam com a avaliação dos jogadores,
//    em três ordenações (mais análises, melhor negócio e maior Metacritic) para achar os jogos bons.
//    Só passam jogos com muitas análises, avaliação alta e desconto grande.
// 2. O CheapShark diz também o menor preço que o jogo já teve; promoção no menor preço já visto
//    ganha o selo e passa na frente.
// 3. A API da loja Steam confirma o preço e o desconto em reais (cc=br).
// 4. Cada promoção vira uma mensagem `game` com offer = "discount". Quando o desconto acaba ou o
//    preço muda, a mensagem é encerrada (e o preço novo, se ainda for promoção, vira outra mensagem).
//
// O estado fica em .github/state/game-deals.json: { deals: { "<source_key>": { appid, final, publishedAt, expiredAt } } }.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import { clip, sourceKeyFor } from './app-inbox.mjs';

const CHEAPSHARK_DEALS = 'https://www.cheapshark.com/api/1.0/deals?storeID=1&onSale=1&steamRating=80&pageSize=60&sortBy=';
export const CHEAPSHARK_URLS = ['Reviews', 'Deal%20Rating', 'Metacritic'].map((sort) => CHEAPSHARK_DEALS + sort);
const CHEAPSHARK_GAMES = 'https://www.cheapshark.com/api/1.0/games?ids=';
const GAMES_BATCH = 25;
const STEAM_PRICES_URL = 'https://store.steampowered.com/api/appdetails';
const USER_AGENT = 'Projeto Alfredo GitHub Actions Gamer Bot';
const PRICE_BATCH = 50;
const MAX_LOOKUPS = 30;
const RETENTION_DAYS = 60;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_RULES = Object.freeze({ minDiscount: 50, minRating: 85, minReviews: 10000, maxItems: 5 });

const whole = (value) => {
  const number = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(number) ? number : 0;
};

/** Regras ajustáveis pelas variáveis DEALS_MIN_DISCOUNT, DEALS_MIN_RATING, DEALS_MIN_REVIEWS e DEALS_MAX_ITEMS. */
export function rulesFromEnv(env = process.env) {
  const pick = (name, fallback, min, max) => {
    // Vazio (variável do GitHub não criada) ou fora do intervalo: vale o padrão.
    if (!/^\d+$/.test(String(env[name] ?? '').trim())) return fallback;
    const value = whole(env[name]);
    return value >= min && value <= max ? value : fallback;
  };
  return {
    minDiscount: pick('DEALS_MIN_DISCOUNT', DEFAULT_RULES.minDiscount, 1, 100),
    minRating: pick('DEALS_MIN_RATING', DEFAULT_RULES.minRating, 0, 100),
    minReviews: pick('DEALS_MIN_REVIEWS', DEFAULT_RULES.minReviews, 0, 10_000_000),
    maxItems: pick('DEALS_MAX_ITEMS', DEFAULT_RULES.maxItems, 0, 20)
  };
}

/**
 * Promoções do CheapShark que valem a pena: jogo da Steam, avaliação e número de análises altos,
 * desconto perto do mínimo (o desconto em reais é conferido depois). Os mais populares primeiro.
 */
export function pickCandidates(deals, rules = DEFAULT_RULES) {
  const seen = new Set();
  return (Array.isArray(deals) ? deals : [])
    .map((deal) => ({
      appid: String(deal?.steamAppID ?? ''),
      title: typeof deal?.title === 'string' ? deal.title.trim() : '',
      rating: whole(deal?.steamRatingPercent),
      reviews: whole(deal?.steamRatingCount),
      metacritic: whole(deal?.metacriticScore) || undefined,
      dealId: typeof deal?.dealID === 'string' && /^[A-Za-z0-9%._-]{8,200}$/.test(deal.dealID) ? deal.dealID : '',
      gameId: /^\d{1,12}$/.test(String(deal?.gameID ?? '')) ? String(deal.gameID) : '',
      salePrice: Number(deal?.salePrice) || 0,
      savings: Number(deal?.savings) || 0
    }))
    .filter((deal) => /^\d{1,10}$/.test(deal.appid) && deal.title && deal.dealId)
    .filter((deal) => deal.rating >= rules.minRating && deal.reviews >= rules.minReviews && deal.savings >= rules.minDiscount - 10)
    .filter((deal) => !seen.has(deal.appid) && seen.add(deal.appid))
    .sort((a, b) => b.reviews - a.reviews);
}

/** Resposta de /api/appdetails?filters=price_overview -> Map(appid -> preço em centavos e texto). */
export function parseSteamPrices(payload) {
  const prices = new Map();
  for (const [appid, entry] of Object.entries(payload ?? {})) {
    const price = entry?.success ? entry.data?.price_overview : null;
    if (!price || !Number.isInteger(price.final) || !Number.isInteger(price.initial)) continue;
    prices.set(appid, {
      currency: String(price.currency ?? ''),
      initial: price.initial,
      final: price.final,
      discount: whole(price.discount_percent),
      finalText: String(price.final_formatted ?? '').trim(),
      initialText: String(price.initial_formatted ?? '').trim()
    });
  }
  return prices;
}

export const dealSourceKey = (appid, finalCents) => sourceKeyFor('deal', `steam-${appid}-${finalCents}`);

/**
 * Resposta de /games?ids= -> ids (do CheapShark) cujo preço de agora, em dólar, é o menor já visto.
 * @param {Record<string, { cheapestPriceEver?: { price?: string } }>} payload
 * @param {{ gameId: string, salePrice: number }[]} candidates
 */
export function historicalLows(payload, candidates) {
  const lows = new Set();
  for (const candidate of candidates) {
    const lowest = Number(payload?.[candidate.gameId]?.cheapestPriceEver?.price);
    if (candidate.salePrice > 0 && Number.isFinite(lowest) && candidate.salePrice <= lowest + 0.005) lows.add(candidate.gameId);
  }
  return lows;
}

/** Ordem de publicação: menor preço já visto primeiro, depois os jogos com mais análises. */
export const byInterest = (a, b) => Number(Boolean(b.historicalLow)) - Number(Boolean(a.historicalLow)) || b.reviews - a.reviews;

const reviewsText = (count) => new Intl.NumberFormat('pt-BR').format(count);

/** Promoção confirmada -> mensagem do contrato. O link passa pelo CheapShark, como a API dele pede. */
export function buildDealMessage(candidate, price) {
  const metacritic = candidate.metacritic ? ` Nota ${candidate.metacritic} no Metacritic.` : '';
  const lowest = candidate.historicalLow ? 'Menor preço já visto. ' : '';
  return {
    schema_version: 1,
    bot: 'gamer',
    kind: 'game',
    source_key: dealSourceKey(candidate.appid, price.final),
    title: clip(candidate.title, 300),
    summary: clip(`${lowest}${candidate.rating}% de ${reviewsText(candidate.reviews)} análises positivas na Steam.${metacritic}`, 2000) ?? '',
    priority: 'normal',
    payload: {
      offer: 'discount',
      store: 'Steam',
      platforms: 'PC, Steam',
      url: `https://www.cheapshark.com/redirect?dealID=${candidate.dealId}`,
      thumbnail: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${candidate.appid}/header.jpg`,
      ends_at: null,
      price: clip(price.finalText, 40),
      regular_price: clip(price.initialText, 40),
      discount: Math.min(100, Math.max(1, price.discount)),
      rating: candidate.rating,
      reviews: candidate.reviews,
      metacritic: candidate.metacritic,
      historical_low: candidate.historicalLow || undefined
    }
  };
}

export async function fetchJson(url, { fetchImpl = fetch } = {}) {
  const response = await fetchImpl(url, { headers: { 'user-agent': USER_AGENT, accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`${new URL(url).hostname} respondeu ${response.status}`);
  return response.json();
}

/** Promoções das três ordenações do CheapShark. Uma ordenação fora do ar não impede as outras. */
async function cheapSharkDeals(getJson) {
  const deals = [];
  let failure;
  for (const url of CHEAPSHARK_URLS) {
    try {
      const page = await getJson(url);
      if (Array.isArray(page)) deals.push(...page);
    } catch (error) {
      failure = error;
    }
  }
  if (!deals.length && failure) throw failure;
  return deals;
}

/** Marca os candidatos no menor preço já visto. Sem resposta do CheapShark, segue sem o selo. */
async function markHistoricalLows(candidates, getJson) {
  const withId = candidates.filter((candidate) => candidate.gameId);
  for (let start = 0; start < withId.length; start += GAMES_BATCH) {
    const batch = withId.slice(start, start + GAMES_BATCH);
    try {
      const lows = historicalLows(await getJson(CHEAPSHARK_GAMES + batch.map((candidate) => candidate.gameId).join(',')), batch);
      for (const candidate of batch) candidate.historicalLow = lows.has(candidate.gameId);
    } catch {
      // O selo é um extra: a promoção continua valendo sem ele.
    }
  }
}

async function steamPrices(appids, getJson) {
  const prices = new Map();
  for (let start = 0; start < appids.length; start += PRICE_BATCH) {
    const ids = appids.slice(start, start + PRICE_BATCH).join(',');
    for (const [appid, price] of parseSteamPrices(await getJson(`${STEAM_PRICES_URL}?appids=${ids}&cc=br&filters=price_overview`))) prices.set(appid, price);
  }
  return prices;
}

export async function loadDealsState(filePath) {
  try {
    const parsed = JSON.parse(await readFile(filePath, 'utf8'));
    const deals = parsed && typeof parsed.deals === 'object' && !Array.isArray(parsed.deals) ? parsed.deals : {};
    return { filePath, deals, needsSave: false };
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn(`Estado das promoções inválido em ${filePath}; recriando.`);
    return { filePath, deals: {}, needsSave: false };
  }
}

export async function saveDealsState(state) {
  if (!state.needsSave) return;
  await mkdir(dirname(state.filePath), { recursive: true });
  await writeFile(state.filePath, `${JSON.stringify({ deals: state.deals }, null, 2)}\n`, 'utf8');
  state.needsSave = false;
}

/**
 * Encerra as promoções publicadas que acabaram (ou mudaram de preço) e publica até `maxItems` novas.
 */
export async function syncDeals({ inbox, state, rules = DEFAULT_RULES, getJson = fetchJson, now = new Date() }) {
  const summary = { evaluated: 0, published: 0, expired: 0, skipped: 0 };
  if (!inbox.enabled) return summary;

  const candidates = pickCandidates(await cheapSharkDeals(getJson), rules);
  summary.evaluated = candidates.length;
  const shortlist = candidates.slice(0, MAX_LOOKUPS);
  await markHistoricalLows(shortlist, getJson);
  shortlist.sort(byInterest);
  const active = Object.entries(state.deals).filter(([, entry]) => !entry.expiredAt);
  const appids = [...new Set([...shortlist.map((deal) => deal.appid), ...active.map(([, entry]) => entry.appid)])];
  const prices = appids.length ? await steamPrices(appids, getJson) : new Map();

  for (const [key, entry] of active) {
    const price = prices.get(entry.appid);
    if (!price) continue; // Sem resposta da Steam: decide na próxima execução.
    if (price.discount > 0 && price.final === entry.final) continue;
    if (await inbox.expire(key)) {
      entry.expiredAt = now.toISOString();
      state.needsSave = true;
      summary.expired += 1;
    }
  }

  let added = 0;
  for (const candidate of shortlist) {
    if (added >= rules.maxItems) break;
    const price = prices.get(candidate.appid);
    if (!price || price.currency !== 'BRL' || price.discount < rules.minDiscount || !price.finalText) continue;
    const key = dealSourceKey(candidate.appid, price.final);
    if (state.deals[key]) continue;
    if (Object.values(state.deals).some((entry) => entry.appid === candidate.appid && !entry.expiredAt)) continue;

    const result = await inbox.publish(buildDealMessage(candidate, price));
    if (!result) {
      summary.skipped += 1;
      continue;
    }
    state.deals[key] = { appid: candidate.appid, final: price.final, publishedAt: now.toISOString(), expiredAt: null };
    state.needsSave = true;
    added += 1;
    if (result.created) summary.published += 1;
  }

  const cutoff = now.valueOf() - RETENTION_DAYS * ONE_DAY_MS;
  for (const [key, entry] of Object.entries(state.deals)) {
    if (entry.expiredAt && Date.parse(entry.expiredAt) < cutoff) {
      delete state.deals[key];
      state.needsSave = true;
    }
  }
  return summary;
}
