import test from 'node:test';
import assert from 'node:assert/strict';

import { handleIngest } from '../supabase/functions/_shared/ingest-core.mjs';
import { validateRequest } from '../supabase/functions/_shared/contract.mjs';
import { failureData } from '../supabase/functions/_shared/push.mjs';
import { signBody } from '../supabase/functions/_shared/signature.mjs';
import { createInbox } from '../scripts/app-inbox.mjs';
import { runForAccounts } from '../scripts/contas.mjs';
import { createStateStore } from '../scripts/state-store.mjs';
import { loadWishlistState, saveWishlistState, syncWishlist } from '../scripts/wishlist.mjs';
import { EXAMPLES } from './fixtures/messages.mjs';

const SECRET = 'segredo-de-teste-com-mais-de-32-caracteres';
const OWNER = '00000000-0000-4000-8000-00000000000a';
const COUSIN = '00000000-0000-4000-8000-00000000000b';
const STRANGER = '00000000-0000-4000-8000-00000000000c';
const OWNER_STEAM = '76561190000000001';
const COUSIN_STEAM = '76561190000000002';
const env = { ALFREDOS_INGEST_URL: 'https://exemplo.supabase.co/functions/v1/ingest', ALFREDOS_INGEST_SECRET: SECRET, GITHUB_RUN_ID: '1' };
const quiet = { log() {}, warn() {}, error() {} };

function fakeDb({ accounts = [{ account: COUSIN, steam_id: COUSIN_STEAM }] } = {}) {
  const messages = [];
  const state = new Map();
  const runs = [];
  return {
    messages, state, runs,
    getAccounts: async (bot) => (bot === 'gamer' ? accounts : []),
    publish: async (owner, message) => { messages.push({ owner, title: message.title, offer: message.payload.offer }); return { id: `m${messages.length}`, created: true }; },
    expire: async () => ({ id: 'm1', changed: true }),
    getState: async (owner, bot, name) => state.get(`${owner}|${bot}|${name}`) ?? null,
    putState: async (owner, bot, name, value) => { state.set(`${owner}|${bot}|${name}`, value); },
    getFeedback: async (owner) => [{ title: `opinião de ${owner}`, vote: -1 }],
    putProfile: async () => {},
    recordRun: async (owner, run) => { runs.push([owner, run.status]); return { id: 'r1' }; }
  };
}

const viaIngest = (db) => async (url, init) => {
  const result = await handleIngest({ method: init.method, headers: init.headers, bodyText: init.body }, { secret: SECRET, ownerId: OWNER, db });
  return new Response(JSON.stringify(result.body), { status: result.status });
};

async function send(db, payload) {
  const bodyText = JSON.stringify(payload);
  return handleIngest({ method: 'POST', headers: await signBody(SECRET, bodyText), bodyText }, { secret: SECRET, ownerId: OWNER, db });
}

test('contrato: a conta é opcional, precisa ser um id e não vale para o Perfil', () => {
  const get = { op: 'state_get', bot: 'gamer', name: 'promocoes' };
  assert.equal(validateRequest(get).value.account, undefined);
  assert.equal(validateRequest({ ...get, account: COUSIN }).value.account, COUSIN);
  for (const account of ['', null, 'primo', 1, `${COUSIN}x`]) assert.equal(validateRequest({ ...get, account }).ok, false, String(account));
  assert.equal(validateRequest({ ...get, name: '../x', account: COUSIN }).ok, false);
  assert.equal(validateRequest({ op: 'profile_put', source: 'steam', value: {}, account: COUSIN }).ok, false);
  assert.equal(validateRequest({ op: 'accounts_get', bot: 'gamer' }).ok, true);
  assert.equal(validateRequest({ op: 'accounts_get', bot: 'gamer', account: COUSIN }).ok, false);
});

test('ingest: grava na conta pedida e recusa quem não está cadastrado ou outro bot', async () => {
  const db = fakeDb();
  assert.equal((await send(db, { op: 'publish', message: EXAMPLES.game })).status, 200);
  assert.equal((await send(db, { op: 'publish', message: EXAMPLES.game, account: COUSIN })).status, 200);
  assert.deepEqual(db.messages.map((m) => m.owner), [OWNER, COUSIN]);

  const refused = [
    { op: 'publish', message: EXAMPLES.game, account: STRANGER },
    { op: 'publish', message: EXAMPLES.job, account: COUSIN },
    { op: 'state_get', bot: 'sentinela', name: 'alertas-enviados', account: COUSIN },
    { op: 'feedback_get', bot: 'secretario', account: COUSIN }
  ];
  for (const request of refused) assert.deepEqual(await send(db, request), { status: 403, body: { error: 'unknown_account' } });
  assert.equal(db.messages.length, 2);

  const feedback = await send(db, { op: 'feedback_get', bot: 'gamer', account: COUSIN });
  assert.equal(feedback.body.opinions[0].title, `opinião de ${COUSIN}`);
});

test('gamer: cada conta recebe só a própria lista de desejos, com estado separado', async () => {
  const db = fakeDb();
  const fetchImpl = viaIngest(db);
  const games = { [OWNER_STEAM]: { appid: 10, name: 'Jogo do dono' }, [COUSIN_STEAM]: { appid: 20, name: 'Jogo do primo' } };
  const getJson = async (url) => {
    const steamid = /steamid=(\d+)/.exec(url)?.[1];
    if (steamid) return { response: { items: [{ appid: games[steamid].appid, priority: 0 }] } };
    const id = /appids=(\d+)/.exec(url)[1];
    const price = { currency: 'BRL', initial: 2000, final: 1000, discount_percent: 50, initial_formatted: 'R$ 20,00', final_formatted: 'R$ 10,00' };
    const name = Object.values(games).find((game) => String(game.appid) === id).name;
    return { [id]: { success: true, data: url.includes('filters=') ? { price_overview: price } : { name } } };
  };

  await runForAccounts({
    owner: { steamProfile: OWNER_STEAM },
    others: async () => (await createStateStore('gamer', { env, fetchImpl, log: quiet }).accounts())
      .map((item) => ({ account: item.account, steamProfile: item.steam_id })),
    run: async ({ account, steamProfile }) => {
      const inbox = createInbox('gamer', { env, fetchImpl, log: quiet, account });
      const state = await loadWishlistState(createStateStore('gamer', { env, fetchImpl, log: quiet, account }), 'lista-de-desejos');
      await inbox.startRun();
      await syncWishlist({ inbox, state, profile: steamProfile, getJson, log: quiet });
      await saveWishlistState(state);
      await inbox.finishRun('success');
    },
    log: quiet
  });

  assert.deepEqual(db.messages, [
    { owner: OWNER, title: 'Jogo do dono', offer: 'wishlist' },
    { owner: COUSIN, title: 'Jogo do primo', offer: 'wishlist' }
  ]);
  assert.deepEqual(Object.keys(db.state.get(`${OWNER}|gamer|lista-de-desejos`).games), ['10']);
  assert.deepEqual(Object.keys(db.state.get(`${COUSIN}|gamer|lista-de-desejos`).games), ['20']);
  assert.deepEqual(db.runs, [[OWNER, 'running'], [OWNER, 'success'], [COUSIN, 'running'], [COUSIN, 'success']]);
});

test('contas: uma falha não impede as outras, mas a execução termina em erro', async () => {
  const ran = [];
  const run = async ({ account }) => { ran.push(account); if (account !== COUSIN) throw new Error(`quebrou ${account}`); };
  await assert.rejects(
    runForAccounts({ owner: { account: OWNER }, others: async () => [{ account: STRANGER }, { account: COUSIN }], run, log: quiet }),
    /quebrou .*a$/
  );
  assert.deepEqual(ran, [OWNER, STRANGER, COUSIN]);
});

test('contas: com a ingest antiga ou fora do ar, segue só com o dono', async () => {
  const warnings = [];
  const store = createStateStore('gamer', {
    env, log: { warn: (text) => warnings.push(text) },
    fetchImpl: async () => new Response('{"error":"invalid_payload"}', { status: 422 })
  });
  assert.deepEqual(await store.accounts(), []);
  assert.match(warnings[0], /Seguindo só com a conta do dono/);
});

test('push: falha em outra conta avisa o dono com outro texto, sem dizer de quem é', () => {
  const data = failureData('gamer', { otherAccount: true });
  assert.equal(data.title, 'O Alfredo Gamer falhou em outra conta');
  assert.equal(data.kind, 'bot_failure');
});
