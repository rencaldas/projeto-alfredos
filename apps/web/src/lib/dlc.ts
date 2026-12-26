import { SORTS, catalogMsg, type CatalogItem, type CoopSort } from './coop';
import { titleKey } from './games';
import type { Msg } from './model';

export interface Dlc extends CatalogItem { parent: { appid: number; title: string } }

export const dlcMsg = (dlc: Dlc, seenAt: string | null): Msg => catalogMsg('dlc', dlc, seenAt, { base_game: dlc.parent.title });

export interface DlcFilter { query: string; mine: boolean; maxCents: number; sort: CoopSort }
export const NO_DLC_FILTER: DlcFilter = { query: '', mine: false, maxCents: 0, sort: 'popular' };

/** A busca vale para o nome da DLC e o do jogo dela. */
export function browseDlcs(dlcs: Dlc[], filter: DlcFilter, mine: (dlc: Dlc) => boolean) {
  const key = titleKey(filter.query);
  return dlcs
    .filter((dlc) => (!key || titleKey(dlc.title).includes(key) || titleKey(dlc.parent.title).includes(key))
      && (!filter.mine || mine(dlc))
      && (!filter.maxCents || dlc.price_cents <= filter.maxCents))
    .sort(SORTS[filter.sort]);
}

const SHELF_SIZE = 15;
const PER_GAME = 2;

/** A vitrine da tela do Gamer: primeiro as DLCs dos jogos que a pessoa tem, e poucas de cada jogo para variar. */
export function dlcShelf(dlcs: Dlc[], mine: (dlc: Dlc) => boolean) {
  const count = new Map<number, number>();
  const varied = dlcs.filter(({ parent }) => {
    const seen = (count.get(parent.appid) ?? 0) + 1;
    count.set(parent.appid, seen);
    return seen <= PER_GAME;
  });
  return [...varied.filter(mine), ...varied.filter((dlc) => !mine(dlc))].slice(0, SHELF_SIZE);
}
