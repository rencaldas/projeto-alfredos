import { applicationsData, alertCount, isFreeGame, isWishlist, type Msg } from './model';

export type ContributionDay = [date: string, level: number, count: number];

export interface Contributions {
  total: number;
  days: ContributionDay[];
  streak: number;
  longest: number;
  best: { date: string; count: number } | null;
  active_days: number;
}

export interface RepoCard {
  name: string;
  description: string;
  url: string;
  stars: number;
  forks: number;
  language: string;
  color: string;
  pushed_at: string;
  /** Imagem de prévia que você subiu no repositório (Settings › Social preview). */
  image?: string;
}

export interface GithubSnapshot {
  login: string;
  name: string;
  avatar: string;
  bio: string;
  company: string;
  blog: string;
  location: string;
  twitter: string;
  url: string;
  followers: number;
  following: number;
  public_repos: number;
  created_at: string;
  stars: number;
  languages: { name: string; repos: number; color: string }[];
  pinned: boolean;
  repos: RepoCard[];
  recent: RepoCard[];
  contributions: Contributions | null;
}

export interface SteamGame { name: string; url: string; appid: string; image: string; hours_2wk: number; hours_total: number }

export interface SteamSnapshot {
  id: string;
  name: string;
  avatar: string;
  url: string;
  custom_url: string;
  member_since: string;
  location: string;
  summary: string;
  state: string;
  public: boolean;
  wishlist: number | null;
  games: SteamGame[];
}

export type LinkKind = 'github' | 'linkedin' | 'steam' | 'email' | 'instagram' | 'youtube' | 'x' | 'whatsapp' | 'site';

export interface ProfileLink { kind: LinkKind; label: string; url: string }

export interface ProfileRow {
  display_name: string;
  headline: string;
  bio: string;
  location: string;
  links: ProfileLink[];
}

export interface LinkedinPost { id: string; urn: string; url: string; note: string; created_at: string }

export interface ProfileData {
  profile: ProfileRow;
  github: { data: GithubSnapshot; fetchedAt: Date } | null;
  steam: { data: SteamSnapshot; fetchedAt: Date } | null;
  posts: LinkedinPost[];
}

export const EMPTY_PROFILE: ProfileRow = { display_name: '', headline: '', bio: '', location: '', links: [] };
export const MAX_LINKS = 30;

export const LINK_LABEL: Record<LinkKind, string> = {
  github: 'GitHub', linkedin: 'LinkedIn', steam: 'Steam', email: 'E-mail', instagram: 'Instagram', youtube: 'YouTube', x: 'X', whatsapp: 'WhatsApp', site: 'Site'
};

const HOSTS: [RegExp, LinkKind][] = [
  [/(^|\.)github\.com$/, 'github'],
  [/(^|\.)linkedin\.com$/, 'linkedin'],
  [/(^|\.)(steamcommunity|steampowered)\.com$/, 'steam'],
  [/(^|\.)instagram\.com$/, 'instagram'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'youtube'],
  [/(^|\.)(x\.com|twitter\.com)$/, 'x'],
  [/(^|\.)(wa\.me|whatsapp\.com)$/, 'whatsapp']
];

/** Aceita um link ou um e-mail digitado pela pessoa e devolve só https ou mailto. */
export function normalizeLink(input: string): { url: string; kind: LinkKind } | null {
  const value = input.trim();
  if (!value || value.length > 500) return null;
  if (/^(mailto:)?[^\s@/:]+@[^\s@/]+\.[^\s@/]+$/i.test(value)) {
    const address = value.replace(/^mailto:/i, '');
    return { url: `mailto:${address}`, kind: 'email' };
  }
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!url.hostname.includes('.') || url.username || url.password) return null;
  url.protocol = 'https:';
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  const kind = HOSTS.find(([pattern]) => pattern.test(host))?.[1] ?? 'site';
  return { url: url.toString(), kind };
}

/** O que aparece embaixo do nome do link: @usuário, o endereço do e-mail ou o domínio. */
export function linkHandle(link: ProfileLink): string {
  if (link.kind === 'email') return link.url.replace(/^mailto:/, '');
  let url: URL;
  try { url = new URL(link.url); } catch { return link.url; }
  const parts = url.pathname.split('/').filter(Boolean);
  if (link.kind === 'linkedin' && parts[0] === 'in' && parts[1]) return `/in/${parts[1]}`;
  if ((link.kind === 'github' || link.kind === 'instagram' || link.kind === 'x') && parts[0]) return `@${parts[0]}`;
  if (link.kind === 'steam' && parts[1]) return parts[1];
  return url.hostname.replace(/^www\./, '') + (parts.length ? `/${parts.join('/')}` : '');
}

/** Só https e mailto viram link clicável; qualquer outra coisa salva no banco é ignorada. */
export const safeHref = (url: string) => (/^(https:\/\/|mailto:)[^\s"'<>]+$/i.test(url) ? url : null);

export function cleanLinks(links: unknown): ProfileLink[] {
  if (!Array.isArray(links)) return [];
  return links.flatMap((item) => {
    const raw = item as Partial<ProfileLink>;
    const normal = typeof raw?.url === 'string' ? normalizeLink(raw.url) : null;
    if (!normal) return [];
    return [{ kind: normal.kind, url: normal.url, label: typeof raw.label === 'string' ? raw.label.trim().slice(0, 60) : '' }];
  }).slice(0, MAX_LINKS);
}

/** O link é o desta conta da Steam, pelo número ou pelo endereço personalizado? */
export function isSteamProfile(link: ProfileLink, steam: Pick<SteamSnapshot, 'id' | 'url' | 'custom_url'>): boolean {
  if (link.kind !== 'steam') return false;
  const clean = (url: string) => url.replace(/\/+$/, '').toLowerCase();
  if (clean(link.url) === clean(steam.url)) return true;
  const handle = /\/(?:id|profiles)\/([^/?#]+)/i.exec(link.url)?.[1]?.toLowerCase();
  return Boolean(handle) && (handle === steam.id || handle === steam.custom_url.toLowerCase());
}

/** Contas do perfil: as que você cadastrou e as que os bots já conhecem, sem repetir o mesmo endereço. */
export function profileAccounts(data: ProfileData): ProfileLink[] {
  const auto: ProfileLink[] = [];
  if (data.github?.data.url) auto.push({ kind: 'github', label: '', url: data.github.data.url });
  const steam = data.steam?.data;
  if (steam?.url && !cleanLinks(data.profile.links).some((link) => isSteamProfile(link, steam))) auto.push({ kind: 'steam', label: '', url: steam.url });
  const blog = data.github?.data.blog ? normalizeLink(data.github.data.blog) : null;
  if (blog) auto.push({ kind: blog.kind, label: blog.kind === 'site' ? 'Portfólio' : '', url: blog.url });
  const key = (url: string) => url.replace(/\/+$/, '').toLowerCase();
  const seen = new Set<string>();
  return [...cleanLinks(data.profile.links), ...auto].filter((link) => {
    const k = key(link.url);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const URN = /urn(?::|%3A)li(?::|%3A)(activity|share|ugcPost)(?::|%3A)(\d{10,25})/i;
const ACTIVITY = /[-_]activity[-_](\d{10,25})(?:[-_/?#]|$)/i;

/** Aceita o link do post, o link do feed ou o código "Incorporar" do LinkedIn. */
export function parseLinkedInPost(input: string): { urn: string; url: string } | null {
  const value = input.trim();
  if (!value || value.length > 3000) return null;
  const src = /src=["']([^"']+)["']/i.exec(value)?.[1] ?? value;
  if (!/^https:\/\/(www\.|[a-z]{2}\.)?linkedin\.com\//i.test(src)) return null;
  const urn = URN.exec(src);
  let id: string | undefined;
  let type: string | undefined;
  if (urn) {
    type = urn[1].toLowerCase() === 'ugcpost' ? 'ugcPost' : urn[1].toLowerCase();
    id = urn[2];
  } else {
    id = ACTIVITY.exec(src)?.[1];
    type = 'activity';
  }
  if (!id) return null;
  const full = `urn:li:${type}:${id}`;
  return { urn: full, url: `https://www.linkedin.com/feed/update/${full}/` };
}

/** Acha todos os posts num texto: vários links colados ou o Shares.csv da exportação de dados do LinkedIn. */
export function parseLinkedInPosts(input: string, max = 100): { urn: string; url: string }[] {
  const found = new Map<string, { urn: string; url: string }>();
  const candidates = input.slice(0, 2_000_000).match(/https:\/\/(?:www\.|[a-z]{2}\.)?linkedin\.com\/[^\s"',<>]+/gi) ?? [];
  for (const candidate of candidates) {
    const post = parseLinkedInPost(candidate);
    if (post && !found.has(post.urn)) found.set(post.urn, post);
    if (found.size >= max) break;
  }
  return [...found.values()];
}

export const linkedinEmbedUrl = (urn: string) => (/^urn:li:(activity|share|ugcPost):\d{10,25}$/.test(urn) ? `https://www.linkedin.com/embed/feed/update/${urn}` : null);

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** Colunas de semanas (domingo a sábado), como no GitHub, e o rótulo do mês onde ele começa. */
export function contributionWeeks(days: ContributionDay[]) {
  const weeks: (ContributionDay | null)[][] = [];
  const months: { label: string; col: number }[] = [];
  if (!days.length) return { weeks, months };
  const first = new Date(`${days[0][0]}T12:00:00Z`).getUTCDay();
  let week: (ContributionDay | null)[] = Array.from({ length: first }, () => null);
  let lastMonth = -1;
  for (const day of days) {
    const month = Number(day[0].slice(5, 7)) - 1;
    if (month !== lastMonth) {
      const col = weeks.length;
      const last = months[months.length - 1];
      if (!last || col - last.col >= 3) months.push({ label: MONTHS[month], col });
      else if (months.length === 1) months[0] = { label: MONTHS[month], col };
      lastMonth = month;
    }
    week.push(day);
    if (week.length === 7) { weeks.push(week); week = []; }
  }
  if (week.length) weeks.push([...week, ...Array.from({ length: 7 - week.length }, () => null)]);
  return { weeks, months };
}

export const shortDate = (iso: string) => {
  const date = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(date.valueOf()) ? iso : new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', timeZone: 'UTC' }).format(date).replace('.', '');
};

export function sinceLabel(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.valueOf()) ? '' : `desde ${new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(date)}`;
}

export function updatedLabel(date: Date, now = new Date()): string {
  const minutes = Math.max(0, Math.round((now.valueOf() - date.valueOf()) / 60_000));
  if (minutes < 2) return 'atualizado agora';
  if (minutes < 60) return `atualizado há ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `atualizado há ${hours} h`;
  const days = Math.round(hours / 24);
  return `atualizado há ${days} ${days === 1 ? 'dia' : 'dias'}`;
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join('') || '?';

/** O que os Alfredos já sabem da sua carreira e dos seus jogos, a partir das mensagens. */
export function lifeSummary(messages: Msg[], now = new Date()) {
  const apps = applicationsData(messages, now);
  const jobs = messages.filter((m) => m.kind === 'job');
  const report = messages.filter((m) => m.kind === 'security_report').sort((a, b) => b.at.valueOf() - a.at.valueOf())[0];
  const open = messages.filter((m) => !m.archived && !m.expired);
  return {
    career: {
      applied: apps.funnel.applied,
      interview: apps.funnel.interview,
      offer: apps.funnel.offer,
      waiting: apps.pending.length,
      followUp: apps.followUp.length,
      jobs: jobs.length,
      bestScore: Math.max(0, ...jobs.map((m) => Number(m.p.score) || 0))
    },
    code: {
      repositories: Number(report?.p.repositories) || 0,
      dependencies: Number(report?.p.dependencies) || 0,
      alerts: open.filter((m) => m.kind === 'security_alert').reduce((total, m) => total + alertCount(m), 0)
    },
    games: {
      wishlistOnSale: open.filter(isWishlist).length,
      free: open.filter(isFreeGame).length
    }
  };
}

const REPO_THEMES: [RegExp, string][] = [
  [/alfredo/i, 'logo-alfredos'],
  [/segur|cripto|cifra|crypt|cipher|security|vulner/i, 'i-lock'],
  [/e-?mail|\bses\b|smtp|newsletter/i, 'i-mail'],
  [/dashboard|m[eé]tric|analytic|gr[aá]fico|monitor/i, 'i-chart'],
  [/marketplace|loja|shop|store|e-?commerce|carrinho/i, 'i-cart'],
  [/ci[eê]nc|cosm[eé]t|laborat|qu[ií]mic|science|liga acad/i, 'i-flask'],
  [/portf[oó]lio|portfolio|github\.io|site pessoal|personal/i, 'i-user'],
  [/jogo|game/i, 'i-game'],
  [/\bbots?\b|rob[oô]|discord|telegram/i, 'b-all'],
  [/not[ií]cia|news|blog/i, 'i-news'],
  [/vaga|job|curr[ií]culo|carreira/i, 'i-job'],
  [/site|web|landing|hub/i, 'i-globe']
];

/** Ícone que ilustra a capa do projeto, pelo nome e pela descrição. */
export function repoTheme(repo: Pick<RepoCard, 'name' | 'description'>): string {
  const text = `${repo.name.replace(/[-_.]+/g, ' ')} ${repo.description}`;
  return REPO_THEMES.find(([pattern]) => pattern.test(text))?.[1] ?? 'i-code';
}

/** Nome do repositório do jeito que se lê: "projeto-alfredos" vira "Projeto Alfredos". */
export const repoTitle = (name: string) => name.replace(/[-_]+/g, ' ').replace(/\b\p{Ll}/gu, (letter) => letter.toUpperCase());

/** Capa larga do jogo na loja da Steam, a mesma das vitrines do Início. */
export const steamCover = (appid: string) => (/^\d{1,10}$/.test(appid) ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/header.jpg` : null);

/** O que os quatro Alfredos já fizeram, para o banner do projeto. */
export function projectSummary(messages: Msg[]) {
  const report = messages.filter((m) => m.kind === 'security_report').sort((a, b) => b.at.valueOf() - a.at.valueOf())[0];
  return {
    game: messages.filter((m) => m.kind === 'game').length,
    news: messages.filter((m) => m.kind === 'news').length,
    security: Number(report?.p.repositories) || 0,
    job: messages.filter((m) => m.kind === 'job').length
  };
}
