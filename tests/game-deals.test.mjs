import { test } from 'node:test';
import assert from 'node:assert/strict';

import { validateMessage } from '../supabase/functions/_shared/contract.mjs';
import { pushData } from '../supabase/functions/_shared/push.mjs';
import {
  buildDealMessage,
  byInterest,
  CHEAPSHARK_URLS,
  dealSourceKey,
  historicalLows,
  parseSteamPrices,
  pickCandidates,
  rulesFromEnv,
  syncDeals
} from '../scripts/game-deals.mjs';
import { cleanGameTitle, storeFrom } from '../scripts/gamer-inbox.mjs';

const deal = (appid, extra = {}) => ({
  title: `Jogo ${appid}`, dealID: `deal${appid}abc%3D`, steamAppID: String(appid),
  steamRatingPercent: '95', steamRatingCount: '50000', metacriticScore: '88', savings: '75.0',
  gameID: String(1000 + appid), salePrice: '4.99', ...extra
});
const isDeals = (url) => CHEAPSHARK_URLS.includes(url);
const isGames = (url) => url.startsWith('https://www.cheapshark.com/api/1.0/games?ids=');
const steam = (appid, final = 2199, initial = 21990, discount = 90) => ({
  [appid]: { success: true, data: { price_overview: { currency: 'BRL', initial, final, discount_percent: discount, initial_formatted: `R$ ${initial / 100}`, final_formatted: `R$ ${final / 100}` } } }
});

function fakeInbox() {
  const published = [];
  const expired = [];
  return {
    enabled: true, published, expired,
    async publish(message) { published.push(message); return { id: 'x', created: true }; },
    async expire(key) { expired.push(key); return true; }
  };
}
const memoryState = (deals = {}) => ({ filePath: 'x', deals, needsSave: false });

test('promoções: só jogos famosos, bem avaliados e com desconto grande, mais populares primeiro', () => {
  const picked = pickCandidates([
    deal(1, { steamRatingCount: '20000' }),
    deal(2, { steamRatingCount: '90000' }),
    deal(3, { steamRatingPercent: '70' }),
    deal(4, { steamRatingCount: '900' }),
    deal(5, { savings: '20' }),
    deal(6, { steamAppID: null }),
    deal(2, { steamRatingCount: '90000' })
  ]);
  assert.deepEqual(picked.map((item) => item.appid), ['2', '1']);
});

test('promoções: regras ajustáveis pelo ambiente, com limites', () => {
  assert.deepEqual(rulesFromEnv({ DEALS_MIN_DISCOUNT: '70', DEALS_MAX_ITEMS: '3', DEALS_MIN_RATING: '500' }), { minDiscount: 70, minRating: 85, minReviews: 10000, maxItems: 3 });
});

test('promoções: mensagem válida no contrato e aviso com preço em reais', () => {
  const [candidate] = pickCandidates([deal(367520)]);
  const price = parseSteamPrices(steam(367520)).get('367520');
  const message = buildDealMessage(candidate, price);
  const checked = validateMessage(message);
  assert.ok(checked.ok, JSON.stringify(checked.errors));
  assert.equal(message.payload.offer, 'discount');
  assert.equal(message.payload.discount, 90);
  assert.match(message.payload.url, /^https:\/\/www\.cheapshark\.com\/redirect\?dealID=/);
  const push = pushData(checked.value, 'id-1');
  assert.equal(push.body, 'R$ 21.99 (-90%) na Steam · 95% positivas');
  assert.equal(push.offer, 'discount');
});

test('promoções: publica as novas, respeita o limite e encerra as que acabaram', async () => {
  const inbox = fakeInbox();
  const oldKey = dealSourceKey('9', 1000);
  const state = memoryState({ [oldKey]: { appid: '9', final: 1000, publishedAt: '2026-12-01T00:00:00Z', expiredAt: null } });
  const getJson = async (url) => {
    if (isDeals(url)) return [deal(1), deal(2), deal(3)];
    if (isGames(url)) return {};
    assert.match(url, /appdetails\?appids=1,2,3,9&cc=br&filters=price_overview$/);
    return { ...steam(1), ...steam(2, 5000, 6000, 17), ...steam(3), ...steam(9, 4000, 4000, 0) };
  };
  const summary = await syncDeals({ inbox, state, rules: { minDiscount: 50, minRating: 85, minReviews: 10000, maxItems: 1 }, getJson, now: new Date('2026-12-12T12:00:00Z') });

  assert.deepEqual(inbox.expired, [oldKey]);
  assert.equal(inbox.published.length, 1);
  assert.equal(inbox.published[0].source_key, dealSourceKey('1', 2199));
  assert.deepEqual(summary, { evaluated: 3, published: 1, expired: 1, skipped: 0 });
  assert.ok(state.needsSave);

  // Na execução seguinte, a mesma promoção não é publicada de novo.
  const again = fakeInbox();
  await syncDeals({ inbox: again, state, rules: { minDiscount: 50, minRating: 85, minReviews: 10000, maxItems: 1 }, getJson: async (url) => (isDeals(url) ? [deal(1)] : isGames(url) ? {} : steam(1)) });
  assert.equal(again.published.length, 0);
  assert.equal(again.expired.length, 0);
});

test('promoções: menor preço já visto ganha o selo, passa na frente e aparece no aviso', async () => {
  const candidates = pickCandidates([deal(1, { steamRatingCount: '90000' }), deal(2, { salePrice: '2.99' })]);
  const lows = historicalLows({ 1001: { cheapestPriceEver: { price: '3.99' } }, 1002: { cheapestPriceEver: { price: '2.99' } } }, candidates);
  assert.deepEqual([...lows], ['1002']);
  candidates.forEach((candidate) => { candidate.historicalLow = lows.has(candidate.gameId); });
  assert.deepEqual(candidates.toSorted(byInterest).map((item) => item.appid), ['2', '1']);

  const inbox = fakeInbox();
  const getJson = async (url) => {
    if (isDeals(url)) return [deal(1, { steamRatingCount: '90000' }), deal(2, { salePrice: '2.99' })];
    if (isGames(url)) return { 1001: { cheapestPriceEver: { price: '3.99' } }, 1002: { cheapestPriceEver: { price: '2.99' } } };
    return { ...steam(1), ...steam(2) };
  };
  await syncDeals({ inbox, state: memoryState(), rules: { minDiscount: 50, minRating: 85, minReviews: 10000, maxItems: 1 }, getJson });
  const [message] = inbox.published;
  assert.equal(message.payload.historical_low, true);
  assert.match(message.summary, /^Menor preço já visto\./);
  const checked = validateMessage(message);
  assert.ok(checked.ok, JSON.stringify(checked.errors));
  assert.equal(pushData(checked.value, 'id').body, 'R$ 21.99 (-90%) na Steam · menor preço já visto');
});

test('promoções: uma ordenação do CheapShark fora do ar não impede as outras', async () => {
  const inbox = fakeInbox();
  let first = true;
  const getJson = async (url) => {
    if (isDeals(url)) {
      if (first) { first = false; throw new Error('fora do ar'); }
      return [deal(1)];
    }
    if (isGames(url)) throw new Error('fora do ar');
    return steam(1);
  };
  const summary = await syncDeals({ inbox, state: memoryState(), getJson });
  assert.equal(summary.published, 1);
  assert.equal(inbox.published[0].payload.historical_low, undefined);
});

test('promoções: sem app ligado, não busca nada', async () => {
  const summary = await syncDeals({ inbox: { enabled: false }, state: memoryState(), getJson: async () => { throw new Error('não devia buscar'); } });
  assert.equal(summary.published, 0);
});

test('grátis: lojas e títulos de chaves da Steam e da GOG', () => {
  assert.equal(cleanGameTitle('Dwarven Realms (Steam) Key Giveaway'), 'Dwarven Realms');
  assert.equal(cleanGameTitle('Jogo X (GOG) Giveaway'), 'Jogo X');
  assert.equal(storeFrom('PC, Steam'), 'Steam');
  assert.equal(storeFrom('PC, GOG'), 'GOG');
});
