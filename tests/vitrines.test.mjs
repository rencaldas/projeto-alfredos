import test from 'node:test';
import assert from 'node:assert/strict';

import { validateRequest } from '../supabase/functions/_shared/contract.mjs';
import { handleIngest } from '../supabase/functions/_shared/ingest-core.mjs';
import { signBody } from '../supabase/functions/_shared/signature.mjs';
import { memoryStore } from '../scripts/state-store.mjs';
import { COOP_RULES, DLC_RULES, parseCoopItems, parseDlcItems, parseSearch, stylesFrom, syncCoop, syncDlc } from '../scripts/vitrines.mjs';

const COVER = 'a07a9a6c0c9c1225f5b260b4f29fe40e6f099f6b/header.jpg';
const quiet = { warn: () => {} };
const rules = { ...COOP_RULES, minGames: 1 };

const item = (appid, over = {}) => ({
  appid, name: `Jogo ${appid}`, tagids: [1662, 122],
  categories: { supported_player_categoryids: [2, 38, 39], feature_categoryids: [44] },
  reviews: { summary_filtered: { review_count: 5000 + appid, percent_positive: 90 } },
  assets: { header: `${COVER}?t=1` },
  best_purchase_option: { final_price_in_cents: '1499', original_price_in_cents: '2999', discount_pct: 50, active_discounts: [{ discount_end_date: 1799085600 }] },
  ...over
});
const page = (...items) => ({ response: { store_items: items } });
const search = (...appids) => ({ results_html: appids.map((id) => `<a data-ds-appid="${id}" href="#"></a>`).join('') });

const apis = ({ items, itad = {}, lows = {}, searchFails = false }) => ({
  getJson: async (url) => {
    if (!url.includes('/search/results/')) return page(...items);
    if (searchFails) throw new Error('store.steampowered.com respondeu 503');
    return search(...items.map((entry) => entry.appid));
  },
  postJson: async (url, body) => {
    if (url.includes('/lookup/')) return Object.fromEntries(body.map((id) => [id, `itad-${id.slice(4)}`]));
    return body.map((id) => ({ id, historyLow: { all: { amountInt: lows[id] ?? 1, currency: 'BRL' } }, deals: itad[id] ?? [] }));
  }
});
const deal = (id, name, amountInt, cut) => ({
  shop: { id, name }, cut, url: `https://itad.link/${id}`, expiry: null,
  price: { amount: amountInt / 100, amountInt, currency: 'BRL' }, regular: { amount: 29.99, amountInt: 2999, currency: 'BRL' }
});

test('busca da Steam: tira os appids do HTML e ignora pacote e resposta estranha', () => {
  assert.deepEqual(parseSearch({ results_html: '<a data-ds-appid="620"></a><a data-ds-appid="1,2"></a><a data-ds-appid="730"></a>' }), [620, 730]);
  assert.deepEqual(parseSearch(null), []);
});

test('estilos: só pelas marcas mais votadas', () => {
  assert.deepEqual(stylesFrom([1662, 122]), ['survival', 'rpg']);
  assert.deepEqual(stylesFrom([...Array.from({ length: 10 }, (_, index) => 90000 + index), 1667]), []);
  assert.deepEqual(stylesFrom(undefined), []);
});

test('jogos cooperativos: modo de jogar, arte e preço; fica de fora o mal avaliado, o pouco conhecido, o adulto e o que não é co-op', () => {
  const [game, ...rest] = parseCoopItems(page(
    item(1),
    item(2, { reviews: { summary_filtered: { review_count: 5000, percent_positive: 60 } } }),
    item(3, { reviews: { summary_filtered: { review_count: 10, percent_positive: 99 } } }),
    item(4, { content_descriptorids: [3] }),
    item(5, { categories: { supported_player_categoryids: [2] } }),
    item(6, { reviews: undefined })
  ));
  assert.deepEqual(rest, []);
  assert.deepEqual(game.modes, ['online', 'local', 'remote']);
  assert.equal(game.cover, COVER);
  assert.equal(game.steam.price, 'R$ 14,99');
  assert.equal(game.steam.expiry, new Date(1799085600 * 1000).toISOString());

  const [online] = parseCoopItems(page(item(7, { categories: { supported_player_categoryids: [38], feature_categoryids: [44] }, best_purchase_option: undefined })));
  assert.deepEqual(online.modes, ['online'], 'Remote Play só vale para jogo de mesma tela');
  assert.equal(online.steam, null);
});

test('vitrine: menor preço entre as lojas, e a Steam para o jogo que o ITAD não tem', async () => {
  const store = memoryStore();
  const items = [item(1), item(2), item(3, { best_purchase_option: undefined }), item(4, { best_purchase_option: undefined })];
  const result = await syncCoop({
    store, itadKey: 'k', rules, log: quiet,
    ...apis({ items, itad: { 'itad-1': [deal(61, 'Steam', 1499, 50), deal(50, 'Nuuvem', 999, 66)], 'itad-3': [deal(35, 'GOG', 1999, 33)] }, lows: { 'itad-1': 999 } })
  });
  assert.deepEqual(result, { found: 4, saved: 3 }, 'o 4 não está em promoção em loja nenhuma');
  const saved = store.catalogs.get('coop');
  assert.deepEqual(saved.map((game) => game.appid), [3, 2, 1], 'mais avaliados primeiro');
  const one = saved.find((game) => game.appid === 1);
  assert.deepEqual(one.offers.map((offer) => [offer.store, offer.price]), [['Nuuvem', 'R$ 9,99'], ['Steam', 'R$ 14,99']]);
  assert.equal(one.price_cents, 999);
  assert.equal(one.historical_low, true);
  assert.equal(saved.find((game) => game.appid === 2).offers[0].store, 'Steam');
  const request = validateRequest({ op: 'catalog_put', name: 'coop', games: saved });
  assert.equal(request.ok, true, JSON.stringify(request.errors));
});

test('vitrine: sem o ITAD vale a Steam; com a busca fora do ar, a vitrine guardada fica', async () => {
  const store = memoryStore();
  const failing = { ...apis({ items: [item(1)] }), postJson: async () => { throw new Error('api.isthereanydeal.com respondeu 500'); } };
  assert.equal((await syncCoop({ store, itadKey: 'k', rules, log: quiet, ...failing })).saved, 1);

  const before = store.catalogs.get('coop');
  const warnings = [];
  const down = await syncCoop({ store, rules, log: { warn: (text) => warnings.push(text) }, ...apis({ items: [item(1)], searchFails: true }) });
  assert.deepEqual(down, { found: 0, saved: 0 });
  assert.deepEqual(store.catalogs.get('coop'), before);
  assert.match(warnings.at(-1), /mantendo a vitrine anterior/);
});

const GAME = { appid: 1, title: 'Jogo', modes: ['online'], styles: [], rating: 90, reviews: 2000, price_cents: 999, offers: [{ store: 'Steam', price: 'R$ 9,99', discount: 50, url: 'https://store.steampowered.com/app/1/' }] };

const dlc = (appid, parent, over = {}) => item(appid, {
  name: `DLC ${appid}`, type: 4, related_items: { parent_appid: parent }, categories: {},
  reviews: { summary_filtered: { review_count: 100 + appid, percent_positive: 75 } }, ...over
});

test('DLCs: só DLC de verdade, com o jogo dela e avaliação boa', () => {
  const found = parseDlcItems(page(
    dlc(1, 900),
    dlc(2, 900, { type: 0 }),
    dlc(3, undefined),
    dlc(4, 900, { name: 'Jogo Soundtrack' }),
    dlc(5, 900, { reviews: { summary_filtered: { review_count: 49, percent_positive: 99 } } }),
    dlc(6, 900, { content_descriptorids: [4] })
  ));
  assert.deepEqual(found.map((entry) => [entry.appid, entry.parent.appid]), [[1, 900]]);
});

test('vitrine de DLCs: põe o nome do jogo, limita as de cada jogo e não encosta na de co-op', async () => {
  const store = memoryStore();
  const items = [dlc(1, 900), dlc(2, 900), dlc(3, 900), dlc(4, 901), dlc(5, 902)];
  const names = [{ appid: 900, name: 'Jogo A' }, { appid: 901, name: 'Jogo B' }];
  const searches = [];
  const { postJson } = apis({ items });
  const result = await syncDlc({
    store, rules: { ...DLC_RULES, minGames: 1, maxPerGame: 2 }, log: quiet, postJson,
    getJson: async (url) => {
      if (url.includes('/search/results/')) { searches.push(url); return search(1, 2, 3, 4, 5); }
      return decodeURIComponent(url).includes('"appid":900') ? page(...names) : page(...items);
    }
  });
  assert.equal(result.saved, 3);
  const saved = store.catalogs.get('dlc');
  assert.deepEqual(saved.map((entry) => [entry.appid, entry.parent.title]), [[4, 'Jogo B'], [3, 'Jogo A'], [2, 'Jogo A']], 'a 5 fica fora: a Steam não disse o nome do jogo');
  assert.equal(store.catalogs.has('coop'), false);
  assert.ok(searches.every((url) => url.includes('category1=21')) && searches.some((url) => url.includes('start=100')));
  const request = validateRequest({ op: 'catalog_put', name: 'dlc', games: saved });
  assert.equal(request.ok, true, JSON.stringify(request.errors));
});

test('contrato: catalog_put recusa vitrine, modo, link e jogo sem oferta', () => {
  const put = (game, name = 'coop') => validateRequest({ op: 'catalog_put', name, games: [game] }).ok;
  assert.equal(put(GAME), true);
  assert.equal(put(GAME, 'outra'), false);
  assert.equal(put({ ...GAME, parent: { appid: 2, title: 'Jogo' } }, 'dlc'), true);
  assert.equal(put(GAME, 'dlc'), false, 'DLC sem jogo');
  assert.equal(put({ ...GAME, parent: { appid: 2, title: 'Jogo' } }), false, 'jogo com jogo-base');
  assert.equal(put({ ...GAME, modes: ['lan'] }), false);
  assert.equal(put({ ...GAME, offers: [] }), false);
  assert.equal(put({ ...GAME, offers: [{ ...GAME.offers[0], url: 'javascript:alert(1)' }] }), false);
  assert.equal(put({ ...GAME, cover: 'https://evil.example/x.jpg' }), false);
  assert.equal(validateRequest({ op: 'catalog_put', name: 'coop', games: [GAME], account: '00000000-0000-4000-8000-00000000000b' }).ok, false, 'a vitrine não é de uma conta');
});

test('ingest: grava a vitrine só com assinatura', async () => {
  const saved = [];
  const deps = { secret: 'segredo-de-teste-com-mais-de-32-caracteres', ownerId: 'dono', db: { putCatalog: async (name, games) => saved.push([name, games.length]) } };
  const bodyText = JSON.stringify({ op: 'catalog_put', name: 'coop', games: [GAME] });
  const ok = await handleIngest({ method: 'POST', headers: await signBody(deps.secret, bodyText), bodyText }, deps);
  assert.deepEqual([ok.status, ok.body], [200, { ok: true, count: 1 }]);
  assert.equal((await handleIngest({ method: 'POST', headers: {}, bodyText }, deps)).status, 401);
  assert.deepEqual(saved, [['coop', 1]]);
});
