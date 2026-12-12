// Edge Function `ingest`: recebe mensagens assinadas dos bots e grava no banco.
// Toda a regra (assinatura, prazo, tamanho, contrato) está em ../_shared/ingest-core.mjs, testada no Node.
// Esta função é chamada pelo GitHub Actions sem JWT do Supabase (verify_jwt = false em config.toml);
// quem autentica é a assinatura HMAC com ALFREDOS_INGEST_SECRET.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { handleIngest } from '../_shared/ingest-core.mjs';
import { MAX_BODY_BYTES } from '../_shared/contract.mjs';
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

// Push (etapa 5). Sem o secret FCM_SERVICE_ACCOUNT, as mensagens continuam sendo gravadas e só não avisam.
const fcmAccount = parseServiceAccount(Deno.env.get('FCM_SERVICE_ACCOUNT') ?? '');
const fcm = fcmAccount ? createFcmClient(fcmAccount) : null;

/** Avisa os aparelhos do dono sobre uma mensagem nova. Nunca lança erro: falha de push não desfaz a gravação. */
function pushNew(owner: string, message: Record<string, unknown>, id: string) {
  return sendToDevices(owner, pushData(message as { bot: string; kind: string; title: string }, id));
}

async function sendToDevices(owner: string, data: Record<string, string> | null) {
  if (!fcm || !data) return;
  try {
    const { data: devices, error } = await supabase.from('devices').select('token').eq('user_id', owner).is('disabled_at', null).limit(20);
    if (error) throw error;
    let sent = 0;
    for (const { token } of devices ?? []) {
      const result = await fcm.send(token, data, { urgent: urgentPush(data) });
      if (result.ok) { sent += 1; continue; }
      if (result.unregistered) await supabase.from('devices').delete().eq('token', token);
      console.log(JSON.stringify({ event: 'push_failed', status: result.status, removed: result.unregistered }));
    }
    console.log(JSON.stringify({ event: 'push', bot: data.bot, kind: data.kind, devices: devices?.length ?? 0, sent }));
  } catch (error) {
    console.error(JSON.stringify({ event: 'push_error', name: (error as Error)?.name ?? 'Error' }));
  }
}

/** Arquiva o que perdeu a utilidade (regra em cleanup_messages). Nunca lança erro. */
async function cleanup(owner: string) {
  try {
    const { data, error } = await supabase.rpc('cleanup_messages', { p_owner: owner });
    if (error) throw error;
    if (data) console.log(JSON.stringify({ event: 'cleanup', archived: data }));
  } catch (error) {
    console.error(JSON.stringify({ event: 'cleanup_error', name: (error as Error)?.name ?? 'Error' }));
  }
}

/** Mantém a função viva até o push terminar, depois de já ter respondido ao bot. */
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
    // Canal "Saúde dos bots": uma execução que falhou avisa o celular, sem detalhe do erro.
    if (run.status === 'failure') inBackground(sendToDevices(owner, failureData(run.bot as string)));
    // Limpeza automática da caixa (notícias antigas, jogos encerrados, relatórios velhos).
    if (run.status === 'success') inBackground(cleanup(owner));
    return { id: data as string };
  }
};

const respond = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

Deno.serve(async (req) => {
  if (!secret || !ownerId || !supabaseUrl || !serviceKey) {
    // Só os nomes das variáveis ausentes vão para o log, nunca os valores.
    const missing = Object.entries({
      ALFREDOS_INGEST_SECRET: secret,
      ALFREDOS_OWNER_ID: ownerId,
      SUPABASE_URL: supabaseUrl,
      SUPABASE_SERVICE_ROLE_KEY: serviceKey
    }).filter(([, value]) => !value).map(([name]) => name);
    console.error(JSON.stringify({ event: 'misconfigured', missing }));
    return respond(500, { error: 'misconfigured' });
  }

  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > MAX_BODY_BYTES) return respond(413, { error: 'payload_too_large' });

  const bodyText = req.method === 'POST' ? await req.text() : '';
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
