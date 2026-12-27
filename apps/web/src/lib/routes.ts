import { BOT_KEYS, type BotKey, type Category } from './model';

const SLUG_TO_CATEGORY: Record<string, Category> = {
  gamer: 'game', jornalista: 'news', sentinela: 'security', secretario: 'job',
  // "salvos" é o endereço antigo de Mais tarde: links guardados continuam abrindo.
  salvos: 'saved', 'mais-tarde': 'saved'
};
const CATEGORY_TO_SLUG = Object.fromEntries(Object.entries(SLUG_TO_CATEGORY).map(([slug, category]) => [category, slug])) as Record<Category, string>;

export const categoryFromSlug = (slug?: string): Category | null => (slug ? SLUG_TO_CATEGORY[slug] ?? null : 'all');

export function pathFor(category: Category, filter: 'all' | 'unread' = 'all'): string {
  if (category === 'dashboard') return '/';
  const base = category === 'all' ? '/caixa' : `/caixa/${CATEGORY_TO_SLUG[category]}`;
  return filter === 'unread' ? `${base}?filtro=nao-lidas` : base;
}

export const messagePath = (id: string) => `/m/${encodeURIComponent(id)}`;
export const APPLICATIONS_PATH = '/candidaturas';
export const PROFILE_PATH = '/perfil';
export const PEOPLE_PATH = '/pessoas';
export const LIBRARY_PATH = '/biblioteca';
export const COOP_PATH = '/jogar-com-amigos';
export const DLC_PATH = '/dlcs';
export const TUTOR_PATH = '/tutor';
export const tutorPath = (game: string) => `${TUTOR_PATH}/${game}`;

export function botFromSlug(slug: string | null): BotKey | null {
  const category = slug ? SLUG_TO_CATEGORY[slug] : undefined;
  return category && (BOT_KEYS as Category[]).includes(category) ? (category as BotKey) : null;
}

export function listPath(bot: BotKey | null): string {
  return bot ? `${pathFor('saved')}?alfredo=${CATEGORY_TO_SLUG[bot]}` : pathFor('saved');
}
