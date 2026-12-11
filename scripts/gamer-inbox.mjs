// Alfredo Gamer -> app: converte ofertas da GamerPower para o contrato de mensagens
// e mantém o app em dia (publica as ativas, encerra as que acabaram).
//
// O estado fica em .github/state/games-app.json e guarda só o que o app já recebeu:
// { games: { "<source_key>": { endsAt, expiredAt } } }. Ele é separado do histórico do
// Telegram de propósito: o app recebe todas as ofertas ativas a cada execução (publicar de
// novo é inofensivo, o banco ignora repetidas), então uma falha do app numa noite é
// corrigida sozinha na próxima.

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const RETENTION_DAYS = 60;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const SAFE_ID = /^[A-Za-z0-9._:-]{1,180}$/;

export function gameSourceKey(historyId) {
  const id = String(historyId ?? '').trim();
  if (SAFE_ID.test(id)) return `game:${id}`;
  return `game:h-${createHash('sha256').update(id).digest('hex').slice(0, 32)}`;
}

/** "Sorry We're Closed (Epic Games) Giveaway" -> "Sorry We're Closed". */
export function cleanGameTitle(title) {
  const original = String(title ?? '').trim();
  const cleaned = original
    .replace(/\s+giveaway$/i, '')
    .replace(/\s*\((epic games( store)?|steam|gog|pc|itch\.io)\)$/i, '')
    .trim();
  return cleaned || original;
}

/** A GamerPower manda "2026-11-05 23:59:00" (UTC) ou "N/A". Devolve ISO ou null. */
export function parseGamerPowerDate(value) {
  if (typeof value !== 'string' || !value.trim() || /^n\/?a$/i.test(value.trim())) return null;
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)$/.exec(value.trim());
  const date = new Date(match ? `${match[1]}T${match[2]}Z` : value.trim());
  return Number.isNaN(date.valueOf()) ? null : date.toISOString();
}

function storeFrom(platforms) {
  const text = String(platforms ?? '');
  if (/epic/i.test(text)) return 'Epic Games Store';
  if (/steam/i.test(text)) return 'Steam';
  if (/gog/i.test(text)) return 'GOG';
  return undefined;
}

function clip(value, max) {
  if (typeof value !== 'string') return undefined;
  const text = value.trim();
  if (!text) return undefined;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** Oferta da GamerPower (já filtrada pelo bot, com historyId) -> mensagem do contrato. */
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

/**
 * Publica no app todas as ofertas ativas e encerra as que o app tem e acabaram
 * (passaram de ends_at ou sumiram de uma lista não vazia da GamerPower).
 */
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
