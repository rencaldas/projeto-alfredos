import { shuffle, type Rand } from './random';
import type { Topic } from './types';

const KEY = 'alfredos.tutor';

export interface Progress {
  xp: number;
  streak: number;
  /** Último dia em que você jogou (AAAA-MM-DD, no fuso do aparelho). */
  lastDay: string;
  /** Dia do último desafio do dia concluído. */
  dailyDay: string;
  /** Dia do último puzzle do dia resolvido. */
  puzzleDay: string;
  games: Record<string, { plays: number; best?: number }>;
  solved: string[];
  missed: string[];
  topics: Partial<Record<Topic, { right: number; total: number }>>;
}

export const EMPTY: Progress = { xp: 0, streak: 0, lastDay: '', dailyDay: '', puzzleDay: '', games: {}, solved: [], missed: [], topics: {} };

/** O que aconteceu num jogo: cada resposta grava na hora, então sair no meio não perde nada. */
export interface Play {
  xp?: number;
  hit?: string;
  miss?: string;
  topic?: Topic;
  /** Fim da partida. */
  end?: { score?: number; lowerIsBetter?: boolean; daily?: boolean; /** Este é o puzzle do dia: na primeira vez, vale um bônus. */ puzzle?: boolean };
}

export function dayKey(date = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

const dayBefore = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d - 1));
};

/** A sequência só vale se você jogou hoje ou ontem. */
export const streakNow = (p: Progress, today = dayKey()) => (p.lastDay === today || p.lastDay === dayBefore(today) ? p.streak : 0);

export const DAILY_XP = 50;

export function applyPlay(p: Progress, game: string, play: Play, today = dayKey()): Progress {
  const next: Progress = { ...p, xp: p.xp + (play.xp ?? 0) };
  if (p.lastDay !== today) {
    next.streak = streakNow(p, today) + 1;
    next.lastDay = today;
  }
  if (play.hit) {
    if (!p.solved.includes(play.hit)) next.solved = [...p.solved, play.hit];
    next.missed = p.missed.filter((id) => id !== play.hit);
  }
  if (play.miss && !p.missed.includes(play.miss)) next.missed = [...p.missed, play.miss];
  if (play.topic && (play.hit || play.miss)) {
    const old = p.topics[play.topic] ?? { right: 0, total: 0 };
    next.topics = { ...p.topics, [play.topic]: { right: old.right + (play.hit ? 1 : 0), total: old.total + 1 } };
  }
  if (play.end) {
    const old = p.games[game] ?? { plays: 0 };
    const { score, lowerIsBetter, daily, puzzle } = play.end;
    const best = score === undefined ? old.best : old.best === undefined ? score : lowerIsBetter ? Math.min(old.best, score) : Math.max(old.best, score);
    next.games = { ...p.games, [game]: { plays: old.plays + 1, best } };
    if (daily) next.dailyDay = today;
    if (puzzle && p.puzzleDay !== today) {
      next.puzzleDay = today;
      next.xp += DAILY_XP;
    }
  }
  return next;
}

/** Cada nível pede 60 XP a mais que o anterior: 60, 180, 360, 600… */
const xpFor = (level: number) => 30 * level * (level - 1);
const RANKS: [from: number, name: string][] = [[1, 'Hello, world'], [3, 'Estagiário'], [6, 'Júnior'], [10, 'Pleno'], [15, 'Sênior'], [21, 'Staff'], [28, 'Lenda do terminal']];

export function levelOf(xp: number) {
  let level = 1;
  while (xpFor(level + 1) <= xp) level += 1;
  const from = xpFor(level);
  const to = xpFor(level + 1);
  return { level, rank: RANKS.findLast(([min]) => level >= min)![1], into: xp - from, need: to - from };
}

/** Monta uma rodada: até metade do que você errou antes, depois o que nunca acertou, e por fim o resto. */
export function pickRound<T extends { id: string }>(pool: readonly T[], p: Pick<Progress, 'solved' | 'missed'>, size: number, rand: Rand = Math.random): T[] {
  const missed = new Set(p.missed);
  const solved = new Set(p.solved);
  const mixed = shuffle(pool, rand);
  const again = mixed.filter((item) => missed.has(item.id)).slice(0, Math.ceil(size / 2));
  const chosen = new Set(again.map((item) => item.id));
  const fresh = mixed.filter((item) => !chosen.has(item.id) && !solved.has(item.id));
  const rest = mixed.filter((item) => !chosen.has(item.id) && solved.has(item.id));
  return shuffle([...again, ...fresh, ...rest].slice(0, size), rand);
}

export const solvedIn = (p: Progress, game: string) => p.solved.filter((id) => id.startsWith(`${game}:`)).length;

const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const strings = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);
const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);

/** Lê o que foi guardado sem confiar no formato: um campo estragado volta ao zero sem derrubar os outros. */
export function parseProgress(text: string | null): Progress {
  let raw: unknown;
  try { raw = JSON.parse(text ?? 'null'); } catch { return EMPTY; }
  if (!record(raw)) return EMPTY;
  const pairs = (value: unknown) => (record(value) ? Object.entries(value).filter((entry): entry is [string, Record<string, unknown>] => record(entry[1])) : []);
  return {
    xp: count(raw.xp),
    streak: count(raw.streak),
    lastDay: typeof raw.lastDay === 'string' ? raw.lastDay : '',
    dailyDay: typeof raw.dailyDay === 'string' ? raw.dailyDay : '',
    puzzleDay: typeof raw.puzzleDay === 'string' ? raw.puzzleDay : '',
    games: Object.fromEntries(pairs(raw.games).map(([id, g]) => [id, { plays: count(g.plays), best: typeof g.best === 'number' ? g.best : undefined }])),
    solved: strings(raw.solved),
    missed: strings(raw.missed),
    topics: Object.fromEntries(pairs(raw.topics).map(([topic, t]) => [topic, { right: count(t.right), total: count(t.total) }]))
  };
}

export function loadProgress(): Progress {
  try { return parseProgress(localStorage.getItem(KEY)); } catch { return EMPTY; }
}

export function saveProgress(p: Progress) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {}
}
