import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';
import { isDemo } from './data';
import { useViewing } from './assist';
import type { Msg } from './model';
import type { CommonGame, LibraryGame } from './games';

const DEMO_LIBRARY: LibraryGame[] = [
  { key: 'steam:730', appid: 730, title: 'Counter-Strike 2', store: 'Steam', source: 'steam', minutes: 9000, last_played_at: null, added_at: '2026-12-01T00:00:00Z' },
  { key: 'steam:620', appid: 620, title: 'Portal 2', store: 'Steam', source: 'steam', minutes: 1260, last_played_at: null, added_at: '2026-12-01T00:00:00Z' },
  { key: 'title:jogo da epic', appid: null, title: 'Jogo da Epic', store: 'Epic Games Store', source: 'resgate', minutes: 0, last_played_at: null, added_at: '2026-12-10T00:00:00Z' }
];
const DEMO_COMMON: CommonGame[] = [{ appid: 1145360, title: 'Hades', wanted_by: ['Primo'], owned_by: [] }, { appid: 367520, title: 'Hollow Knight', wanted_by: [], owned_by: ['Primo'] }];

/** Os jogos são da conta de quem entrou: vendo outra pessoa, nada aparece (a sessão ainda é a do dono). */
function useGamesQuery<T>(key: string, rpc: string, demo: T) {
  const viewing = useViewing();
  return useQuery({
    queryKey: [key],
    queryFn: async (): Promise<T> => {
      if (isDemo) return demo;
      const { data, error } = await supabase.rpc(rpc);
      if (error) throw error;
      return (data ?? []) as T;
    },
    enabled: !viewing,
    staleTime: 60_000,
    retry: 1
  });
}

export const useLibrary = () => useGamesQuery<LibraryGame[]>('library', 'my_library', DEMO_LIBRARY);
export const useCommonGames = () => useGamesQuery<CommonGame[]>('games_in_common', 'games_in_common', DEMO_COMMON);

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
