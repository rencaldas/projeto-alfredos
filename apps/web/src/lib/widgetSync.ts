import { useEffect } from 'react';
import type { Msg } from './model';
import { isNative, onAppResume } from './native';
import { githubLockScreen, githubUser, widgetDetails } from './prefs';
import { Alfredos } from './vault';
import { buildWidgetSnapshot } from './widgets';

let lastSent = '';

export function pushWidgets(messages: Msg[]) {
  if (!isNative) return;
  const snapshot = buildWidgetSnapshot(messages, widgetDetails());
  const json = JSON.stringify(snapshot);
  if (json === lastSent) return;
  lastSent = json;
  Alfredos.widgetsUpdate({ snapshot }).catch(() => { lastSent = ''; });
}

export function clearWidgets() {
  if (!isNative) return;
  lastSent = '';
  Alfredos.widgetsClear().catch(() => {});
}

/** `fetchedAt` muda a cada busca, mesmo sem mensagem nova. */
export function useWidgetSync(messages: Msg[], ready: boolean, fetchedAt: number) {
  // Com o app em segundo plano, um push pode ter mudado o resumo no Android: a próxima busca reenvia tudo.
  useEffect(() => onAppResume(() => { lastSent = ''; }), []);
  useEffect(() => {
    if (!isNative || !ready) return;
    const timer = setTimeout(() => pushWidgets(messages), 600);
    return () => clearTimeout(timer);
  }, [messages, ready, fetchedAt]);
}

let githubSent = false;

export function syncGithubOnce() {
  if (!isNative || githubSent) return;
  githubSent = true;
  Alfredos.githubConfig({ username: githubUser(), lockScreen: githubLockScreen() }).catch(() => { githubSent = false; });
}
