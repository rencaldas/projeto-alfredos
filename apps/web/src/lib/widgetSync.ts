// Leva o resumo da caixa para os widgets do Android sempre que as mensagens mudam.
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

/** Ao sair da conta, os widgets voltam ao estado vazio. */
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

/** Conta ao lado nativo qual usuário do GitHub desenhar (uma vez por abertura do app). */
export function syncGithubOnce() {
  if (!isNative || githubSent) return;
  githubSent = true;
  Alfredos.githubConfig({ username: githubUser(), lockScreen: githubLockScreen() }).catch(() => { githubSent = false; });
}
