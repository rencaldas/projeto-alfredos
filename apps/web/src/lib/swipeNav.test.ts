import { describe, expect, it } from 'vitest';
import { PAGE_SWIPE_AT, pageSwipeTarget } from './swipeNav';
import { botFromSlug, listPath } from './routes';

describe('arrastar a tela para trocar de seção', () => {
  const far = PAGE_SWIPE_AT + 10;

  it('como páginas lado a lado: dedo para a esquerda traz a próxima, para a direita a anterior', () => {
    expect(pageSwipeTarget(1, 4, -far, 0)).toBe(2);
    expect(pageSwipeTarget(1, 4, far, 0)).toBe(0);
  });

  it('para nas pontas, sem dar a volta', () => {
    expect(pageSwipeTarget(3, 4, -far, 0)).toBeNull();
    expect(pageSwipeTarget(0, 4, far, 0)).toBeNull();
  });

  it('ignora arraste curto e lento ou mais vertical que horizontal', () => {
    expect(pageSwipeTarget(1, 4, -(PAGE_SWIPE_AT - 1), 0, 1000)).toBeNull();
    expect(pageSwipeTarget(1, 4, -far, far)).toBeNull();
  });

  it('arraste curto mas rápido vale', () => {
    expect(pageSwipeTarget(0, 4, -40, 0, 60)).toBe(1);
    expect(pageSwipeTarget(0, 4, -20, 0, 10)).toBeNull();
  });

  it('fora das seções (Ajustes) não troca', () => {
    expect(pageSwipeTarget(-1, 4, -far, 0)).toBeNull();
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
