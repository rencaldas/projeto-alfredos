// Resumo que o app entrega aos widgets do Android (e, depois, às notificações).
// Os widgets ficam visíveis para quem pegar o celular desbloqueado: por padrão, vagas e
// alertas aparecem sem detalhes (ver "Widgets" em docs/plano-app.md).
import { BOT_KEYS, LABELS, unreadCount, type BotKey, type Msg } from './model';

export interface WidgetItem { id: string; bot: BotKey; title: string; at: string }
export interface WidgetGame { id: string; title: string; store: string; url: string | null; image: string | null; endsAt: string | null }
export interface WidgetSnapshot {
  counts: Record<BotKey, number>;
  total: number;
  /** Frase curta do Alfredo, para o widget maior. */
  line: string;
  items: WidgetItem[];
  game: WidgetGame | null;
}

const PRIVATE_TITLE: Partial<Record<BotKey, string>> = { job: 'Nova vaga do Secretário', security: 'Alerta do Sentinela' };
const MAX_ITEMS = 12;

export function widgetTitle(m: Msg, details: boolean): string {
  return details ? m.title : PRIVATE_TITLE[m.bot] ?? m.title;
}

function aLine(total: number, counts: Record<BotKey, number>): string {
  if (!total) return 'Tudo em dia por aqui.';
  const parts = BOT_KEYS.filter((bot) => counts[bot]).map((bot) => `${counts[bot]} ${LABELS[bot].toLowerCase()}`);
  return `${total === 1 ? '1 novidade' : `${total} novidades`}: ${parts.join(', ')}.`;
}

export function buildWidgetSnapshot(messages: Msg[], details: boolean): WidgetSnapshot {
  const counts = Object.fromEntries(BOT_KEYS.map((bot) => [bot, unreadCount(messages, bot)])) as Record<BotKey, number>;
  const total = BOT_KEYS.reduce((sum, bot) => sum + counts[bot], 0);
  const items = messages
    .filter((m) => !m.read && !m.archived && !m.expired)
    .sort((a, b) => b.at.valueOf() - a.at.valueOf())
    .slice(0, MAX_ITEMS)
    .map((m) => ({ id: m.id, bot: m.bot, title: widgetTitle(m, details), at: m.at.toISOString() }));
  const game = messages
    .filter((m) => m.kind === 'game' && !m.archived && !m.expired)
    .sort((a, b) => b.at.valueOf() - a.at.valueOf())[0];
  return {
    counts,
    total,
    line: aLine(total, counts),
    items,
    game: game
      ? { id: game.id, title: game.title, store: game.p.store ?? '', url: game.p.url ?? null, image: game.p.thumbnail ?? null, endsAt: game.p.ends_at ?? null }
      : null
  };
}
