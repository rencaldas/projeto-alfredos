import test from 'node:test';
import assert from 'node:assert/strict';

import { validateRequest } from '../supabase/functions/_shared/contract.mjs';
import { pushData } from '../supabase/functions/_shared/push.mjs';
import { memoryStore } from '../scripts/state-store.mjs';
import {
  buildWishlistMessage,
  loadWishlistState,
  offersFromItad,
  parseWishlist,
  resolveSteamId,
  saveWishlistState,
  syncWishlist
} from '../scripts/wishlist.mjs';

const STEAM_ID = '76561198000000001';
const HOLLOW = '367520';
const CELESTE = '504230';
const HADES = '1145360';
const ITAD = { [HOLLOW]: 'itad-hollow', [CELESTE]: 'itad-celeste', [HADES]: 'itad-hades' };

const brl = (amount) => ({ amount, amountInt: Math.round(amount * 100), currency: 'BRL' });
const deal = (shopId, shop, amount, regular, cut, url = `https://itad.link/${shopId}`) => ({
  shop: { id: shopId, name: shop }, price: brl(amount), regular: brl(regular), cut, url, expiry: null
});

function fakeInbox() {
  const published = [];
  const expired = [];
  return {
    enabled: true,
    published,
    expired,
    publish: async (message) => {
      assert.equal(validateRequest({ op: 'publish', message }).ok, true, JSON.stringify(validateRequest({ op: 'publish', message }).errors));
      published.push(message);
      return { created: true };
    },
    expire: async (key) => { expired.push(key); return true; }
  };
}

function fakeApis({ wishlist = [HOLLOW, CELESTE, HADES], prices }) {
  const calls = { get: [], post: [] };
  return {
    calls,
    getText: async (url) => {
      calls.get.push(url);
      return `<profile><steamID64>${STEAM_ID}</steamID64></profile>`;
    },
    getJson: async (url) => {
      calls.get.push(url);
      if (url.includes('GetWishlist')) return { response: { items: wishlist.map((appid, priority) => ({ appid: Number(appid), priority })) } };
      if (url.includes('filters=price_overview')) {
        return Object.fromEntries(wishlist.map((appid) => [appid, { success: true, data: { price_overview: prices.steam?.[appid] } }]));
      }
      const appid = /appids=(\d+)/.exec(url)[1];
      return { [appid]: { success: true, data: { name: `Jogo ${appid}`, header_image: `https://cdn.exemplo/${appid}.jpg` } } };
    },
    postJson: async (url, body, headers) => {
      calls.post.push({ url, body, headers });
      if (url.includes('/lookup/id/shop/61/')) return Object.fromEntries(body.map((id) => [id, ITAD[id.slice(4)] ?? null]));
      return body.map((id) => ({ id, historyLow: { all: brl(prices.lows?.[id] ?? 1) }, deals: prices.itad?.[id] ?? [] }));
    }
  };
}

test('perfil da Steam: aceita SteamID64, link de perfil e link com apelido', async () => {
  const getText = async (url) => {
    assert.equal(url, 'https://steamcommunity.com/id/meu-apelido/?xml=1');
    return `<steamID64>${STEAM_ID}</steamID64>`;
  };
  assert.equal(await resolveSteamId(STEAM_ID, getText), STEAM_ID);
  assert.equal(await resolveSteamId(`https://steamcommunity.com/profiles/${STEAM_ID}/`, getText), STEAM_ID);
  assert.equal(await resolveSteamId('https://steamcommunity.com/id/meu-apelido/', getText), STEAM_ID);
  assert.equal(await resolveSteamId('meu-apelido', getText), STEAM_ID);
  await assert.rejects(resolveSteamId('https://exemplo.com/x y', getText), /STEAM_PERFIL inválido/);
});

test('lista de desejos: lê os appids na ordem de prioridade e ignora lista privada', () => {
  assert.deepEqual(parseWishlist({ response: { items: [{ appid: 2, priority: 2 }, { appid: 1, priority: 1 }] } }), ['1', '2']);
  assert.deepEqual(parseWishlist({ response: {} }), []);
});

test('ofertas do ITAD: só reais, menor preço primeiro e uma por loja', () => {
  const offers = offersFromItad({
    deals: [
      deal(61, 'Steam', 23.99, 47.99, 50),
      deal(50, 'Nuuvem', 19.99, 47.99, 58),
      deal(50, 'Nuuvem', 21.99, 47.99, 54),
      { ...deal(35, 'GOG', 5, 10, 50), price: { amount: 5, amountInt: 500, currency: 'USD' } },
      deal(16, 'Epic Game Store', 47.99, 47.99, 0)
    ]
  });
  assert.deepEqual(offers.map((offer) => offer.store), ['Nuuvem', 'Steam']);
  assert.equal(offers[0].price, 'R$ 19,99');
  assert.equal(offers[0].discount, 58);
});

test('ofertas do ITAD: ignora promoção mais cara que o preço normal de outra loja', () => {
  const persona = { deals: [
    deal(61, 'Steam', 249.9, 249.9, 0), deal(50, 'Nuuvem', 249.9, 249.9, 0),
    deal(6, 'Fanatical', 309.54, 343.93, 10), deal(4, 'WinGameStore', 315.91, 343.39, 8)
  ] };
  assert.deepEqual(offersFromItad(persona), []);
  const mixed = { deals: [deal(61, 'Steam', 249.9, 249.9, 0), deal(50, 'Nuuvem', 199.92, 249.9, 20), deal(6, 'Fanatical', 260, 343.93, 24)] };
  assert.deepEqual(offersFromItad(mixed).map((offer) => offer.store), ['Nuuvem']);
});

test('mensagem da lista de desejos: melhor loja em destaque, outras lojas na lista e push de promoção', () => {
  const offers = offersFromItad({ deals: [deal(61, 'Steam', 23.99, 47.99, 50), deal(50, 'Nuuvem', 19.99, 47.99, 58)] });
  const message = buildWishlistMessage({ appid: HOLLOW, title: 'Hollow Knight', thumbnail: '' }, offers, { historicalLow: true, now: new Date('2026-12-12T10:30:00Z') });
  assert.equal(validateRequest({ op: 'publish', message }).ok, true);
  assert.equal(message.payload.offer, 'wishlist');
  assert.equal(message.payload.store, 'Nuuvem');
  assert.equal(message.payload.offers.length, 2);
  assert.match(message.summary, /Menor preço já visto\. Da sua lista de desejos: R\$ 19,99 \(-58%\) na Nuuvem\. Também em promoção: Steam \(R\$ 23,99\)\./);
  assert.match(message.source_key, /^wish:367520-50-1999-2026121210$/);

  const push = pushData(message, 'id-1');
  assert.equal(push.offer, 'discount');
  assert.match(push.body, /^Da sua lista de desejos: R\$ 19,99 \(-58%\) na Nuuvem/);
});

test('mensagem da lista de desejos: resume quando há muitas lojas', () => {
  const offers = offersFromItad({ deals: [
    deal(50, 'Nuuvem', 154.9, 259, 40), deal(61, 'Steam', 170.94, 259, 34), deal(6, 'Fanatical', 198.14, 348, 43),
    deal(4, 'WinGameStore', 206.18, 343, 40), deal(36, 'GreenManGaming', 212.38, 259, 18)
  ] });
  const message = buildWishlistMessage({ appid: '3357650', title: 'PRAGMATA' }, offers);
  assert.match(message.summary, /Também em promoção: Steam \(R\$ 170,94\), Fanatical \(R\$ 198,14\), WinGameStore \(R\$ 206,18\) e mais 1 loja\.$/);
  assert.equal(message.payload.offers.length, 5);
});

test('sincronização com ITAD: avisa promoções de qualquer loja e guarda o estado', async () => {
  const store = memoryStore();
  const state = await loadWishlistState(store, 'lista-de-desejos');
  const inbox = fakeInbox();
  const apis = fakeApis({
    prices: {
      itad: {
        'itad-hollow': [deal(61, 'Steam', 23.99, 47.99, 50), deal(50, 'Nuuvem', 19.99, 47.99, 58)],
        'itad-hades': [deal(35, 'GOG', 36.99, 73.99, 50)]
      }
    }
  });

  const summary = await syncWishlist({ inbox, state, profile: STEAM_ID, itadKey: 'chave-teste', ...apis, now: new Date('2026-12-12T10:00:00Z') });
  await saveWishlistState(state);

  assert.equal(summary.wishlist, 3);
  assert.equal(summary.onSale, 2);
  assert.equal(summary.published, 2);
  assert.deepEqual([...summary.appids].sort(), [CELESTE, HADES, HOLLOW].sort());
  assert.deepEqual(inbox.published.map((message) => [message.title, message.payload.store]), [['Jogo 367520', 'Nuuvem'], ['Jogo 1145360', 'GOG']]);
  const pricesCall = apis.calls.post.find((call) => call.url.includes('/games/prices/v3'));
  assert.equal(pricesCall.headers['ITAD-API-Key'], 'chave-teste');
  assert.ok(!pricesCall.url.includes('chave-teste'));
  assert.equal(store.data.get('lista-de-desejos').games[HOLLOW].shopId, 50);
});

test('sincronização: mantém o aviso enquanto o preço não muda e troca quando muda ou acaba', async () => {
  const store = memoryStore();
  const prices = { itad: { 'itad-hollow': [deal(50, 'Nuuvem', 19.99, 47.99, 58)], 'itad-hades': [deal(35, 'GOG', 36.99, 73.99, 50)] } };
  const run = async (now) => {
    const state = await loadWishlistState(store, 'lista-de-desejos');
    const inbox = fakeInbox();
    await syncWishlist({ inbox, state, profile: STEAM_ID, itadKey: 'k', ...fakeApis({ prices }), now: new Date(now) });
    await saveWishlistState(state);
    return inbox;
  };

  const first = await run('2026-12-12T10:00:00Z');
  assert.equal(first.published.length, 2);

  const same = await run('2026-12-12T11:00:00Z');
  assert.equal(same.published.length, 0);
  assert.equal(same.expired.length, 0);

  prices.itad['itad-hollow'] = [deal(50, 'Nuuvem', 14.99, 47.99, 69)];
  delete prices.itad['itad-hades'];
  const changed = await run('2026-12-12T12:00:00Z');
  assert.equal(changed.expired.length, 2);
  assert.deepEqual(changed.published.map((message) => message.payload.price), ['R$ 14,99']);
  assert.equal(Object.keys(store.data.get('lista-de-desejos').games).join(), HOLLOW);
});

test('sincronização sem chave do ITAD: usa só o preço da Steam', async () => {
  const state = await loadWishlistState(memoryStore(), 'lista-de-desejos');
  const inbox = fakeInbox();
  const apis = fakeApis({
    prices: {
      steam: {
        [CELESTE]: { currency: 'BRL', initial: 3699, final: 924, discount_percent: 75, initial_formatted: 'R$ 36,99', final_formatted: 'R$ 9,24' },
        [HADES]: { currency: 'BRL', initial: 7399, final: 7399, discount_percent: 0, initial_formatted: 'R$ 73,99', final_formatted: 'R$ 73,99' }
      }
    }
  });

  const summary = await syncWishlist({ inbox, state, profile: STEAM_ID, ...apis });
  assert.equal(summary.onSale, 1);
  assert.equal(apis.calls.post.length, 0);
  assert.equal(inbox.published[0].payload.store, 'Steam');
  assert.equal(inbox.published[0].payload.url, `https://store.steampowered.com/app/${CELESTE}/`);
});

test('sincronização: lista privada não publica nada nem apaga avisos', async () => {
  const store = memoryStore({ 'lista-de-desejos': { games: { [HOLLOW]: { key: 'wish:x', shopId: 50, priceInt: 1999, publishedAt: '2026-12-01T00:00:00Z' } }, names: {} } });
  const state = await loadWishlistState(store, 'lista-de-desejos');
  const inbox = fakeInbox();
  const warnings = [];
  const summary = await syncWishlist({ inbox, state, profile: STEAM_ID, itadKey: 'k', ...fakeApis({ wishlist: [], prices: {} }), log: { warn: (text) => warnings.push(text) } });
  assert.equal(summary.wishlist, 0);
  assert.equal(inbox.expired.length, 0);
  assert.match(warnings[0], /pública/);
});
