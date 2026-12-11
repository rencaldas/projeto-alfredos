// Núcleo da função `ingest`, independente do Deno para poder ser testado no Node.
// Recebe o corpo cru e as dependências (segredo, dono das mensagens, acesso ao banco)
// e devolve { status, body }. Nunca ecoa o corpo recebido nem segredos.

import { MAX_BODY_BYTES, validateRequest } from './contract.mjs';
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyBody } from './signature.mjs';

const json = (status, body) => ({ status, body });

/**
 * @param {{ method: string, headers: Record<string, string | undefined>, bodyText: string }} request
 * @param {{
 *   secret: string,
 *   ownerId: string,
 *   nowSeconds?: number,
 *   db: {
 *     publish(ownerId: string, message: object): Promise<{ id: string, created: boolean }>,
 *     expire(ownerId: string, bot: string, sourceKey: string): Promise<{ id: string | null, changed: boolean }>,
 *     recordRun(ownerId: string, run: object): Promise<{ id: string }>
 *   },
 *   log?: (event: object) => void
 * }} deps
 */
export async function handleIngest(request, deps) {
  const log = deps.log ?? (() => {});

  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (new TextEncoder().encode(request.bodyText).length > MAX_BODY_BYTES) return json(413, { error: 'payload_too_large' });

  const signed = await verifyBody(deps.secret, request.bodyText, {
    [TIMESTAMP_HEADER]: request.headers[TIMESTAMP_HEADER],
    [SIGNATURE_HEADER]: request.headers[SIGNATURE_HEADER]
  }, deps.nowSeconds);
  if (!signed) {
    log({ event: 'rejected', reason: 'signature' });
    return json(401, { error: 'invalid_signature' });
  }

  let parsed;
  try {
    parsed = JSON.parse(request.bodyText);
  } catch {
    return json(400, { error: 'invalid_json' });
  }

  const validation = validateRequest(parsed);
  if (!validation.ok) {
    log({ event: 'rejected', reason: 'schema', count: validation.errors.length });
    return json(422, { error: 'invalid_payload', details: validation.errors.slice(0, 20) });
  }

  const input = validation.value;
  try {
    if (input.op === 'publish') {
      const result = await deps.db.publish(deps.ownerId, input.message);
      log({ event: 'publish', bot: input.message.bot, kind: input.message.kind, created: result.created });
      return json(200, { id: result.id, created: result.created });
    }
    if (input.op === 'expire') {
      const result = await deps.db.expire(deps.ownerId, input.bot, input.source_key);
      log({ event: 'expire', bot: input.bot, found: Boolean(result.id), changed: result.changed });
      return result.id ? json(200, result) : json(404, { error: 'not_found' });
    }
    const result = await deps.db.recordRun(deps.ownerId, input.run);
    log({ event: 'run', bot: input.run.bot, status: input.run.status });
    return json(200, result);
  } catch (error) {
    // Só o tipo do erro vai para o log: mensagens do banco podem citar valores recebidos.
    log({ event: 'db_error', op: input.op, name: error?.name ?? 'Error', code: error?.code });
    return json(500, { error: 'internal_error' });
  }
}
