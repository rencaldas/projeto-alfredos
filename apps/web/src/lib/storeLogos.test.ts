import { describe, expect, it } from 'vitest';
import { storeLogo } from './storeLogos';

describe('logo da loja no selo do jogo grátis', () => {
  it('reconhece pela loja ou pelo texto de plataformas', () => {
    expect(storeLogo('Epic Games Store', 'PC, Epic Games Store')?.key).toBe('epic');
    expect(storeLogo(undefined, 'PC, Steam')?.key).toBe('steam');
    expect(storeLogo('GOG', null)?.key).toBe('gog');
    expect(storeLogo(null, 'PC, Itch.io')?.key).toBe('itch');
    expect(storeLogo(null, 'PC, Ubisoft')?.key).toBe('ubisoft');
  });

  it('sem loja conhecida, sem logo', () => {
    expect(storeLogo(null, 'Android')).toBeNull();
    expect(storeLogo(undefined, undefined)).toBeNull();
  });
});
