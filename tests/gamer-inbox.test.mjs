import { test } from 'node:test';
import assert from 'node:assert/strict';

import { validateMessage } from '../supabase/functions/_shared/contract.mjs';
import { createInbox } from '../scripts/app-inbox.mjs';
import {
  buildGameMessage,
  cleanGameTitle,
  gameSourceKey,
  parseGamerPowerDate,
  syncGamesToApp
} from '../scripts/gamer-inbox.mjs';

const giveaway = (id, extra = {}) => ({
  id: Number(id),
  historyId: String(id),
  title: `Jogo ${id} (Epic Games) Giveaway`,
  worth: '$19.99',
  thumbnail: `https://www.gamerpower.com/offers/1/${id}.jpg`,
  image: `https://www.gamerpower.com/offers/1b/${id}.jpg`,
  description: 'Grab this game for free on the Epic Games Store!',
  open_giveaway: `https://www.gamerpower.com/open/jogo-${id}`,
  published_date: '2026-12-04 08:29:11',
  type: 'Game',
  platforms: 'PC, Epic Games Store',
  end_date: '2026-12-18 23:59:00',
  status: 'Active',
  ...extra
});

const silent = { log: () => {} };

function fakeInbox({ failPublish = new Set(), failExpire = new Set() } = {}) {
  const calls = { publish: [], expire: [] };
  return {
    calls,
    enabled: true,
    stats: {},
    async publish(message) {
      calls.publish.push(message.source_key);
      return failPublish.has(message.source_key) ? null : { id: 'x', created: true };
    },
    async expire(key) {
      calls.expire.push(key);
      return !failExpire.has(key);
    }
  };
}

test('oferta da GamerPower vira mensagem válida no contrato', () => {
  const message = buildGameMessage(giveaway(3806));
  const result = validateMessage(message);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(message.source_key, 'game:3806');
  assert.equal(message.title, 'Jogo 3806');
  assert.equal(message.payload.store, 'Epic Games Store');
  assert.equal(message.payload.thumbnail, 'https://www.gamerpower.com/offers/1b/3806.jpg');
  assert.equal(message.payload.ends_at, '2026-12-18T23:59:00.000Z');
  assert.equal(message.occurred_at, '2026-12-04T08:29:11.000Z');
});

test('campos ausentes, "N/A" e textos longos continuam dentro do contrato', () => {
  const message = buildGameMessage(giveaway(1, {
    end_date: 'N/A', published_date: '', image: '', description: 'a'.repeat(5000), platforms: null
  }));
  const result = validateMessage(message);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(message.payload.ends_at, null);
  assert.equal(message.payload.thumbnail, 'https://www.gamerpower.com/offers/1/1.jpg');
  assert.equal(message.summary.length, 2000);
});

test('títulos e chaves', () => {
  assert.equal(cleanGameTitle("Sorry We're Closed (Epic Games) Giveaway"), "Sorry We're Closed");
  assert.equal(cleanGameTitle('Giveaway'), 'Giveaway');
  assert.equal(gameSourceKey('steam:3712'), 'game:steam:3712');
  assert.match(gameSourceKey('https://www.gamerpower.com/open/x?y=1'), /^game:h-[0-9a-f]{32}$/);
  assert.equal(parseGamerPowerDate('N/A'), null);
  assert.equal(parseGamerPowerDate('lixo'), null);
});

test('sincroniza ofertas ativas e encerra as que acabaram ou sumiram', async () => {
  const now = new Date('2026-12-20T00:00:00Z');
  const state = {
    filePath: 'x',
    needsSave: false,
    games: {
      'game:1': { endsAt: '2026-12-25T00:00:00.000Z', expiredAt: null }, // sumiu da lista
      'game:2': { endsAt: '2026-12-19T00:00:00.000Z', expiredAt: null }, // passou da data
      'game:3': { endsAt: null, expiredAt: '2026-12-01T00:00:00.000Z' }, // já encerrado
      'game:4': { endsAt: null, expiredAt: '2026-09-01T00:00:00.000Z' } // velho: sai do estado
    }
  };
  const inbox = fakeInbox();
  const summary = await syncGamesToApp({ inbox, giveaways: [giveaway(2, { end_date: '2026-12-19 00:00:00' }), giveaway(5, { end_date: '2026-12-31 23:59:00' })], state, now });

  assert.deepEqual(inbox.calls.publish, ['game:2', 'game:5']);
  assert.deepEqual(inbox.calls.expire.sort(), ['game:1', 'game:2']);
  assert.equal(state.games['game:1'].expiredAt, now.toISOString());
  assert.equal(state.games['game:5'].expiredAt, null);
  assert.equal(state.games['game:4'], undefined);
  assert.equal(state.needsSave, true);
  assert.deepEqual(summary, { evaluated: 2, published: 2, skipped: 0 });
});

test('falha ao publicar não entra no estado; falha ao encerrar tenta de novo na próxima', async () => {
  const state = { filePath: 'x', needsSave: false, games: { 'game:9': { endsAt: null, expiredAt: null } } };
  const inbox = fakeInbox({ failPublish: new Set(['game:7']), failExpire: new Set(['game:9']) });
  const summary = await syncGamesToApp({ inbox, giveaways: [giveaway(7), giveaway(8)], state });

  assert.equal(state.games['game:7'], undefined);
  assert.ok(state.games['game:8']);
  assert.equal(state.games['game:9'].expiredAt, null);
  assert.equal(summary.skipped, 1);
});

test('lista vazia da GamerPower não encerra nada (pode ser falha da API)', async () => {
  const state = { filePath: 'x', needsSave: false, games: { 'game:1': { endsAt: null, expiredAt: null } } };
  const inbox = fakeInbox();
  await syncGamesToApp({ inbox, giveaways: [], state });
  assert.deepEqual(inbox.calls.expire, []);
});

test('sem secrets o app fica desligado e o estado não muda', async () => {
  const inbox = createInbox('gamer', { env: {}, log: silent });
  assert.equal(inbox.enabled, false);
  const state = { filePath: 'x', needsSave: false, games: {} };
  await syncGamesToApp({ inbox, giveaways: [giveaway(1)], state });
  assert.deepEqual(state.games, {});
  await inbox.startRun();
  await inbox.finishRun('success');
});

const env = { ALFREDOS_INGEST_URL: 'https://example.supabase.co/functions/v1/ingest', ALFREDOS_INGEST_SECRET: 'x'.repeat(64), GITHUB_RUN_ID: '42' };
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('inbox nunca lança e suspende o app após 2 falhas seguidas', async () => {
  let calls = 0;
  const lines = [];
  const inbox = createInbox('gamer', {
    env,
    retries: 0,
    log: { log: (line) => lines.push(line) },
    fetchImpl: async () => { calls += 1; return reply(503, { error: 'down' }); }
  });

  assert.equal(await inbox.publish(buildGameMessage(giveaway(1))), null);
  assert.equal(await inbox.publish(buildGameMessage(giveaway(2))), null);
  assert.equal(await inbox.publish(buildGameMessage(giveaway(3))), null);
  await inbox.finishRun('success');

  assert.equal(calls, 2);
  assert.equal(inbox.stats.errors, 2);
  assert.equal(inbox.stats.skipped, 2);
  assert.ok(lines.some((line) => line.startsWith('::warning::') && line.includes('HTTP 503')));
  assert.ok(lines.every((line) => !line.includes(env.ALFREDOS_INGEST_SECRET)));
});

test('inbox: 404 ao encerrar conta como em dia; run registra início e fim', async () => {
  const bodies = [];
  const inbox = createInbox('gamer', {
    env,
    retries: 0,
    log: silent,
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(init.body);
      bodies.push(body);
      if (body.op === 'expire') return reply(404, { error: 'not_found' });
      if (body.op === 'publish') return reply(200, { id: 'm1', created: true });
      return reply(200, { id: 'r1' });
    }
  });

  await inbox.startRun();
  assert.deepEqual(await inbox.publish(buildGameMessage(giveaway(1))), { id: 'm1', created: true });
  assert.equal(await inbox.expire('game:old'), true);
  await inbox.finishRun('success', { evaluated: 1, published: 1, skipped: 0 });

  const runs = bodies.filter((body) => body.op === 'run').map((body) => body.run);
  assert.equal(runs.length, 2);
  assert.equal(runs[0].status, 'running');
  assert.equal(runs[1].status, 'success');
  assert.equal(runs[1].run_id, runs[0].run_id);
  assert.equal(runs[1].published_count, 1);
  assert.deepEqual(runs[1].details, { evaluated: 1, published: 1, skipped: 0, errors: 0 });
  assert.equal(inbox.stats.errors, 0);
});
