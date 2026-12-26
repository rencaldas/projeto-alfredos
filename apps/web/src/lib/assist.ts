import { createContext, useContext } from 'react';
import { MutationCache, QueryClient } from '@tanstack/react-query';
import type { CommonGame, LibraryGame } from './games';
import type { BotRun, InboxRow } from './model';

/** O que a conta da pessoa mostra, como a função `members` devolve. `bots` vem com os nomes do banco. */
export interface PersonView { bots: string[]; messages: InboxRow[]; runs: BotRun[]; library: LibraryGame[]; common: CommonGame[] }

/** Pessoa que o dono está vendo. A sessão continua a dele: só os dados da tela vêm da conta dela. */
export interface Viewing {
  id: string;
  name: string;
  load: () => Promise<PersonView>;
  exit: () => void;
}

const ViewingContext = createContext<Viewing | null>(null);
export const ViewingProvider = ViewingContext.Provider;
export const useViewing = () => useContext(ViewingContext);

/**
 * Cache separado, para os dados da pessoa não se misturarem com os do dono. Toda gravação para aqui, antes de mudar
 * a tela ou sair do aparelho: a sessão é a do dono, e gravar mudaria a conta dele.
 */
export const createViewClient = () => new QueryClient({
  defaultOptions: { queries: { retry: 2 } },
  mutationCache: new MutationCache({ onMutate: () => { throw new Error('Só visualização'); } })
});

/** Mensagens, execuções e acessos chegam juntos: as buscas feitas ao mesmo tempo usam a mesma resposta. */
export const fetchView = (client: QueryClient, viewing: Viewing) =>
  client.fetchQuery({ queryKey: ['view', viewing.id], queryFn: viewing.load, staleTime: 5_000 });
