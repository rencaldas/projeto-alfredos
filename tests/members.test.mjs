import { test } from 'node:test';
import assert from 'node:assert/strict';

import { handleMembers, MAX_MEMBERS_BODY } from '../supabase/functions/_shared/members-core.mjs';

const OWNER = '00000000-0000-4000-8000-00000000000a';
const FRIEND = '00000000-0000-4000-8000-00000000000b';
const PENDING = '00000000-0000-4000-8000-00000000000c';
const NEW = '00000000-0000-4000-8000-00000000000d';
const STEAM = '76561190000000002';
const OFF = { gamer: 'off', steam_id: null, jornalista: false, sentinela: false, secretario: false };

function fakeDeps({ fail = {}, ownerId = OWNER } = {}) {
  const calls = [];
  const logs = [];
  const call = (name, result) => async (...args) => {
    calls.push([name, ...args]);
    if (fail[name]) throw fail[name];
    return typeof result === 'function' ? result(...args) : result;
  };
  return {
    calls,
    logs,
    ownerId,
    users: async () => [
      { id: OWNER, email: 'dono@example.test', name: '', confirmed: true },
      { id: FRIEND, email: 'amigo@example.test', name: 'Amigo', confirmed: true },
      { id: PENDING, email: 'novo@example.test', name: '', confirmed: false }
    ],
    grants: async () => [{ member_id: PENDING, bot: 'gamer' }, { member_id: PENDING, bot: 'jornalista' }],
    accounts: async () => [{ user_id: FRIEND, steam_id: STEAM, active: true }, { user_id: PENDING, steam_id: null, active: false }],
    createLink: call('createLink', () => ({ id: NEW, token_hash: 'codigo' })),
    updateUser: call('updateUser'),
    saveAccess: call('saveAccess'),
    deleteUser: call('deleteUser'),
    log: (event) => logs.push(event)
  };
}
const send = (body, deps = fakeDeps(), userId = OWNER) => handleMembers({ method: 'POST', bodyText: JSON.stringify(body), userId }, deps);

test('members: só o dono usa, em qualquer operação', async () => {
  for (const op of ['list', 'invite', 'update', 'link', 'remove']) {
    const deps = fakeDeps();
    const body = { op, id: PENDING, email: 'x@example.test', name: '', access: OFF };
    assert.equal((await send(body, deps, FRIEND)).status, 403, op);
    assert.equal((await send(body, deps, null)).status, 401, op);
    assert.deepEqual(deps.calls, [], op);
  }
  assert.equal((await send({ op: 'list' }, fakeDeps({ ownerId: '' }), '')).status, 401);
  assert.equal((await send({ op: 'list' }, fakeDeps({ ownerId: '' }), FRIEND)).status, 403, 'sem dono configurado, ninguém entra');
});

test('members: lista todos menos o dono, com o acesso de cada um', async () => {
  const { status, body } = await send({ op: 'list' });
  assert.equal(status, 200);
  assert.deepEqual(body.people.map((person) => [person.id, person.access]), [
    [FRIEND, { ...OFF, gamer: 'own', steam_id: STEAM }],
    [PENDING, { ...OFF, gamer: 'shared', jornalista: true }]
  ]);
});

test('members: convite cria a conta, grava os acessos e devolve o código do link', async () => {
  const deps = fakeDeps();
  const result = await send({ op: 'invite', email: ' Maria@Example.test ', name: ' Maria ', access: { ...OFF, gamer: 'own', steam_id: STEAM } }, deps);
  assert.deepEqual(result, { status: 200, body: { id: NEW, step: 'invite', token_hash: 'codigo' } });
  assert.deepEqual(deps.calls, [
    ['createLink', 'invite', 'maria@example.test'],
    ['updateUser', NEW, { name: 'Maria' }],
    ['saveAccess', OWNER, NEW, { shared: [], ownGamer: true, steamId: STEAM }]
  ]);
  assert.ok(!/maria|codigo|0000/i.test(JSON.stringify(deps.logs)), 'o log não identifica ninguém');
});

test('members: e-mail repetido não vira convite nem troca de e-mail', async () => {
  const deps = fakeDeps();
  assert.equal((await send({ op: 'invite', email: 'AMIGO@example.test', access: OFF }, deps)).status, 409);
  assert.equal((await send({ op: 'update', id: PENDING, email: 'dono@example.test', access: OFF }, deps)).status, 409);
  assert.deepEqual(deps.calls, []);
});

test('members: se os acessos não gravarem, o convite é desfeito', async () => {
  const deps = fakeDeps({ fail: { saveAccess: new Error('banco fora') } });
  assert.equal((await send({ op: 'invite', email: 'maria@example.test', access: OFF }, deps)).status, 500);
  assert.deepEqual(deps.calls.at(-1), ['deleteUser', NEW]);
});

test('members: editar troca só o que mudou e sempre regrava os acessos', async () => {
  const deps = fakeDeps();
  const access = { ...OFF, gamer: 'shared', sentinela: true, steam_id: STEAM };
  assert.equal((await send({ op: 'update', id: FRIEND, email: 'amigo@example.test', name: 'Amigo', access }, deps)).status, 200);
  assert.deepEqual(deps.calls, [['saveAccess', OWNER, FRIEND, { shared: ['gamer', 'sentinela'], ownGamer: false, steamId: STEAM }]]);

  const renamed = fakeDeps();
  await send({ op: 'update', id: FRIEND, email: 'outro@example.test', name: '', access }, renamed);
  assert.deepEqual(renamed.calls[0], ['updateUser', FRIEND, { email: 'outro@example.test', name: '' }]);
});

test('members: o link é de convite para quem não entrou e de senha para quem já tem conta', async () => {
  const deps = fakeDeps();
  assert.equal((await send({ op: 'link', id: PENDING }, deps)).body.step, 'invite');
  assert.equal((await send({ op: 'link', id: FRIEND }, deps)).body.step, 'recovery');
  assert.deepEqual(deps.calls, [['createLink', 'invite', 'novo@example.test'], ['createLink', 'recovery', 'amigo@example.test']]);
});

test('members: remove a pessoa, nunca o dono nem quem não existe', async () => {
  const deps = fakeDeps();
  for (const op of ['remove', 'link', 'update']) {
    assert.equal((await send({ op, id: OWNER.toUpperCase(), email: 'x@example.test', access: OFF }, deps)).status, 403, op);
  }
  assert.equal((await send({ op: 'remove', id: NEW }, deps)).status, 404);
  assert.equal((await send({ op: 'remove', id: 'x' }, deps)).status, 422);
  assert.deepEqual(deps.calls, []);
  assert.equal((await send({ op: 'remove', id: FRIEND }, deps)).status, 200);
  assert.deepEqual(deps.calls, [['deleteUser', FRIEND]]);
});

test('members: recusa pedido malformado', async () => {
  const invite = (extra) => send({ op: 'invite', email: 'maria@example.test', access: OFF, ...extra });
  assert.equal((await handleMembers({ method: 'GET', bodyText: '', userId: OWNER }, fakeDeps())).status, 405);
  assert.equal((await handleMembers({ method: 'POST', bodyText: '{', userId: OWNER }, fakeDeps())).status, 400);
  assert.equal((await handleMembers({ method: 'POST', bodyText: 'x'.repeat(MAX_MEMBERS_BODY + 1), userId: OWNER }, fakeDeps())).status, 413);
  assert.equal((await send(null)).body.error, 'invalid_op');
  assert.equal((await send({ op: 'apagar-tudo' })).body.error, 'invalid_op');
  assert.equal((await invite({ email: 'sem-arroba' })).body.error, 'invalid_email');
  assert.equal((await invite({ name: 'x'.repeat(81) })).body.error, 'invalid_name');
  assert.equal((await invite({ access: undefined })).body.error, 'invalid_access');
  assert.equal((await invite({ access: { ...OFF, sentinela: 'sim' } })).body.error, 'invalid_access');
  assert.equal((await invite({ access: { ...OFF, steam_id: '123' } })).body.error, 'invalid_steam_id');
});
