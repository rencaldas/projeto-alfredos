const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_DISMISS_BODY = 32 * 1024;
export const MAX_DISMISS_IDS = 500;
export const DISMISS_BATCH = 80;
export const DISMISS_WINDOW_MS = 3 * 24 * 60 * 60_000;

const ALLOWED_ORIGINS = new Set(['https://alfredos-caixa.pages.dev', 'https://localhost', 'http://localhost:5173', 'http://127.0.0.1:5173']);

export function allowedOrigin(origin) {
  if (typeof origin !== 'string') return '';
  if (ALLOWED_ORIGINS.has(origin)) return origin;
  return /^https:\/\/[0-9a-f]{8}\.alfredos-caixa\.pages\.dev$/.test(origin) ? origin : '';
}

export function dismissData(ids) {
  return ids.length > DISMISS_BATCH ? { kind: 'dismiss', all: '1' } : { kind: 'dismiss', ids: ids.join(',') };
}

const json = (status, body) => ({ status, body });

export async function handleDismiss(request, deps) {
  const log = deps.log ?? (() => {});
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (!request.userId) return json(401, { error: 'unauthorized' });
  if (new TextEncoder().encode(request.bodyText).length > MAX_DISMISS_BODY) return json(413, { error: 'payload_too_large' });

  let input;
  try {
    input = JSON.parse(request.bodyText);
  } catch {
    return json(400, { error: 'invalid_json' });
  }
  const ids = input?.ids;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_DISMISS_IDS || !ids.every((id) => typeof id === 'string' && UUID.test(id))) {
    return json(422, { error: 'invalid_ids' });
  }

  try {
    const owned = await deps.recentOwned(request.userId, [...new Set(ids.map((id) => id.toLowerCase()))]);
    if (owned.length === 0) return json(200, { messages: 0, sent: 0 });
    const result = await deps.send(request.userId, dismissData(owned));
    log({ event: 'dismiss', messages: owned.length, devices: result.devices, sent: result.sent });
    return json(200, { messages: owned.length, sent: result.sent });
  } catch (error) {
    log({ event: 'dismiss_error', name: error?.name ?? 'Error', code: error?.code });
    return json(500, { error: 'internal_error' });
  }
}
