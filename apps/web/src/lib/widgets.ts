import { BOT_KEYS, LABELS, alertCount, bellFeed, currentFeed, isAlertGroup, newSince, type BotKey, type Msg } from './model';
import { messagePath, pathFor } from './routes';

export interface WidgetItem { id: string; bot: BotKey; title: string; at: string; link: string }
export interface WidgetGame { id: string; title: string; store: string; url: string | null; image: string | null; endsAt: string | null }
/** `ids`, `recent` e `details` deixam o Android somar um push ou tirar uma lida com o app fechado (BotNews.java). */
interface WidgetDigest {
  counts: Record<BotKey, number>;
  total: number;
  line: string;
  ids: Record<BotKey, string[]>;
  recent: Record<BotKey, WidgetItem[]>;
  details: boolean;
}
/** O que o sino deste aparelho já mostrou e o que foi limpo nele e ainda não chegou ao banco. */
export interface BellState { seenAt: number; cleared: ReadonlySet<string> }
/** As não lidas, para a Caixa de entrada e o Resumo. */
export interface WidgetSnapshot extends WidgetDigest {
  items: WidgetItem[];
  game: WidgetGame | null;
  /** Só as novas do sino, para as novidades de cada Alfredo na tela de bloqueio. */
  bell: WidgetDigest;
  /** Os Alfredos que esta conta tem: o Android esconde a linha dos outros. */
  bots: BotKey[];
}

const PRIVATE_TITLE: Partial<Record<BotKey, string>> = { job: 'Nova vaga do Secretário', security: 'Alerta do Sentinela' };
const PRIVATE_GROUP: Partial<Record<BotKey, (n: number) => string>> = {
  job: (n) => `${n} vagas novas do Secretário`,
  security: (n) => `${n} alertas do Sentinela`
};
const MAX_ITEMS = 12;

export function widgetTitle(m: Msg, details: boolean): string {
  if (details) return m.title;
  if (isAlertGroup(m)) return PRIVATE_GROUP.security!(alertCount(m));
  return PRIVATE_TITLE[m.bot] ?? m.title;
}

const perBot = <T,>(value: (bot: BotKey) => T) => Object.fromEntries(BOT_KEYS.map((bot) => [bot, value(bot)])) as Record<BotKey, T>;

const toItem = (m: Msg, details: boolean): WidgetItem =>
  ({ id: m.id, bot: m.bot, title: widgetTitle(m, details), at: m.at.toISOString(), link: messagePath(m.id).slice(1) });

function aLine(total: number, counts: Record<BotKey, number>): string {
  if (!total) return 'Tudo em dia por aqui.';
  const parts = BOT_KEYS.filter((bot) => counts[bot]).map((bot) => `${counts[bot]} ${LABELS[bot].toLowerCase()}`);
  return `${total === 1 ? '1 novidade' : `${total} novidades`}: ${parts.join(', ')}.`;
}

/** `list` vem da mais nova para a mais antiga. */
function digest(list: Msg[], details: boolean): WidgetDigest {
  const byBot = perBot((bot) => list.filter((m) => m.bot === bot));
  const counts = perBot((bot) => byBot[bot].length);
  return {
    counts,
    total: list.length,
    line: aLine(list.length, counts),
    ids: perBot((bot) => byBot[bot].map((m) => m.id)),
    recent: perBot((bot) => byBot[bot].slice(0, MAX_ITEMS).map((m) => toItem(m, details))),
    details
  };
}

const NEVER_OPENED: BellState = { seenAt: 0, cleared: new Set() };

export function buildWidgetSnapshot(messages: Msg[], details: boolean, bots: BotKey[] = BOT_KEYS, bell = NEVER_OPENED): WidgetSnapshot {
  const unread = currentFeed(messages).filter((m) => !m.read);
  const summary = digest(unread, details);
  const { counts } = summary;
  const grouped = new Set<BotKey>();
  const items: WidgetItem[] = [];
  for (const m of unread) {
    const group = details ? undefined : PRIVATE_GROUP[m.bot];
    if (group && counts[m.bot] > 1) {
      if (grouped.has(m.bot)) continue;
      grouped.add(m.bot);
      const size = unread.filter((u) => u.bot === m.bot).reduce((sum, u) => sum + alertCount(u), 0);
      items.push({ id: m.id, bot: m.bot, title: group(size), at: m.at.toISOString(), link: pathFor(m.bot, 'unread').slice(1) });
    } else {
      items.push(toItem(m, details));
    }
    if (items.length === MAX_ITEMS) break;
  }
  const game = messages
    .filter((m) => m.kind === 'game' && !m.archived && !m.expired && m.p.offer !== 'discount')
    .sort((a, b) => b.at.valueOf() - a.at.valueOf())[0];
  return {
    ...summary,
    items,
    game: game
      ? { id: game.id, title: game.title, store: game.p.store ?? '', url: game.p.url ?? null, image: game.p.thumbnail ?? null, endsAt: game.p.ends_at ?? null }
      : null,
    bell: digest(newSince(bellFeed(messages, bell.cleared), bell.seenAt), details),
    bots
  };
}
