import { MAX_BODY_BYTES, MAX_STATE_BYTES, validateRequest } from './contract.mjs';
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyBody } from './signature.mjs';

const json = (status, body) => ({ status, body });

export async function handleIngest(request, deps) {
  const log = deps.log ?? (() => {});

  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  const size = new TextEncoder().encode(request.bodyText).length;
  if (size > MAX_STATE_BYTES) return json(413, { error: 'payload_too_large' });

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
  if (input.op !== 'state_put' && input.op !== 'profile_put' && size > MAX_BODY_BYTES) return json(413, { error: 'payload_too_large' });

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
    if (input.op === 'state_get') {
      const value = await deps.db.getState(deps.ownerId, input.bot, input.name);
      log({ event: 'state_get', bot: input.bot, name: input.name, found: value !== null });
      return json(200, { value: value ?? null });
    }
    if (input.op === 'state_put') {
      await deps.db.putState(deps.ownerId, input.bot, input.name, input.value);
      log({ event: 'state_put', bot: input.bot, name: input.name, bytes: size });
      return json(200, { ok: true });
    }
    if (input.op === 'feedback_get') {
      const opinions = await deps.db.getFeedback(deps.ownerId, input.bot);
      log({ event: 'feedback_get', bot: input.bot, count: opinions.length });
      return json(200, { opinions });
    }
    if (input.op === 'profile_put') {
      await deps.db.putProfile(deps.ownerId, input.source, input.value);
      log({ event: 'profile_put', source: input.source, bytes: size });
      return json(200, { ok: true });
    }
    const result = await deps.db.recordRun(deps.ownerId, input.run);
    log({ event: 'run', bot: input.run.bot, status: input.run.status });
    return json(200, result);
  } catch (error) {
    log({ event: 'db_error', op: input.op, name: error?.name ?? 'Error', code: error?.code });
    return json(500, { error: 'internal_error' });
  }
}
