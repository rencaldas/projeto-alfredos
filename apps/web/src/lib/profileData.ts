import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';
import { isDemo } from './data';
import { tapFeedback } from './native';
import { EMPTY_PROFILE, cleanLinks, type GithubSnapshot, type LinkedinPost, type ProfileData, type ProfileRow, type SteamSnapshot } from './profile';

const KEY = ['profile'];

async function userId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error('Sessão expirada. Entre de novo.');
  return id;
}

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '');

async function fetchProfile(): Promise<ProfileData> {
  if (isDemo) return (await import('./demo')).demoProfile();
  const [profile, snapshots, posts] = await Promise.all([
    supabase.from('profiles').select('display_name, headline, bio, location, links').maybeSingle(),
    supabase.from('profile_snapshots').select('source, data, fetched_at'),
    supabase.from('linkedin_posts').select('id, urn, url, note, created_at').order('created_at', { ascending: false }).limit(100)
  ]);
  const failed = [profile, snapshots, posts].find((result) => result.error);
  if (failed?.error) throw failed.error;
  const row = profile.data as Partial<ProfileRow> | null;
  const snapshot = (source: string) => {
    const found = (snapshots.data ?? []).find((item) => item.source === source);
    return found ? { data: found.data, fetchedAt: new Date(found.fetched_at) } : null;
  };
  return {
    profile: row
      ? { display_name: text(row.display_name, 80), headline: text(row.headline, 160), bio: text(row.bio, 1500), location: text(row.location, 80), links: cleanLinks(row.links) }
      : EMPTY_PROFILE,
    github: snapshot('github') as { data: GithubSnapshot; fetchedAt: Date } | null,
    steam: snapshot('steam') as { data: SteamSnapshot; fetchedAt: Date } | null,
    posts: (posts.data ?? []) as LinkedinPost[]
  };
}

export function useProfile(enabled = true) {
  return useQuery({ queryKey: KEY, queryFn: fetchProfile, staleTime: 60_000, refetchOnWindowFocus: true, enabled });
}

function useProfileMutation<T>(run: (input: T) => Promise<void>, apply: (data: ProfileData, input: T) => ProfileData) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: T) => { if (!isDemo) await run(input); },
    onMutate: async (input: T) => {
      await client.cancelQueries({ queryKey: KEY });
      const previous = client.getQueryData<ProfileData>(KEY);
      if (previous) client.setQueryData<ProfileData>(KEY, apply(previous, input));
      return { previous };
    },
    onSuccess: () => tapFeedback(),
    onError: (_error, _input, context) => {
      if (context?.previous) client.setQueryData(KEY, context.previous);
    },
    onSettled: () => {
      if (!isDemo) client.invalidateQueries({ queryKey: KEY });
    }
  });
}

export function useSaveProfile() {
  return useProfileMutation<ProfileRow>(async (profile) => {
    const { error } = await supabase.from('profiles').upsert({ user_id: await userId(), ...profile, links: cleanLinks(profile.links) });
    if (error) throw error;
  }, (data, profile) => ({ ...data, profile: { ...profile, links: cleanLinks(profile.links) } }));
}

/** Adiciona um ou vários posts de uma vez (links colados ou o Shares.csv do LinkedIn). */
export function useAddPosts() {
  return useProfileMutation<{ urn: string; url: string }[]>(async (posts) => {
    const user_id = await userId();
    const { error } = await supabase.from('linkedin_posts').insert(posts.map(({ urn, url }) => ({ user_id, urn, url })));
    if (error) throw error;
  }, (data, posts) => ({
    ...data,
    posts: [...posts.map(({ urn, url }) => ({ id: `novo-${urn}`, urn, url, note: '', created_at: new Date().toISOString() })), ...data.posts]
  }));
}

export function useRemovePost() {
  return useProfileMutation<string>(async (id) => {
    const { error } = await supabase.from('linkedin_posts').delete().eq('id', id);
    if (error) throw error;
  }, (data, id) => ({ ...data, posts: data.posts.filter((post) => post.id !== id) }));
}
