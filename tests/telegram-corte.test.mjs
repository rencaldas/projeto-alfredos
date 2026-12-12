import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createInbox } from '../scripts/app-inbox.mjs';
import { telegramEnabled } from '../scripts/telegram.mjs';
import { EXAMPLES } from './fixtures/messages.mjs';

const env = {
  ALFREDOS_INGEST_URL: 'https://exemplo.supabase.co/functions/v1/ingest',
  ALFREDOS_INGEST_SECRET: 'x'.repeat(40),
  GITHUB_RUN_ID: '1'
};
const quiet = { log() {} };
const failingFetch = async () => new Response(JSON.stringify({ error: 'falhou' }), { status: 500 });
const okFetch = async () => new Response(JSON.stringify({ id: 'abc', created: true }), { status: 200 });

test('TELEGRAM_ENABLED: ligado por padrão, desligado só com valores explícitos', () => {
  assert.equal(telegramEnabled({}), true);
  assert.equal(telegramEnabled({ TELEGRAM_ENABLED: '' }), true);
  assert.equal(telegramEnabled({ TELEGRAM_ENABLED: 'true' }), true);
  assert.equal(telegramEnabled({ TELEGRAM_ENABLED: 'qualquer' }), true);
  for (const value of ['false', 'FALSE', ' false ', '0', 'off', 'no', 'nao']) {
    assert.equal(telegramEnabled({ TELEGRAM_ENABLED: value }), false, value);
  }
});

test('modo duplo: sem configuração o app fica desligado e nada lança erro', async () => {
  const inbox = createInbox('gamer', { env: {}, log: quiet });
  assert.equal(inbox.enabled, false);
  assert.equal(await inbox.publish(EXAMPLES.game), null);
});

test('modo estrito: faltar configuração do app derruba a execução', () => {
  assert.throws(() => createInbox('gamer', { env: {}, log: quiet, strict: true }), /ALFREDOS_INGEST_URL/);
  assert.throws(
    () => createInbox('gamer', { env: { ...env, ALFREDOS_INGEST_SECRET: 'curto' }, log: quiet, strict: true }),
    /configuração inválida/
  );
});

test('modo duplo: falha ao publicar só vira aviso', async () => {
  const inbox = createInbox('gamer', { env, fetchImpl: failingFetch, retries: 0, log: quiet });
  assert.equal(await inbox.publish(EXAMPLES.game), null);
  assert.equal(inbox.stats.errors, 1);
});

test('modo estrito: falha ao publicar ou encerrar lança erro, sem vazar a URL', async () => {
  const inbox = createInbox('gamer', { env, fetchImpl: failingFetch, retries: 0, log: quiet, strict: true });
  await assert.rejects(inbox.publish(EXAMPLES.game), (error) => {
    assert.match(error.message, /publicar .* falhou: HTTP 500/);
    assert.doesNotMatch(error.message, /supabase\.co/);
    return true;
  });
  await assert.rejects(inbox.expire('game:1'), /encerrar game:1 falhou/);
});

test('modo estrito: registrar a execução continua só avisando', async () => {
  const inbox = createInbox('gamer', { env, fetchImpl: failingFetch, retries: 0, log: quiet, strict: true });
  await inbox.startRun();
  await inbox.finishRun('failure');
  assert.equal(inbox.stats.errors, 2);
});

test('modo estrito: publicação que dá certo segue normal', async () => {
  const inbox = createInbox('gamer', { env, fetchImpl: okFetch, retries: 0, log: quiet, strict: true });
  assert.deepEqual(await inbox.publish(EXAMPLES.game), { id: 'abc', created: true });
  assert.equal(inbox.stats.created, 1);
});
