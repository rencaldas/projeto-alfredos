import { describe, expect, it } from 'vitest';
import { needsRegister } from './push';

describe('registro do push', () => {
  const now = 1_800_000_000_000;
  it('registra quando o token muda ou nunca foi registrado', () => {
    expect(needsRegister('novo', 'velho', now - 1000, now)).toBe(true);
    expect(needsRegister('tok', null, 0, now)).toBe(true);
  });
  it('não repete o registro do mesmo token na mesma semana', () => {
    expect(needsRegister('tok', 'tok', now - 60_000, now)).toBe(false);
  });
  it('renova depois de uma semana', () => {
    expect(needsRegister('tok', 'tok', now - 8 * 24 * 60 * 60_000, now)).toBe(true);
  });
});
