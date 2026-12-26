import { describe, expect, it } from 'vitest';
import { NO_DLC_FILTER, browseDlcs, dlcMsg, dlcShelf, type Dlc } from './dlc';
import { ownsGame } from './games';
import { canVote, isSale, isWishlist } from './model';

const dlc = (appid: number, parent: number, over: Partial<Dlc> = {}): Dlc => ({
  appid, title: `DLC ${appid}`, parent: { appid: parent, title: `Jogo ${parent}` }, rating: 90, reviews: 1000 - appid, price_cents: 1000 * appid,
  offers: [{ store: 'Steam', price: 'R$ 30,00', discount: 50, url: 'https://store.steampowered.com/' }], ...over
});
const ids = (list: Dlc[]) => list.map((item) => item.appid);
const mine = (item: Dlc) => item.parent.appid === 20;

describe('vitrine de DLCs', () => {
  it('mostra primeiro as dos jogos da biblioteca e no máximo duas de cada jogo', () => {
    expect(ids(dlcShelf([dlc(1, 10), dlc(2, 10), dlc(3, 10), dlc(4, 20), dlc(5, 30)], mine))).toEqual([4, 1, 2, 5]);
  });

  it('busca pelo nome da DLC ou do jogo, e filtra por preço e biblioteca', () => {
    const list = [dlc(1, 10), dlc(2, 20), dlc(3, 20)];
    const find = (over: object) => ids(browseDlcs(list, { ...NO_DLC_FILTER, ...over }, mine));
    expect(find({ query: 'jogo 20' })).toEqual([2, 3]);
    expect(find({ query: 'dlc 1' })).toEqual([1]);
    expect(find({ mine: true, sort: 'rating' })).toEqual([2, 3]);
    expect(find({ maxCents: 2000 })).toEqual([1, 2]);
  });

  it('reconhece o jogo da biblioteca pelo appid ou pelo nome', () => {
    const owns = ownsGame([{ appid: 5, title: 'Outro' }, { appid: null, title: 'Portal™ 2' }] as Parameters<typeof ownsGame>[0]);
    expect([owns({ appid: 5, title: 'x' }), owns({ appid: 620, title: 'Portal 2' }), owns({ appid: 7, title: 'y' })]).toEqual([true, true, false]);
  });

  it('vira o card padrão, com o nome do jogo e sem voto', () => {
    const m = dlcMsg(dlc(1, 10), '2026-12-26T15:05:00Z');
    expect(m.p.base_game).toBe('Jogo 10');
    expect([isSale(m), canVote(m), isWishlist(m)]).toEqual([true, false, false]);
  });
});
