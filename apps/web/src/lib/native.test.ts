import { describe, expect, it } from 'vitest';
import { routeFromDeepLink } from './native';

describe('routeFromDeepLink', () => {
  it('abre a mensagem pelo link do aviso', () => {
    expect(routeFromDeepLink('alfredos://m/7c1f0a52-3b8e-4d7e-9a51-0e2f4b6c8d10')).toBe('/m/7c1f0a52-3b8e-4d7e-9a51-0e2f4b6c8d10');
  });

  it('abre listas e mantém o filtro', () => {
    expect(routeFromDeepLink('alfredos://caixa/gamer')).toBe('/caixa/gamer');
    expect(routeFromDeepLink('alfredos://caixa?filtro=nao-lidas')).toBe('/caixa?filtro=nao-lidas');
    expect(routeFromDeepLink('alfredos://caixa/')).toBe('/caixa');
  });

  it('abre os ajustes (widget do GitHub sem usuário)', () => {
    expect(routeFromDeepLink('alfredos://ajustes')).toBe('/ajustes');
  });

  it('ignora links de outros esquemas e rotas desconhecidas', () => {
    expect(routeFromDeepLink('https://alfredos-caixa.pages.dev/m/1')).toBeNull();
    expect(routeFromDeepLink('alfredos://ajustes/apagar-tudo')).toBeNull();
    expect(routeFromDeepLink('alfredos://m/a/b')).toBeNull();
    expect(routeFromDeepLink('alfredos://m/<script>')).toBeNull();
    expect(routeFromDeepLink('não é url')).toBeNull();
  });
});
