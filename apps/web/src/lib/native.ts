import { Capacitor } from '@capacitor/core';
import { App as NativeApp } from '@capacitor/app';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

export const isNative = Capacitor.isNativePlatform();

export function routeFromDeepLink(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'alfredos:') return null;
  const path = `/${parsed.hostname}${parsed.pathname}`.replace(/\/+$/, '') || '/';
  if (path === '/' || path === '/caixa' || path === '/ajustes' || /^\/caixa\/[a-z-]+$/.test(path) || /^\/m\/[\w-]+$/.test(path)) {
    return path + parsed.search;
  }
  return null;
}

export function onAppResume(callback: (awayMs: number) => void): () => void {
  if (!isNative) return () => {};
  let leftAt = 0;
  const handle = NativeApp.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) { leftAt = Date.now(); return; }
    if (leftAt) callback(Date.now() - leftAt);
    leftAt = 0;
  });
  return () => { handle.then((h) => h.remove()).catch(() => {}); };
}

export function tapFeedback() {
  if (isNative) Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
}

export function syncStatusBar(theme: 'dark' | 'light') {
  if (isNative) StatusBar.setStyle({ style: theme === 'dark' ? Style.Dark : Style.Light }).catch(() => {});
}

export function hideSplash() {
  if (isNative) SplashScreen.hide({ fadeOutDuration: 200 }).catch(() => {});
}

let launchHandled = false;

interface NativeHandlers {
  navigate: (path: string) => void;
  back: () => boolean;
}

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
  if (!launchHandled) {
    launchHandled = true;
    NativeApp.getLaunchUrl().then((launch) => {
      const route = launch?.url ? routeFromDeepLink(launch.url) : null;
      if (route) navigate(route);
    }).catch(() => {});
  }
  return () => subs.forEach((sub) => sub.then((handle) => handle.remove()));
}
