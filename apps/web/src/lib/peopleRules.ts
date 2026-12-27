import type { BotKey } from './model';

/** Próprio da pessoa, o mesmo do dono ou nenhum. */
export type BotMode = 'off' | 'own' | 'shared';
export interface NewsConfig { interesses: string; assuntos: string[] }
export interface JobConfig { perfil: string; termos: string[]; cidade: string; uf: string; ignorar: string[] }
export interface PersonAccess {
  gamer: BotMode;
  steam_id: string | null;
  jornalista: BotMode;
  jornalista_config: NewsConfig | null;
  secretario: BotMode;
  secretario_config: JobConfig | null;
  sentinela: boolean;
  /** Os jogos do Tutor. O progresso é de quem joga, então não há próprio nem compartilhado. */
  tutor: boolean;
}

export const NO_ACCESS: PersonAccess = {
  gamer: 'off', steam_id: null, jornalista: 'off', jornalista_config: null, secretario: 'off', secretario_config: null, sentinela: false, tutor: false
};
export const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];
export const LIMITS = { interesses: 1500, assuntos: 10, perfil: 6000, termos: 15, ignorar: 30 };

/** Os Alfredos com mensagens que a pessoa vê, na ordem do app. */
export function accessBots(access: PersonAccess): { bot: BotKey; own: boolean }[] {
  const modes: [BotKey, BotMode][] = [['game', access.gamer], ['news', access.jornalista], ['job', access.secretario], ['security', access.sentinela ? 'shared' : 'off']];
  return modes.filter(([, mode]) => mode !== 'off').map(([bot, mode]) => ({ bot, own: mode === 'own' }));
}

/** O que está nos campos de texto do formulário. As listas são digitadas com vírgula ou uma por linha. */
export interface NewsDraft { interesses: string; assuntos: string }
export interface JobDraft { perfil: string; termos: string; cidade: string; uf: string; ignorar: string }

export const newsDraft = (config: NewsConfig | null): NewsDraft => ({ interesses: config?.interesses ?? '', assuntos: config?.assuntos.join(', ') ?? '' });
export const jobDraft = (config: JobConfig | null): JobDraft => ({
  perfil: config?.perfil ?? '', termos: config?.termos.join(', ') ?? '', cidade: config?.cidade ?? '', uf: config?.uf ?? '', ignorar: config?.ignorar.join(', ') ?? ''
});

export function readList(text: string): string[] {
  const items = text.split(/[,;\n]/).map((item) => item.replace(/\s+/g, ' ').trim()).filter(Boolean);
  return [...new Map(items.map((item) => [item.toLocaleLowerCase('pt-BR'), item])).values()];
}

function listError(items: string[], { name, min, max, size }: { name: string; min: number; max: number; size: number }): string | undefined {
  if (items.length < min) return `Escreva pelo menos um item em "${name}".`;
  if (items.length > max) return `Use até ${max} itens em "${name}".`;
  const bad = items.find((item) => item.length < 2 || item.length > size);
  return bad && `Em "${name}", cada item tem de 2 a ${size} letras: confira "${bad.slice(0, 30)}".`;
}

/** O mesmo que a função `members` confere, com o motivo em texto. */
export function readNews(draft: NewsDraft): { value: NewsConfig } | { error: string } {
  const value = { interesses: draft.interesses.trim(), assuntos: readList(draft.assuntos) };
  if (value.interesses.length < 10) return { error: 'Conte no Jornalista o que a pessoa quer acompanhar.' };
  const error = listError(value.assuntos, { name: 'Assuntos para buscar', min: 1, max: LIMITS.assuntos, size: 60 });
  return error ? { error } : { value };
}

export function readJob(draft: JobDraft): { value: JobConfig } | { error: string } {
  const value = { perfil: draft.perfil.trim(), termos: readList(draft.termos), cidade: draft.cidade.trim(), uf: draft.uf, ignorar: readList(draft.ignorar) };
  if (value.perfil.length < 30) return { error: 'Escreva no Secretário o perfil profissional da pessoa, com pelo menos uma frase.' };
  const error = listError(value.termos, { name: 'Vagas para buscar', min: 1, max: LIMITS.termos, size: 60 })
    ?? listError(value.ignorar, { name: 'Ignorar no título', min: 0, max: LIMITS.ignorar, size: 40 });
  if (error) return { error };
  if (Boolean(value.cidade) !== Boolean(value.uf)) return { error: 'Preencha a cidade e o estado, ou deixe os dois vazios para só vagas remotas.' };
  return { value };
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
    case 'invalid_news_settings': return 'Confira os interesses e os assuntos do Jornalista.';
    case 'invalid_job_settings': return 'Confira o perfil e as vagas do Secretário.';
    case 'not_found': return 'Essa pessoa não existe mais. Atualize a lista.';
    case 'forbidden':
    case 'owner_account': return 'Só o dono dos Alfredos pode fazer isso, e não na própria conta.';
    case 'unauthorized': return 'Sua sessão venceu. Entre de novo.';
    default: return 'Não deu certo agora. Confira a internet e tente de novo.';
  }
}
