import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSnapshots, offlineText, readSnapshot, setOfflineUser, writeSnapshot } from './offline';

const store = new Map<string, string>();
let full = false;
vi.stubGlobal('localStorage', {
  get length() { return store.size; },
  key: (index: number) => [...store.keys()][index] ?? null,
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => {
    if (full && value.length > 400) throw new DOMException('cheio', 'QuotaExceededError');
    store.set(key, value);
  },
  removeItem: (key: string) => { store.delete(key); }
});

describe('cópia para abrir sem internet', () => {
  beforeEach(() => { store.clear(); full = false; vi.useFakeTimers(); setOfflineUser(null); });
  afterEach(() => { vi.useRealTimers(); });

  it('guarda por conta e só devolve para a mesma conta', () => {
    setOfflineUser('ana');
    writeSnapshot('inbox', [{ id: 1 }], 1000);
    vi.runAllTimers();
    setOfflineUser('bia');
    expect(readSnapshot('inbox')).toBeUndefined();
    setOfflineUser('ana');
    expect(readSnapshot('inbox')).toEqual({ data: [{ id: 1 }], at: 1000 });
  });

  it('sem conta não lê nem grava', () => {
    writeSnapshot('inbox', [1], 1);
    vi.runAllTimers();
    expect(store.size).toBe(0);
    expect(readSnapshot('inbox')).toBeUndefined();
  });

  it('junta gravações seguidas numa só e a leitura já vê a última', () => {
    setOfflineUser('ana');
    const spy = vi.spyOn(globalThis.localStorage, 'setItem');
    writeSnapshot('inbox', [1], 1);
    writeSnapshot('inbox', [1, 2], 2);
    expect(readSnapshot('inbox')).toEqual({ data: [1, 2], at: 2 });
    vi.runAllTimers();
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('sem espaço, guarda só as mensagens mais recentes', () => {
    setOfflineUser('ana');
    full = true;
    const rows = Array.from({ length: 300 }, (_, id) => ({ id }));
    writeSnapshot('inbox', rows, 5);
    vi.runAllTimers();
    expect(store.size).toBe(0);
    full = false;
    writeSnapshot('inbox', rows, 6);
    vi.runAllTimers();
    setOfflineUser('outra');
    setOfflineUser('ana');
    expect((readSnapshot<unknown[]>('inbox')?.data ?? []).length).toBe(300);
  });

  it('sair da conta apaga tudo, inclusive o que ainda ia ser gravado', () => {
    setOfflineUser('ana');
    store.set('outra-chave', 'fica');
    writeSnapshot('access', { isOwner: true }, 1);
    vi.runAllTimers();
    writeSnapshot('inbox', [1], 2);
    clearSnapshots();
    vi.runAllTimers();
    expect([...store.keys()]).toEqual(['outra-chave']);
    expect(readSnapshot('access')).toBeUndefined();
  });

  it('avisa até quando vai a cópia', () => {
    const now = new Date('2026-12-17T18:00:00-03:00');
    expect(offlineText(new Date('2026-12-17T14:32:00-03:00').valueOf(), now)).toBe('Sem internet. Mostrando o que chegou até hoje, 14:32.');
    expect(offlineText(new Date('2026-12-15T09:05:00-03:00').valueOf(), now)).toBe('Sem internet. Mostrando o que chegou até 15/12, 09:05.');
    expect(offlineText(0, now)).toMatch(/Assim que a conexão voltar/);
  });
});
