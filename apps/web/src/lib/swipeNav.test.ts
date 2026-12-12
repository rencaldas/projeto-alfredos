import { describe, expect, it } from 'vitest';
import { SWIPE_NAV_AT, swipeTarget } from './swipeNav';
import { botFromSlug, listPath } from './routes';

describe('arrastar na barra de botões', () => {
  const far = SWIPE_NAV_AT + 10;

  it('segue o dedo: direita vai para o próximo, esquerda para o anterior', () => {
    expect(swipeTarget(1, 4, far, 0)).toBe(2);
    expect(swipeTarget(1, 4, -far, 0)).toBe(0);
  });

  it('para nas pontas, sem dar a volta', () => {
    expect(swipeTarget(3, 4, far, 0)).toBeNull();
    expect(swipeTarget(0, 4, -far, 0)).toBeNull();
  });

  it('ignora arraste curto ou mais vertical que horizontal', () => {
    expect(swipeTarget(1, 4, SWIPE_NAV_AT - 1, 0)).toBeNull();
    expect(swipeTarget(1, 4, far, far)).toBeNull();
  });

  it('sem botão ativo, começa pela ponta do lado de onde o dedo veio', () => {
    expect(swipeTarget(-1, 4, far, 0)).toBe(0);
    expect(swipeTarget(-1, 4, -far, 0)).toBe(3);
  });
});

describe('filtro de Alfredo em Salvos e Arquivo', () => {
  it('monta e lê o endereço', () => {
    expect(listPath('saved', 'game')).toBe('/caixa/salvos?alfredo=gamer');
    expect(listPath('archived', null)).toBe('/caixa/arquivadas');
    expect(botFromSlug('secretario')).toBe('job');
  });

  it('não aceita o que não é Alfredo', () => {
    expect(botFromSlug('salvos')).toBeNull();
    expect(botFromSlug('qualquer')).toBeNull();
    expect(botFromSlug(null)).toBeNull();
  });
});
