import type { BotKey } from './model';

export type GamerMode = 'off' | 'own' | 'shared';
export interface PersonAccess {
  gamer: GamerMode;
  steam_id: string | null;
  jornalista: boolean;
  sentinela: boolean;
  secretario: boolean;
}

export const NO_ACCESS: PersonAccess = { gamer: 'off', steam_id: null, jornalista: false, sentinela: false, secretario: false };

/** Os Alfredos que a pessoa vê, na ordem do app. */
export function accessBots(access: PersonAccess): { bot: BotKey; own: boolean }[] {
  return [
    ...(access.gamer === 'off' ? [] : [{ bot: 'game' as const, own: access.gamer === 'own' }]),
    ...(access.jornalista ? [{ bot: 'news' as const, own: false }] : []),
    ...(access.secretario ? [{ bot: 'job' as const, own: false }] : []),
    ...(access.sentinela ? [{ bot: 'security' as const, own: false }] : [])
  ];
}

/** Aceita os 17 números ou o link steamcommunity.com/profiles/…. Vazio é null; undefined é inválido. */
export function readSteamId(text: string): string | null | undefined {
  const value = text.trim();
  if (!value) return null;
  return value.match(/^(?:https?:\/\/(?:www\.)?steamcommunity\.com\/profiles\/)?(\d{17})\/?$/)?.[1];
}

export function peopleError(error: unknown): string {
  const code = typeof error === 'object' && error && 'code' in error ? (error as { code?: unknown }).code : undefined;
  switch (code) {
    case 'email_exists': return 'Já existe uma conta com esse e-mail.';
    case 'invalid_email': return 'Confira o e-mail.';
    case 'invalid_name': return 'Use um nome com até 80 caracteres.';
    case 'invalid_steam_id': return 'O SteamID64 tem 17 números.';
    case 'not_found': return 'Essa pessoa não existe mais. Atualize a lista.';
    case 'forbidden':
    case 'owner_account': return 'Só o dono dos Alfredos pode fazer isso, e não na própria conta.';
    case 'unauthorized': return 'Sua sessão venceu. Entre de novo.';
    default: return 'Não deu certo agora. Confira a internet e tente de novo.';
  }
}
