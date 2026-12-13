create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  headline text not null default '' check (char_length(headline) <= 160),
  bio text not null default '' check (char_length(bio) <= 1500),
  location text not null default '' check (char_length(location) <= 80),
  links jsonb not null default '[]'::jsonb
    check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 30 and pg_column_size(links) <= 16384),
  updated_at timestamptz not null default now()
);

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

alter table public.profiles enable row level security;

create policy "dono lê o seu perfil" on public.profiles
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "dono cria o seu perfil" on public.profiles
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy "dono atualiza o seu perfil" on public.profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.profiles from anon;
revoke delete, truncate, references, trigger on public.profiles from authenticated;

create table public.linkedin_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  urn text not null check (urn ~ '^urn:li:(activity|share|ugcPost):[0-9]{10,25}$'),
  url text not null check (url ~ '^https://www\.linkedin\.com/' and char_length(url) <= 600),
  note text not null default '' check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  constraint linkedin_posts_unique unique (user_id, urn)
);

create index linkedin_posts_user_created_idx on public.linkedin_posts (user_id, created_at desc);

alter table public.linkedin_posts enable row level security;

create policy "dono lê os seus posts" on public.linkedin_posts
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy "dono adiciona os seus posts" on public.linkedin_posts
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create function public.limit_linkedin_posts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.linkedin_posts where user_id = new.user_id) >= 100 then
    raise exception 'limite de 100 posts do LinkedIn' using errcode = '54000';
  end if;
  return new;
end;
$$;

revoke execute on function public.limit_linkedin_posts() from public, anon, authenticated;

create trigger linkedin_posts_limit before insert on public.linkedin_posts
  for each row execute function public.limit_linkedin_posts();

create policy "dono apaga os seus posts" on public.linkedin_posts
  for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.linkedin_posts from anon;
revoke update, truncate, references, trigger on public.linkedin_posts from authenticated;

create table public.profile_snapshots (
  owner_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('github', 'steam')),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  fetched_at timestamptz not null default now(),
  primary key (owner_id, source)
);

alter table public.profile_snapshots enable row level security;

create policy "dono lê os dados do seu perfil" on public.profile_snapshots
  for select to authenticated
  using (owner_id = (select auth.uid()));

revoke all on public.profile_snapshots from anon;
revoke insert, update, delete, truncate, references, trigger on public.profile_snapshots from authenticated;
