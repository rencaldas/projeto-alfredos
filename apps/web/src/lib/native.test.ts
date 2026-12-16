import { describe, expect, it } from 'vitest';
import { isIosHomeApp, routeFromDeepLink } from './native';

describe('isIosHomeApp', () => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';

  it('vale só para o site aberto pela Tela de Início do iPhone', () => {
    expect(isIosHomeApp({ userAgent: iphone, standalone: true })).toBe(true);
    expect(isIosHomeApp({ userAgent: iphone, standalone: false })).toBe(false);
  });

  it('deixa Android, PC e iPad com o layout do site', () => {
    expect(isIosHomeApp({ userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome/143.0 Mobile Safari/537.36' })).toBe(false);
    expect(isIosHomeApp({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0 Safari/537.36' })).toBe(false);
    expect(isIosHomeApp({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.5 Safari/605.1.15', standalone: true })).toBe(false);
  });
});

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
