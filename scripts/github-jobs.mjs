import { withRetry } from './retry.mjs';
import { stripComments, stripTags, tidyLines } from './texto-externo.mjs';
import { normalizeText } from './vagas.mjs';

const API = 'https://api.github.com';
const USER_AGENT = 'Projeto Alfredo GitHub Actions Secretario Bot';
const DEFAULT_TIMEOUT_MS = 20000;
const MAX_DESCRIPTION = 8000;
// O GitHub aceita até 65 mil caracteres. O começo já sobra para os 8 mil que ficam.
const MAX_MARKDOWN = 40_000;

const WORKPLACE_WORDS = [
  ['remoto', /\b(remoto|remota|remote|home ?office|anywhere)\b/i],
  ['hibrido', /\b(h[ií]brido|h[ií]brida|hybrid)\b/i],
  ['presencial', /\b(presencial|on-?site)\b/i]
];
const COUNTRY_WORDS = new Set(['brasil', 'brazil', 'br']);

export async function searchGithubJobs({ repo, maxAgeDays, token = '', fetchImpl = fetch, now = new Date(), timeoutMs = DEFAULT_TIMEOUT_MS }) {
  const since = new Date(now.getTime() - maxAgeDays * 24 * 60 * 60 * 1000).toISOString();
  const url = new URL(`${API}/repos/${repo}/issues`);
  url.searchParams.set('state', 'open');
  url.searchParams.set('sort', 'created');
  url.searchParams.set('direction', 'desc');
  url.searchParams.set('per_page', '100');
  url.searchParams.set('since', since);

  const headers = { accept: 'application/vnd.github+json', 'user-agent': USER_AGENT, 'x-github-api-version': '2022-11-28' };
  if (token) headers.authorization = `Bearer ${token}`;

  const issues = await withRetry(
    async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      let response;
      try {
        response = await fetchImpl(url, { headers, signal: controller.signal });
      } catch (networkError) {
        const error = new Error(`Falha de rede ao consultar o GitHub: ${networkError.message}`);
        error.retryable = true;
        throw error;
      } finally {
        clearTimeout(timeout);
      }
      if (!response.ok) {
        const limited = (response.status === 403 || response.status === 429) && response.headers?.get?.('x-ratelimit-remaining') === '0';
        const error = new Error(limited
          ? `Limite de consultas do GitHub atingido em ${repo}${token ? '' : ' (sem GITHUB_TOKEN o limite é de 60 por hora)'}.`
          : `GitHub respondeu ${response.status} para ${repo}.`);
        error.retryable = response.status >= 500;
        throw error;
      }
      return response.json();
    },
    { retries: 2, baseDelayMs: 2000, shouldRetry: (error) => error.retryable === true || error.name === 'AbortError' }
  );

  if (!Array.isArray(issues)) {
    throw new Error(`Formato inesperado da API do GitHub para ${repo} (esperava uma lista).`);
  }
  return issues.map((issue) => normalizeGithubJob(issue, repo)).filter(Boolean);
}

export function normalizeGithubJob(issue, repo) {
  if (!issue || issue.pull_request || issue.number === undefined || !issue.title) return null;

  const labels = (issue.labels ?? []).map((label) => String(typeof label === 'string' ? label : label?.name ?? '').trim()).filter(Boolean);
  const { place, rest } = splitPlace(String(issue.title));
  const { title, company } = splitCompany(rest);
  const workplace = workplaceFrom(labels, place);
  const { city, state } = cityFrom(place);

  return {
    id: `github:${repo}#${issue.number}`,
    source: 'GitHub',
    title: title || rest || String(issue.title).trim(),
    company: company || 'Empresa não informada',
    description: markdownToText(issue.body ?? '').slice(0, MAX_DESCRIPTION),
    city,
    state,
    workplace,
    type: '',
    typeLabel: typeFrom(labels, title),
    labels,
    publishedAt: issue.created_at ?? null,
    url: issue.html_url ?? ''
  };
}

function splitPlace(rawTitle) {
  const places = [];
  const rest = rawTitle.replace(/\[([^\]]*)\]/g, (_, inside) => { places.push(inside); return ' '; }).replace(/\s+/g, ' ').trim();
  return { place: places.join(' / ').trim(), rest };
}

function splitCompany(text) {
  const byWord = /^(.+?)\s+(?:na|no|@|at)\s+([^@]+?)\s*$/i.exec(text);
  if (byWord && byWord[2].length <= 80) return { title: byWord[1].trim(), company: byWord[2].trim() };
  const byDash = /^(.+)\s+[-–—]\s+([^-–—]+?)\s*$/.exec(text);
  if (byDash && byDash[2].length <= 60 && byDash[2].split(/\s+/).length <= 5 && !/[,()]/.test(byDash[2])) return { title: byDash[1].trim(), company: byDash[2].trim() };
  return { title: text.trim(), company: '' };
}

function workplaceFrom(labels, place) {
  for (const [workplace, pattern] of WORKPLACE_WORDS) {
    if (labels.some((label) => pattern.test(label))) return workplace;
  }
  for (const [workplace, pattern] of WORKPLACE_WORDS) {
    if (pattern.test(place)) return workplace;
  }
  return 'desconhecido';
}

function cityFrom(place) {
  let clean = place;
  for (const [, pattern] of WORKPLACE_WORDS) clean = clean.replace(new RegExp(pattern.source, 'gi'), ' ');
  const candidates = clean.split(/\s+ou\s+|;|\s\/\s/i)
    .map((part) => part.split(/\s*[,/]\s*|\s+[-–—]\s+|\s+[-–—]$|^[-–—]\s+/).map((piece) => piece.trim()).filter(Boolean))
    .filter((pieces) => pieces.length && !COUNTRY_WORDS.has(normalizeText(pieces[0])));
  const pick = candidates.find((pieces) => normalizeText(pieces[0]) === 'rio de janeiro') ?? candidates[0] ?? [];
  const [city = '', state = ''] = pick;
  return { city, state: COUNTRY_WORDS.has(normalizeText(state)) ? '' : state };
}

function typeFrom(labels, title) {
  const all = normalizeText([...labels, title].join(' '));
  if (/\b(estagio|estagiario|estagiaria|intern|internship)\b/.test(all)) return 'Estágio';
  if (/\btrainee\b/.test(all)) return 'Trainee';
  const kinds = [];
  if (labels.some((label) => normalizeText(label) === 'clt')) kinds.push('Efetivo (CLT)');
  if (labels.some((label) => normalizeText(label) === 'pj')) kinds.push('PJ');
  return kinds.join(' ou ') || 'Não informado';
}

export function markdownToText(markdown) {
  const noLinks = stripComments(String(markdown).slice(0, MAX_MARKDOWN))
    .replace(/!\[[^\]]{0,300}\]\([^)]{0,2000}\)/g, ' ')
    .replace(/\[([^\]]{1,300})\]\(([^)]{1,2000})\)/g, '$1 ($2)');
  const text = stripTags(noLinks)
    .replace(/^#{1,6}[ \t]*/gm, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/^ ?[-*] \[[ x]\] ?/gim, '- ');
  return tidyLines(text);
}
