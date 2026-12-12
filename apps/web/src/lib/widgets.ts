// Resumo que o app entrega aos widgets do Android (e, depois, às notificações).
// Os widgets ficam visíveis para quem pegar o celular desbloqueado: por padrão, vagas e
// alertas aparecem sem detalhes (ver "Widgets" em docs/plano-app.md).
import { BOT_KEYS, LABELS, alertCount, isAlertGroup, unreadCount, type BotKey, type Msg } from './model';
import { messagePath, pathFor } from './routes';

/** `link` é a rota do app sem a barra inicial (vira alfredos://{link}). */
export interface WidgetItem { id: string; bot: BotKey; title: string; at: string; link: string }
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
const PRIVATE_GROUP: Partial<Record<BotKey, (n: number) => string>> = {
  job: (n) => `${n} vagas novas do Secretário`,
  security: (n) => `${n} alertas do Sentinela`
};
const MAX_ITEMS = 12;

export function widgetTitle(m: Msg, details: boolean): string {
  if (details) return m.title;
  // Uma mensagem do Sentinela pode juntar vários alertas do mesmo repositório.
  if (isAlertGroup(m)) return PRIVATE_GROUP.security!(alertCount(m));
  return PRIVATE_TITLE[m.bot] ?? m.title;
}

function aLine(total: number, counts: Record<BotKey, number>): string {
  if (!total) return 'Tudo em dia por aqui.';
  const parts = BOT_KEYS.filter((bot) => counts[bot]).map((bot) => `${counts[bot]} ${LABELS[bot].toLowerCase()}`);
  return `${total === 1 ? '1 novidade' : `${total} novidades`}: ${parts.join(', ')}.`;
}

export function buildWidgetSnapshot(messages: Msg[], details: boolean): WidgetSnapshot {
  const counts = Object.fromEntries(BOT_KEYS.map((bot) => [bot, unreadCount(messages, bot)])) as Record<BotKey, number>;
  const total = BOT_KEYS.reduce((sum, bot) => sum + counts[bot], 0);
  const unread = messages
    .filter((m) => !m.read && !m.archived && !m.expired)
    .sort((a, b) => b.at.valueOf() - a.at.valueOf());
  // Sem detalhes, vários "Alerta do Sentinela" iguais não dizem nada: viram uma linha só, que abre a caixa do Alfredo.
  const grouped = new Set<BotKey>();
  const items: WidgetItem[] = [];
  for (const m of unread) {
    const group = details ? undefined : PRIVATE_GROUP[m.bot];
    if (group && counts[m.bot] > 1) {
      if (grouped.has(m.bot)) continue;
      grouped.add(m.bot);
      // Conta alertas, não mensagens: um grupo de 3 alertas soma 3.
      const size = unread.filter((u) => u.bot === m.bot).reduce((sum, u) => sum + alertCount(u), 0);
      items.push({ id: m.id, bot: m.bot, title: group(size), at: m.at.toISOString(), link: pathFor(m.bot, 'unread').slice(1) });
    } else {
      items.push({ id: m.id, bot: m.bot, title: widgetTitle(m, details), at: m.at.toISOString(), link: messagePath(m.id).slice(1) });
    }
    if (items.length === MAX_ITEMS) break;
  }
  const game = messages
    // O widget é de jogo grátis: promoções pagas ficam de fora.
    .filter((m) => m.kind === 'game' && !m.archived && !m.expired && m.p.offer !== 'discount')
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
