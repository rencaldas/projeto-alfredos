const WIDGET_DETAILS = 'alfredos.widgets.detalhes';
const GITHUB_USER = 'alfredos.github.usuario';
const GITHUB_LOCK = 'alfredos.github.bloqueio';

export const DEFAULT_GITHUB_USER = 'rencaldas';

const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch {} };

const BELL_SEEN = 'alfredos.sino.visto';

export const bellSeenAt = () => Number(read(BELL_SEEN)) || 0;
export const setBellSeenAt = (at: number) => write(BELL_SEEN, String(at));

const BELL_CLEARED = 'alfredos.sino.limpas';
/** Bem acima das 500 mensagens que a caixa carrega, sem a lista crescer para sempre. */
const BELL_CLEARED_LIMIT = 2000;

/** Ids tirados do sino neste aparelho que o banco ainda não confirmou. Sem conexão, esperam aqui até a próxima busca. */
export function bellCleared(): Set<string> {
  try {
    const ids = JSON.parse(read(BELL_CLEARED) ?? '[]');
    return new Set(Array.isArray(ids) ? ids : []);
  } catch { return new Set(); }
}

export function addBellCleared(ids: string[]): Set<string> {
  const next = [...new Set([...bellCleared(), ...ids])].slice(-BELL_CLEARED_LIMIT);
  write(BELL_CLEARED, JSON.stringify(next));
  return new Set(next);
}

export function removeBellCleared(ids: string[]): Set<string> {
  const next = bellCleared();
  ids.forEach((id) => next.delete(id));
  write(BELL_CLEARED, JSON.stringify([...next]));
  return next;
}

export const widgetDetails = () => read(WIDGET_DETAILS) === '1';
export const setWidgetDetails = (on: boolean) => write(WIDGET_DETAILS, on ? '1' : '0');

export const githubUser = () => read(GITHUB_USER) ?? DEFAULT_GITHUB_USER;
export const setGithubUser = (user: string) => write(GITHUB_USER, user);

export const githubLockScreen = () => read(GITHUB_LOCK) === '1';
export const setGithubLockScreen = (on: boolean) => write(GITHUB_LOCK, on ? '1' : '0');

export const normalizeGithubUser = (value: string) => value.trim().replace(/^@/, '');
export const isGithubUser = (value: string) => value === '' || /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(value);
