import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addBellCleared, bellCleared, removeBellCleared } from './prefs';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => { store.set(key, value); }
});

describe('mensagens limpas do sino', () => {
  beforeEach(() => store.clear());

  it('continuam limpas depois de reabrir o app e somam a cada Limpar', () => {
    addBellCleared(['a', 'b']);
    addBellCleared(['b', 'c']);
    expect([...bellCleared()]).toEqual(['a', 'b', 'c']);
  });

  it('saem da espera quando o banco confirma', () => {
    addBellCleared(['a', 'b']);
    expect([...removeBellCleared(['a'])]).toEqual(['b']);
    expect([...bellCleared()]).toEqual(['b']);
  });

  it('guardam só as mais recentes ao passar do limite', () => {
    addBellCleared(['antiga']);
    const cleared = addBellCleared(Array.from({ length: 2000 }, (_, i) => `m${i}`));
    expect(cleared.size).toBe(2000);
    expect(cleared.has('antiga')).toBe(false);
  });

  it('começam vazias quando o valor guardado está quebrado', () => {
    store.set('alfredos.sino.limpas', '{');
    expect(bellCleared().size).toBe(0);
  });
});
