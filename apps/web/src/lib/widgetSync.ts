import { useEffect } from 'react';
import type { BotKey, Msg } from './model';
import { isNative, onAppResume } from './native';
import { githubLockScreen, githubUser, widgetDetails } from './prefs';
import { Alfredos } from './vault';
import { buildWidgetSnapshot, type BellState } from './widgets';

let lastSent = '';
let signedIn = false;

/** Só com uma conta aberta os widgets recebem dados. Sem isto, um envio atrasado os preenchia de novo depois de sair. */
export const allowWidgets = () => { signedIn = true; };

export function pushWidgets(messages: Msg[], bots: BotKey[], bell: BellState) {
  if (!isNative || !signedIn) return;
  const snapshot = buildWidgetSnapshot(messages, widgetDetails(), bots, bell);
  const json = JSON.stringify(snapshot);
  if (json === lastSent) return;
  lastSent = json;
  Alfredos.widgetsUpdate({ snapshot }).catch(() => { lastSent = ''; });
}

export async function clearWidgets() {
  signedIn = false;
  lastSent = '';
  if (isNative) await Alfredos.widgetsClear().catch(() => {});
}

/** `fetchedAt` muda a cada busca, mesmo sem mensagem nova. */
export function useWidgetSync(messages: Msg[], bots: BotKey[], { seenAt, cleared }: BellState, ready: boolean, fetchedAt: number) {
  // Com o app em segundo plano, um push pode ter mudado o resumo no Android: a próxima busca reenvia tudo.
  useEffect(() => onAppResume(() => { lastSent = ''; }), []);
  useEffect(() => {
    if (!isNative || !ready) return;
    const timer = setTimeout(() => pushWidgets(messages, bots, { seenAt, cleared }), 600);
    return () => clearTimeout(timer);
  }, [messages, bots, seenAt, cleared, ready, fetchedAt]);
}

let githubSent: boolean | null = null;

/** O gráfico do GitHub é do dono do projeto. Em outra conta, o widget fica sem usuário. */
export function syncGithub(isOwner: boolean) {
  if (!isNative || githubSent === isOwner) return;
  githubSent = isOwner;
  const config = isOwner ? { username: githubUser(), lockScreen: githubLockScreen() } : { username: '', lockScreen: false };
  Alfredos.githubConfig(config).catch(() => { githubSent = null; });
}
