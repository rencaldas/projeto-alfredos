import { describe, expect, it } from 'vitest';
// @ts-expect-error o contrato é um módulo JS do servidor, sem tipos
import { COOP_STYLES } from '../../../../supabase/functions/_shared/contract.mjs';
import { NO_FILTER, STYLE_LABEL, browseCoop, coopMsg, coopShelves, isFiltering, openDeals, pricesSeen, type CoopGame } from './coop';
import { canVote, isHistoricalLow, isSale, isWishlist, storeOffers } from './model';

const game = (appid: number, over: Partial<CoopGame> = {}): CoopGame => ({
  appid, title: `Jogo ${appid}`, modes: ['online'], styles: [], rating: 90, reviews: 1000 * appid, price_cents: 3000,
  offers: [{ store: 'Steam', price: 'R$ 30,00', discount: 50, url: 'https://store.steampowered.com/' }], ...over
});
const ids = (list: CoopGame[]) => list.map((item) => item.appid);

describe('vitrines de jogos com amigos', () => {
  it('tem nome para todos os estilos do robô', () => {
    expect(Object.keys(STYLE_LABEL).sort()).toEqual([...COOP_STYLES].sort());
  });

  it('filtra por nome, modo, estilo, preço e o que você já tem', () => {
    const games = [game(1, { title: 'Portal™ 2', modes: ['online', 'local'], price_cents: 679 }), game(2, { styles: ['horror'] }), game(3, { modes: ['local'] })];
    const find = (over: object) => ids(browseCoop(games, { ...NO_FILTER, ...over }, (item) => item.appid === 3));
    expect(find({})).toEqual([3, 2, 1]);
    expect(find({ query: 'portal 2' })).toEqual([1]);
    expect(find({ mode: 'local' })).toEqual([3, 1]);
    expect(find({ style: 'horror' })).toEqual([2]);
    expect(find({ maxCents: 1000 })).toEqual([1]);
    expect(find({ hideOwned: true })).toEqual([2, 1]);
    expect(find({ sort: 'cheap' })).toEqual([1, 3, 2]);
  });

  it('esconde promoção vencida', () => {
    const now = new Date('2026-12-26T12:00:00Z');
    expect(ids(openDeals([game(1, { ends_at: '2026-12-26T11:00:00Z' }), game(2, { ends_at: '2026-12-27T00:00:00Z' }), game(3)], now))).toEqual([2, 3]);
  });

  it('monta as vitrines na ordem recebida, sem vitrine vazia nem estilo com poucos jogos', () => {
    const horror = [4, 9, 5, 6].map((id) => game(id, { styles: ['horror'] }));
    const shelves = coopShelves([...horror, game(7, { styles: ['rpg'], modes: ['local'], price_cents: 500 })]);
    expect(shelves.map((shelf) => shelf.key)).toEqual(['online', 'local', 'cheap', 'horror']);
    expect(ids(shelves[0].games)).toEqual([4, 9, 5, 6]);
    expect(coopShelves([])).toEqual([]);
  });

  it('ordem e esconder não contam como busca', () => {
    expect(isFiltering({ ...NO_FILTER, sort: 'cheap', hideOwned: true, query: '  ' })).toBe(false);
    expect(isFiltering({ ...NO_FILTER, style: 'rpg' })).toBe(true);
  });

  it('vira um card igual ao das outras vitrines, sem voto', () => {
    const m = coopMsg(game(620, { modes: ['online', 'local'], historical_low: true }), '2026-12-26T15:05:00Z');
    expect(m.bot).toBe('game');
    expect(m.p.modes).toBe('Online · Mesmo sofá');
    expect(m.p.thumbnail).toContain('/620/header.jpg');
    expect([isSale(m), isHistoricalLow(m), canVote(m), isWishlist(m), storeOffers(m).length]).toEqual([true, true, false, false, 1]);
  });

  it('diz quando os preços foram vistos', () => {
    expect(pricesSeen('2026-12-26T15:05:00Z', new Date('2026-12-26T18:00:00Z'))).toBe('preços vistos hoje, às 12:05');
    expect(pricesSeen(null)).toBe('');
  });
});
