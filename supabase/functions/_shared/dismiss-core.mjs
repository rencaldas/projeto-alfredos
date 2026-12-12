// Núcleo da função `dismiss`: ler ou arquivar uma mensagem no PC (ou no próprio app) apaga a
// notificação dela no celular. O aviso pelo FCM leva só os ids das mensagens, nada de conteúdo.
// Independente do Deno para poder ser testado no Node.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_DISMISS_BODY = 32 * 1024;
export const MAX_DISMISS_IDS = 500;
/** Ids por aviso: o FCM aceita até 4 KB de dados. Acima disso, o celular limpa tudo de uma vez. */
export const DISMISS_BATCH = 80;
/** Só mensagens recentes ainda podem ter notificação aberta no celular. */
export const DISMISS_WINDOW_MS = 3 * 24 * 60 * 60_000;

const ALLOWED_ORIGINS = new Set(['https://alfredos-caixa.pages.dev', 'https://localhost', 'http://localhost:5173', 'http://127.0.0.1:5173']);

/** Origens do app: o site, as prévias do Cloudflare Pages, o app Android e o Vite local. */
export function allowedOrigin(origin) {
  if (typeof origin !== 'string') return '';
  if (ALLOWED_ORIGINS.has(origin)) return origin;
  return /^https:\/\/[0-9a-f]{8}\.alfredos-caixa\.pages\.dev$/.test(origin) ? origin : '';
}

/** Dados do aviso de "apagar notificação" (todos texto, como o FCM exige). */
export function dismissData(ids) {
  return ids.length > DISMISS_BATCH ? { kind: 'dismiss', all: '1' } : { kind: 'dismiss', ids: ids.join(',') };
}

const json = (status, body) => ({ status, body });

/**
 * @param {{ method: string, bodyText: string, userId: string | null }} request
 * @param {{
 *   recentOwned(userId: string, ids: string[]): Promise<string[]>,
 *   send(userId: string, data: Record<string, string>): Promise<{ devices: number, sent: number }>,
 *   log?: (event: object) => void
 * }} deps
 */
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
