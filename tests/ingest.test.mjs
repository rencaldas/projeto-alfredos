import test from 'node:test';
import assert from 'node:assert/strict';
import { handleIngest } from '../supabase/functions/_shared/ingest-core.mjs';
import { signBody } from '../supabase/functions/_shared/signature.mjs';
import { createPublisher } from '../scripts/publisher.mjs';
import { EXAMPLES } from './fixtures/messages.mjs';

const SECRET = 'segredo-de-teste-com-mais-de-32-caracteres';
const OWNER = '00000000-0000-4000-8000-00000000000a';

function fakeDb() {
  const calls = [];
  return {
    calls,
    publish: async (owner, message) => { calls.push(['publish', owner, message.source_key]); return { id: 'm1', created: true }; },
    expire: async (owner, bot, key) => { calls.push(['expire', owner, bot, key]); return key === 'game:missing' ? { id: null, changed: false } : { id: 'm1', changed: true }; },
    recordRun: async (owner, run) => { calls.push(['run', owner, run.run_id]); return { id: 'r1' }; }
  };
}

async function signedRequest(payload, { timestamp, secret = SECRET, method = 'POST' } = {}) {
  const bodyText = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return { method, headers: await signBody(secret, bodyText, timestamp), bodyText };
}

test('publica uma mensagem assinada e válida', async () => {
  const db = fakeDb();
  const result = await handleIngest(await signedRequest({ op: 'publish', message: EXAMPLES.game }), { secret: SECRET, ownerId: OWNER, db });
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { id: 'm1', created: true });
  assert.deepEqual(db.calls, [['publish', OWNER, 'game:abc123']]);
});

test('recusa assinatura errada, de outro segredo ou vencida', async () => {
  const db = fakeDb();
  const deps = { secret: SECRET, ownerId: OWNER, db };
  const body = { op: 'publish', message: EXAMPLES.game };

  const wrongSecret = await signedRequest(body, { secret: 'outro-segredo-qualquer-com-32-caracteres!' });
  assert.equal((await handleIngest(wrongSecret, deps)).status, 401);

  const old = await signedRequest(body, { timestamp: Math.floor(Date.now() / 1000) - 3600 });
  assert.equal((await handleIngest(old, deps)).status, 401);

  const tampered = await signedRequest(body);
  tampered.bodyText = tampered.bodyText.replace('Título', 'Outro');
  assert.equal((await handleIngest(tampered, deps)).status, 401);

  const unsigned = { method: 'POST', headers: {}, bodyText: JSON.stringify(body) };
  assert.equal((await handleIngest(unsigned, deps)).status, 401);
  assert.equal(db.calls.length, 0);
});

test('recusa método, tamanho, JSON e contrato inválidos', async () => {
  const deps = { secret: SECRET, ownerId: OWNER, db: fakeDb() };
  assert.equal((await handleIngest({ method: 'GET', headers: {}, bodyText: '' }, deps)).status, 405);
  assert.equal((await handleIngest(await signedRequest('x'.repeat(800 * 1024)), deps)).status, 413);
  const padded = JSON.stringify({ op: 'expire', bot: 'gamer', source_key: 'game:abc123' }) + ' '.repeat(70 * 1024);
  assert.equal((await handleIngest(await signedRequest(padded), deps)).status, 413, 'só o estado passa de 64 KB');
  assert.equal((await handleIngest(await signedRequest('{nao é json'), deps)).status, 400);
  const invalid = await handleIngest(await signedRequest({ op: 'publish', message: { ...EXAMPLES.game, kind: 'news' } }), deps);
  assert.equal(invalid.status, 422);
  assert.ok(invalid.body.details.length > 0);
});

test('expire devolve 404 quando a mensagem não existe; run registra a execução', async () => {
  const deps = { secret: SECRET, ownerId: OWNER, db: fakeDb() };
  assert.equal((await handleIngest(await signedRequest({ op: 'expire', bot: 'gamer', source_key: 'game:missing' }), deps)).status, 404);
  assert.equal((await handleIngest(await signedRequest({ op: 'expire', bot: 'gamer', source_key: 'game:abc123' }), deps)).status, 200);
  const run = { bot: 'gamer', run_id: 'gh-9', started_at: '2026-12-10T10:00:00Z', status: 'success', published_count: 2 };
  const result = await handleIngest(await signedRequest({ op: 'run', run }), deps);
  assert.deepEqual(result, { status: 200, body: { id: 'r1' } });
});

test('erro do banco vira 500 genérico, sem vazar detalhes no corpo nem no log', async () => {
  const logs = [];
  const db = { ...fakeDb(), publish: async () => { throw Object.assign(new Error('duplicate key "Vaga secreta"'), { code: '23505' }); } };
  const result = await handleIngest(await signedRequest({ op: 'publish', message: EXAMPLES.job }), {
    secret: SECRET, ownerId: OWNER, db, log: (event) => logs.push(event)
  });
  assert.deepEqual(result, { status: 500, body: { error: 'internal_error' } });
  assert.ok(!JSON.stringify(logs).includes('Vaga secreta'));
});

test('publisher valida antes de enviar, assina e repete só em falha temporária', async () => {
  const seen = [];
  let failuresLeft = 1;
  const fetchImpl = async (url, init) => {
    seen.push(init);
    const result = await handleIngest({ method: init.method, headers: init.headers, bodyText: init.body }, { secret: SECRET, ownerId: OWNER, db: fakeDb() });
    if (failuresLeft-- > 0) return new Response('{}', { status: 503 });
    return new Response(JSON.stringify(result.body), { status: result.status });
  };
  const publisher = createPublisher({ url: 'https://exemplo.supabase.co/functions/v1/ingest', secret: SECRET, fetchImpl, retries: 2 });

  assert.deepEqual(await publisher.publish(EXAMPLES.game), { id: 'm1', created: true });
  assert.equal(seen.length, 2, 'repetiu depois do 503');

  await assert.rejects(publisher.publish({ ...EXAMPLES.game, kind: 'news' }), /fora do contrato/);
  assert.equal(seen.length, 2, 'mensagem inválida não chega a ser enviada');

  const rejecting = createPublisher({
    url: 'https://exemplo.supabase.co/functions/v1/ingest', secret: SECRET, retries: 3,
    fetchImpl: async () => { seen.push('401'); return new Response('{"error":"invalid_signature"}', { status: 401 }); }
  });
  await assert.rejects(rejecting.publish(EXAMPLES.game), /401/);
  assert.equal(seen.filter((entry) => entry === '401').length, 1, '401 não é repetido');
});
