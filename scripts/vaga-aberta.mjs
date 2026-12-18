import { readText } from './texto-externo.mjs';
import { fetchTramposJob } from './trampos.mjs';

const USER_AGENT = 'Projeto Alfredo GitHub Actions Secretario Bot';
const TIMEOUT_MS = 15000;
const MAX_HTML_BYTES = 800_000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export async function checkJobOpen(job, { fetchImpl = fetch, token = '', now = new Date(), timeoutMs = TIMEOUT_MS } = {}) {
  if (job.deadline && Date.parse(job.deadline) < now.valueOf()) return 'closed';
  const origin = String(job.id ?? '').split(':')[0];
  try {
    if (origin === 'github') return await githubIssueState(job.id, { fetchImpl, token, timeoutMs });
    if (origin === 'trampos') return await tramposJobState(job.id, { fetchImpl, timeoutMs });
    if (origin === 'gupy' && job.url) return await gupyJobState(job.url, { fetchImpl, timeoutMs });
  } catch {
    return 'unknown';
  }
  return 'unknown';
}

async function githubIssueState(id, { fetchImpl, token, timeoutMs }) {
  const match = /^github:([^/\s]+\/[^#\s]+)#(\d+)$/.exec(id);
  if (!match) return 'unknown';
  const headers = { accept: 'application/vnd.github+json', 'user-agent': USER_AGENT, 'x-github-api-version': '2022-11-28' };
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetchImpl(`https://api.github.com/repos/${match[1]}/issues/${match[2]}`, { headers, signal: AbortSignal.timeout(timeoutMs) });
  if (response.status === 404 || response.status === 410) return 'closed';
  if (!response.ok) return 'unknown';
  const issue = await response.json();
  return issue?.state === 'closed' ? 'closed' : issue?.state === 'open' ? 'open' : 'unknown';
}

/** Vaga encerrada sai da API do trampos.co, que responde 200 com "not_found". */
async function tramposJobState(id, { fetchImpl, timeoutMs }) {
  const data = await fetchTramposJob(String(id).split(':')[1], { fetchImpl, timeoutMs });
  if (data?.status === 'not_found') return 'closed';
  return data?.opportunity ? 'open' : 'unknown';
}

async function gupyJobState(url, { fetchImpl, timeoutMs }) {
  const response = await fetchImpl(url, {
    headers: { 'user-agent': USER_AGENT, accept: 'text/html' },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (response.status === 404 || response.status === 410) return 'closed';
  if (!response.ok) return 'unknown';
  const finalPath = safePath(response.url || url);
  if (finalPath !== null && !/\/jobs?\//.test(finalPath)) return 'closed';
  const html = await readText(response, MAX_HTML_BYTES, { truncate: true });
  return gupyStatusFromHtml(html);
}

export function gupyStatusFromHtml(html) {
  const text = String(html);
  const tag = text.indexOf('<script id="__NEXT_DATA__"');
  const start = tag < 0 ? 0 : text.indexOf('>', tag) + 1;
  const end = start ? text.indexOf('</script>', start) : -1;
  if (end < 0) return 'unknown';
  try {
    const status = JSON.parse(text.slice(start, end))?.props?.pageProps?.job?.status;
    if (typeof status !== 'string') return 'unknown';
    return status === 'published' ? 'open' : 'closed';
  } catch {
    return 'unknown';
  }
}

function safePath(value) {
  try {
    return new URL(value).pathname;
  } catch {
    return null;
  }
}

export function loadTracked(value) {
  const vagas = value && typeof value.vagas === 'object' && !Array.isArray(value.vagas) ? value.vagas : {};
  return { vagas, needsSave: false };
}

export function trackJob(tracked, sourceKey, job, now = new Date()) {
  tracked.vagas[sourceKey] = {
    id: job.id,
    url: job.url || '',
    prazo: job.deadline || null,
    publicadaEm: now.toISOString(),
    verificadaEm: now.toISOString()
  };
  tracked.needsSave = true;
}

export async function recheckTracked(tracked, { expire, check, now = new Date(), maxChecks = 25, minHours = 6, retentionDays = 60 }) {
  const summary = { checked: 0, closed: 0 };
  const cutoff = now.valueOf() - retentionDays * DAY_MS;

  for (const [key, entry] of Object.entries(tracked.vagas)) {
    if (!entry || Date.parse(entry.publicadaEm) < cutoff || Number.isNaN(Date.parse(entry.publicadaEm))) {
      delete tracked.vagas[key];
      tracked.needsSave = true;
    }
  }

  const due = Object.entries(tracked.vagas)
    .filter(([, entry]) => now.valueOf() - (Date.parse(entry.verificadaEm) || 0) >= minHours * HOUR_MS)
    .sort(([, a], [, b]) => (Date.parse(a.verificadaEm) || 0) - (Date.parse(b.verificadaEm) || 0))
    .slice(0, maxChecks);

  for (const [key, entry] of due) {
    const state = await check({ id: entry.id, url: entry.url, deadline: entry.prazo });
    summary.checked += 1;
    if (state === 'closed') {
      await expire(key);
      delete tracked.vagas[key];
      summary.closed += 1;
    } else {
      entry.verificadaEm = now.toISOString();
    }
    tracked.needsSave = true;
  }

  return summary;
}
