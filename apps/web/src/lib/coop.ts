import { dayLabel, timeLabel, toMsg, type InboxRow, type Msg } from './model';
import { artSources, titleKey } from './games';

export type CoopMode = 'online' | 'local' | 'remote';

export interface CoopOffer { store: string; price: string; discount: number; url: string }

/** O que há em comum entre os itens das vitrines do catálogo (jogos com amigos e DLCs). */
export interface CatalogItem {
  appid: number;
  title: string;
  cover?: string;
  rating: number;
  reviews: number;
  price_cents: number;
  regular_price?: string;
  historical_low?: boolean;
  ends_at?: string;
  /** Da mais barata à mais cara, sempre com ao menos uma. */
  offers: CoopOffer[];
}

export interface CoopGame extends CatalogItem { modes: CoopMode[]; styles: string[] }

export interface Catalog<T> { games: T[]; updated_at: string | null }
export type CoopCatalog = Catalog<CoopGame>;

export const MODE_LABEL: Record<CoopMode, string> = { online: 'Online', local: 'Mesmo sofá', remote: 'Só um compra' };
export const MODES: CoopMode[] = ['online', 'local', 'remote'];
export const modeFrom = (value: string | null): CoopMode | null => MODES.find((mode) => mode === value) ?? null;

/** O jogo no formato dos cards de mensagem, para as vitrines terem o mesmo card das outras. */
export const coopMsg = (game: CoopGame, seenAt: string | null): Msg =>
  catalogMsg('coop', game, seenAt, { modes: game.modes.map((mode) => MODE_LABEL[mode]).join(' · ') });

export function catalogMsg(name: 'coop' | 'dlc', game: CatalogItem, seenAt: string | null, extra: Record<string, unknown>): Msg {
  const [best] = game.offers;
  return toMsg({
    id: `${name}-${game.appid}`, bot: 'gamer', kind: 'game', source_key: `${name}:${game.appid}`, title: game.title, summary: '',
    payload: {
      offer: name, store: best.store, url: best.url, price: best.price, regular_price: game.regular_price, discount: best.discount,
      rating: game.rating, reviews: game.reviews, historical_low: game.historical_low, offers: game.offers,
      ...extra,
      thumbnail: artSources({ appid: game.appid, cover: game.cover }, 'cover')[0]?.url
    },
    priority: 'normal', status: 'active', occurred_at: null, published_at: seenAt ?? new Date(0).toISOString(), read_at: null, saved_at: null, archived_at: null
  } as InboxRow);
}

/** Na ordem em que aparecem na tela. As chaves são as do robô (COOP_STYLES, em contract.mjs). */
export const STYLE_LABEL: Record<string, string> = {
  survival: 'Sobrevivência', horror: 'Terror', shooter: 'Tiro', party: 'Festa e comédia', adventure: 'Aventura', rpg: 'RPG', building: 'Construção',
  puzzle: 'Quebra-cabeça', platform: 'Plataforma', roguelike: 'Roguelike', fighting: 'Luta', strategy: 'Estratégia', racing: 'Corrida e esportes', cozy: 'Relaxante'
};

export const CHEAP_CENTS = 2000;
export const PRICE_LIMITS: [number, string][] = [[0, 'Qualquer preço'], [1000, 'Até R$ 10'], [2000, 'Até R$ 20'], [5000, 'Até R$ 50'], [10000, 'Até R$ 100']];

export type CoopSort = 'popular' | 'cheap' | 'discount' | 'rating';
export const COOP_SORTS: [CoopSort, string][] = [['popular', 'Mais populares'], ['cheap', 'Mais baratos'], ['discount', 'Maior desconto'], ['rating', 'Mais bem avaliados']];

export interface CoopFilter { query: string; mode: CoopMode | null; style: string | null; maxCents: number; hideOwned: boolean; sort: CoopSort }
export const NO_FILTER: CoopFilter = { query: '', mode: null, style: null, maxCents: 0, hideOwned: false, sort: 'popular' };

export const SORTS: Record<CoopSort, (a: CatalogItem, b: CatalogItem) => number> = {
  popular: (a, b) => b.reviews - a.reviews,
  cheap: (a, b) => a.price_cents - b.price_cents || b.reviews - a.reviews,
  discount: (a, b) => b.offers[0].discount - a.offers[0].discount || b.reviews - a.reviews,
  rating: (a, b) => b.rating - a.rating || b.reviews - a.reviews
};

/** Promoção que já passou do prazo sai da vitrine antes mesmo de o robô rodar de novo. */
export const openDeals = <T extends CatalogItem>(games: T[], now = new Date()): T[] =>
  games.filter((game) => game.offers.length > 0 && !(game.ends_at && new Date(game.ends_at) <= now));

export function browseCoop(games: CoopGame[], filter: CoopFilter, owned: (game: CoopGame) => boolean = () => false) {
  const key = titleKey(filter.query);
  return games
    .filter((game) => (!key || titleKey(game.title).includes(key))
      && (!filter.mode || game.modes.includes(filter.mode))
      && (!filter.style || game.styles.includes(filter.style))
      && (!filter.maxCents || game.price_cents <= filter.maxCents)
      && !(filter.hideOwned && owned(game)))
    .sort(SORTS[filter.sort]);
}

/** A ordem sozinha não conta: as vitrines continuam, só que reordenadas. */
export const isFiltering = (filter: CoopFilter) => Boolean(titleKey(filter.query) || filter.mode || filter.style || filter.maxCents);

export interface CoopShelf { key: string; label: string; note: string; games: CoopGame[]; /** Quantos jogos há no filtro; a vitrine mostra só os primeiros. */ total: number; /** O filtro que abre a vitrine inteira. */ all: Partial<CoopFilter> }

const SHELF_SIZE = 15;
const MIN_STYLE = 4;

/** As vitrines principais: as duas primeiras também aparecem na tela do Gamer. */
export function coopShelves(games: CoopGame[]): CoopShelf[] {
  const shelf = (key: string, label: string, note: string, all: Partial<CoopFilter>, min = 1): CoopShelf[] => {
    const found = browseCoop(games, { ...NO_FILTER, ...all });
    if (found.length < min) return [];
    // Já vieram na ordem da tela; o filtro só escolhe.
    const chosen = new Set(found.map((game) => game.appid));
    return [{ key, label, note, all, total: found.length, games: games.filter((game) => chosen.has(game.appid)).slice(0, SHELF_SIZE) }];
  };
  return [
    ...shelf('online', 'Cada um na sua casa', 'Cooperativo online', { mode: 'online' }),
    ...shelf('local', 'No mesmo sofá', 'Cooperativo na mesma tela', { mode: 'local' }),
    ...shelf('remote', 'Só um precisa comprar', 'Com o Remote Play Together da Steam, quem tem o jogo convida os amigos pela internet', { mode: 'remote' }),
    ...shelf('cheap', 'Até R$ 20', 'Baratos para convencer a turma toda', { maxCents: CHEAP_CENTS }),
    ...Object.entries(STYLE_LABEL).flatMap(([style, label]) => shelf(style, label, '', { style }, MIN_STYLE))
  ];
}

export const stylesIn = (games: CoopGame[]) => Object.keys(STYLE_LABEL).filter((style) => games.some((game) => game.styles.includes(style)));

export function pricesSeen(iso: string | null, now = new Date()): string {
  const at = iso ? new Date(iso) : null;
  if (!at || Number.isNaN(at.valueOf())) return '';
  return `preços vistos ${dayLabel(at, now).toLowerCase()}, às ${timeLabel(at)}`;
}
