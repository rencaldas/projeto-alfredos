import { describe, expect, it } from 'vitest';
import { PAGE_SWIPE_AT, pageSwipeTarget } from './swipeNav';
import { botFromSlug, categoryFromSlug, listPath } from './routes';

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

describe('filtro de Alfredo em Mais tarde', () => {
  it('monta e lê o endereço', () => {
    expect(listPath('game')).toBe('/caixa/mais-tarde?alfredo=gamer');
    expect(listPath(null)).toBe('/caixa/mais-tarde');
    expect(botFromSlug('secretario')).toBe('job');
  });

  it('o endereço antigo de Salvos continua abrindo Mais tarde', () => {
    expect(categoryFromSlug('salvos')).toBe('saved');
    expect(categoryFromSlug('mais-tarde')).toBe('saved');
  });

  it('não aceita o que não é Alfredo', () => {
    expect(botFromSlug('salvos')).toBeNull();
    expect(botFromSlug('mais-tarde')).toBeNull();
    expect(botFromSlug('qualquer')).toBeNull();
    expect(botFromSlug(null)).toBeNull();
  });
});
