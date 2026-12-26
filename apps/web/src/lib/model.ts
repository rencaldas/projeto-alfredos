export type BotKey = 'news' | 'game' | 'security' | 'job';
export type Kind = 'news' | 'game' | 'job' | 'security_alert' | 'security_report';
export type Category = 'dashboard' | 'all' | BotKey | 'saved';
export type StateField = 'read' | 'saved';
export type Vote = 1 | -1;
export type VoteReason = 'level' | 'stack' | 'location' | 'company';
export type ApplicationStatus = 'applied' | 'interview' | 'offer' | 'rejected' | 'withdrawn';

export const APPLICATION_STATUSES: ApplicationStatus[] = ['applied', 'interview', 'offer', 'rejected', 'withdrawn'];
export const APPLICATION_LABEL: Record<ApplicationStatus, string> = {
  applied: 'Candidatei', interview: 'Entrevista', offer: 'Proposta', rejected: 'Recusada', withdrawn: 'Desisti'
};
export const VOTE_REASONS: VoteReason[] = ['level', 'stack', 'location', 'company'];
export const VOTE_REASON_LABEL: Record<VoteReason, string> = { level: 'Nível', stack: 'Tecnologia', location: 'Local', company: 'Empresa' };
export const FOLLOW_UP_DAYS = 10;

export const BOT_KEYS: BotKey[] = ['game', 'news', 'job', 'security'];
export const BOT_OF: Record<string, BotKey> = { jornalista: 'news', gamer: 'game', sentinela: 'security', secretario: 'job' };
export const LABELS: Record<Category, string> = {
  dashboard: 'Início', all: 'Mensagens', news: 'Jornalista', game: 'Gamer', security: 'Sentinela', job: 'Secretário', saved: 'Mais tarde'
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
  bell_cleared_at?: string | null;
  application_status?: ApplicationStatus | null;
  applied_at?: string | null;
  application_status_at?: string | null;
  vote?: Vote | null;
  vote_reason?: VoteReason | null;
}

export interface Application {
  status: ApplicationStatus;
  appliedAt: Date;
  statusAt: Date;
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
  /** Tirada da caixa pela limpeza automática do banco; só continua visível em Mais tarde. */
  archived: boolean;
  /** Tirada do sino pelo botão Limpar, em qualquer aparelho da conta. */
  bellCleared: boolean;
  expired: boolean;
  application: Application | null;
  vote: Vote | null;
  voteReason: VoteReason | null;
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
    at: new Date(row.published_at),
    read: Boolean(row.read_at),
    saved: Boolean(row.saved_at),
    archived: Boolean(row.archived_at),
    bellCleared: Boolean(row.bell_cleared_at),
    expired: (row.kind === 'game' && (row.status === 'expired' || (!Number.isNaN(endsAt) && endsAt <= now.valueOf())))
      || (row.kind === 'job' && row.status === 'expired'),
    application: row.kind === 'job' && row.application_status
      ? {
          status: row.application_status,
          appliedAt: new Date(row.applied_at ?? row.published_at),
          statusAt: new Date(row.application_status_at ?? row.applied_at ?? row.published_at)
        }
      : null,
    vote: row.vote ?? null,
    voteReason: row.vote_reason ?? null
  };
}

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

export const isWishlist = (m: Msg) => m.kind === 'game' && m.p.offer === 'wishlist';

/** Item das vitrines de jogos com amigos e de DLCs: usa o card das mensagens, mas vem do catálogo (lib/coop.ts e lib/dlc.ts). */
export const isCatalog = (m: Msg) => m.kind === 'game' && (m.p.offer === 'coop' || m.p.offer === 'dlc');

/** Notícias, vagas e jogos aceitam opinião. Alertas não são questão de gosto, e a lista de desejos já foi escolhida por você. */
export const canVote = (m: Msg) => (m.kind === 'news' || m.kind === 'job' || m.kind === 'game') && !isWishlist(m) && !isCatalog(m);

export const isSale = (m: Msg) => m.kind === 'game' && (m.p.offer === 'discount' || isWishlist(m) || isCatalog(m));

export const priceAmount = (value: unknown): number | null => {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
  const formatted = String(value ?? '').replace(/[^\d,.-]/g, '');
  if (!formatted) return null;
  const amount = Number(formatted.includes(',') ? formatted.replace(/\./g, '').replace(',', '.') : formatted);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
};

export interface GamePromotionShelf {
  label: string;
  /** Limite de preço da vitrine; ausente em "Outras promoções". */
  limit?: number;
  messages: Msg[];
}

const PRICE_LIMITS = [10, 20, 50, 100];

/**
 * Cada promoção entra em uma vitrine só, a de menor limite que cobre o preço, da mais barata para a mais cara.
 * Acima do último limite não há vitrine.
 */
export function gamePromotionShelves(messages: Msg[]): GamePromotionShelf[] {
  const deals = messages
    .filter((m) => !m.expired && m.kind === 'game' && m.p.offer === 'discount')
    .map((m) => ({ message: m, price: priceAmount(m.p.price) }));
  const priced = deals
    .filter((deal): deal is { message: Msg; price: number } => deal.price !== null)
    .sort((a, b) => a.price - b.price);
  const between = (above: number, limit: number) => priced.filter(({ price }) => price > above && price <= limit).map(({ message }) => message);
  return [
    ...PRICE_LIMITS.map((limit, i) => ({ label: `Promoções até R$ ${limit}`, limit, messages: between(PRICE_LIMITS[i - 1] ?? -1, limit) })),
    { label: 'Outras promoções', messages: deals.filter(({ price }) => price === null).map(({ message }) => message) }
  ];
}

export interface StoreOffer { store: string; price?: string; regular_price?: string; discount?: number; url: string }

export const storeOffers = (m: Msg): StoreOffer[] =>
  (isWishlist(m) || isCatalog(m)) && Array.isArray(m.p.offers) ? m.p.offers.filter((offer: StoreOffer) => offer?.store && offer?.url) : [];

export const isHistoricalLow = (m: Msg) => isSale(m) && m.p.historical_low === true;

export const alertCount = (m: Msg) => (m.kind === 'security_alert' && Number.isInteger(m.p.alert_count) && m.p.alert_count > 1 ? m.p.alert_count : 1);
export const isAlertGroup = (m: Msg) => alertCount(m) > 1;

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
    case 'game': return m.expired
      ? 'Encerrado'
      : isWishlist(m)
        ? `Lista de desejos${isHistoricalLow(m) ? ' · menor preço já visto' : ''}`
        : isHistoricalLow(m) ? 'Menor preço já visto' : isSale(m) ? 'Promoção' : 'Disponível';
    case 'job': return [
      m.application ? APPLICATION_LABEL[m.application.status] : `Aderência ${m.p.score ?? '?'}/10`,
      m.expired ? 'vaga encerrada' : ''
    ].filter(Boolean).join(' · ');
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
    case 'game': return isWishlist(m)
      ? [m.p.regular_price ? `De ${m.p.regular_price}` : '', storeOffers(m).length > 1 ? `${storeOffers(m).length} lojas em promoção` : m.p.store ?? ''].filter(Boolean).join(' · ')
      : isSale(m)
      ? [m.p.regular_price ? `De ${m.p.regular_price}` : '', m.p.rating ? `${m.p.rating}% positivas` : ''].filter(Boolean).join(' · ')
      : [m.p.platforms, endsLabel(m, now)].filter(Boolean).join(' · ');
    case 'security_alert': return isAlertGroup(m)
      ? `${m.p.repository} · ${alertCount(m)} alertas`
      : `${m.p.repository} · ${m.p.alert_type === 'update' ? 'atualização recomendada' : 'vulnerabilidade'}`;
    case 'security_report': {
      const worst = worstHealth(m);
      return `${m.p.repositories ?? 0} repositórios verificados${worst ? ` · pior nota: ${worst.grade}` : ''}`;
    }
    default: return m.summary;
  }
}

export type HealthGrade = 'A' | 'B' | 'C' | 'D' | 'F';
export interface RepoHealth {
  name: string;
  url?: string;
  grade: HealthGrade;
  score: number;
  vulnerabilities?: number;
  critical?: number;
  updates?: number;
  major_updates?: number;
  pushed_at?: string;
  reasons?: string[];
}

const GRADES: HealthGrade[] = ['A', 'B', 'C', 'D', 'F'];

/** Saúde de cada repositório no relatório do Sentinela, do pior para o melhor. Relatórios antigos não têm. */
export function repoHealth(m: Msg): RepoHealth[] {
  if (m.kind !== 'security_report' || !Array.isArray(m.p.repos)) return [];
  return (m.p.repos as RepoHealth[])
    .filter((repo) => repo && typeof repo.name === 'string' && GRADES.includes(repo.grade) && Number.isFinite(repo.score))
    .sort((a, b) => a.score - b.score || a.name.localeCompare(b.name));
}

export const worstHealth = (m: Msg): RepoHealth | undefined => repoHealth(m)[0];

/** Projeto de que um alerta do Sentinela fala: "rencaldas/liac-club" vira dono e nome. */
export function projectOf(m: Msg): { owner: string; name: string } | null {
  if (m.kind !== 'security_alert' || typeof m.p.repository !== 'string' || !m.p.repository) return null;
  const cut = m.p.repository.lastIndexOf('/');
  return { owner: m.p.repository.slice(0, Math.max(cut, 0)), name: m.p.repository.slice(cut + 1) };
}

/** O que aconteceu no projeto, sem repetir o nome dele, que já é o título do card. */
export const alertText = (m: Msg): string =>
  (isAlertGroup(m) ? m.summary : [m.p.dependency, m.summary].filter(Boolean).join(' · '));

export const sourceOf = (m: Msg): string => m.p.source || m.p.company || m.p.store || m.p.repository || '';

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

export function mediaUrl(m: Msg): string | null {
  if (m.bot === 'security') return null;
  if (m.bot === 'job') return '/assets/secretario.png';
  if (m.kind === 'news') return m.p.media?.[0]?.url ?? null;
  return m.p.thumbnail ?? null;
}

export const directLink = (m: Msg): string | null =>
  (m.kind === 'game' && !m.expired && storeOffers(m).length <= 1 ? m.p.url ?? null : null);

export interface ViewFilter {
  category: Category;
  bot?: BotKey | null;
  filter: 'all' | 'unread' | 'saved';
  query: string;
  sort: 'newest' | 'oldest';
  pinned: Set<string>;
}

export const showsExpired = (category: Category) => category === 'game' || category === 'job' || category === 'saved';

export function visibleMessages(all: Msg[], v: ViewFilter): Msg[] {
  const q = v.query.trim().toLocaleLowerCase('pt-BR');
  return all
    .filter((m) => v.category === 'saved' || !m.archived || v.pinned.has(m.id))
    .filter((m) => v.category === 'all' || (v.category === 'saved' && m.saved) || m.bot === v.category)
    .filter((m) => !v.bot || m.bot === v.bot)
    .filter((m) => !m.expired || showsExpired(v.category))
    .filter((m) => v.filter === 'all' || (v.filter === 'unread' && (!m.read || v.pinned.has(m.id))) || (v.filter === 'saved' && m.saved))
    .filter((m) => !q || [m.title, m.summary, m.p.source, m.p.company, m.p.repository, m.p.dependency, m.p.platforms]
      .some((value) => String(value ?? '').toLocaleLowerCase('pt-BR').includes(q)))
    .sort((a, b) => (v.sort === 'oldest' ? a.at.valueOf() - b.at.valueOf() : b.at.valueOf() - a.at.valueOf()));
}

export const isFreeGame = (m: Msg) => m.kind === 'game' && !isSale(m);

export function shelves(visible: Msg[], pinned: Set<string>, { splitWishlist = false, splitFree = false } = {}) {
  const wishlist = splitWishlist ? visible.filter((m) => !m.expired && isWishlist(m)) : [];
  const free = splitFree ? visible.filter((m) => !m.expired && isFreeGame(m) && !m.read) : [];
  const current = visible.filter((m) => !m.expired && !wishlist.includes(m) && !free.includes(m));
  return {
    wishlist,
    free,
    fresh: current.filter((m) => !m.read || (pinned.has(m.id) && !(splitFree && isFreeGame(m)))),
    seen: current.filter((m) => m.read && (!pinned.has(m.id) || (splitFree && isFreeGame(m)))),
    ended: visible.filter((m) => m.expired)
  };
}

export const unreadCount = (all: Msg[], bot?: BotKey) =>
  all.filter((m) => !m.read && !m.archived && !m.expired && (!bot || m.bot === bot)).length;

/** O que está valendo, de qualquer Alfredo, do mais novo para o mais antigo. */
export const currentFeed = (all: Msg[]): Msg[] =>
  all.filter((m) => !m.archived && !m.expired).sort((a, b) => b.at.valueOf() - a.at.valueOf());

/** O que aparece no sino, menos o que você limpou. `pending` são as limpas aqui que ainda não chegaram ao banco. */
export const bellFeed = (all: Msg[], pending: ReadonlySet<string> = new Set()): Msg[] =>
  currentFeed(all).filter((m) => !m.bellCleared && !pending.has(m.id));

/** Separa as limpas neste aparelho entre as que o banco já confirmou e as que falta enviar. */
export function bellSync(all: Msg[], pending: ReadonlySet<string>): { confirmed: string[]; unsent: string[] } {
  const mine = all.filter((m) => pending.has(m.id));
  return { confirmed: mine.filter((m) => m.bellCleared).map((m) => m.id), unsent: mine.filter((m) => !m.bellCleared).map((m) => m.id) };
}

/** As que chegaram depois da última vez que o painel foi aberto e ainda não foram lidas. */
export const newSince = (feed: Msg[], seenAt: number): Msg[] => feed.filter((m) => !m.read && m.at.valueOf() > seenAt);

const WEEK_MS = 7 * 86_400_000;
const HOUR_MS = 3_600_000;
/** Até quantas horas do fim um jogo grátis ou uma inscrição conta como "acaba em breve". */
export const URGENT_HOURS = 48;

/** Horas até o fim da oferta (jogo) ou das inscrições (vaga); null quando não há prazo ou ele já passou. */
export function hoursLeft(m: Msg, now = new Date()): number | null {
  const raw = m.kind === 'game' ? m.p.ends_at : m.kind === 'job' ? m.p.application_deadline : null;
  const end = raw ? Date.parse(raw) : NaN;
  return Number.isNaN(end) || end <= now.valueOf() ? null : (end - now.valueOf()) / HOUR_MS;
}

export const endsSoon = (m: Msg, now = new Date(), hours = URGENT_HOURS) => {
  const left = hoursLeft(m, now);
  return left !== null && left <= hours;
};

const unreadFirst = (a: Msg, b: Msg) => Number(a.read) - Number(b.read);

/** Quantos cartões acompanham o destaque quando a conta só tem o Gamer. */
const GAMER_SIDE = 3;

/** Alterna as duas listas, começando pela primeira; quando uma acaba, segue com a outra. */
const alternate = (first: Msg[], second: Msg[]) =>
  Array.from({ length: Math.max(first.length, second.length) }, (_, i) => [first[i], second[i]]).flat().filter((m): m is Msg => Boolean(m));

export const isGamerOnly = (bots: BotKey[]) => bots.length === 1 && bots[0] === 'game';

export function dashboardData(all: Msg[], now = new Date(), gamerOnly = false) {
  const active = all.filter((m) => !m.archived).sort((a, b) => b.at.valueOf() - a.at.valueOf());
  const shown = active.filter((m) => !m.expired);
  // Não lido primeiro; entre eles, o que acaba antes; no empate, o mais novo (a ordem de `shown`).
  const soonest = (m: Msg) => (endsSoon(m, now) ? hoursLeft(m, now)! : Number.MAX_SAFE_INTEGER);
  // O que você marcou com 👎 não volta ao destaque.
  const featured = shown.filter((m) => m.vote !== -1);
  const available = featured.filter((m) => m.kind === 'game').sort((a, b) => unreadFirst(a, b) || soonest(a) - soonest(b));
  // O destaque grande é sempre um jogo: promoção ou grátis, e da lista de desejos só se não houver outro.
  const focus = available.find((m) => !isWishlist(m)) ?? available[0];
  const wishlist = available.filter((m) => isWishlist(m) && m.id !== focus?.id).slice(0, 6);
  const newsList = featured.filter((m) => m.kind === 'news');
  const hasMedia = (m: Msg) => Boolean(m.p.media?.length);
  const news = newsList.find((m) => !m.read && hasMedia(m)) ?? newsList.find((m) => !m.read) ?? newsList.find(hasMedia) ?? newsList[0];
  const openAlerts = shown.filter((m) => m.kind === 'security_alert');
  const security = openAlerts.find((m) => !m.read && m.priority === 'high') ?? openAlerts.find((m) => !m.read) ?? openAlerts.find((m) => m.priority === 'high');
  const job = featured.filter((m) => m.kind === 'job').sort((a, b) => unreadFirst(a, b) || (b.p.score ?? 0) - (a.p.score ?? 0))[0];
  // Sem os outros Alfredos, a lateral é só de jogos: grátis e promoções alternados, começando pelo que o destaque não é.
  const others = available.filter((m) => !isWishlist(m) && m.id !== focus?.id);
  const free = others.filter(isFreeGame);
  const sales = others.filter((m) => !isFreeGame(m));
  const games = focus && isFreeGame(focus) ? alternate(sales, free) : alternate(free, sales);
  const side = gamerOnly
    ? games.sort(unreadFirst).slice(0, GAMER_SIDE)
    : [news, security, job, others[0]]
      .filter((m): m is Msg => Boolean(m) && m!.id !== focus?.id)
      .sort(unreadFirst);

  const week = active.filter((m) => now.valueOf() - m.at.valueOf() <= WEEK_MS);
  const report = active.find((m) => m.kind === 'security_report');
  const alerts = week.filter((m) => m.kind === 'security_alert').reduce((total, m) => total + alertCount(m), 0);
  const jobs = week.filter((m) => m.kind === 'job');
  const allGames = active.filter((m) => m.kind === 'game');
  const openGames = allGames.filter((m) => !m.expired);
  const newsWeek = week.filter((m) => m.kind === 'news');

  return {
    shown,
    wishlist,
    focus,
    side: side.slice(0, 4),
    unread: shown.filter((m) => !m.read),
    week: {
      security: { value: alerts, title: alerts === 1 ? 'alerta novo' : 'alertas novos', note: `${report?.p.repositories ?? 0} repositórios na última auditoria` },
      job: { value: jobs.length, title: jobs.length === 1 ? 'vaga selecionada' : 'vagas selecionadas', note: `Melhor aderência: ${Math.max(0, ...jobs.map((m) => m.p.score ?? 0))}/10` },
      game: { value: openGames.length, title: openGames.length === 1 ? 'jogo disponível' : 'jogos disponíveis', note: `${plural(allGames.length - openGames.length, 'oferta encerrada', 'ofertas encerradas')} no histórico` },
      news: { value: newsWeek.length, title: newsWeek.length === 1 ? 'pauta relevante' : 'pautas relevantes', note: plural(new Set(newsWeek.map((m) => m.p.source)).size, 'fonte', 'fontes diferentes') }
    },
    offers: offerTotals(openGames)
  };
}

/** Os jogos disponíveis separados por tipo de oferta, para o "Nesta semana" de quem só tem o Gamer. */
function offerTotals(open: Msg[]) {
  const wish = open.filter(isWishlist);
  const free = open.filter(isFreeGame);
  const sales = open.filter((m) => isSale(m) && !isWishlist(m));
  const best = (list: Msg[]) => Math.max(0, ...list.map((m) => m.p.discount ?? 0));
  const bestNote = (list: Msg[]) => (best(list) ? `Maior desconto: ${best(list)}%` : 'Nada no momento');
  return [
    { key: 'wishlist', label: 'Lista de desejos', value: wish.length, title: wish.length === 1 ? 'jogo em promoção' : 'jogos em promoção', note: bestNote(wish) },
    { key: 'free', label: 'Jogos grátis', value: free.length, title: free.length === 1 ? 'jogo para pegar' : 'jogos para pegar', note: free.length ? plural(free.filter((m) => !m.read).length, 'ainda não lido', 'ainda não lidos') : 'Nada no momento' },
    { key: 'sales', label: 'Promoções', value: sales.length, title: sales.length === 1 ? 'promoção boa' : 'promoções boas', note: bestNote(sales) }
  ];
}

export type DashShelf = 'free' | 'deals' | 'news' | 'jobs' | 'alerts' | 'saved';
export type DashSection = 'wishlist' | 'week' | 'focus' | 'applications' | 'activity' | DashShelf;

/** Ordem fixa das vitrines do Início, igual na web e no Android. */
export const DASH_SECTIONS: DashSection[] = ['wishlist', 'focus', 'week', 'free', 'deals', 'news', 'jobs', 'applications', 'alerts', 'saved', 'activity'];

/** Quantos cards cada vitrine do Início mostra; o resto fica no "Ver" de cada uma. */
const SHELF_LIMIT = 12;

/**
 * Vitrines por assunto do Início. Elas não repetem o que já está na lista de desejos ou no Em foco, nem trazem o
 * que você marcou com 👎. Mais tarde é a exceção: mostra tudo o que você guardou para ver depois.
 */
export function dashboardShelves(all: Msg[], data: Pick<ReturnType<typeof dashboardData>, 'shown' | 'focus' | 'side' | 'wishlist'>, now = new Date()): Record<DashShelf, Msg[]> {
  const taken = new Set([data.focus, ...data.side, ...data.wishlist].map((m) => m?.id));
  // `shown` já vem do mais novo para o mais antigo, e é essa a ordem no empate.
  const open = data.shown.filter((m) => !taken.has(m.id) && m.vote !== -1);
  const by = (value: (m: Msg) => number) => (a: Msg, b: Msg) => value(b) - value(a);
  const score = by((m) => m.p.score ?? 0);
  const deadline = (m: Msg) => hoursLeft(m, now) ?? Number.MAX_SAFE_INTEGER;
  const shelf = (list: Msg[], order: (a: Msg, b: Msg) => number) => list.sort((a, b) => unreadFirst(a, b) || order(a, b)).slice(0, SHELF_LIMIT);
  const pending = new Set(applicationsData(all, now).pending.map((m) => m.id));

  return {
    free: shelf(open.filter(isFreeGame), (a, b) => deadline(a) - deadline(b)),
    deals: shelf(open.filter((m) => isSale(m) && !isWishlist(m)), (a, b) =>
      by((m) => Number(isHistoricalLow(m)))(a, b) || by((m) => m.p.rating ?? 0)(a, b) || by((m) => m.p.discount ?? 0)(a, b)),
    news: shelf(open.filter((m) => m.kind === 'news' && now.valueOf() - m.at.valueOf() <= WEEK_MS), score),
    jobs: shelf(open.filter((m) => pending.has(m.id)), score),
    alerts: shelf(open.filter((m) => m.kind === 'security_alert' && (!m.read || m.priority === 'high')), by((m) => Number(m.priority === 'high'))),
    saved: all.filter((m) => m.saved && !m.expired).sort((a, b) => b.at.valueOf() - a.at.valueOf()).slice(0, SHELF_LIMIT)
  };
}

/**
 * Avisos das vitrines do Início: o que pede atenção agora (jogo acabando, alerta alto, follow-up, bot com problema).
 * O aviso aparece no título da vitrine e não muda a ordem.
 */
export function dashboardFlags(all: Msg[], attention: number, now = new Date()): Partial<Record<DashSection, string>> {
  const data = dashboardData(all, now);
  const apps = applicationsData(all, now);
  const highAlert = data.side.find((m) => !m.read && m.kind === 'security_alert' && m.priority === 'high');
  const flags: Partial<Record<DashSection, string>> = {};
  if (data.wishlist.some((m) => !m.read && endsSoon(m, now))) flags.wishlist = 'Promoção acabando';
  if (data.focus && !data.focus.read && endsSoon(data.focus, now)) flags.focus = isSale(data.focus) ? 'Promoção acabando' : 'Grátis por pouco tempo';
  else if (highAlert) flags.focus = 'Alerta de segurança alto';
  if (apps.followUp.length) flags.applications = apps.followUp.length === 1 ? 'Uma vaga pede follow-up' : `${apps.followUp.length} vagas pedem follow-up`;
  else if (apps.pending.some((m) => endsSoon(m, now))) flags.applications = 'Inscrições fechando';
  if (attention > 0) flags.activity = attention === 1 ? 'Um bot precisa de atenção' : `${attention} bots precisam de atenção`;
  return flags;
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

export const EXPECTED_GAP_HOURS: Record<BotKey, number> = { news: 5, game: 2, security: 30, job: 2 };
export const SCHEDULE_LABEL: Record<BotKey, string> = {
  news: 'roda a cada 2 horas', game: 'roda a cada 30 minutos', security: 'roda uma vez por dia', job: 'roda a cada 30 minutos'
};
const STUCK_HOURS = 2;

export function botHealth(bot: BotKey, run: BotRun | undefined, now = new Date()): BotHealth {
  if (!run) return 'never';
  const hours = (now.valueOf() - Date.parse(run.started_at)) / 3_600_000;
  if (run.status === 'running' && hours > STUCK_HOURS) return 'stuck';
  if (hours > EXPECTED_GAP_HOURS[bot]) return 'stale';
  return run.status;
}

export const needsAttention = (health: BotHealth) => health === 'failure' || health === 'stale' || health === 'stuck' || health === 'never';

const DAY_MS = 86_400_000;
export const daysSince = (date: Date, now = new Date()) => Math.max(0, Math.floor((now.valueOf() - date.valueOf()) / DAY_MS));

export const ACTIVE_APPLICATION: ApplicationStatus[] = ['applied', 'interview', 'offer'];

export const needsFollowUp = (m: Msg, now = new Date()) =>
  m.application?.status === 'applied' && !m.expired && daysSince(m.application.statusAt, now) >= FOLLOW_UP_DAYS;

export function deadlineLabel(m: Msg, now = new Date()): string | undefined {
  if (m.kind !== 'job' || !m.p.application_deadline) return undefined;
  const end = new Date(m.p.application_deadline);
  if (Number.isNaN(end.valueOf())) return undefined;
  if (end.valueOf() < now.valueOf()) return 'Inscrições encerradas';
  return `Inscrições até ${new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(end)}`;
}

export function applicationsData(all: Msg[], now = new Date()) {
  const jobs = all.filter((m) => m.kind === 'job');
  const tracked = jobs.filter((m) => m.application).sort((a, b) => b.application!.statusAt.valueOf() - a.application!.statusAt.valueOf());
  const count = (status: ApplicationStatus) => tracked.filter((m) => m.application!.status === status).length;
  const active = tracked.filter((m) => ACTIVE_APPLICATION.includes(m.application!.status));
  const followUp = active.filter((m) => needsFollowUp(m, now));
  const pending = jobs
    .filter((m) => !m.application && !m.expired && !m.archived && daysSince(m.at, now) <= 14)
    .sort((a, b) => (b.p.score ?? 0) - (a.p.score ?? 0) || b.at.valueOf() - a.at.valueOf());

  return {
    funnel: {
      applied: tracked.length,
      interview: count('interview') + count('offer'),
      offer: count('offer'),
      closed: count('rejected') + count('withdrawn')
    },
    active,
    followUp,
    finished: tracked.filter((m) => !ACTIVE_APPLICATION.includes(m.application!.status)),
    pending
  };
}
