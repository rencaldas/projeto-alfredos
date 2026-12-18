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
}

export interface CommonGame {
  appid: number;
  title: string;
  wanted_by: string[];
  owned_by: string[];
}

/** O mesmo formato do bot (scripts/opinioes.mjs): é por ele que o Gamer reconhece um jogo que você já tem. */
export const titleKey = (title: unknown) => String(title ?? '').replace(/[™®©]/g, '').normalize('NFKC').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim();

export const steamCover = (appid: number) => `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`;
export const steamPage = (appid: number) => `https://store.steampowered.com/app/${appid}/`;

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

export interface LibrarySummary { total: number; minutes: number; played: LibraryGame[]; claimed: LibraryGame[] }

export function summarizeLibrary(library: LibraryGame[]): LibrarySummary {
  return {
    total: library.length,
    minutes: library.reduce((sum, game) => sum + (game.minutes || 0), 0),
    played: library.filter((game) => game.minutes > 0 && game.appid).sort((a, b) => b.minutes - a.minutes).slice(0, 10),
    claimed: library.filter((game) => game.source === 'resgate').sort((a, b) => b.added_at.localeCompare(a.added_at))
  };
}

/** Quem é citado no card de um jogo em comum: "Ana também quer · Primo já tem". */
export function commonNote(game: CommonGame): string {
  const names = (list: string[]) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} e ${list.at(-1)}` : list[0] ?? '');
  return [
    game.wanted_by.length ? `${names(game.wanted_by)} também ${game.wanted_by.length > 1 ? 'querem' : 'quer'}` : '',
    game.owned_by.length ? `${names(game.owned_by)} já ${game.owned_by.length > 1 ? 'têm' : 'tem'}` : ''
  ].filter(Boolean).join(' · ');
}
