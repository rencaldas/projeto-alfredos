import { MAX_HEALTH_REPOS } from '../supabase/functions/_shared/contract.mjs';

const DAY_MS = 24 * 60 * 60 * 1000;
const PENALTY = { CRITICAL: 30, HIGH: 15, MEDIUM: 6, LOW: 2, UNKNOWN: 2 };
const MAJOR_PENALTY = 4;
const MAJOR_CAP = 20;
const MINOR_PENALTY = 1;
const MINOR_CAP = 10;
const ERROR_PENALTY = 5;

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** A nota vem da pontuação; com uma vulnerabilidade crítica ou explorada, a nota não passa de D. */
export function gradeFor(score, { critical = false } = {}) {
  const grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F';
  return critical && ['A', 'B', 'C'].includes(grade) ? 'D' : grade;
}

function monthsAgo(days) {
  const months = Math.floor(days / 30);
  return months >= 12 ? plural(Math.floor(months / 12), 'ano', 'anos') : plural(months, 'mês', 'meses');
}

/**
 * Saúde de um repositório, de 0 a 100, com os motivos que mais pesaram.
 * vulnerabilities: [{ severity, critical }], updates: [{ kind }] (major, minor, patch).
 */
export function repoHealth({ name, url, pushedAt, vulnerabilities = [], updates = [], errors = 0, unchecked = 0, dependencies = 0, now = new Date() }) {
  const critical = vulnerabilities.filter((item) => item.critical).length;
  const bySeverity = (severity) => vulnerabilities.filter((item) => !item.critical && item.severity === severity).length;
  const high = bySeverity('HIGH');
  const medium = bySeverity('MEDIUM');
  const low = vulnerabilities.length - critical - high - medium;
  const major = updates.filter((item) => item.kind === 'major').length;
  const minor = updates.length - major;

  const pushed = pushedAt ? Date.parse(pushedAt) : Number.NaN;
  const idleDays = Number.isFinite(pushed) ? Math.max(0, Math.floor((now.valueOf() - pushed) / DAY_MS)) : 0;
  const idlePenalty = idleDays > 365 ? 15 : idleDays > 180 ? 8 : 0;

  const penalty = critical * PENALTY.CRITICAL + high * PENALTY.HIGH + medium * PENALTY.MEDIUM + low * PENALTY.LOW
    + Math.min(MAJOR_CAP, major * MAJOR_PENALTY) + Math.min(MINOR_CAP, minor * MINOR_PENALTY)
    + idlePenalty + (errors > 0 ? ERROR_PENALTY : 0) + (unchecked > 0 ? ERROR_PENALTY : 0);
  const score = Math.max(0, Math.min(100, 100 - penalty));

  const reasons = [
    critical && plural(critical, 'vulnerabilidade crítica ou explorada', 'vulnerabilidades críticas ou exploradas'),
    high && plural(high, 'vulnerabilidade alta', 'vulnerabilidades altas'),
    (medium || low) && plural(medium + low, 'vulnerabilidade média ou baixa', 'vulnerabilidades médias ou baixas'),
    unchecked > 0 && plural(unchecked, 'dependência sem consulta de vulnerabilidades', 'dependências sem consulta de vulnerabilidades'),
    major && plural(major, 'atualização major pendente', 'atualizações major pendentes'),
    idlePenalty && `Sem commit há ${monthsAgo(idleDays)}`,
    errors > 0 && 'A auditoria não leu todos os arquivos',
    minor && plural(minor, 'atualização menor pendente', 'atualizações menores pendentes')
  ].filter(Boolean);
  if (!reasons.length) reasons.push(dependencies > 0 ? 'Dependências em dia e sem vulnerabilidades conhecidas' : 'Nenhum arquivo de dependências encontrado');

  return {
    name: String(name ?? '').slice(0, 200),
    ...(url && { url }),
    grade: gradeFor(score, { critical: critical > 0 }),
    score,
    vulnerabilities: vulnerabilities.length,
    critical,
    updates: updates.length,
    major_updates: major,
    ...(Number.isFinite(pushed) && { pushed_at: new Date(pushed).toISOString() }),
    reasons: reasons.slice(0, 4)
  };
}

/** Os repositórios do pior para o melhor, para o relatório. */
export function rankHealth(list) {
  return [...list].sort((a, b) => a.score - b.score || a.name.localeCompare(b.name)).slice(0, MAX_HEALTH_REPOS);
}
