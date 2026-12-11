// Testa a migração da caixa de entrada num Postgres real (PGlite), simulando
// os papéis do Supabase: anon, authenticated (com auth.uid()) e service_role.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const USER_A = '00000000-0000-4000-8000-00000000000a';
const USER_B = '00000000-0000-4000-8000-00000000000b';

// O mínimo do ambiente Supabase de que a migração depende.
const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  create publication supabase_realtime;
  insert into auth.users (id, email) values ('${USER_A}', 'a@example.test'), ('${USER_B}', 'b@example.test');
`;

async function freshDatabase() {
  const db = new PGlite();
  await db.exec(SUPABASE_STUB);
  const dir = new URL('../supabase/migrations/', import.meta.url);
  for (const file of (await readdir(dir)).filter((name) => name.endsWith('.sql')).sort()) {
    await db.exec(await readFile(new URL(file, dir), 'utf8'));
  }
  return db;
}

/** Executa como um papel do Supabase; `user` define auth.uid(). */
async function as(db, role, user, fn) {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${user ?? ''}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

async function ingest(db, owner, sourceKey, extra = {}) {
  const { rows } = await db.query(
    `select * from public.ingest_message($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10)`,
    [owner, extra.bot ?? 'gamer', extra.kind ?? 'game', sourceKey, extra.title ?? 'Jogo grátis', 'Resumo',
      JSON.stringify(extra.payload ?? { url: 'https://store.example/jogo' }), 'normal', null, 1]
  );
  return rows[0];
}

test('ingest_message é idempotente pela source_key', async () => {
  const db = await freshDatabase();
  const first = await as(db, 'service_role', null, () => ingest(db, USER_A, 'game:123'));
  const second = await as(db, 'service_role', null, () => ingest(db, USER_A, 'game:123', { title: 'Outro título' }));
  assert.equal(first.created, true);
  assert.equal(second.created, false);
  assert.equal(second.message_id, first.message_id);
  const { rows } = await db.query('select count(*)::int as n, max(title) as title from public.messages');
  assert.deepEqual(rows[0], { n: 1, title: 'Jogo grátis' });
});

test('cada dono só enxerga as próprias mensagens; anônimo não enxerga nada', async () => {
  const db = await freshDatabase();
  await as(db, 'service_role', null, async () => {
    await ingest(db, USER_A, 'game:a1');
    await ingest(db, USER_B, 'game:b1');
  });

  const fromA = await as(db, 'authenticated', USER_A, () => db.query('select source_key from public.inbox'));
  assert.deepEqual(fromA.rows.map((row) => row.source_key), ['game:a1']);

  const fromB = await as(db, 'authenticated', USER_B, () => db.query('select source_key from public.messages'));
  assert.deepEqual(fromB.rows.map((row) => row.source_key), ['game:b1']);

  await assert.rejects(as(db, 'anon', null, () => db.query('select * from public.messages')), /permission denied/);
  await assert.rejects(as(db, 'anon', null, () => db.query('select * from public.inbox')), /permission denied/);
});

test('usuário logado não cria nem edita conteúdo e não chama as funções de ingestão', async () => {
  const db = await freshDatabase();
  const { message_id: id } = await as(db, 'service_role', null, () => ingest(db, USER_A, 'game:a1'));

  await assert.rejects(
    as(db, 'authenticated', USER_A, () => db.query(
      `insert into public.messages (owner_id, bot, kind, source_key, title) values ($1, 'gamer', 'game', 'game:fake', 'x')`, [USER_A])),
    /permission denied/
  );
  await assert.rejects(
    as(db, 'authenticated', USER_A, () => db.query(`update public.messages set title = 'hack' where id = $1`, [id])),
    /permission denied/
  );
  await assert.rejects(as(db, 'authenticated', USER_A, () => ingest(db, USER_A, 'game:fake')), /permission denied/);
  await assert.rejects(
    as(db, 'authenticated', USER_A, () => db.query(`select * from public.expire_message($1, 'gamer', 'game:a1')`, [USER_A])),
    /permission denied/
  );
});

test('set_message_state marca, desmarca e respeita o dono', async () => {
  const db = await freshDatabase();
  const a = await as(db, 'service_role', null, () => ingest(db, USER_A, 'game:a1'));
  const b = await as(db, 'service_role', null, () => ingest(db, USER_B, 'game:b1'));

  const changed = await as(db, 'authenticated', USER_A, () =>
    db.query(`select public.set_message_state($1::uuid[], 'read', true) as n`, [[a.message_id, b.message_id]]));
  assert.equal(changed.rows[0].n, 1, 'a mensagem de outro dono é ignorada');

  await as(db, 'authenticated', USER_A, () => db.query(`select public.set_message_state($1::uuid[], 'saved', true)`, [[a.message_id]]));
  let state = await as(db, 'authenticated', USER_A, () => db.query('select read_at, saved_at, archived_at from public.inbox'));
  assert.ok(state.rows[0].read_at && state.rows[0].saved_at);
  assert.equal(state.rows[0].archived_at, null);

  await as(db, 'authenticated', USER_A, () => db.query(`select public.set_message_state($1::uuid[], 'read', false)`, [[a.message_id]]));
  state = await as(db, 'authenticated', USER_A, () => db.query('select read_at, saved_at from public.inbox'));
  assert.equal(state.rows[0].read_at, null);
  assert.ok(state.rows[0].saved_at, 'desmarcar lida não mexe em salva');

  const fromB = await as(db, 'authenticated', USER_B, () => db.query('select count(*)::int as n from public.message_state'));
  assert.equal(fromB.rows[0].n, 0, 'o estado de A é invisível para B');

  await assert.rejects(
    as(db, 'authenticated', USER_A, () => db.query(`select public.set_message_state($1::uuid[], 'title', true)`, [[a.message_id]])),
    /campo inválido/
  );
  await assert.rejects(
    as(db, 'anon', null, () => db.query(`select public.set_message_state($1::uuid[], 'read', true)`, [[a.message_id]])),
    /permission denied/
  );
});

test('usuário não consegue gravar estado em mensagem de outro dono diretamente', async () => {
  const db = await freshDatabase();
  const b = await as(db, 'service_role', null, () => ingest(db, USER_B, 'game:b1'));
  await assert.rejects(
    as(db, 'authenticated', USER_A, () => db.query(
      `insert into public.message_state (user_id, message_id, read_at) values ($1, $2, now())`, [USER_A, b.message_id])),
    /row-level security/
  );
});

test('expire_message encerra uma vez e é idempotente', async () => {
  const db = await freshDatabase();
  await as(db, 'service_role', null, () => ingest(db, USER_A, 'game:a1'));
  const expire = () => as(db, 'service_role', null, () =>
    db.query(`select * from public.expire_message($1, 'gamer', 'game:a1')`, [USER_A]));
  assert.equal((await expire()).rows[0].changed, true);
  assert.equal((await expire()).rows[0].changed, false);
  const missing = await as(db, 'service_role', null, () =>
    db.query(`select * from public.expire_message($1, 'gamer', 'game:nao-existe')`, [USER_A]));
  assert.equal(missing.rows[0].message_id, null);
  const { rows } = await db.query('select status from public.messages');
  assert.equal(rows[0].status, 'expired');
});

test('record_bot_run abre e fecha uma execução sem duplicar', async () => {
  const db = await freshDatabase();
  const run = (status, finished, count, details) => as(db, 'service_role', null, () => db.query(
    `select public.record_bot_run($1, 'jornalista', 'gh-42', '2026-12-10T10:00:00Z', $2, $3, $4, $5::jsonb) as id`,
    [USER_A, finished, status, count, JSON.stringify(details)]));
  const opened = await run('running', null, 0, { evaluated: 10 });
  const closed = await run('success', '2026-12-10T10:02:00Z', 3, { published: 3 });
  assert.equal(closed.rows[0].id, opened.rows[0].id);
  const { rows } = await db.query('select status, published_count, details, finished_at from public.bot_runs');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'success');
  assert.equal(rows[0].published_count, 3);
  assert.deepEqual(rows[0].details, { evaluated: 10, published: 3 });
  assert.ok(rows[0].finished_at);
});

test('restrições do banco barram payload que não é objeto e títulos vazios', async () => {
  const db = await freshDatabase();
  await assert.rejects(as(db, 'service_role', null, () => ingest(db, USER_A, 'game:x', { payload: [1, 2] })), /check/);
  await assert.rejects(as(db, 'service_role', null, () => ingest(db, USER_A, 'game:y', { title: '' })), /check/);
});

test('tempo real publica as três tabelas do app e a migração pode rodar de novo', async () => {
  const db = await freshDatabase();
  const realtime = new URL('../supabase/migrations/20261211221721_inbox_realtime.sql', import.meta.url);
  await db.exec(await readFile(realtime, 'utf8'));
  const { rows } = await db.query(
    "select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by tablename"
  );
  assert.deepEqual(rows.map((r) => r.tablename), ['bot_runs', 'message_state', 'messages']);
});
