import { createClient, type User } from 'npm:@supabase/supabase-js@2';
import { readBody } from '../_shared/body.mjs';
import { allowedOrigin } from '../_shared/dismiss-core.mjs';
import { handleMembers, MAX_MEMBERS_BODY } from '../_shared/members-core.mjs';

const ownerId = (Deno.env.get('ALFREDOS_OWNER_ID') ?? '').trim().toLowerCase();
const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false }
});

const PAGE = 200;

// O nome fica em app_metadata porque user_metadata pode ser alterado pela própria pessoa.
const toPerson = (user: User) => ({
  id: user.id,
  email: user.email ?? '',
  name: typeof user.app_metadata?.name === 'string' ? user.app_metadata.name : '',
  confirmed: Boolean(user.email_confirmed_at),
  created_at: user.created_at,
  last_sign_in_at: user.last_sign_in_at ?? null
});

const deps = {
  ownerId,
  async users() {
    const people = [];
    for (let page = 1; ; page += 1) {
      const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: PAGE });
      if (error) throw error;
      people.push(...data.users.map(toPerson));
      if (data.users.length < PAGE) break;
    }
    // Sem a função no banco a lista segue de pé, só sem o último acesso.
    const { data: seen, error } = await supabase.rpc('members_last_seen');
    if (error) console.error(JSON.stringify({ event: 'last_seen_failed', code: error.code }));
    const lastSeen = new Map((seen ?? []).map((row: { user_id: string; last_seen_at: string }) => [row.user_id, row.last_seen_at]));
    return people.map((person) => ({ ...person, last_seen_at: lastSeen.get(person.id) ?? null }));
  },
  async grants(owner: string) {
    const { data, error } = await supabase.from('bot_access').select('member_id, bot').eq('owner_id', owner);
    if (error) throw error;
    return data ?? [];
  },
  async accounts() {
    const { data, error } = await supabase.from('bot_accounts').select('user_id, bot, active, steam_id, settings');
    if (error) throw error;
    return data ?? [];
  },
  // Só leitura, sem criar sessão: a conta da pessoa fica como estava, inclusive a última entrada.
  async view(id: string) {
    const { data, error } = await supabase.rpc('member_view', { p_member: id });
    if (error) throw error;
    return data;
  },
  // Só gera o código: nenhum e-mail sai daqui. O app monta o link e o dono manda por onde quiser.
  async createLink(type: 'invite' | 'recovery', email: string) {
    const { data, error } = await supabase.auth.admin.generateLink({ type, email });
    if (error) throw error;
    return { id: data.user.id, token_hash: data.properties.hashed_token };
  },
  async updateUser(id: string, { email, name, password }: { email?: string; name?: string; password?: string }) {
    const { error } = await supabase.auth.admin.updateUserById(id, {
      ...(email !== undefined && { email }),
      ...(password !== undefined && { password }),
      ...(name !== undefined && { app_metadata: { name } })
    });
    if (error) throw error;
  },
  async saveAccess(owner: string, member: string, access: { shared: string[]; accounts: object[] }) {
    const { error } = await supabase.rpc('set_member_bots', {
      p_owner: owner, p_member: member, p_shared: access.shared, p_accounts: access.accounts
    });
    if (error) throw error;
  },
  async signOutUser(id: string) {
    const { error } = await supabase.rpc('sign_out_member', { p_user: id });
    if (error) throw error;
  },
  async deleteUser(id: string) {
    const { error } = await supabase.auth.admin.deleteUser(id);
    if (error) throw error;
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
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'cache-control': 'no-store', 'content-type': 'application/json; charset=utf-8' } });

  if (req.method === 'OPTIONS') return new Response(null, { status: origin ? 204 : 403, headers: cors });
  if (!supabaseUrl || !serviceKey || !ownerId) {
    console.error(JSON.stringify({ event: 'misconfigured' }));
    return respond(500, { error: 'misconfigured' });
  }
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > MAX_MEMBERS_BODY) return respond(413, { error: 'payload_too_large' });

  const userId = req.method === 'POST' ? await userFrom(req) : null;
  const bodyText = userId === ownerId ? await readBody(req, MAX_MEMBERS_BODY) : '';
  if (bodyText === null) return respond(413, { error: 'payload_too_large' });
  const result = await handleMembers({ method: req.method, bodyText, userId }, deps);
  return respond(result.status, result.body);
});
