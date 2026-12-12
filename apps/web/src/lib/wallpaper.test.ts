import { describe, expect, it } from 'vitest';
import { PHOTO_MAX_SIDE, fitWithin, wallpaperMessage } from './wallpaper';

describe('foto de fundo da tela de bloqueio', () => {
  it('reduz pelo maior lado, mantendo a proporção', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: PHOTO_MAX_SIDE, height: 1800 });
    expect(fitWithin(3000, 6000)).toEqual({ width: 1200, height: PHOTO_MAX_SIDE });
  });

  it('não aumenta foto pequena', () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
});

describe('aviso depois de aplicar', () => {
  it('explica cada resultado do Android', () => {
    expect(wallpaperMessage('ok')).toBe('Gráfico na tela de bloqueio');
    expect(wallpaperMessage('no_data')).toMatch(/GitHub/);
    expect(wallpaperMessage('not_allowed')).toMatch(/não deixa/);
    expect(wallpaperMessage(undefined)).toMatch(/Não foi possível/);
  });
});
