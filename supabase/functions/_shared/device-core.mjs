import { previewText } from './push.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY = /^[0-9a-f]{64}$/;
export const MAX_DEVICE_BODY = 8 * 1024;
/** O app renova o registro a cada 7 dias quando é aberto. Parado por mais que isto, a chave deixa de valer até ele ser aberto. */
export const DEVICE_KEY_MS = 30 * 24 * 60 * 60 * 1000;

const json = (status, body) => ({ status, body });

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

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
    const age = Date.now() - Date.parse(device?.lastSeenAt ?? '');
    if (!device || !(age <= DEVICE_KEY_MS)) {
      log({ event: 'device_rejected', expired: Boolean(device) });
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
    log({ event: 'device_error', name: error?.name ?? 'Error', code: error?.code });
    return json(500, { error: 'internal_error' });
  }
}
