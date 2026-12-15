export const GITHUB_USER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

const MAX_REPOS = 6;
const MAX_LANGUAGES = 8;
const MAX_RECENT = 5;
const MAX_STEAM_GAMES = 6;

const LANGUAGE_COLORS = {
  JavaScript: '#f1e05a', TypeScript: '#3178c6', Python: '#3572A5', Java: '#b07219', PHP: '#4F5D95', HTML: '#e34c26',
  CSS: '#563d7c', SCSS: '#c6538c', Shell: '#89e051', Go: '#00ADD8', Rust: '#dea584', 'C#': '#178600', 'C++': '#f34b7d',
  C: '#555555', Kotlin: '#A97BFF', Dart: '#00B4AB', Ruby: '#701516', Vue: '#41b883', Svelte: '#ff3e00', Dockerfile: '#384d54',
  'Jupyter Notebook': '#DA5B0B', Lua: '#000080', Swift: '#F05138', PLpgSQL: '#336790', Astro: '#ff5a03'
};

const clip = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const httpsUrl = (value) => (typeof value === 'string' && /^https:\/\/[^\s"'<>]+$/.test(value) ? value.slice(0, 500) : '');
const count = (value) => (Number.isInteger(value) && value >= 0 ? value : 0);

function leadingNumber(text) {
  const match = /^\s*([\d,.]+)\s+contribution/.exec(text ?? '');
  return match ? Number(match[1].replace(/[,.]/g, '')) : 0;
}

export function parseContributions(html) {
  const counts = new Map();
  for (const tip of html.matchAll(/<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>([^<]*)<\/tool-tip>/g)) counts.set(tip[1], leadingNumber(tip[2]));

  const days = [];
  for (const td of html.matchAll(/<td\b([^>]*)>/g)) {
    const attrs = Object.fromEntries([...td[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
    const date = attrs['data-date'];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) continue;
    const level = Math.max(0, Math.min(4, Number.parseInt(attrs['data-level'], 10) || 0));
    const total = 'data-count' in attrs ? Number.parseInt(attrs['data-count'], 10) || 0 : counts.get(attrs.id) ?? 0;
    days.push([date, level, total]);
  }
  days.sort((a, b) => a[0].localeCompare(b[0]));

  const stated = /([\d,.]+)\s+contributions?\s+in\s+the\s+last\s+year/.exec(html.replace(/\s+/g, ' '));
  const total = stated ? Number(stated[1].replace(/[,.]/g, '')) : days.reduce((sum, day) => sum + day[2], 0);
  return { total, days, ...contributionStats(days) };
}

export function contributionStats(days) {
  const active = (day) => day[1] > 0 || day[2] > 0;
  let end = days.length - 1;
  if (end >= 0 && !active(days[end])) end -= 1;
  let streak = 0;
  for (let i = end; i >= 0 && active(days[i]); i -= 1) streak += 1;

  let longest = 0;
  let run = 0;
  let best = null;
  for (const day of days) {
    run = active(day) ? run + 1 : 0;
    longest = Math.max(longest, run);
    if (day[2] > 0 && (!best || day[2] > best.count)) best = { date: day[0], count: day[2] };
  }
  return { streak, longest, best, active_days: days.filter(active).length };
}

const repoCard = (repo) => ({
  name: clip(repo.name, 100),
  description: clip(repo.description, 300),
  url: httpsUrl(repo.html_url ?? repo.url),
  stars: count(repo.stargazers_count ?? repo.stargazerCount),
  forks: count(repo.forks_count ?? repo.forkCount),
  language: clip(repo.language ?? repo.primaryLanguage?.name, 40),
  color: clip(repo.primaryLanguage?.color ?? LANGUAGE_COLORS[repo.language] ?? '', 9),
  pushed_at: clip(repo.pushed_at ?? repo.pushedAt, 30),
  image: repo.usesCustomOpenGraphImage ? httpsUrl(repo.openGraphImageUrl) : ''
});

export function summarizeGithub({ user, repos = [], pinned = [], contributions = null, now = new Date() }) {
  const own = repos.filter((repo) => repo && !repo.fork && !repo.archived);
  const languages = new Map();
  for (const repo of own) {
    if (!repo.language) continue;
    languages.set(repo.language, (languages.get(repo.language) ?? 0) + 1);
  }
  const showcase = pinned.length
    ? pinned.slice(0, MAX_REPOS).map(repoCard)
    : [...own].sort((a, b) => count(b.stargazers_count) - count(a.stargazers_count) || String(b.pushed_at).localeCompare(String(a.pushed_at)))
      .slice(0, MAX_REPOS).map(repoCard);

  return {
    login: clip(user.login, 39),
    name: clip(user.name, 100),
    avatar: httpsUrl(user.avatar_url),
    bio: clip(user.bio, 300),
    company: clip(user.company, 100),
    blog: clip(user.blog, 200),
    location: clip(user.location, 100),
    twitter: clip(user.twitter_username, 50),
    url: httpsUrl(user.html_url),
    followers: count(user.followers),
    following: count(user.following),
    public_repos: count(user.public_repos),
    created_at: clip(user.created_at, 30),
    stars: own.reduce((sum, repo) => sum + count(repo.stargazers_count), 0),
    languages: [...languages.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, MAX_LANGUAGES)
      .map(([name, total]) => ({ name: clip(name, 40), repos: total, color: LANGUAGE_COLORS[name] ?? '' })),
    pinned: pinned.length > 0,
    repos: showcase,
    recent: [...own].sort((a, b) => String(b.pushed_at).localeCompare(String(a.pushed_at))).slice(0, MAX_RECENT).map(repoCard),
    contributions,
    generated_at: now.toISOString()
  };
}

const xmlValue = (xml, tag) => {
  const match = new RegExp(`<${tag}>(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([^<]*))</${tag}>`).exec(xml);
  return match ? (match[1] ?? match[2] ?? '').trim() : '';
};

const stripTags = (value) => value.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

export function parseSteamProfile(xml, { wishlist = null, now = new Date() } = {}) {
  const id = xmlValue(xml, 'steamID64');
  if (!/^\d{17}$/.test(id)) throw new Error('Perfil da Steam sem steamID64.');
  const games = [...xml.matchAll(/<mostPlayedGame>([\s\S]*?)<\/mostPlayedGame>/g)].slice(0, MAX_STEAM_GAMES).map((match) => {
    const block = match[1];
    const link = httpsUrl(xmlValue(block, 'gameLink'));
    return {
      name: clip(xmlValue(block, 'gameName'), 120),
      url: link,
      appid: /\/app\/(\d+)/.exec(link)?.[1] ?? '',
      image: httpsUrl(xmlValue(block, 'gameLogo')),
      hours_2wk: Number.parseFloat(xmlValue(block, 'hoursPlayed').replace(',', '')) || 0,
      hours_total: Number.parseFloat(xmlValue(block, 'hoursOnRecord').replace(',', '')) || 0
    };
  }).filter((game) => game.name);

  return {
    id,
    name: clip(xmlValue(xml, 'steamID'), 80),
    avatar: httpsUrl(xmlValue(xml, 'avatarFull')),
    url: `https://steamcommunity.com/profiles/${id}`,
    custom_url: clip(xmlValue(xml, 'customURL'), 64),
    member_since: clip(xmlValue(xml, 'memberSince'), 40),
    location: clip(xmlValue(xml, 'location'), 100),
    summary: clip(stripTags(xmlValue(xml, 'summary')), 400),
    state: clip(xmlValue(xml, 'onlineState'), 20),
    public: xmlValue(xml, 'privacyState') === 'public',
    wishlist,
    games,
    generated_at: now.toISOString()
  };
}
