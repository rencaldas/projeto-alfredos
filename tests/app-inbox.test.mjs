import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createInbox } from '../scripts/app-inbox.mjs';
import { EXAMPLES } from './fixtures/messages.mjs';

const env = {
  ALFREDOS_INGEST_URL: 'https://exemplo.supabase.co/functions/v1/ingest',
  ALFREDOS_INGEST_SECRET: 'x'.repeat(40),
  GITHUB_RUN_ID: '1'
};
const quiet = { log() {} };
const failingFetch = async () => new Response(JSON.stringify({ error: 'falhou' }), { status: 500 });
const okFetch = async () => new Response(JSON.stringify({ id: 'abc', created: true }), { status: 200 });

test('app: faltar configuração derruba a execução', () => {
  assert.throws(() => createInbox('gamer', { env: {}, log: quiet }), /ALFREDOS_INGEST_URL/);
  assert.throws(
    () => createInbox('gamer', { env: { ...env, ALFREDOS_INGEST_SECRET: 'curto' }, log: quiet }),
    /configuração inválida/
  );
});

test('app: modo teste não envia nada e não exige configuração', async () => {
  const inbox = createInbox('gamer', { env: {}, log: quiet, dryRun: true });
  assert.equal(inbox.enabled, false);
  assert.equal(await inbox.publish(EXAMPLES.game), null);
  await inbox.startRun();
  await inbox.finishRun('success');
});

test('app: falha ao publicar ou encerrar lança erro, sem vazar a URL', async () => {
  const inbox = createInbox('gamer', { env, fetchImpl: failingFetch, retries: 0, log: quiet });
  await assert.rejects(inbox.publish(EXAMPLES.game), (error) => {
    assert.match(error.message, /publicar .* falhou: HTTP 500/);
    assert.doesNotMatch(error.message, /supabase\.co/);
    return true;
  });
  await assert.rejects(inbox.expire('game:1'), /encerrar game:1 falhou/);
});

test('app: registrar a execução só avisa', async () => {
  const lines = [];
  const inbox = createInbox('gamer', { env, fetchImpl: failingFetch, retries: 0, log: { log: (line) => lines.push(line) } });
  await inbox.startRun();
  await inbox.finishRun('failure');
  assert.equal(inbox.stats.errors, 2);
  assert.ok(lines.every((line) => line.startsWith('::warning::') && !line.includes(env.ALFREDOS_INGEST_SECRET)));
});

test('app: publicação que dá certo segue normal', async () => {
  const inbox = createInbox('gamer', { env, fetchImpl: okFetch, retries: 0, log: quiet });
  assert.deepEqual(await inbox.publish(EXAMPLES.game), { id: 'abc', created: true });
  assert.equal(inbox.stats.created, 1);
});
