import { htmlToText } from './gupy.mjs';
import { withRetry } from './retry.mjs';

const API = 'https://trampos.co/api/v2/opportunities';
const USER_AGENT = 'Projeto Alfredo GitHub Actions Secretario Bot';
const DEFAULT_TIMEOUT_MS = 20000;
const MAX_DESCRIPTION = 8000;

/** Vagas de comunicação, criação, marketing e audiovisual. A busca não traz a descrição: ver `withDescription`. */
export async function searchTramposJobs({ term, pages = 2, fetchImpl = fetch }) {
  const jobs = [];
  for (let page = 1; page <= pages; page += 1) {
    const data = await getJson(`${API}?${new URLSearchParams({ tr: term, page: String(page) })}`, { fetchImpl });
    if (!Array.isArray(data?.opportunities)) throw new Error('Formato inesperado da API do trampos.co.');
    jobs.push(...data.opportunities.map(normalizeTramposJob).filter(Boolean));
    if (page >= (data.pagination?.total_pages ?? 1)) break;
  }
  return jobs;
}

export const fetchTramposJob = (id, options = {}) => getJson(`${API}/${encodeURIComponent(id)}`, options);

/** Completa a vaga com a descrição. Se a consulta falhar, ela segue só com o que veio na busca. */
export async function withDescription(job, { fetchImpl = fetch } = {}) {
  if (!String(job.id).startsWith('trampos:')) return job;
  try {
    const { opportunity } = await fetchTramposJob(job.id.split(':')[1], { fetchImpl });
    return (opportunity && normalizeTramposJob(opportunity)) || job;
  } catch {
    return job;
  }
}

export function normalizeTramposJob(raw) {
  if (!raw?.id || !raw.name) return null;
  const sections = [['', raw.description], ['Requisitos', raw.prerequisite], ['Desejável', raw.desirable], ['Outras informações', raw.other_info], ['Salário', raw.salary]];
  const clean = (value) => String(value ?? '').trim();
  return {
    id: `trampos:${raw.id}`,
    source: 'trampos.co',
    title: clean(raw.name),
    company: clean(raw.custom_company_name) || clean(raw.company?.name) || 'Empresa não informada',
    description: sections.filter(([, value]) => clean(value)).map(([label, value]) => `${label && `${label}: `}${htmlToText(value)}`).join('\n').slice(0, MAX_DESCRIPTION),
    city: clean(raw.city),
    state: clean(raw.state),
    workplace: raw.home_office ? 'remoto' : raw.hybrid ? 'hibrido' : 'presencial',
    type: '',
    typeLabel: [clean(raw.type_name), clean(raw.regime)].filter(Boolean).join(' · ') || 'Não informado',
    publishedAt: raw.published_at || null,
    deadline: null,
    url: `https://trampos.co/oportunidades/${raw.id}`
  };
}

function getJson(url, { fetchImpl = fetch, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  return withRetry(
    async () => {
      const response = await fetchImpl(url, { headers: { accept: 'application/json', 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(timeoutMs) });
      if (!response.ok) throw Object.assign(new Error(`trampos.co respondeu ${response.status}.`), { retryable: response.status === 429 || response.status >= 500 });
      return response.json();
    },
    { retries: 2, baseDelayMs: 2000, shouldRetry: (error) => error.retryable === true || error.name === 'TimeoutError' }
  );
}
