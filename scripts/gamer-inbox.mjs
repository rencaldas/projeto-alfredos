import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import { clip, sourceKeyFor } from './app-inbox.mjs';

const RETENTION_DAYS = 60;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export function gameSourceKey(historyId) {
  return sourceKeyFor('game', historyId);
}

export function cleanGameTitle(title) {
  const original = String(title ?? '').trim();
  const cleaned = original
    .replace(/\s+(key\s+)?giveaway$/i, '')
    .replace(/\s*\((epic games( store)?|steam|gog|pc|itch\.io)\)$/i, '')
    .trim();
  return cleaned || original;
}

export function parseGamerPowerDate(value) {
  if (typeof value !== 'string' || !value.trim() || /^n\/?a$/i.test(value.trim())) return null;
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)$/.exec(value.trim());
  const date = new Date(match ? `${match[1]}T${match[2]}Z` : value.trim());
  return Number.isNaN(date.valueOf()) ? null : date.toISOString();
}

export function storeFrom(platforms) {
  const text = String(platforms ?? '');
  if (/epic/i.test(text)) return 'Epic Games Store';
  if (/steam/i.test(text)) return 'Steam';
  if (/gog/i.test(text)) return 'GOG';
  return undefined;
}

export function buildGameMessage(game) {
  return {
    schema_version: 1,
    bot: 'gamer',
    kind: 'game',
    source_key: gameSourceKey(game.historyId),
    title: clip(cleanGameTitle(game.title), 300),
    summary: clip(game.description, 2000) ?? '',
    priority: 'normal',
    occurred_at: parseGamerPowerDate(game.published_date) ?? undefined,
    payload: {
      store: storeFrom(game.platforms),
      platforms: clip(game.platforms, 200),
      url: game.open_giveaway,
      thumbnail: game.image || game.thumbnail || undefined,
      ends_at: parseGamerPowerDate(game.end_date)
    }
  };
}

export async function loadAppState(filePath) {
  try {
    const parsed = JSON.parse(await readFile(filePath, 'utf8'));
    const games = parsed && typeof parsed.games === 'object' && !Array.isArray(parsed.games) ? parsed.games : {};
    return { filePath, games, needsSave: false };
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn(`Estado do app inválido em ${filePath}; recriando.`);
    return { filePath, games: {}, needsSave: false };
  }
}

export async function saveAppState(state) {
  if (!state.needsSave) return;
  await mkdir(dirname(state.filePath), { recursive: true });
  await writeFile(state.filePath, `${JSON.stringify({ games: state.games }, null, 2)}\n`, 'utf8');
  state.needsSave = false;
}

export async function syncGamesToApp({ inbox, giveaways, state, now = new Date() }) {
  const summary = { evaluated: giveaways.length, published: 0, skipped: 0 };
  if (!inbox.enabled) return summary;

  const activeKeys = new Set();
  for (const game of giveaways) {
    const message = buildGameMessage(game);
    activeKeys.add(message.source_key);
    const result = await inbox.publish(message);
    if (!result) {
      summary.skipped += 1;
      continue;
    }
    if (result.created) summary.published += 1;
    const previous = state.games[message.source_key];
    if (!previous || previous.endsAt !== (message.payload.ends_at ?? null)) {
      state.games[message.source_key] = { endsAt: message.payload.ends_at ?? null, expiredAt: previous?.expiredAt ?? null };
      state.needsSave = true;
    }
  }

  for (const [key, entry] of Object.entries(state.games)) {
    if (entry.expiredAt) continue;
    const ended = entry.endsAt && Date.parse(entry.endsAt) <= now.valueOf();
    const vanished = giveaways.length > 0 && !activeKeys.has(key);
    if (!ended && !vanished) continue;
    if (await inbox.expire(key)) {
      entry.expiredAt = now.toISOString();
      state.needsSave = true;
    }
  }

  const cutoff = now.valueOf() - RETENTION_DAYS * ONE_DAY_MS;
  for (const [key, entry] of Object.entries(state.games)) {
    if (entry.expiredAt && Date.parse(entry.expiredAt) < cutoff) {
      delete state.games[key];
      state.needsSave = true;
    }
  }

  return summary;
}
