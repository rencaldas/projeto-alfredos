// Edge Function `dismiss`: o app (web ou Android) chama depois de marcar mensagens como lidas ou
// arquivadas, e o celular apaga as notificações delas. Regra em ../_shared/dismiss-core.mjs.
// verify_jwt = false em config.toml: a sessão do usuário é conferida aqui, com auth.getUser.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { allowedOrigin, DISMISS_WINDOW_MS, handleDismiss, MAX_DISMISS_BODY } from '../_shared/dismiss-core.mjs';
import { createFcmClient, parseServiceAccount } from '../_shared/fcm.mjs';

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false }
});

const fcmAccount = parseServiceAccount(Deno.env.get('FCM_SERVICE_ACCOUNT') ?? '');
const fcm = fcmAccount ? createFcmClient(fcmAccount) : null;

const deps = {
  async recentOwned(userId: string, ids: string[]) {
    const since = new Date(Date.now() - DISMISS_WINDOW_MS).toISOString();
    const { data, error } = await supabase.from('messages').select('id')
      .eq('owner_id', userId).in('id', ids).gte('published_at', since);
    if (error) throw error;
    return (data ?? []).map((row) => row.id as string);
  },
  async send(userId: string, data: Record<string, string>) {
    if (!fcm) return { devices: 0, sent: 0 };
    const { data: devices, error } = await supabase.from('devices').select('token').eq('user_id', userId).is('disabled_at', null).limit(20);
    if (error) throw error;
    let sent = 0;
    for (const { token } of devices ?? []) {
      const result = await fcm.send(token, data, { urgent: false });
      if (result.ok) { sent += 1; continue; }
      if (result.unregistered) await supabase.from('devices').delete().eq('token', token);
    }
    return { devices: devices?.length ?? 0, sent };
  },
  log: (event: object) => console.log(JSON.stringify(event))
};

async function userFrom(req: Request) {
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!jwt) return null;
  const { data, error } = await supabase.auth.getUser(jwt);
  return error ? null : data.user?.id ?? null;
}

Deno.serve(async (req) => {
  const origin = allowedOrigin(req.headers.get('origin'));
  const cors: Record<string, string> = origin
    ? { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info', 'access-control-allow-methods': 'POST, OPTIONS', vary: 'origin' }
    : {};
  const respond = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json; charset=utf-8' } });

  if (req.method === 'OPTIONS') return new Response(null, { status: origin ? 204 : 403, headers: cors });
  if (!supabaseUrl || !serviceKey) {
    console.error(JSON.stringify({ event: 'misconfigured' }));
    return respond(500, { error: 'misconfigured' });
  }
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > MAX_DISMISS_BODY) return respond(413, { error: 'payload_too_large' });

  const userId = req.method === 'POST' ? await userFrom(req) : null;
  const bodyText = req.method === 'POST' && userId ? await req.text() : '';
  const result = await handleDismiss({ method: req.method, bodyText, userId }, deps);
  return respond(result.status, result.body);
});
