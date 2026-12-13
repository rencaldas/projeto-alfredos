import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { handleIngest } from '../supabase/functions/_shared/ingest-core.mjs';
import { validateRequest } from '../supabase/functions/_shared/contract.mjs';
import { signBody } from '../supabase/functions/_shared/signature.mjs';
import { createPublisher } from '../scripts/publisher.mjs';
import { createStateStore, memoryStore } from '../scripts/state-store.mjs';
import { loadHistory, markSent, saveHistory } from '../scripts/history.mjs';
import { loadAppState, saveAppState } from '../scripts/gamer-inbox.mjs';

const SECRET = 'segredo-de-teste-com-mais-de-32-caracteres';
const OWNER = '00000000-0000-4000-8000-00000000000a';
const URL_INGEST = 'https://exemplo.supabase.co/functions/v1/ingest';

function stateDb() {
  const rows = new Map();
  return {
    rows,
    getState: async (owner, bot, name) => rows.get(`${owner}|${bot}|${name}`) ?? null,
    putState: async (owner, bot, name, value) => { rows.set(`${owner}|${bot}|${name}`, value); }
  };
}

function viaIngest(db) {
  return async (url, init) => {
    const result = await handleIngest({ method: init.method, headers: init.headers, bodyText: init.body }, { secret: SECRET, ownerId: OWNER, db });
    return new Response(JSON.stringify(result.body), { status: result.status });
  };
}

test('contrato: state_get e state_put validam bot, nome e valor', () => {
  assert.equal(validateRequest({ op: 'state_get', bot: 'gamer', name: 'jogos-gratis' }).ok, true);
  assert.equal(validateRequest({ op: 'state_put', bot: 'gamer', name: 'jogos-gratis', value: { games: {} } }).ok, true);
  assert.equal(validateRequest({ op: 'state_get', bot: 'telegram', name: 'jogos-gratis' }).ok, false);
  assert.equal(validateRequest({ op: 'state_get', bot: 'gamer', name: '../segredo' }).ok, false);
  assert.equal(validateRequest({ op: 'state_put', bot: 'gamer', name: 'jogos-gratis', value: [1] }).ok, false);
  assert.equal(validateRequest({ op: 'state_put', bot: 'gamer', name: 'jogos-gratis' }).ok, false);
  assert.equal(validateRequest({ op: 'state_get', bot: 'gamer', name: 'jogos-gratis', extra: 1 }).ok, false);
});

test('ingest: grava e lê o estado, mesmo acima de 64 KB, e exige assinatura', async () => {
  const db = stateDb();
  const deps = { secret: SECRET, ownerId: OWNER, db };
  const sign = async (payload) => { const bodyText = JSON.stringify(payload); return { method: 'POST', headers: await signBody(SECRET, bodyText), bodyText }; };

  const empty = await handleIngest(await sign({ op: 'state_get', bot: 'jornalista', name: 'noticias-avaliadas' }), deps);
  assert.deepEqual(empty, { status: 200, body: { value: null } });

  const big = { sent: Array.from({ length: 5000 }, (_, i) => `https://exemplo.com/noticia/${i}/um-titulo-bem-comprido`) };
  const put = await handleIngest(await sign({ op: 'state_put', bot: 'jornalista', name: 'noticias-avaliadas', value: big }), deps);
  assert.equal(put.status, 200);
  const read = await handleIngest(await sign({ op: 'state_get', bot: 'jornalista', name: 'noticias-avaliadas' }), deps);
  assert.equal(read.body.value.sent.length, 5000);

  const unsigned = { method: 'POST', headers: {}, bodyText: JSON.stringify({ op: 'state_get', bot: 'gamer', name: 'promocoes' }) };
  assert.equal((await handleIngest(unsigned, deps)).status, 401);
});

test('store: lê do Supabase, cai no arquivo antigo só quando não há estado e respeita o modo teste', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'alfredos-'));
  const legacy = join(dir, 'antigo.json');
  await writeFile(legacy, JSON.stringify({ sent: ['velho'] }));
  const db = stateDb();
  const env = { ALFREDOS_INGEST_URL: URL_INGEST, ALFREDOS_INGEST_SECRET: SECRET };

  const store = createStateStore('jornalista', { env, fetchImpl: viaIngest(db) });
  const history = await loadHistory(store, 'noticias-avaliadas', legacy);
  assert.deepEqual(history.sent, ['velho'], 'migra do arquivo antigo na primeira vez');
  markSent(history, 'novo');
  await saveHistory(history);
  assert.deepEqual(db.rows.get(`${OWNER}|jornalista|noticias-avaliadas`), { sent: ['velho', 'novo'] });

  await writeFile(legacy, JSON.stringify({ sent: ['ignorado'] }));
  const again = await loadHistory(store, 'noticias-avaliadas', legacy);
  assert.deepEqual(again.sent, ['velho', 'novo'], 'depois de migrado, o arquivo não é mais lido');

  const dry = createStateStore('jornalista', { env, fetchImpl: viaIngest(db), dryRun: true });
  assert.equal(await dry.save('noticias-avaliadas', { sent: [] }), false);
  assert.deepEqual(db.rows.get(`${OWNER}|jornalista|noticias-avaliadas`).sent, ['velho', 'novo']);

  const offline = createStateStore('jornalista', { env: {} });
  assert.deepEqual(await offline.load('x', legacy), { sent: ['ignorado'] });
  assert.equal(await offline.load('x', join(dir, 'nao-existe.json')), null);
});

test('store: falha de leitura derruba a execução em vez de recomeçar do zero', async () => {
  const env = { ALFREDOS_INGEST_URL: URL_INGEST, ALFREDOS_INGEST_SECRET: SECRET };
  const store = createStateStore('gamer', { env, fetchImpl: async () => new Response('{}', { status: 401 }) });
  await assert.rejects(store.load('promocoes'), /não consegui ler "promocoes": HTTP 401/);
});

test('publisher: recusa estado acima do limite antes de enviar', async () => {
  let calls = 0;
  const publisher = createPublisher({ url: URL_INGEST, secret: SECRET, fetchImpl: async () => { calls += 1; return new Response('{}'); } });
  await assert.rejects(publisher.putState('gamer', 'promocoes', { blob: 'x'.repeat(800 * 1024) }), /grande demais/);
  assert.equal(calls, 0);
});

test('Gamer: estado dos jogos grátis vai e volta pelo store', async () => {
  const store = memoryStore({ 'jogos-gratis': { games: { 'game:1': { endsAt: null, expiredAt: null } } } });
  const state = await loadAppState(store, 'jogos-gratis');
  assert.deepEqual(Object.keys(state.games), ['game:1']);
  state.games['game:2'] = { endsAt: null, expiredAt: null };
  state.needsSave = true;
  await saveAppState(state);
  assert.deepEqual(Object.keys(store.data.get('jogos-gratis').games), ['game:1', 'game:2']);
});
