import type { Msg } from './model';

export interface LibraryGame {
  key: string;
  appid: number | null;
  title: string;
  store: string;
  source: 'steam' | 'resgate';
  minutes: number;
  last_played_at: string | null;
  added_at: string;
  /** Final do endereço da arte com código, gravado pelo Gamer. Vazio: vale o endereço antigo. */
  cover?: string;
  poster?: string;
}

export interface CommonGame {
  appid: number;
  title: string;
  wanted_by: string[];
  owned_by: string[];
  cover?: string;
  poster?: string;
}

/** O mesmo formato do bot (scripts/opinioes.mjs): é por ele que o Gamer reconhece um jogo que você já tem. */
export const titleKey = (title: unknown) => String(title ?? '').replace(/[™®©]/g, '').normalize('NFKC').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim();

export const steamPage = (appid: number) => `https://store.steampowered.com/app/${appid}/`;

const ART_BASE = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps';
const SAFE_ART = /^([0-9a-f]{40}\/)?[A-Za-z0-9_]{1,60}\.(jpg|jpeg|png|webp)$/;

export interface ArtSource { url: string; wide: boolean }

/**
 * Endereços da capa, na ordem em que vale tentar. Jogos novos só têm a arte no endereço com código, que o Gamer grava;
 * os antigos respondem no endereço sem código. `poster` é a capa em pé; se ela falhar, vem a larga (`wide`).
 */
export function artSources(game: { appid: number | null; cover?: string; poster?: string }, kind: 'poster' | 'cover'): ArtSource[] {
  const appid = game.appid;
  if (!appid || !Number.isInteger(appid) || appid <= 0) return [];
  const at = (file: string) => `${ART_BASE}/${appid}/${file}`;
  const saved = (file?: string) => (file && SAFE_ART.test(file) ? [at(file)] : []);
  const wide = [...saved(game.cover), at('header.jpg')].map((url) => ({ url, wide: true }));
  if (kind === 'cover') return wide;
  return [...[...saved(game.poster), at('library_600x900.jpg')].map((url) => ({ url, wide: false })), ...wide];
}

export function hoursLabel(minutes: number): string {
  if (!minutes) return 'Nunca jogado';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 6) / 10;
  return `${hours.toLocaleString('pt-BR')} h`;
}

/** O que a biblioteca já tem, para marcar o card do jogo grátis. */
export function ownedIndex(library: LibraryGame[]) {
  const appids = new Set<number>();
  const titles = new Set<string>();
  for (const game of library) {
    if (game.appid) appids.add(game.appid);
    const key = titleKey(game.title);
    if (key) titles.add(key);
  }
  return (m: Msg) => (Number.isInteger(m.p.appid) && appids.has(m.p.appid)) || titles.has(titleKey(m.title));
}

export interface LibrarySummary {
  total: number;
  minutes: number;
  played: LibraryGame[];
  claimed: LibraryGame[];
  unplayed: number;
  /** O mais jogado e quanto do tempo total ele leva (0 a 100). */
  top: LibraryGame | null;
  topShare: number;
}

export function summarizeLibrary(library: LibraryGame[]): LibrarySummary {
  const minutes = library.reduce((sum, game) => sum + (game.minutes || 0), 0);
  const played = library.filter((game) => game.minutes > 0 && game.appid).sort((a, b) => b.minutes - a.minutes);
  const top = played[0] ?? null;
  return {
    total: library.length,
    minutes,
    played: played.slice(0, 10),
    claimed: library.filter((game) => game.source === 'resgate').sort((a, b) => b.added_at.localeCompare(a.added_at)),
    unplayed: library.filter((game) => game.source === 'steam' && !game.minutes).length,
    top,
    topShare: top && minutes ? Math.round((top.minutes / minutes) * 100) : 0
  };
}

export type LibraryFilter = 'all' | 'played' | 'unplayed' | 'claimed';
export type LibrarySort = 'played' | 'recent' | 'name' | 'added';

export const LIBRARY_FILTERS: [LibraryFilter, string][] = [['all', 'Todos'], ['played', 'Já jogados'], ['unplayed', 'Nunca jogados'], ['claimed', 'Resgatados']];
export const LIBRARY_SORTS: [LibrarySort, string][] = [['played', 'Mais jogados'], ['recent', 'Jogados há pouco'], ['name', 'Nome (A a Z)'], ['added', 'Adicionados há pouco']];

const FILTER_TEST: Record<LibraryFilter, (game: LibraryGame) => boolean> = {
  all: () => true,
  played: (game) => game.minutes > 0,
  unplayed: (game) => game.source === 'steam' && !game.minutes,
  claimed: (game) => game.source === 'resgate'
};

export const filterCount = (library: LibraryGame[], filter: LibraryFilter) => library.filter(FILTER_TEST[filter]).length;

const byName = (a: LibraryGame, b: LibraryGame) => (a.title || '').localeCompare(b.title || '', 'pt-BR', { sensitivity: 'base' });
const SORTS: Record<LibrarySort, (a: LibraryGame, b: LibraryGame) => number> = {
  played: (a, b) => b.minutes - a.minutes || byName(a, b),
  recent: (a, b) => (b.last_played_at ?? '').localeCompare(a.last_played_at ?? '') || b.minutes - a.minutes,
  name: byName,
  added: (a, b) => b.added_at.localeCompare(a.added_at) || byName(a, b)
};

/** A biblioteca como a tela mostra: busca pelo nome (sem acento de marca nem caixa), filtro e ordem. */
export function browseLibrary(library: LibraryGame[], { query = '', filter = 'all', sort = 'played' }: { query?: string; filter?: LibraryFilter; sort?: LibrarySort }) {
  const key = titleKey(query);
  return library
    .filter(FILTER_TEST[filter])
    .filter((game) => !key || titleKey(game.title).includes(key))
    .sort(SORTS[sort]);
}

/** Quando você jogou pela última vez, do jeito que se fala: "Jogou hoje", "Jogou há 3 meses". */
export function playedLabel(iso: string | null, now = new Date()): string {
  const at = iso ? new Date(iso) : null;
  if (!at || Number.isNaN(at.valueOf())) return '';
  const days = Math.floor((now.valueOf() - at.valueOf()) / 86_400_000);
  if (days < 1) return 'Jogou hoje';
  if (days < 2) return 'Jogou ontem';
  if (days < 30) return `Jogou há ${days} dias`;
  const months = Math.floor(days / 30);
  if (months < 12) return `Jogou há ${months} ${months === 1 ? 'mês' : 'meses'}`;
  const years = Math.floor(days / 365);
  return `Jogou há ${years} ${years === 1 ? 'ano' : 'anos'}`;
}

/** Iniciais para o selo de quem está num jogo em comum. */
export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toLocaleUpperCase('pt-BR') ?? '').join('') || '?';

/** Quem é citado no card de um jogo em comum: "Ana também quer · Primo já tem". */
export function commonNote(game: CommonGame): string {
  const names = (list: string[]) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} e ${list.at(-1)}` : list[0] ?? '');
  return [
    game.wanted_by.length ? `${names(game.wanted_by)} também ${game.wanted_by.length > 1 ? 'querem' : 'quer'}` : '',
    game.owned_by.length ? `${names(game.owned_by)} já ${game.owned_by.length > 1 ? 'têm' : 'tem'}` : ''
  ].filter(Boolean).join(' · ');
}

/** Diz se um jogo está na biblioteca, pelo appid ou pelo nome (jogo de outra loja não tem appid). */
export function ownsGame(library: LibraryGame[]) {
  const appids = new Set(library.map((game) => game.appid));
  const titles = new Set(library.map((game) => titleKey(game.title)));
  return (game: { appid: number; title: string }) => appids.has(game.appid) || titles.has(titleKey(game.title));
}
