// Edge Function `device`: ações direto da notificação do celular ("Lida", "Salvar") e texto completo
// de vagas e alertas para mostrar com o celular desbloqueado. Regra em ../_shared/device-core.mjs.
// Chamada pelo app Android sem sessão do Supabase (verify_jwt = false em config.toml): quem autentica
// é o token do aparelho com a chave do aparelho, criada em register_device.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { handleDevice, MAX_DEVICE_BODY } from '../_shared/device-core.mjs';

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false }
});

const deps = {
  async findDevice(token: string, keyHash: string) {
    const { data, error } = await supabase.from('devices').select('user_id')
      .eq('token', token).eq('action_key_hash', keyHash).is('disabled_at', null).maybeSingle();
    if (error) throw error;
    return data ? { userId: data.user_id as string } : null;
  },
  async findMessage(userId: string, id: string) {
    const { data, error } = await supabase.from('messages').select('id, bot, kind, title, summary, payload')
      .eq('id', id).eq('owner_id', userId).maybeSingle();
    if (error) throw error;
    return data;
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
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > MAX_DEVICE_BODY) return respond(413, { error: 'payload_too_large' });
  const bodyText = req.method === 'POST' ? await req.text() : '';
  const result = await handleDevice({ method: req.method, bodyText }, deps);
  return respond(result.status, result.body);
});
