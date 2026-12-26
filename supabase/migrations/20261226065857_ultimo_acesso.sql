-- O last_sign_in_at do Auth só muda quando a pessoa digita a senha. Quem fica logado
-- nunca mais passa por ali, e a tela de Pessoas parava no dia do primeiro login.
-- A sessão é renovada toda vez que o app abre com o token vencido (passa de uma hora)
-- e a cada hora com ele aberto, então a renovação mais recente é o último acesso.
create or replace function public.members_last_seen()
returns table (user_id uuid, last_seen_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select s.user_id, max(coalesce(s.updated_at, s.created_at))
  from auth.sessions s
  where s.user_id is not null
  group by s.user_id;
$$;

revoke execute on function public.members_last_seen() from public, anon, authenticated;
grant execute on function public.members_last_seen() to service_role;
