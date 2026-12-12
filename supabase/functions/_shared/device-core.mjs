// Núcleo da função `device`: o celular, sem sessão aberta, marca uma mensagem como lida ou salva
// direto da notificação, ou busca o texto completo de uma vaga ou alerta para mostrar desbloqueado.
// Quem autentica é o par token do aparelho + chave do aparelho (só o hash fica no banco).
// Independente do Deno para poder ser testado no Node.

import { previewText } from './push.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY = /^[0-9a-f]{64}$/;
export const MAX_DEVICE_BODY = 8 * 1024;

const json = (status, body) => ({ status, body });

/** SHA-256 em hexadecimal, como o banco guarda (encode(sha256(...), 'hex')). */
export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * @param {{ method: string, bodyText: string }} request
 * @param {{
 *   findDevice(token: string, keyHash: string): Promise<{ userId: string } | null>,
 *   findMessage(userId: string, id: string): Promise<{ id: string, bot: string, kind: string, title: string, summary?: string, payload?: object } | null>,
 *   setState(userId: string, id: string, field: 'read' | 'saved', value: boolean): Promise<number>,
 *   log?: (event: object) => void
 * }} deps
 */
export async function handleDevice(request, deps) {
  const log = deps.log ?? (() => {});
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (new TextEncoder().encode(request.bodyText).length > MAX_DEVICE_BODY) return json(413, { error: 'payload_too_large' });

  let input;
  try {
    input = JSON.parse(request.bodyText);
  } catch {
    return json(400, { error: 'invalid_json' });
  }
  const { token, key, op, message_id: id, field, value } = input ?? {};
  if (typeof token !== 'string' || token.length < 20 || token.length > 4096 || typeof key !== 'string' || !KEY.test(key)) {
    return json(401, { error: 'unauthorized' });
  }
  if (typeof id !== 'string' || !UUID.test(id)) return json(422, { error: 'invalid_message_id' });
  if (op !== 'state' && op !== 'preview') return json(422, { error: 'invalid_op' });
  if (op === 'state' && (!['read', 'saved'].includes(field) || typeof value !== 'boolean')) return json(422, { error: 'invalid_state' });

  try {
    const device = await deps.findDevice(token, await sha256Hex(key));
    if (!device) {
      log({ event: 'device_rejected' });
      return json(401, { error: 'unauthorized' });
    }
    const message = await deps.findMessage(device.userId, id);
    if (!message) return json(404, { error: 'not_found' });

    if (op === 'preview') {
      log({ event: 'device_preview', bot: message.bot, kind: message.kind });
      return json(200, previewText(message));
    }
    const changed = await deps.setState(device.userId, id, field, value);
    log({ event: 'device_state', field, value, changed });
    return json(200, { changed });
  } catch (error) {
    // Só o tipo do erro: mensagens do banco podem citar valores recebidos.
    log({ event: 'device_error', name: error?.name ?? 'Error', code: error?.code });
    return json(500, { error: 'internal_error' });
  }
}
