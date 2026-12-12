import { BOT_KEYS, type BotKey, type Category } from './model';

const SLUG_TO_CATEGORY: Record<string, Category> = {
  gamer: 'game', jornalista: 'news', sentinela: 'security', secretario: 'job', salvos: 'saved', arquivadas: 'archived'
};
const CATEGORY_TO_SLUG = Object.fromEntries(Object.entries(SLUG_TO_CATEGORY).map(([slug, category]) => [category, slug])) as Record<Category, string>;

export const categoryFromSlug = (slug?: string): Category | null => (slug ? SLUG_TO_CATEGORY[slug] ?? null : 'all');

export function pathFor(category: Category, filter: 'all' | 'unread' = 'all'): string {
  if (category === 'dashboard') return '/';
  const base = category === 'all' ? '/caixa' : `/caixa/${CATEGORY_TO_SLUG[category]}`;
  return filter === 'unread' ? `${base}?filtro=nao-lidas` : base;
}

export const messagePath = (id: string) => `/m/${encodeURIComponent(id)}`;

/** Alfredo do filtro de Salvos e Arquivo (?alfredo=gamer). Qualquer outro valor vira null. */
export function botFromSlug(slug: string | null): BotKey | null {
  const category = slug ? SLUG_TO_CATEGORY[slug] : undefined;
  return category && (BOT_KEYS as Category[]).includes(category) ? (category as BotKey) : null;
}

/** Salvos ou Arquivo, com ou sem o filtro de um Alfredo. */
export function listPath(category: 'saved' | 'archived', bot: BotKey | null): string {
  return bot ? `${pathFor(category)}?alfredo=${CATEGORY_TO_SLUG[bot]}` : pathFor(category);
}
