import { createClient } from 'npm:@supabase/supabase-js@2';
import { readBody } from '../_shared/body.mjs';
import { handleIngest } from '../_shared/ingest-core.mjs';
import { MAX_STATE_BYTES } from '../_shared/contract.mjs';
import { SIGNATURE_HEADER, TIMESTAMP_HEADER } from '../_shared/signature.mjs';
import { failureData, pushData, urgentPush } from '../_shared/push.mjs';
import { createFcmClient, parseServiceAccount } from '../_shared/fcm.mjs';

const secret = Deno.env.get('ALFREDOS_INGEST_SECRET') ?? '';
const ownerId = Deno.env.get('ALFREDOS_OWNER_ID') ?? '';
const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false }
});

const fcmAccount = parseServiceAccount(Deno.env.get('FCM_SERVICE_ACCOUNT') ?? '');
const fcm = fcmAccount ? createFcmClient(fcmAccount) : null;

function pushNew(owner: string, message: Record<string, unknown>, id: string) {
  return sendToDevices(owner, pushData(message as { bot: string; kind: string; title: string }, id));
}

async function sendToDevices(owner: string, data: Record<string, string> | null) {
  if (!fcm || !data) return;
  try {
    const { data: grants, error: grantError } = await supabase.from('bot_access').select('member_id')
      .eq('owner_id', owner).eq('bot', data.bot);
    if (grantError) throw grantError;
    const recipients = new Set([owner, ...(grants ?? []).map((grant) => grant.member_id as string)]);
    let deviceCount = 0;
    let sent = 0;
    for (const userId of recipients) {
      const { data: devices, error } = await supabase.from('devices').select('token')
        .eq('user_id', userId).is('disabled_at', null).limit(20);
      if (error) throw error;
      deviceCount += devices?.length ?? 0;
      for (const { token } of devices ?? []) {
        const result = await fcm.send(token, data, { urgent: urgentPush(data) });
        if (result.ok) { sent += 1; continue; }
        if (result.unregistered) await supabase.from('devices').delete().eq('token', token);
        console.log(JSON.stringify({ event: 'push_failed', status: result.status, removed: result.unregistered }));
      }
    }
    console.log(JSON.stringify({ event: 'push', bot: data.bot, kind: data.kind, devices: deviceCount, sent }));
  } catch (error) {
    console.error(JSON.stringify({ event: 'push_error', name: (error as Error)?.name ?? 'Error' }));
  }
}

async function cleanup(owner: string) {
  try {
    const { data, error } = await supabase.rpc('cleanup_messages', { p_owner: owner });
    if (error) throw error;
    if (data) console.log(JSON.stringify({ event: 'cleanup', archived: data }));
  } catch (error) {
    console.error(JSON.stringify({ event: 'cleanup_error', name: (error as Error)?.name ?? 'Error' }));
  }
}

function inBackground(task: Promise<unknown>) {
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
  if (runtime) runtime.waitUntil(task);
}

function first<T>(data: T[] | T | null): T | null {
  return Array.isArray(data) ? (data[0] ?? null) : data;
}

const db = {
  async publish(owner: string, message: Record<string, unknown>) {
    const { data, error } = await supabase.rpc('ingest_message', {
      p_owner: owner,
      p_bot: message.bot,
      p_kind: message.kind,
      p_source_key: message.source_key,
      p_title: message.title,
      p_summary: message.summary,
      p_payload: message.payload,
      p_priority: message.priority,
      p_occurred_at: message.occurred_at,
      p_schema_version: message.schema_version
    });
    if (error) throw error;
    const row = first(data) as { message_id: string; created: boolean };
    if (row.created) inBackground(pushNew(owner, message, row.message_id));
    return { id: row.message_id, created: row.created };
  },
  async expire(owner: string, bot: string, sourceKey: string) {
    const { data, error } = await supabase.rpc('expire_message', { p_owner: owner, p_bot: bot, p_source_key: sourceKey });
    if (error) throw error;
    const row = first(data) as { message_id: string | null; changed: boolean };
    return { id: row.message_id, changed: row.changed };
  },
  async getState(owner: string, bot: string, name: string) {
    const { data, error } = await supabase.from('bot_state').select('value').eq('owner_id', owner).eq('bot', bot).eq('name', name).maybeSingle();
    if (error) throw error;
    return (data?.value as Record<string, unknown> | undefined) ?? null;
  },
  async putState(owner: string, bot: string, name: string, value: Record<string, unknown>) {
    const { error } = await supabase.from('bot_state').upsert({ owner_id: owner, bot, name, value }, { onConflict: 'owner_id,bot,name' });
    if (error) throw error;
  },
  async getFeedback(owner: string, bot: string) {
    const { data, error } = await supabase.rpc('bot_feedback', { p_owner: owner, p_bot: bot, p_limit: 300 });
    if (error) throw error;
    return (data ?? []) as Record<string, unknown>[];
  },
  async getAccounts(bot: string) {
    const { data, error } = await supabase.from('bot_accounts').select('user_id, steam_id, settings')
      .eq('bot', bot).eq('active', true).neq('user_id', ownerId).order('created_at').limit(20);
    if (error) throw error;
    return (data ?? []).map((row) => ({ account: row.user_id as string, steam_id: row.steam_id as string | null, settings: row.settings as Record<string, unknown> | null }));
  },
  async putGames(owner: string, list: string, games: Record<string, unknown>[]) {
    const { data, error } = await supabase.rpc('replace_steam_games', { p_owner: owner, p_list: list, p_games: games });
    if (error) throw error;
    return data as number;
  },
  async putCatalog(name: string, games: Record<string, unknown>[]) {
    const { error } = await supabase.from('game_catalog')
      .upsert({ name, games, updated_at: new Date().toISOString() }, { onConflict: 'name' });
    if (error) throw error;
  },
  async getLibrary(owner: string) {
    const { data, error } = await supabase.rpc('bot_library', { p_owner: owner });
    if (error) throw error;
    return (data ?? []) as Record<string, unknown>[];
  },
  async putProfile(owner: string, source: string, value: Record<string, unknown>) {
    const { error } = await supabase.from('profile_snapshots')
      .upsert({ owner_id: owner, source, data: value, fetched_at: new Date().toISOString() }, { onConflict: 'owner_id,source' });
    if (error) throw error;
  },
  async recordRun(owner: string, run: Record<string, unknown>) {
    const { data, error } = await supabase.rpc('record_bot_run', {
      p_owner: owner,
      p_bot: run.bot,
      p_run_id: run.run_id,
      p_started_at: run.started_at,
      p_finished_at: run.finished_at ?? null,
      p_status: run.status,
      p_published_count: run.published_count ?? 0,
      p_details: run.details ?? {}
    });
    if (error) throw error;
    if (run.status === 'failure') inBackground(sendToDevices(ownerId, failureData(run.bot as string, { otherAccount: owner !== ownerId })));
    if (run.status === 'success') inBackground(cleanup(owner));
    return { id: data as string };
  }
};

const respond = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

Deno.serve(async (req) => {
  if (!secret || !ownerId || !supabaseUrl || !serviceKey) {
    const missing = Object.entries({
      ALFREDOS_INGEST_SECRET: secret,
      ALFREDOS_OWNER_ID: ownerId,
      SUPABASE_URL: supabaseUrl,
      SUPABASE_SERVICE_ROLE_KEY: serviceKey
    }).filter(([, value]) => !value).map(([name]) => name);
    console.error(JSON.stringify({ event: 'misconfigured', missing }));
    return respond(500, { error: 'misconfigured' });
  }

  const bodyText = req.method === 'POST' ? await readBody(req, MAX_STATE_BYTES) : '';
  if (bodyText === null) return respond(413, { error: 'payload_too_large' });
  const result = await handleIngest(
    {
      method: req.method,
      headers: {
        [TIMESTAMP_HEADER]: req.headers.get(TIMESTAMP_HEADER) ?? undefined,
        [SIGNATURE_HEADER]: req.headers.get(SIGNATURE_HEADER) ?? undefined
      },
      bodyText
    },
    { secret, ownerId, db, log: (event) => console.log(JSON.stringify(event)) }
  );

  return respond(result.status, result.body);
});
