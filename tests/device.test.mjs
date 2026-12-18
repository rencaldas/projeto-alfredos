import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import { DEVICE_KEY_MS, handleDevice, sha256Hex } from '../supabase/functions/_shared/device-core.mjs';
import { failureData, previewText } from '../supabase/functions/_shared/push.mjs';

const ID = '7b1f0d5e-1111-4222-8333-944455556666';
const KEY = 'a'.repeat(64);
const TOKEN = 'token-do-aparelho-1234567890';
const JOB = { id: ID, bot: 'secretario', kind: 'job', title: 'Dev Front-end Júnior', summary: 'Resumo', payload: { company: 'Acme', score: 8, work_mode: 'Remoto' } };

function fakeDb({ message = JOB, lastSeenAt = new Date().toISOString() } = {}) {
  const calls = [];
  return {
    calls,
    async findDevice(token, hash) {
      calls.push(['device', token, hash]);
      return token === TOKEN && hash === createHash('sha256').update(KEY).digest('hex') ? { userId: 'u1', lastSeenAt } : null;
    },
    async findMessage(userId, id) { calls.push(['message', userId, id]); return userId === 'u1' && id === ID ? message : null; },
    async setState(userId, id, field, value) { calls.push(['state', userId, id, field, value]); return 1; }
  };
}
const call = (body, deps) => handleDevice({ method: 'POST', bodyText: JSON.stringify(body) }, deps);

test('device: hash da chave igual ao do banco (sha256 em hex)', async () => {
  assert.equal(await sha256Hex(KEY), createHash('sha256').update(KEY).digest('hex'));
});

test('device: marca como lida e salva só com token e chave certos', async () => {
  const db = fakeDb();
  const ok = await call({ token: TOKEN, key: KEY, op: 'state', message_id: ID, field: 'read', value: true }, db);
  assert.deepEqual(ok, { status: 200, body: { changed: 1 } });
  assert.deepEqual(db.calls.at(-1), ['state', 'u1', ID, 'read', true]);

  const wrongKey = await call({ token: TOKEN, key: 'b'.repeat(64), op: 'state', message_id: ID, field: 'read', value: true }, fakeDb());
  assert.equal(wrongKey.status, 401);
  const noKey = await call({ token: TOKEN, op: 'state', message_id: ID, field: 'read', value: true }, fakeDb());
  assert.equal(noKey.status, 401);
});

test('device: a chave de um aparelho parado há mais de 30 dias não vale', async () => {
  const body = { token: TOKEN, key: KEY, op: 'preview', message_id: ID };
  const seen = (age) => fakeDb({ lastSeenAt: new Date(Date.now() - age).toISOString() });
  assert.equal((await call(body, seen(DEVICE_KEY_MS - 60_000))).status, 200);
  const stale = seen(DEVICE_KEY_MS + 60_000);
  assert.equal((await call(body, stale)).status, 401);
  assert.deepEqual(stale.calls.map(([name]) => name), ['device'], 'nem procura a mensagem');
  assert.equal((await call(body, fakeDb({ lastSeenAt: null }))).status, 401);
});

test('device: não mexe em mensagem de outra pessoa nem aceita arquivar ou campo estranho', async () => {
  const other = await call({ token: TOKEN, key: KEY, op: 'state', message_id: '00000000-0000-4000-8000-000000000000', field: 'read', value: true }, fakeDb());
  assert.equal(other.status, 404);
  for (const field of ['archived', 'owner_id', undefined]) {
    const result = await call({ token: TOKEN, key: KEY, op: 'state', message_id: ID, field, value: true }, fakeDb());
    assert.equal(result.status, 422);
  }
  assert.equal((await call({ token: TOKEN, key: KEY, op: 'delete', message_id: ID }, fakeDb())).status, 422);
  assert.equal((await handleDevice({ method: 'GET', bodyText: '' }, fakeDb())).status, 405);
});

test('device: texto completo da vaga vai direto ao aparelho', async () => {
  const result = await call({ token: TOKEN, key: KEY, op: 'preview', message_id: ID }, fakeDb());
  assert.deepEqual(result, { status: 200, body: { title: 'Dev Front-end Júnior', body: 'Acme · aderência 8/10 · Remoto' } });
});

test('push: texto completo de alerta e aviso de falha sem detalhe', () => {
  assert.deepEqual(previewText({ kind: 'security_alert', title: 'lodash vulnerável', payload: { repository: 'rencaldas/app', severity: 'HIGH', dependency: 'lodash' } }),
    { title: 'lodash vulnerável', body: 'rencaldas/app · HIGH · lodash' });
  assert.deepEqual(failureData('secretario'), {
    message_id: '', bot: 'secretario', kind: 'bot_failure', priority: 'normal',
    title: 'O Alfredo Secretário falhou', body: 'A última execução deu erro. Toque para abrir o painel.', image: ''
  });
  assert.equal(failureData('outro'), null);
});
