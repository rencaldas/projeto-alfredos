import { readFile } from 'node:fs/promises';
import { parseFeed, safeImageUrl, summarizeHtml } from './feeds.mjs';
import { openTags, readText } from './texto-externo.mjs';

const USER_AGENT = 'Projeto Alfredo GitHub Actions News Bot';
const FETCH_TIMEOUT_MS = 20000;
const BING_NEWS = 'https://www.bing.com/news/search';
const HACKER_NEWS_API = 'https://hn.algolia.com/api/v1/search';

export async function loadNoticiasConfig(filePath) {
  const config = JSON.parse(await readFile(filePath, 'utf8'));

  if (!Array.isArray(config.fontes) || config.fontes.length === 0) {
    throw new Error(`${filePath} precisa ter ao menos uma fonte em "fontes".`);
  }

  return config;
}

export async function collectNews(config, { now = new Date() } = {}) {
  const fontes = config.fontes.filter((fonte) => fonte.ativa !== false);
  const results = await Promise.allSettled(fontes.map((fonte) => fetchSource(fonte, config, now)));
  const items = [];
  let failures = 0;

  results.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      items.push(...result.value);
    } else {
      failures += 1;
      console.warn(`[Alfredo Jornalista] Fonte "${fontes[index].nome}" falhou: ${result.reason?.message}`);
    }
  });

  if (failures === fontes.length) {
    throw new Error('Todas as fontes de notícias falharam.');
  }

  return items;
}

async function fetchSource(fonte, config, now) {
  const maxAgeMs = (config.horasMaximasDesdePublicacao ?? 48) * 60 * 60 * 1000;
  const since = new Date(now.valueOf() - maxAgeMs);
  const perSource = fonte.maxItens ?? config.maxItensPorFonte ?? 10;

  const items = fonte.tipo === 'hackernews'
    ? await fetchHackerNews(fonte, since)
    : fonte.tipo === 'assunto'
      ? await fetchTopic(fonte)
      : await fetchFeed(fonte);

  return items
    .filter((item) => item.title && item.link && item.publishedAt && item.publishedAt >= since && item.publishedAt <= now)
    .sort((a, b) => b.publishedAt - a.publishedAt)
    .slice(0, perSource)
    .map((item) => ({
      ...item,
      link: stripTracking(item.link),
      summary: stripFeedBoilerplate(item.summary),
      source: item.source ?? fonte.nome,
      id: newsId(item)
    }));
}

async function fetchFeed(fonte) {
  const xml = await fetchText(fonte.url);
  return parseFeed(xml, { summaryLimit: 600 });
}

/** Busca de notícias do Bing por assunto, para quem não segue sites fixos. */
async function fetchTopic(fonte) {
  const params = new URLSearchParams({ q: fonte.assunto, format: 'rss', mkt: 'pt-BR', cc: 'BR', setlang: 'pt-BR', qft: 'sortbydate="1"' });
  return parseTopicFeed(await fetchText(`${BING_NEWS}?${params}`));
}

/** O link do Bing passa por um redirecionador: fica só o endereço da notícia, e a fonte é o site dela. */
export function parseTopicFeed(xml) {
  return parseFeed(xml, { summaryLimit: 600 }).flatMap((item) => {
    const link = articleUrl(item.link);
    return link ? [{ ...item, id: link, link, source: new URL(link).hostname.replace(/^www\./, '') }] : [];
  });
}

function articleUrl(value) {
  try {
    const url = new URL(value);
    const target = /(^|\.)bing\.com$/.test(url.hostname) ? new URL(url.searchParams.get('url') ?? '') : url;
    return /^https?:$/.test(target.protocol) && !target.username && !target.password ? target.href : null;
  } catch {
    return null;
  }
}

async function fetchHackerNews(fonte, since) {
  const params = new URLSearchParams({
    tags: 'story',
    numericFilters: `points>=${fonte.pontosMinimos ?? 150},created_at_i>${Math.floor(since.valueOf() / 1000)}`,
    hitsPerPage: '50'
  });
  const payload = JSON.parse(await fetchText(`${HACKER_NEWS_API}?${params}`));
  const discussionUrl = (hit) => `https://news.ycombinator.com/item?id=${hit.objectID}`;

  return (payload.hits ?? [])
    .sort((a, b) => b.points - a.points)
    .map((hit) => ({
      title: hit.title,
      link: hit.url || discussionUrl(hit),
      discussionUrl: discussionUrl(hit),
      publishedAt: new Date(hit.created_at),
      summary: summarizeHtml(hit.story_text || '', 600),
      points: hit.points,
      comments: hit.num_comments,
      categories: []
    }));
}

async function fetchText(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, { headers: { 'user-agent': USER_AGENT }, signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }
    return await readText(response, FEED_MAX_BYTES);
  } finally {
    clearTimeout(timeout);
  }
}

const FEED_MAX_BYTES = 8 * 1024 * 1024;
const ARTICLE_TIMEOUT_MS = 8000;
const ARTICLE_MAX_BYTES = 600_000;

export function extractMetaImage(html, baseUrl) {
  const read = (tag, name) => tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1];
  const metas = new Map();
  for (const { attrs } of openTags(String(html), 'meta')) {
    const name = (read(attrs, 'property') || read(attrs, 'name') || '').toLowerCase();
    if (name && !metas.has(name)) metas.set(name, attrs);
  }
  for (const wanted of ['og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src']) {
    const tag = metas.get(wanted);
    const url = tag && safeImageUrl(read(tag, 'content'), baseUrl);
    if (url) return url;
  }
  return undefined;
}

export async function findArticleImage(url, { fetchImpl = fetch, timeoutMs = ARTICLE_TIMEOUT_MS } = {}) {
  if (!safeImageUrl(url)) return undefined;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { headers: { 'user-agent': USER_AGENT, accept: 'text/html' }, signal: controller.signal, redirect: 'follow' });
    if (!response.ok || !/html/i.test(response.headers.get('content-type') || '')) return undefined;
    const reader = response.body?.getReader?.();
    if (!reader) return extractMetaImage((await response.text()).slice(0, ARTICLE_MAX_BYTES), response.url || url);
    const decoder = new TextDecoder();
    let html = '';
    while (html.length < ARTICLE_MAX_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      const seen = Math.max(0, html.length - '</head>'.length);
      html += decoder.decode(value, { stream: true });
      if (/<\/head>/i.test(html.slice(seen))) break;
    }
    reader.cancel().catch(() => {});
    return extractMetaImage(html, response.url || url);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timeout);
  }
}

export function newsId(item) {
  return normalizeUrl(item.link) || item.id;
}

export function normalizeUrl(value) {
  try {
    const url = new URL(value);
    for (const key of [...url.searchParams.keys()]) {
      if (isTrackingParam(key)) {
        url.searchParams.delete(key);
      }
    }
    url.hash = '';
    const path = url.pathname.replace(/\/+$/, '');
    return `${url.hostname.replace(/^www\./, '')}${path}${url.search}`.toLowerCase();
  } catch {
    return '';
  }
}

export function stripTracking(value) {
  try {
    const url = new URL(value);
    for (const key of [...url.searchParams.keys()]) {
      if (isTrackingParam(key)) {
        url.searchParams.delete(key);
      }
    }
    return url.toString();
  } catch {
    return value;
  }
}

export function stripFeedBoilerplate(value) {
  return String(value ?? '').replace(/\s*The post .+ appeared first on .+$/i, '').trim();
}

function isTrackingParam(key) {
  return /^(utm_|ref$|source$|fbclid$|gclid$)/i.test(key);
}

export function hasExcludedWord(item, words = []) {
  const text = normalizeText(`${item.title} ${item.link}`);
  return words.some((word) => new RegExp(`(^|[^a-z0-9])${escapeRegex(normalizeText(word))}($|[^a-z0-9])`).test(text));
}

function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
