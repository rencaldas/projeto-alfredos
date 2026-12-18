import { createClient } from 'npm:@supabase/supabase-js@2';
import { readBody } from '../_shared/body.mjs';
import { handleDevice, MAX_DEVICE_BODY } from '../_shared/device-core.mjs';

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false }
});

const deps = {
  async findDevice(token: string, keyHash: string) {
    const { data, error } = await supabase.from('devices').select('user_id, last_seen_at')
      .eq('token', token).eq('action_key_hash', keyHash).is('disabled_at', null).maybeSingle();
    if (error) throw error;
    return data ? { userId: data.user_id as string, lastSeenAt: data.last_seen_at as string } : null;
  },
  async findMessage(userId: string, id: string) {
    const { data, error } = await supabase.from('messages').select('id, owner_id, bot, kind, title, summary, payload')
      .eq('id', id).maybeSingle();
    if (error) throw error;
    if (!data) return null;
    if (data.owner_id === userId) return data;
    const { data: grant, error: grantError } = await supabase.from('bot_access').select('owner_id')
      .eq('owner_id', data.owner_id).eq('member_id', userId).eq('bot', data.bot).maybeSingle();
    if (grantError) throw grantError;
    return grant ? data : null;
  },
  async setState(userId: string, id: string, field: 'read' | 'saved', value: boolean) {
    const { data, error } = await supabase.rpc('set_message_state_for', { p_user: userId, p_message_ids: [id], p_field: field, p_value: value });
    if (error) throw error;
    return data as number;
  },
  log: (event: object) => console.log(JSON.stringify(event))
};

const respond = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

Deno.serve(async (req) => {
  if (!supabaseUrl || !serviceKey) {
    console.error(JSON.stringify({ event: 'misconfigured' }));
    return respond(500, { error: 'misconfigured' });
  }
  const bodyText = req.method === 'POST' ? await readBody(req, MAX_DEVICE_BODY) : '';
  if (bodyText === null) return respond(413, { error: 'payload_too_large' });
  const result = await handleDevice({ method: req.method, bodyText }, deps);
  return respond(result.status, result.body);
});
