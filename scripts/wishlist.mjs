import { clip, sourceKeyFor } from './app-inbox.mjs';
import { parseSteamPrices } from './game-deals.mjs';

const USER_AGENT = 'Projeto Alfredo GitHub Actions Gamer Bot';

const STEAM_SHOP_ID = 61;
const WISHLIST_URL = 'https://api.steampowered.com/IWishlistService/GetWishlist/v1/';
const STEAM_APP_URL = 'https://store.steampowered.com/api/appdetails';
const ITAD_API = 'https://api.isthereanydeal.com';
const ITAD_BATCH = 200;
const STEAM_BATCH = 50;
const MAX_OFFERS = 8;
const REPUBLISH_DROP = 0.97;

export const DEFAULT_WISHLIST_RULES = Object.freeze({ minDiscount: 1, maxNew: 10 });

export async function resolveSteamId(profile, getText) {
  const value = String(profile ?? '').trim();
  if (/^\d{17}$/.test(value)) return value;
  const byId = /steamcommunity\.com\/profiles\/(\d{17})/.exec(value);
  if (byId) return byId[1];
  const vanity = /steamcommunity\.com\/id\/([A-Za-z0-9_-]{2,64})/.exec(value)?.[1] ?? (/^[A-Za-z0-9_-]{2,64}$/.test(value) ? value : '');
  if (!vanity) throw new Error('STEAM_PERFIL inválido: use o link do perfil da Steam ou o SteamID64.');
  const xml = await getText(`https://steamcommunity.com/id/${vanity}/?xml=1`);
  const id = /<steamID64>(\d{17})<\/steamID64>/.exec(xml)?.[1];
  if (!id) throw new Error('Não encontrei o perfil da Steam informado em STEAM_PERFIL.');
  return id;
}

export function parseWishlist(payload) {
  const items = Array.isArray(payload?.response?.items) ? payload.response.items : [];
  return items
    .filter((item) => Number.isInteger(item?.appid) && item.appid > 0)
    .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0))
    .map((item) => String(item.appid));
}

/** SteamID64 e appids da lista de desejos, na ordem de prioridade. */
export async function fetchWishlist(profile, { getJson, getText }) {
  const steamid = await resolveSteamId(profile, getText);
  return { steamid, appids: parseWishlist(await getJson(`${WISHLIST_URL}?steamid=${steamid}`)) };
}

const MAX_SHARED_NAMES = 15;
const peopleText = (count) => (count === 1 ? 'mais 1 pessoa' : `mais ${count} pessoas`);

export function formatMoney(amount, currency = 'BRL') {
  if (!Number.isFinite(amount)) return '';
  try {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency }).format(amount).replace(/ /g, ' ');
  } catch {
    return '';
  }
}

export function offersFromItad(entry, { minDiscount = 1 } = {}) {
  const deals = (Array.isArray(entry?.deals) ? entry.deals : [])
    .filter((deal) => deal?.price?.currency === 'BRL' && Number.isInteger(deal.price.amountInt) && Number.isInteger(deal.cut));
  const fullPrices = deals.filter((deal) => deal.cut < minDiscount).map((deal) => deal.price.amountInt);
  const cheapestFull = fullPrices.length ? Math.min(...fullPrices) : Infinity;
  const seen = new Set();
  return deals
    .filter((deal) => deal.cut >= minDiscount && deal.price.amountInt < cheapestFull)
    .filter((deal) => typeof deal.url === 'string' && /^https:\/\//.test(deal.url) && deal.shop?.name)
    .sort((a, b) => a.price.amountInt - b.price.amountInt)
    .filter((deal) => !seen.has(deal.shop.id) && seen.add(deal.shop.id))
    .slice(0, MAX_OFFERS)
    .map((deal) => ({
      shopId: Number(deal.shop.id),
      store: String(deal.shop.name),
      priceInt: deal.price.amountInt,
      price: formatMoney(deal.price.amount, 'BRL'),
      regular: deal.regular?.currency === 'BRL' ? formatMoney(deal.regular.amount, 'BRL') : '',
      discount: Math.min(100, Math.max(1, deal.cut)),
      url: deal.url,
      expiry: deal.expiry ?? null
    }));
}

export function historicalLow(entry, best) {
  const low = entry?.historyLow?.all;
  return Boolean(best && low?.currency === 'BRL' && Number.isInteger(low.amountInt) && best.priceInt <= low.amountInt);
}

export function offersFromSteam(price, appid, { minDiscount = 1 } = {}) {
  if (!price || price.currency !== 'BRL' || price.discount < minDiscount || !price.finalText) return [];
  return [{
    shopId: STEAM_SHOP_ID,
    store: 'Steam',
    priceInt: price.final,
    price: price.finalText,
    regular: price.initialText,
    discount: Math.min(100, Math.max(1, price.discount)),
    url: `https://store.steampowered.com/app/${appid}/`,
    expiry: null
  }];
}

const hourStamp = (now) => now.toISOString().slice(0, 13).replace(/\D/g, '');

export const wishlistSourceKey = (appid, offer, now = new Date()) => sourceKeyFor('wish', `${appid}-${offer.shopId}-${offer.priceInt}-${hourStamp(now)}`);

const joinStores = (stores) => (stores.length > 1 ? `${stores.slice(0, -1).join(', ')} e ${stores.at(-1)}` : stores[0] ?? '');

export function buildWishlistMessage({ appid, title, thumbnail }, offers, { historicalLow: low = false, shared = 0, now = new Date() } = {}) {
  const [best, ...others] = offers;
  const listed = others.slice(0, 3).map((offer) => `${offer.store} (${offer.price})`);
  if (others.length > 3) listed.push(`mais ${others.length - 3} ${others.length - 3 === 1 ? 'loja' : 'lojas'}`);
  const also = listed.length ? ` Também em promoção: ${joinStores(listed)}.` : '';
  const together = shared > 0 ? ` Está na lista de desejos de ${peopleText(shared)} da conta: dá para jogar junto.` : '';
  const numericId = Number(appid);
  return {
    schema_version: 1,
    bot: 'gamer',
    kind: 'game',
    source_key: wishlistSourceKey(appid, best, now),
    title: clip(title, 300) || `Jogo ${appid}`,
    summary: clip(`${low ? 'Menor preço já visto. ' : ''}Da sua lista de desejos: ${best.price} (-${best.discount}%) na ${best.store}.${also}${together}`, 2000) ?? '',
    priority: 'normal',
    payload: {
      offer: 'wishlist',
      store: clip(best.store, 60),
      platforms: 'PC',
      url: best.url,
      thumbnail: thumbnail || `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`,
      ends_at: best.expiry ?? null,
      price: clip(best.price, 40),
      regular_price: clip(best.regular, 40),
      discount: best.discount,
      historical_low: low || undefined,
      appid: Number.isInteger(numericId) && numericId > 0 ? numericId : undefined,
      shared: shared > 0 ? Math.min(shared, 50) : undefined,
      offers: offers.map((offer) => ({
        store: clip(offer.store, 60),
        price: clip(offer.price, 40),
        regular_price: clip(offer.regular, 40),
        discount: offer.discount,
        url: offer.url
      }))
    }
  };
}

const plainObject = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});

export async function loadWishlistState(store, name) {
  const value = await store.load(name);
  return { store, name, games: plainObject(value?.games), names: plainObject(value?.names), needsSave: false };
}

export async function saveWishlistState(state) {
  if (!state.needsSave) return;
  await state.store.save(state.name, { games: state.games, names: state.names });
  state.needsSave = false;
}

async function itadIds(appids, postJson) {
  const ids = new Map();
  for (let start = 0; start < appids.length; start += ITAD_BATCH) {
    const batch = appids.slice(start, start + ITAD_BATCH);
    const result = await postJson(`${ITAD_API}/lookup/id/shop/${STEAM_SHOP_ID}/v1`, batch.map((appid) => `app/${appid}`));
    for (const appid of batch) {
      const id = result?.[`app/${appid}`];
      if (typeof id === 'string' && id) ids.set(appid, id);
    }
  }
  return ids;
}

/** Promoções em reais de todas as lojas, por appid da Steam, e quais estão no menor preço já visto. */
export async function itadOffers(appids, { key, postJson, minDiscount }) {
  const ids = await itadIds(appids, postJson);
  const byItad = new Map([...ids].map(([appid, id]) => [id, appid]));
  const offers = new Map();
  const lows = new Set();
  const list = [...byItad.keys()];
  for (let start = 0; start < list.length; start += ITAD_BATCH) {
    const result = await postJson(`${ITAD_API}/games/prices/v3?country=BR`, list.slice(start, start + ITAD_BATCH), { 'ITAD-API-Key': key });
    for (const entry of Array.isArray(result) ? result : []) {
      const appid = byItad.get(entry?.id);
      if (!appid) continue;
      const found = offersFromItad(entry, { minDiscount });
      if (!found.length) continue;
      offers.set(appid, found);
      if (historicalLow(entry, found[0])) lows.add(appid);
    }
  }
  return { offers, lows };
}

async function steamOffers(appids, { getJson, minDiscount }) {
  const offers = new Map();
  for (let start = 0; start < appids.length; start += STEAM_BATCH) {
    const ids = appids.slice(start, start + STEAM_BATCH).join(',');
    for (const [appid, price] of parseSteamPrices(await getJson(`${STEAM_APP_URL}?appids=${ids}&cc=br&filters=price_overview`))) {
      const found = offersFromSteam(price, appid, { minDiscount });
      if (found.length) offers.set(appid, found);
    }
  }
  return { offers, lows: new Set() };
}

async function gameInfo(appid, state, getJson) {
  if (state.names[appid]?.title) return state.names[appid];
  const data = (await getJson(`${STEAM_APP_URL}?appids=${appid}&cc=br&l=portuguese`))?.[appid]?.data;
  const info = {
    title: typeof data?.name === 'string' ? data.name.trim() : '',
    thumbnail: typeof data?.header_image === 'string' && data.header_image.startsWith('https://') ? data.header_image : ''
  };
  if (info.title) {
    state.names[appid] = info;
    state.needsSave = true;
  }
  return info;
}

/**
 * `prefetched` é a lista já buscada (o Gamer busca a de todas as contas antes, para saber o que é em comum).
 * `sharedWith(appid)` diz quantas outras contas querem o jogo, e `saveList` guarda a lista inteira para o app.
 */
export async function syncWishlist({
  inbox, state, profile, itadKey = '', getJson, getText, postJson, rules = DEFAULT_WISHLIST_RULES, now = new Date(), log = console,
  prefetched = null, sharedWith = () => 0, saveList = null
}) {
  const summary = { wishlist: 0, onSale: 0, published: 0, expired: 0, appids: new Set() };
  if (!inbox.enabled || !profile) return summary;

  const { appids } = prefetched ?? await fetchWishlist(profile, { getJson, getText });
  summary.wishlist = appids.length;
  summary.appids = new Set(appids);
  if (!appids.length) {
    log.warn('[lista de desejos] a lista veio vazia: confira se a lista de desejos do perfil está pública.');
    return summary;
  }

  const { offers, lows } = itadKey
    ? await itadOffers(appids, { key: itadKey, postJson, minDiscount: rules.minDiscount })
    : await steamOffers(appids, { getJson, minDiscount: rules.minDiscount });
  summary.onSale = offers.size;
  const inWishlist = new Set(appids);

  const publish = async (appid, list) => {
    const info = await gameInfo(appid, state, getJson);
    const message = buildWishlistMessage({ appid, ...info }, list, { historicalLow: lows.has(appid), shared: sharedWith(appid), now });
    const result = await inbox.publish(message);
    if (!result) return false;
    state.games[appid] = { key: message.source_key, shopId: list[0].shopId, priceInt: list[0].priceInt, publishedAt: now.toISOString() };
    state.needsSave = true;
    if (result.created) summary.published += 1;
    return true;
  };

  let budget = rules.maxNew;
  for (const [appid, entry] of Object.entries(state.games)) {
    const list = inWishlist.has(appid) ? offers.get(appid) : undefined;
    const same = list?.find((offer) => offer.shopId === entry.shopId);
    const muchCheaperElsewhere = list && list[0].priceInt <= entry.priceInt * REPUBLISH_DROP;
    if (same && same.priceInt === entry.priceInt && !muchCheaperElsewhere) continue;

    await inbox.expire(entry.key);
    summary.expired += 1;
    delete state.games[appid];
    state.needsSave = true;
    if (list && budget > 0 && await publish(appid, list)) budget -= 1;
  }

  for (const appid of appids) {
    if (budget <= 0) break;
    const list = offers.get(appid);
    if (!list || state.games[appid]) continue;
    if (await publish(appid, list)) budget -= 1;
  }

  // O nome dos jogos em comum aparece no app, então vale buscar mesmo sem promoção (poucos por execução).
  if (saveList) {
    let lookups = MAX_SHARED_NAMES;
    for (const appid of appids) {
      if (lookups <= 0) break;
      if (sharedWith(appid) <= 0 || state.names[appid]?.title) continue;
      lookups -= 1;
      try {
        await gameInfo(appid, state, getJson);
      } catch (error) {
        log.warn(`[lista de desejos] sem o nome de um jogo em comum: ${error.message}`);
      }
    }
    await saveList(appids.map((appid) => ({ appid: Number(appid), ...(state.names[appid]?.title && { title: state.names[appid].title }) })));
  }

  for (const appid of Object.keys(state.names)) {
    if (!inWishlist.has(appid)) {
      delete state.names[appid];
      state.needsSave = true;
    }
  }

  return summary;
}

async function request(url, init) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`${new URL(url).hostname} respondeu ${response.status}`);
  return response;
}

export const fetchText = async (url) => (await request(url, { headers: { 'user-agent': USER_AGENT } })).text();

export const postJson = async (url, body, headers = {}) => (await request(url, {
  method: 'POST',
  headers: { 'user-agent': USER_AGENT, accept: 'application/json', 'content-type': 'application/json', ...headers },
  body: JSON.stringify(body)
})).json();
