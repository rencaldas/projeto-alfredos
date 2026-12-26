import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';
import { isDemo } from './data';
import { fetchView, useViewing, type PersonView } from './assist';
import type { Msg } from './model';
import type { CommonGame, LibraryGame } from './games';
import type { Catalog, CoopGame } from './coop';
import type { Dlc } from './dlc';

const LEGO = { cover: 'a07a9a6c0c9c1225f5b260b4f29fe40e6f099f6b/header.jpg', poster: 'f40c725261e949ef758d80bb067d09794635927e/library_capsule.jpg' };
const PRAGMATA = { cover: 'e32e168b25ed68a0cf6264c220c07e96c2abfb56/header.jpg', poster: '2c65f388cb3ac6631c8a38ff1a59903263fc70e9/library_capsule.jpg' };
const steam = (appid: number, title: string, hours: number, played: string | null = null, art = {}): LibraryGame => ({
  key: `steam:${appid}`, appid, title, store: 'Steam', source: 'steam', minutes: Math.round(hours * 60), last_played_at: played, added_at: '2026-12-01T00:00:00Z', ...art
});
export const DEMO_LIBRARY: LibraryGame[] = [
  steam(730, 'Counter-Strike 2', 5234.5, '2026-12-18T22:00:00Z'),
  steam(252950, 'Rocket League', 492, '2026-12-10T22:00:00Z'),
  steam(1086940, "Baldur's Gate 3", 371.2, '2026-11-20T22:00:00Z'),
  steam(739630, 'Phasmophobia', 133, '2026-12-17T22:00:00Z'),
  steam(413150, 'Stardew Valley', 119.4),
  steam(292030, 'The Witcher 3: Wild Hunt', 104),
  steam(1145360, 'Hades', 61.3, '2026-12-01T22:00:00Z'),
  steam(367520, 'Hollow Knight', 42),
  steam(620, 'Portal 2', 21),
  steam(105600, 'Terraria', 18.5),
  steam(2215200, 'LEGO® Batman™: Legacy of the Dark Knight', 6.2, '2026-12-19T01:00:00Z', LEGO),
  steam(1091500, 'Cyberpunk 2077', 0),
  steam(252490, 'Rust', 0),
  { key: 'title:jogo da epic', appid: null, title: 'Jogo da Epic', store: 'Epic Games Store', source: 'resgate', minutes: 0, last_played_at: null, added_at: '2026-12-10T00:00:00Z' },
  { key: 'steam:3357650', appid: 3357650, title: 'PRAGMATA', store: 'Steam', source: 'resgate', minutes: 0, last_played_at: null, added_at: '2026-12-15T00:00:00Z', ...PRAGMATA }
];
export const DEMO_COMMON: CommonGame[] = [
  { appid: 1172620, title: 'Sea of Thieves', wanted_by: ['Yan'], owned_by: ['Titibson'] },
  { appid: 271590, title: 'Grand Theft Auto V Enhanced', wanted_by: [], owned_by: ['Titibson'] },
  { appid: 3357650, title: 'PRAGMATA', wanted_by: ['Yan'], owned_by: [], ...PRAGMATA },
  { appid: 2215200, title: 'LEGO® Batman™: Legacy of the Dark Knight', wanted_by: ['Titibson', 'Yan'], owned_by: [], ...LEGO }
];

/** Vendo outra pessoa, os jogos vêm junto com a conta dela: a sessão é a do dono, e o rpc traria os dele. */
function useGamesQuery<T>(key: string, rpc: string, demo: T, fromView: (view: PersonView) => T) {
  const viewing = useViewing();
  const client = useQueryClient();
  return useQuery({
    queryKey: [key],
    queryFn: async (): Promise<T> => {
      if (viewing) return fromView(await fetchView(client, viewing));
      if (isDemo) return demo;
      const { data, error } = await supabase.rpc(rpc);
      if (error) throw error;
      return (data ?? []) as T;
    },
    staleTime: 60_000,
    retry: 1
  });
}

export const useLibrary = () => useGamesQuery<LibraryGame[]>('library', 'my_library', DEMO_LIBRARY, (view) => view.library);
export const useCommonGames = () => useGamesQuery<CommonGame[]>('games_in_common', 'games_in_common', DEMO_COMMON, (view) => view.common);

/** Os catálogos das vitrines, iguais para todo mundo. */
function useCatalog<T>(name: 'coop' | 'dlc', demo: () => Promise<Catalog<T>>) {
  const viewing = useViewing();
  return useQuery({
    queryKey: [name],
    queryFn: async (): Promise<Catalog<T>> => {
      if (isDemo) return demo();
      const { data, error } = await supabase.from('game_catalog').select('games, updated_at').eq('name', name).maybeSingle();
      if (error) throw error;
      return (data as Catalog<T> | null) ?? { games: [], updated_at: null };
    },
    enabled: !viewing,
    staleTime: 5 * 60_000,
    retry: 1
  });
}

export const useCoop = () => useCatalog<CoopGame>('coop', async () => (await import('./demoCoop')).demoCoop());
export const useDlcs = () => useCatalog<Dlc>('dlc', async () => (await import('./demoDlc')).demoDlcs());

/** Marca ou desmarca um jogo grátis como resgatado. Resgatar também marca a mensagem como lida. */
export function useClaimGame() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ m, claimed }: { m: Msg; claimed: boolean }) => {
      if (isDemo) return;
      const { error } = await supabase.rpc('claim_game', { p_message_id: m.id, p_claimed: claimed });
      if (error) throw error;
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ['library'] });
      void client.invalidateQueries({ queryKey: ['inbox'] });
    }
  });
}

/** Tira da biblioteca um jogo que você marcou como resgatado. Os da Steam saem só quando somem da Steam. */
export function useRemoveClaimed() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (game: LibraryGame) => {
      if (isDemo || game.source !== 'resgate') return;
      const { error } = await supabase.from('game_lists').delete().eq('list', 'library').eq('game_key', game.key);
      if (error) throw error;
    },
    onSettled: () => { void client.invalidateQueries({ queryKey: ['library'] }); }
  });
}
