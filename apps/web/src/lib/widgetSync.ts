import { useEffect } from 'react';
import type { Msg } from './model';
import { isNative } from './native';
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

export function useWidgetSync(messages: Msg[], ready: boolean) {
  useEffect(() => {
    if (!isNative || !ready) return;
    const timer = setTimeout(() => pushWidgets(messages), 600);
    return () => clearTimeout(timer);
  }, [messages, ready]);
}

let githubSent = false;

export function syncGithubOnce() {
  if (!isNative || githubSent) return;
  githubSent = true;
  Alfredos.githubConfig({ username: githubUser(), lockScreen: githubLockScreen() }).catch(() => { githubSent = false; });
}
