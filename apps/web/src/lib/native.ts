// Integração com o app Android (Capacitor). No navegador, tudo aqui vira no-op.
import { Capacitor } from '@capacitor/core';
import { App as NativeApp } from '@capacitor/app';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

export const isNative = Capacitor.isNativePlatform();

/** Converte alfredos://m/{id} (ou alfredos://caixa/gamer) numa rota do app; null se não for nossa. */
export function routeFromDeepLink(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'alfredos:') return null;
  const path = `/${parsed.hostname}${parsed.pathname}`.replace(/\/+$/, '') || '/';
  if (path === '/' || path === '/caixa' || /^\/caixa\/[a-z-]+$/.test(path) || /^\/m\/[\w-]+$/.test(path)) {
    return path + parsed.search;
  }
  return null;
}

/** Vibração curta ao concluir uma ação (lida, salva, arquivada). */
export function tapFeedback() {
  if (isNative) Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
}

/** Ícones da barra de status claros no tema escuro e escuros no tema claro. */
export function syncStatusBar(theme: 'dark' | 'light') {
  if (isNative) StatusBar.setStyle({ style: theme === 'dark' ? Style.Dark : Style.Light }).catch(() => {});
}

export function hideSplash() {
  if (isNative) SplashScreen.hide({ fadeOutDuration: 200 }).catch(() => {});
}

let launchHandled = false;

interface NativeHandlers {
  navigate: (path: string) => void;
  /** Volta uma tela; devolve false quando já está no início. */
  back: () => boolean;
}

/** Liga os links alfredos:// e o botão voltar do Android. Devolve a função de desligar. */
export function listenNative({ navigate, back }: NativeHandlers): () => void {
  if (!isNative) return () => {};
  const subs = [
    NativeApp.addListener('appUrlOpen', ({ url }) => {
      const route = routeFromDeepLink(url);
      if (route) navigate(route);
    }),
    NativeApp.addListener('backButton', () => {
      if (!back()) NativeApp.minimizeApp().catch(() => {});
    })
  ];
  // App aberto a partir de um link (frio): segue para a rota do link, uma vez só por processo.
  if (!launchHandled) {
    launchHandled = true;
    NativeApp.getLaunchUrl().then((launch) => {
      const route = launch?.url ? routeFromDeepLink(launch.url) : null;
      if (route) navigate(route);
    }).catch(() => {});
  }
  return () => subs.forEach((sub) => sub.then((handle) => handle.remove()));
}
