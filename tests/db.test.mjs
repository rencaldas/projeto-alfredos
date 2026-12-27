import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const USER_A = '00000000-0000-4000-8000-00000000000a';
const USER_B = '00000000-0000-4000-8000-00000000000b';

const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_app_meta_data jsonb not null default '{}'::jsonb);
  create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users (id) on delete cascade, created_at timestamptz default now(), updated_at timestamptz);
  create table auth.one_time_tokens (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users (id) on delete cascade);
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

test('tempo real publica as tabelas do app e a migração pode rodar de novo', async () => {
  const db = await freshDatabase();
  const realtime = new URL('../supabase/migrations/20261211221721_inbox_realtime.sql', import.meta.url);
  await db.exec(await readFile(realtime, 'utf8'));
  const { rows } = await db.query(
    "select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by tablename"
  );
  assert.deepEqual(rows.map((r) => r.tablename), ['bot_runs', 'job_applications', 'message_state', 'messages']);
});

test('estado dos bots: só a service_role lê e grava', async () => {
  const db = await freshDatabase();
  await as(db, 'service_role', null, () => db.query(
    `insert into public.bot_state (owner_id, bot, name, value) values ($1, 'jornalista', 'noticias-avaliadas', $2::jsonb)`,
    [USER_A, JSON.stringify({ sent: ['a'] })]));
  await as(db, 'service_role', null, () => db.query(
    `insert into public.bot_state (owner_id, bot, name, value) values ($1, 'jornalista', 'noticias-avaliadas', $2::jsonb)
     on conflict (owner_id, bot, name) do update set value = excluded.value`,
    [USER_A, JSON.stringify({ sent: ['a', 'b'] })]));
  const { rows } = await as(db, 'service_role', null, () => db.query('select value from public.bot_state'));
  assert.deepEqual(rows[0].value, { sent: ['a', 'b'] });

  await assert.rejects(as(db, 'authenticated', USER_A, () => db.query('select * from public.bot_state')), /permission denied/);
  await assert.rejects(as(db, 'anon', null, () => db.query('select * from public.bot_state')), /permission denied/);
  await assert.rejects(as(db, 'service_role', null, () => db.query(
    `insert into public.bot_state (owner_id, bot, name, value) values ($1, 'gamer', 'Nome Inválido', '{}')`, [USER_A])), /check/);
  await assert.rejects(as(db, 'service_role', null, () => db.query(
    `insert into public.bot_state (owner_id, bot, name, value) values ($1, 'gamer', 'lista', '[1]')`, [USER_A])), /check/);
});

test('candidaturas: o dono marca, muda e remove; aparece na caixa', async () => {
  const db = await freshDatabase();
  const job = await as(db, 'service_role', null, () => ingest(db, USER_A, 'job:abc', { bot: 'secretario', kind: 'job', payload: { company: 'Acme', score: 8, reason: 'ok' } }));
  const set = (user, status) => as(db, 'authenticated', user, () =>
    db.query('select public.set_job_application($1, $2)', [job.message_id, status]));
  const view = () => as(db, 'authenticated', USER_A, () =>
    db.query('select application_status, applied_at, application_status_at from public.inbox'));

  await set(USER_A, 'applied');
  let { rows } = await view();
  assert.equal(rows[0].application_status, 'applied');
  const appliedAt = rows[0].applied_at;

  await set(USER_A, 'interview');
  ({ rows } = await view());
  assert.equal(rows[0].application_status, 'interview');
  assert.equal(String(rows[0].applied_at), String(appliedAt), 'a data da candidatura não muda com o status');

  const fromB = await as(db, 'authenticated', USER_B, () => db.query('select count(*)::int as n from public.job_applications'));
  assert.equal(fromB.rows[0].n, 0);
  await assert.rejects(set(USER_B, 'applied'), /row-level security/);

  await set(USER_A, null);
  ({ rows } = await view());
  assert.equal(rows[0].application_status, null);
});

test('candidaturas: só em vagas, nunca em outros tipos de mensagem', async () => {
  const db = await freshDatabase();
  const game = await as(db, 'service_role', null, () => ingest(db, USER_A, 'game:1'));
  await assert.rejects(as(db, 'authenticated', USER_A, () =>
    db.query(`select public.set_job_application($1, 'applied')`, [game.message_id])), /row-level security/);
  await assert.rejects(as(db, 'anon', null, () =>
    db.query(`select public.set_job_application($1, 'applied')`, [game.message_id])), /permission denied/);
});

test('perfil: cada dono lê e edita só o próprio perfil; anônimo não vê nada', async () => {
  const db = await freshDatabase();
  const upsert = (user, name) => as(db, 'authenticated', user, () => db.query(
    `insert into public.profiles (user_id, display_name, links) values ($1, $2, $3::jsonb)
     on conflict (user_id) do update set display_name = excluded.display_name, links = excluded.links`,
    [user, name, JSON.stringify([{ kind: 'github', url: 'https://github.com/dev' }])]));

  await upsert(USER_A, 'Dev A');
  await upsert(USER_A, 'Dev A editado');
  await upsert(USER_B, 'Dev B');
  const fromA = await as(db, 'authenticated', USER_A, () => db.query('select display_name from public.profiles'));
  assert.deepEqual(fromA.rows, [{ display_name: 'Dev A editado' }]);

  await assert.rejects(as(db, 'authenticated', USER_A, () =>
    db.query(`insert into public.profiles (user_id, display_name) values ($1, 'intruso')`, [USER_B])), /row-level security/);
  await assert.rejects(as(db, 'authenticated', USER_A, () =>
    db.query(`insert into public.profiles (user_id, links) values ($1, '{"a":1}'::jsonb) on conflict (user_id) do update set links = excluded.links`, [USER_A])), /check constraint/);
  await assert.rejects(as(db, 'anon', null, () => db.query('select * from public.profiles')), /permission denied/);
});

test('perfil: posts do LinkedIn só com urn válida, por dono, sem repetir', async () => {
  const db = await freshDatabase();
  const add = (user, urn, url = 'https://www.linkedin.com/feed/update/' + urn) => as(db, 'authenticated', user, () =>
    db.query(`insert into public.linkedin_posts (user_id, urn, url) values ($1, $2, $3)`, [user, urn, url]));

  await add(USER_A, 'urn:li:activity:7123456789012345678');
  await assert.rejects(add(USER_A, 'urn:li:activity:7123456789012345678'), /duplicate key/);
  await assert.rejects(add(USER_A, 'urn:li:activity:abc'), /check constraint/);
  await assert.rejects(add(USER_A, 'urn:li:share:7123456789012345679', 'https://evil.example/post'), /check constraint/);
  await assert.rejects(add(USER_B, 'urn:li:share:7123456789012345679').then(() =>
    as(db, 'authenticated', USER_B, () => db.query(`insert into public.linkedin_posts (user_id, urn, url) values ($1, 'urn:li:share:7123456789012345670', 'https://www.linkedin.com/x')`, [USER_A]))), /row-level security/);

  const fromB = await as(db, 'authenticated', USER_B, () => db.query('select urn from public.linkedin_posts'));
  assert.deepEqual(fromB.rows, [{ urn: 'urn:li:share:7123456789012345679' }]);
  const removed = await as(db, 'authenticated', USER_B, () => db.query(`delete from public.linkedin_posts where urn like 'urn:li:activity:%'`));
  assert.equal(removed.affectedRows, 0, 'B não apaga o post de A');
});

test('perfil: só o service_role grava a foto do GitHub e da Steam; o dono só lê', async () => {
  const db = await freshDatabase();
  await as(db, 'service_role', null, () => db.query(
    `insert into public.profile_snapshots (owner_id, source, data) values ($1, 'github', '{"login":"dev"}'::jsonb)`, [USER_A]));

  const fromA = await as(db, 'authenticated', USER_A, () => db.query('select source, data from public.profile_snapshots'));
  assert.deepEqual(fromA.rows, [{ source: 'github', data: { login: 'dev' } }]);
  const fromB = await as(db, 'authenticated', USER_B, () => db.query('select count(*)::int as n from public.profile_snapshots'));
  assert.equal(fromB.rows[0].n, 0);

  await assert.rejects(as(db, 'authenticated', USER_A, () => db.query(
    `insert into public.profile_snapshots (owner_id, source, data) values ($1, 'steam', '{}'::jsonb)`, [USER_A])), /permission denied/);
  await assert.rejects(as(db, 'authenticated', USER_A, () => db.query(`update public.profile_snapshots set data = '{}'::jsonb`)), /permission denied/);
  await assert.rejects(as(db, 'service_role', null, () => db.query(
    `insert into public.profile_snapshots (owner_id, source, data) values ($1, 'twitter', '{}'::jsonb)`, [USER_A])), /check constraint/);
});

test('perfil: no máximo 100 posts do LinkedIn por dono', async () => {
  const db = await freshDatabase();
  await as(db, 'service_role', null, () => db.query(
    `insert into public.linkedin_posts (user_id, urn, url)
     select $1, 'urn:li:activity:' || (7000000000000000000 + n)::text, 'https://www.linkedin.com/x' from generate_series(1, 100) n`, [USER_A]));
  await assert.rejects(as(db, 'authenticated', USER_A, () => db.query(
    `insert into public.linkedin_posts (user_id, urn, url) values ($1, 'urn:li:share:7999999999999999999', 'https://www.linkedin.com/x')`, [USER_A])), /limite de 100/);
});

test('acesso compartilhado: só os bots autorizados, com estado e candidaturas próprios', async () => {
  const db = await freshDatabase();
  const ids = await as(db, 'service_role', null, async () => {
    const gamer = await ingest(db, USER_A, 'game:shared', { bot: 'gamer', kind: 'game' });
    const journalist = await ingest(db, USER_A, 'news:shared', { bot: 'jornalista', kind: 'news' });
    const secretary = await ingest(db, USER_A, 'job:shared', { bot: 'secretario', kind: 'job' });
    const sentinel = await ingest(db, USER_A, 'security:private', { bot: 'sentinela', kind: 'security_alert' });
    await db.query(`insert into public.profiles (user_id, display_name) values ($1, 'Perfil privado')`, [USER_A]);
    await db.query(
      `insert into public.bot_state (owner_id, bot, name, value) values ($1, 'sentinela', 'alertas-enviados', '{}'::jsonb)`,
      [USER_A]
    );
    for (const bot of ['gamer', 'jornalista', 'secretario', 'sentinela']) {
      await db.query(
        `select public.record_bot_run($1, $2, $3, now(), now(), 'success', 1, '{}'::jsonb)`,
        [USER_A, bot, `run:${bot}`]
      );
    }
    await db.query(
      `insert into public.bot_access (owner_id, member_id, bot)
       values ($1, $2, 'gamer'), ($1, $2, 'jornalista'), ($1, $2, 'secretario')`,
      [USER_A, USER_B]
    );
    return {
      gamer: gamer.message_id,
      journalist: journalist.message_id,
      secretary: secretary.message_id,
      sentinel: sentinel.message_id
    };
  });

  const access = await as(db, 'authenticated', USER_B, () => db.query(
    'select is_owner, array_to_json(bots) as bots from public.my_bot_access()'
  ));
  assert.equal(access.rows[0].is_owner, false);
  assert.deepEqual(access.rows[0].bots.sort(), ['gamer', 'jornalista', 'secretario']);

  const visible = await as(db, 'authenticated', USER_B, () => db.query('select bot from public.inbox'));
  assert.deepEqual(visible.rows.map((row) => row.bot).sort(), ['gamer', 'jornalista', 'secretario']);
  const runs = await as(db, 'authenticated', USER_B, () => db.query('select bot from public.bot_runs'));
  assert.deepEqual(runs.rows.map((row) => row.bot).sort(), ['gamer', 'jornalista', 'secretario']);

  await as(db, 'authenticated', USER_B, () =>
    db.query(`select public.set_message_state($1::uuid[], 'read', true)`, [[ids.gamer]]));
  await as(db, 'authenticated', USER_B, () =>
    db.query(`select public.set_message_state($1::uuid[], 'read', true)`, [[ids.sentinel]]));
  const state = await as(db, 'authenticated', USER_B, () => db.query(
    `select read_at from public.inbox where id = $1`, [ids.gamer]));
  assert.ok(state.rows[0].read_at);
  const privateState = await as(db, 'authenticated', USER_B, () => db.query(
    `select count(*)::int as n from public.message_state where user_id = $1 and message_id = $2`, [USER_B, ids.sentinel]));
  assert.equal(privateState.rows[0].n, 0);

  const deviceState = await as(db, 'service_role', null, () =>
    db.query(`select public.set_message_state_for($1, $2::uuid[], 'saved', true) as n`, [USER_B, [ids.secretary]]));
  assert.equal(deviceState.rows[0].n, 1);

  await as(db, 'authenticated', USER_B, () =>
    db.query(`select public.set_job_application($1, 'applied')`, [ids.secretary]));
  const application = await as(db, 'authenticated', USER_B, () => db.query(
    `select application_status from public.inbox where id = $1`, [ids.secretary]));
  assert.equal(application.rows[0].application_status, 'applied');

  const ownerVisible = await as(db, 'authenticated', USER_A, () => db.query('select bot from public.inbox'));
  assert.deepEqual(ownerVisible.rows.map((row) => row.bot).sort(), ['gamer', 'jornalista', 'secretario', 'sentinela']);
  const privateProfile = await as(db, 'authenticated', USER_B, () => db.query('select * from public.profiles'));
  assert.equal(privateProfile.rows.length, 0);
  await assert.rejects(as(db, 'authenticated', USER_B, () => db.query('select * from public.bot_state')), /permission denied/);

  await assert.rejects(as(db, 'authenticated', USER_B, () => db.query(
    `insert into public.bot_access (owner_id, member_id, bot) values ($1, $2, 'sentinela')`, [USER_A, USER_B]
  )), /permission denied/);
});

test('acesso compartilhado: conta comum não cria, muda nem apaga acessos, nem em nome próprio', async () => {
  const db = await freshDatabase();
  await db.query(`insert into public.bot_access (owner_id, member_id, bot) values ($1, $2, 'gamer')`, [USER_A, USER_B]);
  for (const [user, sql, params] of [
    [USER_B, `insert into public.bot_access (owner_id, member_id, bot) values ($1, $2, 'gamer')`, [USER_B, USER_A]],
    [USER_A, `insert into public.bot_access (owner_id, member_id, bot) values ($1, $2, 'sentinela')`, [USER_A, USER_B]],
    [USER_A, `update public.bot_access set bot = 'sentinela'`, []],
    [USER_A, 'delete from public.bot_access', []]
  ]) {
    await assert.rejects(as(db, 'authenticated', user, () => db.query(sql, params)), /permission denied/, sql);
  }
  const own = await as(db, 'authenticated', USER_B, () => db.query('select bot from public.bot_access'));
  assert.deepEqual(own.rows, [{ bot: 'gamer' }], 'quem recebeu continua vendo o próprio acesso');
});

test('trocar a senha: revoke_other_devices apaga os outros aparelhos da pessoa e mantém o atual', async () => {
  const db = await freshDatabase();
  const token = (name) => `token-do-aparelho-${name}`;
  for (const [user, name] of [[USER_A, 'a1'], [USER_A, 'a2'], [USER_A, 'a3'], [USER_B, 'b1']]) {
    await as(db, 'authenticated', user, () => db.query('select public.register_device($1)', [token(name)]));
  }
  const left = async () => (await db.query('select token from public.devices order by token')).rows.map((row) => row.token);
  const revoke = (user, keep) => as(db, 'authenticated', user, () => db.query('select public.revoke_other_devices($1) as n', [keep]));

  assert.equal((await revoke(USER_A, token('a2'))).rows[0].n, 2);
  assert.deepEqual(await left(), [token('a2'), token('b1')]);
  assert.equal((await revoke(USER_A, token('b1'))).rows[0].n, 1, 'token de outra pessoa não preserva nada');
  assert.deepEqual(await left(), [token('b1')]);
  assert.equal((await revoke(USER_B, null)).rows[0].n, 1, 'sem aparelho atual, saem todos');
  await assert.rejects(as(db, 'anon', null, () => db.query('select public.revoke_other_devices(null)')), /permission denied/);
});

test('trocar o e-mail: sign_out_member encerra aparelhos, sessões e links só daquela pessoa', async () => {
  const db = await freshDatabase();
  for (const user of [USER_A, USER_B]) {
    await as(db, 'authenticated', user, () => db.query('select public.register_device($1)', [`token-do-aparelho-${user}`]));
    await db.query('insert into auth.sessions (user_id) values ($1)', [user]);
    await db.query('insert into auth.one_time_tokens (user_id) values ($1)', [user]);
  }
  await assert.rejects(as(db, 'authenticated', USER_A, () => db.query('select public.sign_out_member($1)', [USER_B])), /permission denied/);
  await as(db, 'service_role', null, () => db.query('select public.sign_out_member($1)', [USER_B]));
  for (const table of ['public.devices', 'auth.sessions', 'auth.one_time_tokens']) {
    assert.deepEqual((await db.query(`select user_id from ${table}`)).rows, [{ user_id: USER_A }], table);
  }
});

test('último acesso: a sessão renovada mais recente de cada pessoa, só para a service_role', async () => {
  const db = await freshDatabase();
  await db.query(`insert into auth.sessions (user_id, created_at, updated_at) values
    ($1, '2026-12-16T10:00Z', '2026-12-20T10:00Z'), ($1, '2026-12-17T10:00Z', '2026-12-24T15:00Z'), ($2, '2026-12-16T23:00Z', null)`, [USER_A, USER_B]);
  const seen = await as(db, 'service_role', null, () => db.query('select user_id, last_seen_at from public.members_last_seen() order by last_seen_at'));
  assert.deepEqual(seen.rows.map((row) => [row.user_id, row.last_seen_at.toISOString()]), [
    [USER_B, '2026-12-16T23:00:00.000Z'],
    [USER_A, '2026-12-24T15:00:00.000Z']
  ]);
  await assert.rejects(as(db, 'authenticated', USER_A, () => db.query('select * from public.members_last_seen()')), /permission denied/);
  await assert.rejects(as(db, 'anon', null, () => db.query('select * from public.members_last_seen()')), /permission denied/);
});

test('limpar o sino vale para a conta, não mexe no resto e não toca na mensagem de outro dono', async () => {
  const db = await freshDatabase();
  const a = await as(db, 'service_role', null, () => ingest(db, USER_A, 'game:a1'));
  const b = await as(db, 'service_role', null, () => ingest(db, USER_B, 'game:b1'));
  const clear = (role, user, ids) => as(db, role, user, async () => (await db.query('select public.clear_bell($1::uuid[]) as n', [ids])).rows[0].n);
  const inbox = async (user) => (await as(db, 'authenticated', user, () => db.query('select read_at, saved_at, archived_at, bell_cleared_at from public.inbox'))).rows[0];

  await as(db, 'authenticated', USER_A, () => db.query(`select public.set_message_state($1::uuid[], 'saved', true)`, [[a.message_id]]));
  assert.equal(await clear('authenticated', USER_A, [a.message_id, b.message_id]), 1);
  const first = await inbox(USER_A);
  assert.ok(first.bell_cleared_at && first.saved_at);
  assert.equal(first.read_at, null);
  assert.equal(first.archived_at, null);
  assert.equal((await inbox(USER_B)).bell_cleared_at, null);

  await as(db, 'authenticated', USER_A, () => db.query(`select public.set_message_state($1::uuid[], 'read', true)`, [[a.message_id]]));
  await clear('authenticated', USER_A, [a.message_id]);
  assert.deepEqual((await inbox(USER_A)).bell_cleared_at, first.bell_cleared_at, 'ler ou limpar de novo mantém a primeira limpeza');

  await assert.rejects(clear('anon', null, [a.message_id]), /permission denied/);
});

test('limpar o sino: quem recebeu acesso limpa só o próprio sino', async () => {
  const db = await freshDatabase();
  const { message_id: id } = await as(db, 'service_role', null, () => ingest(db, USER_A, 'game:a1'));
  await db.query("insert into public.bot_access (owner_id, member_id, bot) values ($1, $2, 'gamer')", [USER_A, USER_B]);
  const cleared = (user) => as(db, 'authenticated', user, async () => (await db.query('select bell_cleared_at is not null as ok from public.inbox')).rows[0].ok);
  await as(db, 'authenticated', USER_B, () => db.query('select public.clear_bell($1::uuid[])', [[id]]));
  assert.equal(await cleared(USER_B), true);
  assert.equal(await cleared(USER_A), false);
});

test('opiniões: o dono vota, muda e desfaz; conta como lida e aparece na caixa', async () => {
  const db = await freshDatabase();
  const { message_id: job } = await as(db, 'service_role', null, () => ingest(db, USER_A, 'job:v1', { bot: 'secretario', kind: 'job', title: 'Vaga', payload: { company: 'Acme' } }));
  const vote = (value, reason = null, user = USER_A, id = job) => as(db, 'authenticated', user, () => db.query('select public.set_message_vote($1, $2::smallint, $3)', [id, value, reason]));
  const row = async () => (await as(db, 'authenticated', USER_A, () => db.query('select vote, vote_reason, read_at is not null as read, saved_at from public.inbox'))).rows[0];

  await vote(-1, 'level');
  assert.deepEqual(await row(), { vote: -1, vote_reason: 'level', read: true, saved_at: null });
  await vote(1);
  assert.deepEqual(await row(), { vote: 1, vote_reason: null, read: true, saved_at: null });
  await vote(null);
  assert.deepEqual(await row(), { vote: null, vote_reason: null, read: true, saved_at: null });

  await assert.rejects(vote(2), /voto inválido/);
  await assert.rejects(vote(1, 'level'), /motivo só vale/);
  await assert.rejects(vote(-1, 'preguiça'), /vote_reason_valid/);
  await assert.rejects(vote(1, null, USER_B), /não encontrada/);
});

test('opiniões: não existem em alertas, e só a service_role lê as do dono', async () => {
  const db = await freshDatabase();
  const ids = await as(db, 'service_role', null, async () => ({
    alert: (await ingest(db, USER_A, 'alert:1', { bot: 'sentinela', kind: 'security_alert' })).message_id,
    news: (await ingest(db, USER_A, 'news:1', { bot: 'jornalista', kind: 'news', title: 'Notícia', payload: { source: 'InfoQ' } })).message_id
  }));
  await db.query("insert into public.bot_access (owner_id, member_id, bot) values ($1, $2, 'jornalista')", [USER_A, USER_B]);
  const vote = (user, id, value) => as(db, 'authenticated', user, () => db.query('select public.set_message_vote($1, $2::smallint)', [id, value]));
  await assert.rejects(vote(USER_A, ids.alert, 1), /não aceita opinião/);
  await vote(USER_A, ids.news, 1);
  await vote(USER_B, ids.news, -1);

  const read = () => db.query("select title, vote, reason, source from public.bot_feedback($1, 'jornalista')", [USER_A]);
  assert.deepEqual((await as(db, 'service_role', null, read)).rows, [{ title: 'Notícia', vote: 1, reason: null, source: 'InfoQ' }]);
  await assert.rejects(as(db, 'authenticated', USER_A, read), /permission denied/);
});

test('conta com Gamer próprio: não vira dono, vê só o Gamer e nenhum dos dois vê a lista do outro', async () => {
  const db = await freshDatabase();
  const access = async (user) => (await as(db, 'authenticated', user, () => db.query(
    'select is_owner, array_to_json(bots) as bots from public.my_bot_access()'))).rows[0];
  assert.deepEqual(await access(USER_B), { is_owner: false, bots: [] });

  await as(db, 'service_role', null, async () => {
    await db.query(`insert into public.bot_accounts (user_id, steam_id) values ($1, '76561190000000002')`, [USER_B]);
    await ingest(db, USER_A, 'wish:dono', { title: 'Jogo do dono' });
    await ingest(db, USER_A, 'job:dono', { bot: 'secretario', kind: 'job' });
    await ingest(db, USER_A, 'security:dono', { bot: 'sentinela', kind: 'security_alert' });
    await ingest(db, USER_B, 'wish:primo', { title: 'Jogo do primo' });
    await db.query(`select public.record_bot_run($1, 'gamer', 'run:1', now(), now(), 'success', 1, '{}'::jsonb)`, [USER_B]);
  });
  await as(db, 'authenticated', USER_B, () => db.query(`insert into public.profiles (user_id, display_name) values ($1, 'Primo')`, [USER_B]));

  assert.deepEqual(await access(USER_B), { is_owner: false, bots: ['gamer'] });
  assert.deepEqual(await access(USER_A), { is_owner: true, bots: ['gamer', 'jornalista', 'sentinela', 'secretario'] });

  const keys = async (user) => (await as(db, 'authenticated', user, () => db.query('select source_key from public.inbox order by 1'))).rows.map((row) => row.source_key);
  assert.deepEqual(await keys(USER_B), ['wish:primo']);
  assert.deepEqual(await keys(USER_A), ['job:dono', 'security:dono', 'wish:dono']);

  await as(db, 'service_role', null, () => db.query('update public.bot_accounts set active = false'));
  assert.deepEqual(await access(USER_B), { is_owner: false, bots: [] });
});

test('bot_accounts: só o servidor lê e grava, sem Sentinela e com SteamID64 só no Gamer', async () => {
  const db = await freshDatabase();
  for (const user of [USER_A, USER_B]) {
    await assert.rejects(as(db, 'authenticated', user, () => db.query('select * from public.bot_accounts')), /permission denied/);
    await assert.rejects(as(db, 'authenticated', user, () => db.query('insert into public.bot_accounts (user_id) values ($1)', [user])), /permission denied/);
  }
  const add = (bot, steam) => as(db, 'service_role', null, () => db.query('insert into public.bot_accounts (user_id, bot, steam_id) values ($1, $2, $3)', [USER_B, bot, steam]));
  await assert.rejects(add('sentinela', null), /bot_accounts_bot_valid/);
  await assert.rejects(add('secretario', '76561190000000002'), /bot_accounts_steam_only_gamer/);
  await assert.rejects(add('gamer', 'https://steamcommunity.com/id/x'), /bot_accounts_steam_id_valid/);
  await add('gamer', null);
});

test('pessoas: set_member_access troca os acessos de uma vez e só o servidor chama', async () => {
  const db = await freshDatabase();
  const set = (shared, own, steam = null, member = USER_B) => db.query(
    'select public.set_member_access($1, $2, $3::text[]::public.bot_name[], $4, $5)', [USER_A, member, shared, own, steam]);
  const server = (...args) => as(db, 'service_role', null, () => set(...args));
  const access = async () => (await as(db, 'authenticated', USER_B, () => db.query(
    'select is_owner, array_to_json(bots) as bots from public.my_bot_access()'))).rows[0];

  for (const user of [USER_A, USER_B]) await assert.rejects(as(db, 'authenticated', user, () => set(['sentinela'], false)), /permission denied/);

  await server(['gamer', 'jornalista'], false);
  assert.deepEqual(await access(), { is_owner: false, bots: ['gamer', 'jornalista'] });
  await server(['secretario'], true, '76561190000000002');
  assert.deepEqual(await access(), { is_owner: false, bots: ['gamer', 'secretario'] });
  await server([], false);
  assert.deepEqual(await access(), { is_owner: false, bots: [] });

  // Sem nenhum acesso e com perfil próprio, a pessoa continua não sendo dona.
  await as(db, 'authenticated', USER_B, () => db.query(`insert into public.profiles (user_id, display_name) values ($1, 'Amigo')`, [USER_B]));
  assert.deepEqual(await access(), { is_owner: false, bots: [] });

  await assert.rejects(server(['gamer'], true), /próprio ou compartilhado/);
  await assert.rejects(server([], true, null, USER_A), /o dono não pode/);
  await server(['jornalista'], false);
  await assert.rejects(server(['sentinela'], true, 'abc'), /bot_accounts_steam_id_valid/);
  assert.deepEqual(await access(), { is_owner: false, bots: ['jornalista'] }, 'falha no meio não muda nada');
});

test('pessoas: set_member_bots liga Jornalista e Secretário próprios, com as mensagens de cada um separadas', async () => {
  const db = await freshDatabase();
  const account = (bot, active, extra = {}) => ({ bot, active, steam_id: null, settings: null, ...extra });
  const set = (shared, accounts, member = USER_B) => db.query('select public.set_member_bots($1, $2, $3::text[]::public.bot_name[], $4::jsonb)', [USER_A, member, shared, JSON.stringify(accounts)]);
  const server = (...args) => as(db, 'service_role', null, () => set(...args));
  const bots = async () => (await as(db, 'authenticated', USER_B, () => db.query('select is_owner, array_to_json(bots) as bots from public.my_bot_access()'))).rows[0];
  const keys = async (user) => (await as(db, 'authenticated', user, () => db.query('select source_key from public.inbox order by 1'))).rows.map((row) => row.source_key);
  const settings = { perfil: 'Editor de vídeo', termos: ['editor'] };

  for (const user of [USER_A, USER_B]) await assert.rejects(as(db, 'authenticated', user, () => set([], [account('gamer', false)])), /permission denied/);
  await as(db, 'service_role', null, async () => {
    await ingest(db, USER_A, 'job:dono', { bot: 'secretario', kind: 'job' });
    await ingest(db, USER_B, 'job:amigo', { bot: 'secretario', kind: 'job' });
  });

  await server(['jornalista'], [account('gamer', false), account('jornalista', false), account('secretario', true, { settings })]);
  assert.deepEqual(await bots(), { is_owner: false, bots: ['jornalista', 'secretario'] });
  assert.deepEqual(await keys(USER_B), ['job:amigo']);
  assert.deepEqual(await keys(USER_A), ['job:dono']);

  await server(['secretario'], [account('gamer', false), account('secretario', false, { settings })]);
  assert.deepEqual(await keys(USER_B), ['job:dono']);
  assert.deepEqual((await db.query("select active, settings from public.bot_accounts where bot = 'secretario'")).rows, [{ active: false, settings }]);

  await assert.rejects(server(['secretario'], [account('gamer', false), account('secretario', true)]), /próprio ou compartilhado/);
  await assert.rejects(server([], [account('secretario', true)]), /Gamer é obrigatória/);
  await assert.rejects(server([], [account('gamer', false)], USER_A), /o dono não pode/);
  await assert.rejects(server([], [account('gamer', false), account('sentinela', true)]), /bot_accounts_bot_valid/);
  assert.deepEqual(await bots(), { is_owner: false, bots: ['secretario'] }, 'falha no meio não muda nada');
});

test('pessoas: desligar o Gamer próprio esconde as mensagens dele sem apagar, e religar traz de volta', async () => {
  const db = await freshDatabase();
  const set = (shared, own) => as(db, 'service_role', null, () => db.query(
    'select public.set_member_access($1, $2, $3::text[]::public.bot_name[], $4, null)', [USER_A, USER_B, shared, own]));
  const keys = async (user) => (await as(db, 'authenticated', user, () => db.query('select source_key from public.inbox order by 1'))).rows.map((row) => row.source_key);
  await as(db, 'service_role', null, async () => {
    await ingest(db, USER_A, 'wish:dono');
    await ingest(db, USER_B, 'wish:amigo');
  });

  await set([], true);
  assert.deepEqual(await keys(USER_B), ['wish:amigo']);
  await set([], false);
  assert.deepEqual(await keys(USER_B), []);
  await set(['gamer'], false);
  assert.deepEqual(await keys(USER_B), ['wish:dono']);
  await set([], true);
  assert.deepEqual(await keys(USER_B), ['wish:amigo']);
  assert.deepEqual(await keys(USER_A), ['wish:dono']);
});

test('pessoas: o Tutor é liberado e tirado como os outros, sem abrir mensagem nenhuma do dono', async () => {
  const db = await freshDatabase();
  const set = (shared) => as(db, 'service_role', null, () => db.query('select public.set_member_bots($1, $2, $3::text[]::public.bot_name[], $4::jsonb)',
    [USER_A, USER_B, shared, JSON.stringify([{ bot: 'gamer', active: false, steam_id: null, settings: null }])]));
  const seen = () => as(db, 'authenticated', USER_B, async () => ({
    ...(await db.query('select is_owner, array_to_json(bots) as bots from public.my_bot_access()')).rows[0],
    messages: (await db.query('select id from public.inbox')).rows.length
  }));
  const viewed = async () => (await as(db, 'service_role', null, () => db.query('select public.member_view($1) as v', [USER_B]))).rows[0].v.bots;
  await as(db, 'service_role', null, () => ingest(db, USER_A, 'game:dono', { bot: 'gamer', kind: 'game' }));

  await set(['tutor']);
  assert.deepEqual(await seen(), { is_owner: false, bots: ['tutor'], messages: 0 });
  assert.deepEqual(await viewed(), ['tutor']);
  await set(['tutor', 'gamer']);
  assert.deepEqual(await seen(), { is_owner: false, bots: ['gamer', 'tutor'], messages: 1 });
  await set([]);
  assert.deepEqual(await seen(), { is_owner: false, bots: [], messages: 0 });
});

test('ver como a pessoa: igual ao que ela vê logada, sem gravar nada, e só o servidor chama', async () => {
  const db = await freshDatabase();
  const account = (bot, active) => ({ bot, active, steam_id: null, settings: null });
  const access = (shared, own) => as(db, 'service_role', null, () => db.query(
    'select public.set_member_bots($1, $2, $3::text[]::public.bot_name[], $4::jsonb)',
    [USER_A, USER_B, shared, JSON.stringify(['gamer', 'jornalista', 'secretario'].map((bot) => account(bot, own.includes(bot))))]));
  const view = (role, user) => as(db, role, user, async () => (await db.query('select public.member_view($1) as v', [USER_B])).rows[0].v);
  // O mesmo que o app busca com a sessão da pessoa, em JSON para comparar os campos como chegam ao app.
  const logged = () => as(db, 'authenticated', USER_B, async () => ({
    bots: (await db.query('select to_jsonb(bots) as v from public.my_bot_access()')).rows[0].v,
    messages: (await db.query('select to_jsonb(i) as v from public.inbox i order by published_at desc')).rows.map((row) => row.v),
    runs: (await db.query('select bot, status, published_count from public.bot_runs order by started_at desc')).rows
  }));
  const same = async () => {
    const [seen, real] = [await view('service_role', null), await logged()];
    assert.deepEqual(seen.bots, real.bots);
    assert.deepEqual(seen.messages, real.messages);
    assert.deepEqual(seen.runs.map(({ bot, status, published_count }) => ({ bot, status, published_count })), real.runs);
    return seen;
  };

  const ids = {};
  await as(db, 'service_role', null, async () => {
    for (const [owner, key, bot, kind] of [
      [USER_A, 'dono:jogo', 'gamer', 'game'], [USER_A, 'dono:vaga', 'secretario', 'job'],
      [USER_A, 'dono:alerta', 'sentinela', 'security_alert'], [USER_B, 'dela:jogo', 'gamer', 'game'], [USER_B, 'dela:vaga', 'secretario', 'job']
    ]) ids[key] = (await ingest(db, owner, key, { bot, kind })).message_id;
    await db.query(`select public.record_bot_run($1, 'gamer', 'run:a', now(), now(), 'success', 7, '{}'::jsonb)`, [USER_A]);
    await db.query(`select public.record_bot_run($1, 'gamer', 'run:b', now() - interval '1 hour', now(), 'failure', 0, '{}'::jsonb)`, [USER_B]);
  });
  const keys = (seen) => seen.messages.map((m) => m.source_key).sort();

  await access(['secretario'], ['gamer']);
  // A pessoa e o dono marcam a mesma vaga: só o estado dela pode aparecer.
  await as(db, 'authenticated', USER_B, async () => {
    await db.query(`select public.set_message_state($1::uuid[], 'saved', true)`, [[ids['dela:jogo']]]);
    await db.query(`select public.set_message_vote($1, -1::smallint, 'level')`, [ids['dono:vaga']]);
    await db.query(`select public.set_job_application($1, 'applied')`, [ids['dono:vaga']]);
  });
  await as(db, 'authenticated', USER_A, () => db.query(`select public.set_message_state($1::uuid[], 'saved', true)`, [[ids['dono:vaga']]]));

  const state = () => db.query('select * from public.message_state order by user_id, message_id');
  const before = (await state()).rows;
  const seen = await same();
  assert.deepEqual(keys(seen), ['dela:jogo', 'dono:vaga']);
  const job = seen.messages.find((m) => m.source_key === 'dono:vaga');
  assert.deepEqual([job.vote, job.application_status, job.saved_at], [-1, 'applied', null]);
  assert.deepEqual((await state()).rows, before);

  await access(['gamer', 'sentinela'], []);
  assert.deepEqual(keys(await same()), ['dono:alerta', 'dono:jogo'], 'com os próprios desligados, as mensagens dela somem');
  await access([], []);
  const none = await same();
  assert.deepEqual([none.bots, none.messages], [[], []]);

  for (const [role, user] of [['authenticated', USER_A], ['authenticated', USER_B], ['anon', null]]) {
    await assert.rejects(view(role, user), /permission denied/, `${role} ${user}`);
  }
  // A identidade trocada não sobra para a próxima consulta.
  assert.equal((await as(db, 'service_role', null, () => db.query('select auth.uid() as id'))).rows[0].id, null);
});

test('ver como a pessoa: traz a biblioteca e os jogos em comum dela, nunca os do dono', async () => {
  const db = await freshDatabase();
  const put = (user, list, games) => db.query('select public.replace_steam_games($1, $2, $3::jsonb)', [user, list, steamGames(games)]);
  const view = () => as(db, 'service_role', null, async () => (await db.query('select public.member_view($1) as v', [USER_B])).rows[0].v);
  const access = (active) => as(db, 'service_role', null, () => db.query('select public.set_member_bots($1, $2, $3::text[]::public.bot_name[], $4::jsonb)',
    [USER_A, USER_B, [], JSON.stringify([{ bot: 'gamer', active, steam_id: null, settings: null }])]));
  await as(db, 'service_role', null, async () => {
    await put(USER_A, 'library', [[10, 'Do dono', 900], [30, 'Em comum', 5]]);
    await put(USER_B, 'library', [[20, 'Dela', 120]]);
    await put(USER_B, 'wishlist', [[30, 'Em comum']]);
  });

  await access(true);
  const seen = await view();
  const logged = await as(db, 'authenticated', USER_B, () => db.query('select public.my_library() as library, public.games_in_common() as common'));
  assert.deepEqual({ library: seen.library, common: seen.common }, logged.rows[0]);
  assert.deepEqual(seen.library.map(({ appid, minutes }) => [appid, minutes]), [[20, 120]]);
  assert.deepEqual(seen.common.map(({ appid }) => appid), [30]);

  await access(false);
  const off = await view();
  assert.deepEqual([off.library, off.common], [[], []], 'sem o Gamer, a biblioteca não aparece');
});

const steamGames = (list) => JSON.stringify(list.map(([appid, title, minutes = 0]) => ({ appid, title, minutes })));

test('jogos: o servidor troca a lista da Steam sem apagar os resgatados, e o dono só lê a própria', async () => {
  const db = await freshDatabase();
  await as(db, 'service_role', null, async () => {
    await db.query(`select public.replace_steam_games($1, 'library', $2::jsonb)`, [USER_A, steamGames([[620, 'Portal 2', 600], [730, 'CS2', 9000]])]);
    await db.query(`insert into public.game_lists (owner_id, list, game_key, title, store, source) values ($1, 'library', 'title:jogo da epic', 'Jogo da Epic', 'Epic Games Store', 'resgate')`, [USER_A]);
    await db.query(`insert into public.game_lists (owner_id, list, game_key, appid, title, source) values ($1, 'library', 'steam:400', 400, 'Portal', 'resgate')`, [USER_A]);
    const { rows } = await db.query(`select public.replace_steam_games($1, 'library', $2::jsonb) as n`, [USER_A, steamGames([[730, 'CS2', 9100], [400, 'Portal', 30], [730, 'repetido']])]);
    assert.equal(rows[0].n, 2);
  });

  const library = await as(db, 'authenticated', USER_A, () => db.query('select public.my_library() as games'));
  assert.deepEqual(library.rows[0].games.map((game) => [game.key, game.source, game.minutes]), [
    ['steam:730', 'steam', 9100], ['steam:400', 'steam', 30], ['title:jogo da epic', 'resgate', 0]
  ], 'Portal 2 saiu, o resgatado da Epic ficou e o Portal virou da Steam');

  const fromB = await as(db, 'authenticated', USER_B, () => db.query('select count(*)::int as n from public.game_lists'));
  assert.equal(fromB.rows[0].n, 0);
  await assert.rejects(as(db, 'anon', null, () => db.query('select * from public.game_lists')), /permission denied/);
  await assert.rejects(as(db, 'authenticated', USER_A, () => db.query(
    `insert into public.game_lists (owner_id, list, game_key, source) values ($1, 'library', 'steam:1', 'steam')`, [USER_A])), /row-level security/);
  await assert.rejects(as(db, 'authenticated', USER_A, () => db.query(
    `insert into public.game_lists (owner_id, list, game_key, source) values ($1, 'library', 'title:x', 'resgate')`, [USER_B])), /row-level security/);
  await assert.rejects(as(db, 'authenticated', USER_A, () => db.query(`update public.game_lists set minutes = 1`)), /permission denied/);
  const steamDelete = await as(db, 'authenticated', USER_A, () => db.query(`delete from public.game_lists where source = 'steam'`));
  assert.equal(steamDelete.affectedRows, 0, 'os da Steam não saem pelo app');
  await assert.rejects(as(db, 'authenticated', USER_A, () => db.query(`select public.replace_steam_games($1, 'library', '[]'::jsonb)`, [USER_A])), /permission denied/);
  await assert.rejects(as(db, 'authenticated', USER_A, () => db.query(`select public.bot_library($1)`, [USER_A])), /permission denied/);
  await assert.rejects(as(db, 'service_role', null, () => db.query(
    `insert into public.game_lists (owner_id, list, game_key, source) values ($1, 'wishlist', 'title:x y', 'resgate')`, [USER_A])), /check constraint/);

  const bot = await as(db, 'service_role', null, () => db.query('select public.bot_library($1) as games', [USER_A]));
  assert.equal(bot.rows[0].games.length, 3);
});

test('jogos: resgatar um jogo grátis vai para a biblioteca, conta como lida e desfaz', async () => {
  const db = await freshDatabase();
  const free = await as(db, 'service_role', null, () => ingest(db, USER_A, 'game:gratis', { title: '  Jogo   Grátis ', payload: { url: 'https://store.example/jogo', store: 'GOG' } }));
  const news = await as(db, 'service_role', null, () => ingest(db, USER_A, 'news:1', { bot: 'jornalista', kind: 'news', payload: { url: 'https://n.example', source: 'x', category: 'y', score: 8 } }));
  const fromB = await as(db, 'service_role', null, () => ingest(db, USER_B, 'game:de-b'));

  await as(db, 'authenticated', USER_A, async () => {
    await db.query('select public.claim_game($1, true)', [free.message_id]);
    await db.query('select public.claim_game($1, true)', [free.message_id]);
  });
  const claimed = await as(db, 'authenticated', USER_A, () => db.query('select game_key, title, store, source from public.game_lists'));
  assert.deepEqual(claimed.rows, [{ game_key: 'title:jogo grátis', title: '  Jogo   Grátis ', store: 'GOG', source: 'resgate' }]);
  const read = await as(db, 'authenticated', USER_A, () => db.query('select read_at is not null as read from public.inbox where id = $1', [free.message_id]));
  assert.equal(read.rows[0].read, true);

  await assert.rejects(as(db, 'authenticated', USER_A, () => db.query('select public.claim_game($1, true)', [news.message_id])), /só jogos/);
  await assert.rejects(as(db, 'authenticated', USER_A, () => db.query('select public.claim_game($1, true)', [fromB.message_id])), /não encontrada/);
  await assert.rejects(as(db, 'anon', null, () => db.query('select public.claim_game($1, true)', [free.message_id])), /permission denied/);

  await as(db, 'authenticated', USER_A, () => db.query('select public.claim_game($1, false)', [free.message_id]));
  const after = await as(db, 'authenticated', USER_A, () => db.query('select count(*)::int as n from public.game_lists'));
  assert.equal(after.rows[0].n, 0);
});

test('jogos em comum: mostra quem também quer ou já tem, só com o nome e só jogos da minha lista', async () => {
  const db = await freshDatabase();
  await db.query(`update auth.users set raw_app_meta_data = '{"name":"Primo"}'::jsonb where id = $1`, [USER_B]);
  await as(db, 'service_role', null, async () => {
    await db.query(`select public.replace_steam_games($1, 'wishlist', $2::jsonb)`, [USER_A, steamGames([[10, ''], [20, 'Jogo 20'], [30, 'Só meu']])]);
    await db.query(`select public.replace_steam_games($1, 'wishlist', $2::jsonb)`, [USER_B, steamGames([[10, 'Jogo 10'], [99, 'Só do primo']])]);
    await db.query(`select public.replace_steam_games($1, 'library', $2::jsonb)`, [USER_B, steamGames([[20, 'Jogo 20', 500]])]);
  });

  const fromA = await as(db, 'authenticated', USER_A, () => db.query('select public.games_in_common() as games'));
  assert.deepEqual(fromA.rows[0].games, [
    { appid: 10, title: 'Jogo 10', cover: '', poster: '', wanted_by: ['Primo'], owned_by: [] },
    { appid: 20, title: 'Jogo 20', cover: '', poster: '', wanted_by: [], owned_by: ['Primo'] }
  ]);

  const fromB = await as(db, 'authenticated', USER_B, () => db.query('select public.games_in_common() as games'));
  assert.deepEqual(fromB.rows[0].games, [{ appid: 10, title: 'Jogo 10', cover: '', poster: '', wanted_by: ['Alguém'], owned_by: [] }]);

  await assert.rejects(as(db, 'anon', null, () => db.query('select public.games_in_common()')), /permission denied/);
});

const COVER = 'a07a9a6c0c9c1225f5b260b4f29fe40e6f099f6b/header.jpg';
const POSTER = 'f40c725261e949ef758d80bb067d09794635927e/library_capsule.jpg';

test('jogos: a capa com código é gravada, não some numa rodada sem ela e endereço de fora é ignorado', async () => {
  const db = await freshDatabase();
  const put = (owner, list, games) => db.query(`select public.replace_steam_games($1, $2, $3::jsonb)`, [owner, list, JSON.stringify(games)]);
  await as(db, 'service_role', null, async () => {
    await put(USER_A, 'library', [{ appid: 1, title: 'Novo', minutes: 60, cover: COVER, poster: POSTER }, { appid: 2, title: 'Fora', cover: 'https://evil.example/x.jpg' }]);
    await put(USER_A, 'library', [{ appid: 1, title: 'Novo', minutes: 90 }, { appid: 2, title: 'Fora' }]);
    await put(USER_A, 'wishlist', [{ appid: 7, cover: COVER }]);
    await put(USER_B, 'wishlist', [{ appid: 7, title: 'Em comum' }]);
  });
  const library = await as(db, 'authenticated', USER_A, () => db.query('select public.my_library() as games'));
  assert.deepEqual(library.rows[0].games.map((game) => [game.appid, game.minutes, game.cover, game.poster]), [[1, 90, COVER, POSTER], [2, 0, '', '']]);
  const common = await as(db, 'authenticated', USER_B, () => db.query('select public.games_in_common() as games'));
  assert.equal(common.rows[0].games[0].cover, COVER, 'quem não tem a capa usa a de outra pessoa da conta');
  await assert.rejects(as(db, 'service_role', null, () => db.query(
    `insert into public.game_lists (owner_id, list, game_key, source, cover) values ($1, 'library', 'title:x', 'resgate', '../x.jpg')`, [USER_A])), /check constraint/);
});

test('vitrines: qualquer pessoa com login lê, só o servidor grava', async () => {
  const db = await freshDatabase();
  const put = (name, games) => db.query(`insert into public.game_catalog (name, games) values ($1, $2::jsonb)
    on conflict (name) do update set games = excluded.games`, [name, JSON.stringify(games)]);
  await as(db, 'service_role', null, async () => { await put('coop', [{ appid: 1 }]); await put('coop', [{ appid: 2 }]); });
  for (const user of [USER_A, USER_B]) {
    const { rows } = await as(db, 'authenticated', user, () => db.query('select games from public.game_catalog'));
    assert.deepEqual(rows, [{ games: [{ appid: 2 }] }]);
  }
  await assert.rejects(as(db, 'anon', null, () => db.query('select * from public.game_catalog')), /permission denied/);
  await assert.rejects(as(db, 'authenticated', USER_A, () => put('coop', [])), /permission denied/);
  await assert.rejects(as(db, 'authenticated', USER_A, () => db.query('delete from public.game_catalog')), /permission denied/);
  await as(db, 'service_role', null, () => put('dlc', [{ appid: 3 }]));
  await assert.rejects(as(db, 'service_role', null, () => put('outra', [])), /check constraint/);
  await assert.rejects(as(db, 'service_role', null, () => put('coop', { appid: 1 })), /check constraint/);
});
