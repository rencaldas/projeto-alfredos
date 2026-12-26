import { MutationObserver } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { createViewClient, fetchView, type PersonView } from './assist';

describe('ver como a pessoa', () => {
  it('barra toda gravação antes de mudar a tela ou chamar o servidor', async () => {
    const mutationFn = vi.fn(async () => {});
    const onMutate = vi.fn();
    const mutation = new MutationObserver<void, Error, string>(createViewClient(), { mutationFn, onMutate });
    await expect(mutation.mutate('x')).rejects.toThrow('Só visualização');
    expect(onMutate).not.toHaveBeenCalled();
    expect(mutationFn).not.toHaveBeenCalled();
  });

  it('busca a conta uma vez só para as telas que pedem juntas', async () => {
    const view: PersonView = { bots: ['gamer'], messages: [], runs: [], library: [], common: [] };
    const load = vi.fn(async () => view);
    const client = createViewClient();
    const viewing = { id: 'p1', name: 'Ana', load, exit: () => {} };
    expect(await Promise.all([fetchView(client, viewing), fetchView(client, viewing)])).toEqual([view, view]);
    expect(load).toHaveBeenCalledTimes(1);
    client.clear();
  });
});
