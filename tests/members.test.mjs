import { test } from 'node:test';
import assert from 'node:assert/strict';

import { handleMembers, MAX_MEMBERS_BODY } from '../supabase/functions/_shared/members-core.mjs';

const OWNER = '00000000-0000-4000-8000-00000000000a';
const FRIEND = '00000000-0000-4000-8000-00000000000b';
const PENDING = '00000000-0000-4000-8000-00000000000c';
const NEW = '00000000-0000-4000-8000-00000000000d';
const STEAM = '76561190000000002';
const OFF = { gamer: 'off', steam_id: null, jornalista: 'off', jornalista_config: null, sentinela: false, tutor: false, secretario: 'off', secretario_config: null };
const JOB = { perfil: 'Editor de vídeo há dois anos, usa CapCut.', termos: ['editor de vídeo'], cidade: '', uf: '', ignorar: [] };
const accounts = (steam, { gamer = false, jornalista = null, secretario = null } = {}) => [
  { bot: 'gamer', active: gamer, steam_id: steam, settings: null },
  { bot: 'jornalista', active: Boolean(jornalista), steam_id: null, settings: jornalista },
  { bot: 'secretario', active: Boolean(secretario), steam_id: null, settings: secretario }
];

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
    accounts: async () => [
      { user_id: FRIEND, bot: 'gamer', steam_id: STEAM, active: true, settings: null },
      { user_id: FRIEND, bot: 'secretario', steam_id: null, active: true, settings: JOB },
      { user_id: PENDING, bot: 'gamer', steam_id: null, active: false, settings: null }
    ],
    view: call('view', { bots: ['gamer'], messages: [{ title: 'Vaga secreta' }], runs: [] }),
    createLink: call('createLink', () => ({ id: NEW, token_hash: 'codigo' })),
    updateUser: call('updateUser'),
    saveAccess: call('saveAccess'),
    signOutUser: call('signOutUser'),
    deleteUser: call('deleteUser'),
    log: (event) => logs.push(event)
  };
}
const send = (body, deps = fakeDeps(), userId = OWNER) => handleMembers({ method: 'POST', bodyText: JSON.stringify(body), userId }, deps);

test('members: só o dono usa, em qualquer operação', async () => {
  for (const op of ['list', 'view', 'invite', 'update', 'link', 'remove']) {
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
    [FRIEND, { ...OFF, gamer: 'own', steam_id: STEAM, secretario: 'own', secretario_config: JOB }],
    [PENDING, { ...OFF, gamer: 'shared', jornalista: 'shared' }]
  ]);
});

test('members: convite cria a conta, grava os acessos e devolve o código do link', async () => {
  const deps = fakeDeps();
  const result = await send({ op: 'invite', email: ' Maria@Example.test ', name: ' Maria ', access: { ...OFF, gamer: 'own', steam_id: STEAM } }, deps);
  assert.deepEqual(result, { status: 200, body: { id: NEW, step: 'invite', token_hash: 'codigo' } });
  assert.deepEqual(deps.calls, [
    ['createLink', 'invite', 'maria@example.test'],
    ['updateUser', NEW, { name: 'Maria' }],
    ['saveAccess', OWNER, NEW, { shared: [], accounts: accounts(STEAM, { gamer: true }) }]
  ]);
  assert.ok(!/maria|codigo|0000/i.test(JSON.stringify(deps.logs)), 'o log não identifica ninguém');
});

test('members: Secretário próprio leva o perfil da pessoa, e desligado guarda a configuração', async () => {
  const save = async (access) => {
    const deps = fakeDeps();
    const result = await send({ op: 'update', id: FRIEND, email: 'amigo@example.test', name: 'Amigo', access: { ...OFF, ...access } }, deps);
    return { result, saved: deps.calls.find(([name]) => name === 'saveAccess')?.[3], logs: JSON.stringify(deps.logs) };
  };
  const own = await save({ secretario: 'own', secretario_config: JOB, jornalista: 'shared' });
  assert.deepEqual(own.saved, { shared: ['jornalista'], accounts: accounts(null, { secretario: JOB }) });
  assert.ok(!/CapCut|vídeo/.test(own.logs), 'o log não leva o perfil');

  const paused = await save({ secretario_config: JOB });
  assert.deepEqual(paused.saved.accounts[2], { bot: 'secretario', active: false, steam_id: null, settings: JOB });

  assert.equal((await save({ secretario: 'own' })).result.body.error, 'invalid_job_settings');
  assert.equal((await save({ jornalista: 'own', jornalista_config: { interesses: 'x', assuntos: [] } })).result.body.error, 'invalid_news_settings');
  assert.equal((await save({ jornalista: true })).result.body.error, 'invalid_access');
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
  assert.deepEqual(deps.calls, [['saveAccess', OWNER, FRIEND, { shared: ['gamer', 'sentinela'], accounts: accounts(STEAM) }]]);

  const renamed = fakeDeps();
  await send({ op: 'update', id: FRIEND, email: 'outro@example.test', name: '', access }, renamed);
  const [signOut, change] = renamed.calls;
  assert.deepEqual(signOut, ['signOutUser', FRIEND]);
  const { password, ...rest } = change[2];
  assert.deepEqual([change[0], change[1], rest], ['updateUser', FRIEND, { email: 'outro@example.test', name: '' }]);
  assert.match(password, /^[0-9a-f]{64}$/, 'a senha antiga deixa de valer');
});

test('members: o Tutor liga e desliga por pessoa, e aparece na lista', async () => {
  const update = async (access) => {
    const deps = fakeDeps();
    const { status } = await send({ op: 'update', id: FRIEND, email: 'amigo@example.test', name: 'Amigo', access }, deps);
    return [status, deps.calls[0]?.[3].shared];
  };
  assert.deepEqual(await update({ ...OFF, tutor: true }), [200, ['tutor']]);
  assert.deepEqual(await update(OFF), [200, []]);
  const { tutor, ...old } = OFF;
  assert.deepEqual(await update(old), [200, []], 'app antigo, sem o campo');
  assert.deepEqual(await update({ ...OFF, tutor: 'sim' }), [422, undefined]);

  const list = await send({ op: 'list' }, { ...fakeDeps(), grants: async () => [{ member_id: FRIEND, bot: 'tutor' }] });
  assert.deepEqual(list.body.people.map((person) => person.access.tutor), [true, false]);
});

test('members: trocar o e-mail sem conseguir desconectar a pessoa não muda nada', async () => {
  const deps = fakeDeps({ fail: { signOutUser: new Error('banco fora') } });
  assert.equal((await send({ op: 'update', id: FRIEND, email: 'outro@example.test', name: 'Amigo', access: OFF }, deps)).status, 500);
  assert.deepEqual(deps.calls.map(([name]) => name), ['signOutUser']);
});

test('members: trocar só o nome não desconecta ninguém', async () => {
  const deps = fakeDeps();
  const result = await send({ op: 'update', id: FRIEND, email: 'amigo@example.test', name: 'Outro', access: OFF }, deps);
  assert.equal(result.body.signed_out, false);
  assert.deepEqual(deps.calls.map(([name]) => name), ['updateUser', 'saveAccess']);
});

test('members: o link é de convite para quem não entrou e de senha para quem já tem conta', async () => {
  const deps = fakeDeps();
  assert.equal((await send({ op: 'link', id: PENDING }, deps)).body.step, 'invite');
  assert.equal((await send({ op: 'link', id: FRIEND }, deps)).body.step, 'recovery');
  assert.deepEqual(deps.calls, [['createLink', 'invite', 'novo@example.test'], ['createLink', 'recovery', 'amigo@example.test']]);
});

test('members: ver como a pessoa só lê, e o log não leva o conteúdo', async () => {
  const deps = fakeDeps();
  const { status, body } = await send({ op: 'view', id: FRIEND }, deps);
  assert.equal(status, 200);
  assert.deepEqual(body.bots, ['gamer']);
  assert.deepEqual(deps.calls, [['view', FRIEND]]);
  assert.deepEqual(deps.logs, [{ event: 'members', op: 'view', status: 200 }]);
  assert.equal((await send({ op: 'view', id: NEW }, deps)).status, 404);
});

test('members: remove a pessoa, nunca o dono nem quem não existe', async () => {
  const deps = fakeDeps();
  for (const op of ['remove', 'link', 'update', 'view']) {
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
