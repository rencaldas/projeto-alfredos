import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SITE_URL } from '../config';
import { isDemo } from './data';
import { supabase } from './supabase';
import type { PersonView } from './assist';
import type { PasswordStep } from './password';
import type { PersonAccess } from './peopleRules';

export interface Person {
  id: string;
  email: string;
  name: string;
  confirmed: boolean;
  last_sign_in_at: string | null;
  /** Última renovação da sessão: muda sempre que a pessoa abre o app, ao contrário de last_sign_in_at. */
  last_seen_at?: string | null;
  access: PersonAccess;
}

export interface PersonInput { email: string; name: string; access: PersonAccess }
export interface PersonLink { email: string; step: PasswordStep; url: string }

type Request =
  | { op: 'list' }
  | ({ op: 'invite' } & PersonInput)
  | ({ op: 'update'; id: string } & PersonInput)
  | { op: 'view' | 'link' | 'remove'; id: string };

/** Chama a função `members`. O erro lançado leva o código dela, que `peopleError` traduz. */
async function call<T>(body: Request): Promise<T> {
  if (import.meta.env.DEV && isDemo) return (await import('./demo')).demoMembers(body) as T;
  const { data, error } = await supabase.functions.invoke('members', { body });
  if (!error) return data as T;
  const reply = error.context instanceof Response ? await error.context.json().catch(() => null) : null;
  throw Object.assign(new Error('members'), { code: reply?.error });
}

/** O código vai depois do #: ele não chega a servidor nenhum, e a prévia do WhatsApp não gasta o link. */
const linkFor = (reply: { step: PasswordStep; token_hash: string }, email: string): PersonLink => ({
  email, step: reply.step, url: `${SITE_URL}#${new URLSearchParams({ token_hash: reply.token_hash, type: reply.step })}`
});

/** O que a pessoa vê no app, só para leitura. */
export const loadPersonView = (id: string) => call<PersonView>({ op: 'view', id });

export const usePeople = () => useQuery({
  queryKey: ['people'],
  queryFn: async () => (await call<{ people: Person[] }>({ op: 'list' })).people,
  staleTime: 30_000
});

function usePeopleMutation<Input, Output>(mutationFn: (input: Input) => Promise<Output>) {
  const client = useQueryClient();
  return useMutation({ mutationFn, onSettled: () => client.invalidateQueries({ queryKey: ['people'] }) });
}

export const useInvitePerson = () => usePeopleMutation(async (input: PersonInput) =>
  linkFor(await call({ op: 'invite', ...input }), input.email));
export const useUpdatePerson = () => usePeopleMutation(({ id, ...input }: PersonInput & { id: string }) => call({ op: 'update', id, ...input }));
export const usePersonLink = () => usePeopleMutation(async (person: Person) => linkFor(await call({ op: 'link', id: person.id }), person.email));
export const useRemovePerson = () => usePeopleMutation((id: string) => call({ op: 'remove', id }));
