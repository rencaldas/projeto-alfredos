// Converte as linhas da view `inbox` no formato que a interface usa e concentra as
// regras de exibição herdadas do protótipo (encerradas, prateleiras, rótulos, busca).

export type BotKey = 'news' | 'game' | 'security' | 'job';
export type Kind = 'news' | 'game' | 'job' | 'security_alert' | 'security_report';
export type Category = 'dashboard' | 'all' | BotKey | 'saved' | 'archived';
export type StateField = 'read' | 'saved' | 'archived';

export const BOT_KEYS: BotKey[] = ['game', 'news', 'security', 'job'];
export const BOT_OF: Record<string, BotKey> = { jornalista: 'news', gamer: 'game', sentinela: 'security', secretario: 'job' };
export const LABELS: Record<Category, string> = {
  dashboard: 'Painel', all: 'Mensagens', news: 'Jornalista', game: 'Gamer', security: 'Sentinela', job: 'Secretário', saved: 'Salvos', archived: 'Arquivadas'
};
export const TAGLINES: Record<BotKey, string> = {
  game: 'Caça jogos grátis e promoções boas para você',
  news: 'Lê o noticiário e resume',
  security: 'Vigia seus repositórios',
  job: 'Garimpa vagas e escreve a candidatura'
};

export interface InboxRow {
  id: string;
  bot: string;
  kind: Kind;
  source_key: string;
  title: string;
  summary: string;
  payload: Record<string, any> | null;
  priority: 'high' | 'normal' | 'low';
  status: 'active' | 'expired';
  occurred_at: string | null;
  published_at: string;
  read_at: string | null;
  saved_at: string | null;
  archived_at: string | null;
}

export interface Msg {
  id: string;
  bot: BotKey;
  kind: Kind;
  title: string;
  summary: string;
  p: Record<string, any>;
  priority: InboxRow['priority'];
  at: Date;
  read: boolean;
  saved: boolean;
  archived: boolean;
  expired: boolean;
}

export interface BotRun {
  bot: string;
  status: 'running' | 'success' | 'failure';
  started_at: string;
  finished_at: string | null;
  published_count: number;
}

export function toMsg(row: InboxRow, now = new Date()): Msg {
  const p = row.payload ?? {};
  const endsAt = row.kind === 'game' && p.ends_at ? Date.parse(p.ends_at) : NaN;
  return {
    id: row.id,
    bot: BOT_OF[row.bot] ?? 'news',
    kind: row.kind,
    title: row.title,
    summary: row.summary ?? '',
    p,
    priority: row.priority,
    // Hora em que o Alfredo entregou, não a da fonte.
    at: new Date(row.published_at),
    read: Boolean(row.read_at),
    saved: Boolean(row.saved_at),
    archived: Boolean(row.archived_at),
    expired: row.kind === 'game' && (row.status === 'expired' || (!Number.isNaN(endsAt) && endsAt <= now.valueOf()))
  };
}

// ---------- Texto e datas ----------

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function dayLabel(date: Date, now = new Date()): string {
  if (sameDay(date, now)) return 'Hoje';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(date, yesterday)) return 'Ontem';
  const days = (now.valueOf() - date.valueOf()) / 86_400_000;
  if (days > 0 && days < 7) {
    const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' }).format(date);
    return weekday.charAt(0).toUpperCase() + weekday.slice(1);
  }
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(date);
}

export const timeLabel = (date: Date) => new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', hour12: false }).format(date);

/** Promoção de jogo pago (o padrão é jogo grátis). */
export const isSale = (m: Msg) => m.kind === 'game' && m.p.offer === 'discount';

/** Promoção no menor preço que o jogo já teve (segundo o CheapShark). */
export const isHistoricalLow = (m: Msg) => isSale(m) && m.p.historical_low === true;

/** Quantos alertas uma mensagem do Sentinela carrega: o grupo de um repositório ou um alerta só. */
export const alertCount = (m: Msg) => (m.kind === 'security_alert' && Number.isInteger(m.p.alert_count) && m.p.alert_count > 1 ? m.p.alert_count : 1);
export const isAlertGroup = (m: Msg) => alertCount(m) > 1;

/** "Grátis na Epic" ou "R$ 23,49 na Steam": o rótulo do botão principal de um jogo. */
export const gameCta = (m: Msg) => (isSale(m) ? `Ver oferta${m.p.store ? ` na ${m.p.store}` : ''}` : `Resgatar${m.p.store ? ` na ${m.p.store}` : ''}`);

export function endsLabel(m: Msg, now = new Date()): string {
  if (m.expired) return 'Oferta encerrada';
  if (!m.p.ends_at) return 'Sem prazo informado';
  const end = new Date(m.p.ends_at);
  return `Até ${dayLabel(end, now).toLowerCase() === 'hoje' ? 'hoje' : new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' }).format(end)}, ${timeLabel(end)}`;
}

const SEVERITY_PT: Record<string, string> = { CRITICAL: 'Crítica', HIGH: 'Alta', MEDIUM: 'Média', LOW: 'Baixa', UNKNOWN: 'Sem classificação' };
export const severityLabel = (value?: string) => SEVERITY_PT[String(value ?? '').toUpperCase()] ?? 'Sem classificação';

export function cardKicker(m: Msg): string {
  switch (m.kind) {
    case 'news': return m.p.category || 'Notícia';
    case 'game': return m.expired ? 'Encerrado' : isHistoricalLow(m) ? 'Menor preço já visto' : isSale(m) ? 'Promoção' : 'Disponível';
    case 'job': return `Aderência ${m.p.score ?? '?'}/10`;
    case 'security_alert': {
      const kicker = m.p.alert_type === 'update' ? `Atualização ${m.p.update_type ?? ''}`.trim() : `Severidade ${severityLabel(m.p.severity).toLowerCase()}`;
      return isAlertGroup(m) ? `${alertCount(m)} alertas · ${kicker.toLowerCase()}` : kicker;
    }
    default: return 'Relatório';
  }
}

export function cardNote(m: Msg, now = new Date()): string {
  switch (m.kind) {
    case 'news': return m.p.source ?? '';
    case 'game': return isSale(m)
      ? [m.p.regular_price ? `De ${m.p.regular_price}` : '', m.p.rating ? `${m.p.rating}% positivas` : ''].filter(Boolean).join(' · ')
      : [m.p.platforms, endsLabel(m, now)].filter(Boolean).join(' · ');
    case 'security_alert': return isAlertGroup(m)
      ? `${m.p.repository} · ${alertCount(m)} alertas`
      : `${m.p.repository} · ${m.p.alert_type === 'update' ? 'atualização recomendada' : 'vulnerabilidade'}`;
    case 'security_report': return `${m.p.repositories ?? 0} repositórios verificados`;
    default: return m.summary;
  }
}

export const sourceOf = (m: Msg): string => m.p.source || m.p.company || m.p.store || m.p.repository || '';

/** Onde a vaga foi anunciada, pelo endereço do link (o contrato não tem um campo de fonte). */
export function jobSource(m: Msg): string | undefined {
  if (m.kind !== 'job' || !m.p.url) return undefined;
  let url: URL;
  try { url = new URL(m.p.url); } catch { return undefined; }
  const host = url.hostname.replace(/^www\./, '');
  if (host === 'gupy.io' || host.endsWith('.gupy.io')) return 'Gupy';
  if (host === 'github.com') {
    const repo = url.pathname.split('/').slice(1, 3).join('/');
    return repo ? `GitHub · ${repo}` : 'GitHub';
  }
  return host;
}

/** Imagem do cartão: notícia com foto, capa do jogo ou a ilustração do Secretário. Sentinela usa arte própria. */
export function mediaUrl(m: Msg): string | null {
  if (m.bot === 'security') return null;
  if (m.bot === 'job') return '/assets/secretario.png';
  if (m.kind === 'news') return m.p.media?.[0]?.url ?? null;
  return m.p.thumbnail ?? null;
}

/** No painel, só jogo disponível leva direto para a loja; o resto abre o detalhe no app. */
export const directLink = (m: Msg): string | null => (m.kind === 'game' && !m.expired ? m.p.url ?? null : null);

// ---------- Filtros ----------

export interface ViewFilter {
  category: Category;
  /** Alfredo usado como filtro dentro de Salvos ou Arquivo. */
  bot?: BotKey | null;
  filter: 'all' | 'unread' | 'saved';
  query: string;
  sort: 'newest' | 'oldest';
  pinned: Set<string>;
}

/** Ofertas encerradas só aparecem no Gamer (numa prateleira própria), em Salvos e em Arquivadas. */
export const showsExpired = (category: Category) => category === 'game' || category === 'saved' || category === 'archived';

export function visibleMessages(all: Msg[], v: ViewFilter): Msg[] {
  const q = v.query.trim().toLocaleLowerCase('pt-BR');
  return all
    .filter((m) => (v.category === 'archived' ? m.archived : v.category === 'saved' || !m.archived))
    .filter((m) => v.category === 'all' || v.category === 'archived' || (v.category === 'saved' && m.saved) || m.bot === v.category)
    .filter((m) => !v.bot || m.bot === v.bot)
    .filter((m) => !m.expired || showsExpired(v.category))
    .filter((m) => v.filter === 'all' || (v.filter === 'unread' && (!m.read || v.pinned.has(m.id))) || (v.filter === 'saved' && m.saved))
    .filter((m) => !q || [m.title, m.summary, m.p.source, m.p.company, m.p.repository, m.p.dependency, m.p.platforms]
      .some((value) => String(value ?? '').toLocaleLowerCase('pt-BR').includes(q)))
    .sort((a, b) => (v.sort === 'oldest' ? a.at.valueOf() - b.at.valueOf() : b.at.valueOf() - a.at.valueOf()));
}

export function shelves(visible: Msg[], pinned: Set<string>) {
  const current = visible.filter((m) => !m.expired);
  return {
    fresh: current.filter((m) => !m.read || pinned.has(m.id)),
    seen: current.filter((m) => m.read && !pinned.has(m.id)),
    ended: visible.filter((m) => m.expired)
  };
}

export const unreadCount = (all: Msg[], bot?: BotKey) =>
  all.filter((m) => !m.read && !m.archived && !m.expired && (!bot || m.bot === bot)).length;

// ---------- Painel ----------

const WEEK_MS = 7 * 86_400_000;

export function dashboardData(all: Msg[], now = new Date()) {
  const active = all.filter((m) => !m.archived).sort((a, b) => b.at.valueOf() - a.at.valueOf());
  const shown = active.filter((m) => !m.expired);
  const game = shown.find((m) => m.kind === 'game');
  const news = shown.find((m) => m.kind === 'news' && m.p.media?.length);
  const security = shown.find((m) => m.kind === 'security_alert' && m.priority === 'high')
    ?? shown.find((m) => m.kind === 'security_alert' && !m.read);
  const job = [...shown].filter((m) => m.kind === 'job').sort((a, b) => (b.p.score ?? 0) - (a.p.score ?? 0))[0];
  const focus = game ?? news ?? shown[0];
  const latestNews = shown.find((m) => m.kind === 'news');
  const otherGame = shown.find((m) => m.kind === 'game' && m.id !== focus?.id);
  const side = [news ?? latestNews, security, job, otherGame].filter((m): m is Msg => Boolean(m) && m!.id !== focus?.id);

  const week = active.filter((m) => now.valueOf() - m.at.valueOf() <= WEEK_MS);
  const report = active.find((m) => m.kind === 'security_report');
  const alerts = week.filter((m) => m.kind === 'security_alert').reduce((total, m) => total + alertCount(m), 0);
  const jobs = week.filter((m) => m.kind === 'job');
  const games = active.filter((m) => m.kind === 'game');
  const newsWeek = week.filter((m) => m.kind === 'news');

  return {
    shown,
    focus,
    side: side.slice(0, 4),
    unread: shown.filter((m) => !m.read),
    week: {
      security: { value: alerts, title: alerts === 1 ? 'alerta novo' : 'alertas novos', note: `${report?.p.repositories ?? 0} repositórios na última auditoria` },
      job: { value: jobs.length, title: jobs.length === 1 ? 'vaga selecionada' : 'vagas selecionadas', note: `Melhor aderência: ${Math.max(0, ...jobs.map((m) => m.p.score ?? 0))}/10` },
      game: { value: games.filter((m) => !m.expired).length, title: games.filter((m) => !m.expired).length === 1 ? 'jogo disponível' : 'jogos disponíveis', note: `${plural(games.filter((m) => m.expired).length, 'oferta encerrada', 'ofertas encerradas')} no histórico` },
      news: { value: newsWeek.length, title: newsWeek.length === 1 ? 'pauta relevante' : 'pautas relevantes', note: plural(new Set(newsWeek.map((m) => m.p.source)).size, 'fonte', 'fontes diferentes') }
    }
  };
}

export function greeting(now = new Date()) {
  const hour = now.getHours();
  return hour < 12 ? 'Bom dia!' : hour < 18 ? 'Boa tarde!' : 'Boa noite!';
}

export function phrase(m: Msg): string {
  switch (m.kind) {
    case 'security_alert': return isAlertGroup(m) ? `${alertCount(m)} alertas de segurança no ${m.p.repository}` : `um alerta de segurança no ${m.p.repository}`;
    case 'security_report': return 'o relatório de segurança';
    case 'job': return `uma vaga de ${m.title} com aderência ${m.p.score}/10`;
    case 'game': return isSale(m) ? `${m.title} por ${m.p.price}${m.p.store ? ` na ${m.p.store}` : ''}` : `${m.title} grátis${m.p.store ? ` na ${m.p.store}` : ''}`;
    default: return `uma notícia do ${m.p.source}`;
  }
}

export const joinPt = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} e ${items.at(-1)}` : items[0] ?? '');

export function latestRuns(runs: BotRun[]) {
  const byBot = new Map<BotKey, BotRun>();
  for (const run of [...runs].sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))) {
    const bot = BOT_OF[run.bot];
    if (bot && !byBot.has(bot)) byBot.set(bot, run);
  }
  return byBot;
}

export type BotHealth = BotRun['status'] | 'stale' | 'stuck' | 'never';

export const RUN_LABEL: Record<BotHealth, string> = {
  running: 'Rodando', success: 'Concluído', failure: 'Falhou', stale: 'Parado', stuck: 'Travado', never: 'Sem execução'
};

/**
 * Maior intervalo normal entre duas execuções de cada bot, em horas, com folga para atrasos do
 * GitHub Actions: Jornalista de hora em hora, Gamer e Sentinela uma vez por dia e Secretário nos
 * dias úteis (de sexta a segunda passam 72 horas).
 */
export const EXPECTED_GAP_HOURS: Record<BotKey, number> = { news: 4, game: 30, security: 30, job: 80 };
const STUCK_HOURS = 2;

/** Situação do bot: a da última execução, ou "Parado" se passou do horário sem rodar e "Travado" se ficou rodando demais. */
export function botHealth(bot: BotKey, run: BotRun | undefined, now = new Date()): BotHealth {
  if (!run) return 'never';
  const hours = (now.valueOf() - Date.parse(run.started_at)) / 3_600_000;
  if (run.status === 'running' && hours > STUCK_HOURS) return 'stuck';
  if (hours > EXPECTED_GAP_HOURS[bot]) return 'stale';
  return run.status;
}

/** Saúdes que pedem atenção no painel. */
export const needsAttention = (health: BotHealth) => health === 'failure' || health === 'stale' || health === 'stuck' || health === 'never';
