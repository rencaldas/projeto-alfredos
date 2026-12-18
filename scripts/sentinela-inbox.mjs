import { createHash } from 'node:crypto';

import { clip } from './app-inbox.mjs';

const SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNKNOWN'];
const count = (value) => (Number.isInteger(value) && value >= 0 ? Math.min(value, 1_000_000) : 0);
const MAX_GROUP = 25;
const PRIORITY_RANK = { high: 0, normal: 1, low: 2 };

/** "Saúde: 3 A, 1 C e 1 F." para o resumo do relatório. */
export function healthLine(repos) {
  if (!Array.isArray(repos) || !repos.length) return '';
  const counts = new Map();
  for (const repo of repos) counts.set(repo.grade, (counts.get(repo.grade) ?? 0) + 1);
  const parts = ['A', 'B', 'C', 'D', 'F'].filter((grade) => counts.has(grade)).map((grade) => `${counts.get(grade)} ${grade}`);
  return `Saúde dos repositórios: ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} e ${parts.at(-1)}` : parts[0]}.`;
}

export function buildReportMessage(summary, { runKey, date = new Date() }) {
  const day = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }).format(date);
  const parts = [
    `${count(summary.repositories)} repositório(s) e ${count(summary.dependencies)} dependência(s) verificados.`,
    `${count(summary.vulnerabilities)} vulnerabilidade(s), ${count(summary.criticalVulnerabilities)} crítica(s) ou explorada(s).`,
    `${count(summary.updates)} atualização(ões) relevante(s).`,
    healthLine(summary.repos)
  ].filter(Boolean);

  return {
    schema_version: 1,
    bot: 'sentinela',
    kind: 'security_report',
    source_key: `report:${runKey}`,
    title: `Relatório de segurança de ${day}`,
    summary: parts.join(' '),
    priority: 'low',
    occurred_at: date.toISOString(),
    payload: {
      repositories: count(summary.repositories),
      dependencies: count(summary.dependencies),
      ecosystems: (summary.ecosystems ?? []).map((item) => clip(String(item), 40)).filter(Boolean).slice(0, 20),
      critical_projects: count(summary.criticalProjects),
      vulnerable_projects: count(summary.vulnerableProjects),
      outdated_projects: count(summary.outdatedProjects),
      vulnerabilities: count(summary.vulnerabilities),
      critical_vulnerabilities: count(summary.criticalVulnerabilities),
      updates: count(summary.updates),
      new_alerts: count(summary.newAlerts),
      errors: (summary.errors ?? []).map((item) => clip(String(item), 300)).filter(Boolean).slice(0, 10),
      repos: Array.isArray(summary.repos) && summary.repos.length ? summary.repos : undefined
    }
  };
}

export function buildAlertMessage(alert) {
  const vulnerability = alert.type === 'vulnerability';
  const severity = SEVERITIES.includes(alert.severity) ? alert.severity : vulnerability ? 'UNKNOWN' : undefined;
  const dependency = clip(alert.dependency, 200) || 'dependência';
  const repository = clip(alert.repository, 200) || 'repositório';
  const advisoryIds = (alert.advisoryIds ?? []).map((id) => clip(String(id), 80)).filter(Boolean).slice(0, 10);

  // As versões vêm de arquivos dos repositórios e podem ter qualquer tamanho.
  const installed = clip(alert.installed, 100) || 'desconhecida';
  const fixed = clip(alert.fixed, 100);
  const latest = clip(alert.latest, 100) || 'desconhecida';

  const title = vulnerability
    ? `[${severity}] ${dependency} em ${repository}`
    : `Atualização ${alert.updateKind || ''} de ${dependency} em ${repository}`.replace(/\s+/g, ' ');
  const recommendation = vulnerability
    ? `Atualizar ${dependency}${fixed ? ` para ${fixed} ou superior` : ' para a versão segura indicada pelo mantenedor'}.`
    : 'Planejar a atualização e validar os testes do projeto.';
  const summary = vulnerability
    ? `Versão instalada ${installed}${fixed ? `; corrigida em ${fixed}` : ''}.`
    : `Versão instalada ${installed}; última versão ${latest}.`;

  return {
    schema_version: 1,
    bot: 'sentinela',
    kind: 'security_alert',
    source_key: `alert:${alert.key}`,
    title: clip(title, 300),
    summary: clip(summary, 2000),
    priority: vulnerability ? (alert.critical ? 'high' : 'normal') : 'low',
    payload: {
      alert_type: vulnerability ? 'vulnerability' : 'update',
      repository,
      repository_url: alert.repositoryUrl || undefined,
      severity,
      dependency,
      ecosystem: clip(alert.ecosystem, 60) || 'desconhecido',
      installed_version: installed,
      fixed_version: fixed,
      latest_version: clip(alert.latest, 100),
      update_type: clip(alert.updateKind, 20),
      advisory_ids: advisoryIds.length ? advisoryIds : undefined,
      advisory_url: vulnerability && advisoryIds[0] ? `https://osv.dev/vulnerability/${encodeURIComponent(advisoryIds[0])}` : undefined,
      file: clip(alert.file, 300),
      recommendation: clip(recommendation, 600)
    }
  };
}

/** Uma mensagem por repositório, com os alertas que ela leva, para só eles contarem como enviados. */
export function buildAlertBatches(alerts) {
  const byRepository = new Map();
  for (const alert of alerts) {
    const list = byRepository.get(alert.repository) ?? [];
    list.push(alert);
    byRepository.set(alert.repository, list);
  }
  return [...byRepository.values()]
    .map((group) => ({ message: group.length === 1 ? buildAlertMessage(group[0]) : buildAlertGroupMessage(group), keys: group.map((alert) => alert.key) }))
    .sort((a, b) => PRIORITY_RANK[a.message.priority] - PRIORITY_RANK[b.message.priority]);
}

export const buildAlertMessages = (alerts) => buildAlertBatches(alerts).map(({ message }) => message);

export function buildAlertGroupMessage(alerts) {
  const messages = alerts.slice(0, MAX_GROUP).map(buildAlertMessage);
  const main = messages.toSorted((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority])[0];
  const vulnerabilities = messages.filter((message) => message.payload.alert_type === 'vulnerability').length;
  const updates = messages.length - vulnerabilities;
  const repository = main.payload.repository;
  const parts = [
    vulnerabilities ? `${vulnerabilities} ${vulnerabilities === 1 ? 'vulnerabilidade' : 'vulnerabilidades'}` : '',
    updates ? `${updates} ${updates === 1 ? 'atualização' : 'atualizações'}` : ''
  ].filter(Boolean);
  const worst = main.payload.alert_type === 'vulnerability'
    ? ` A mais grave: ${main.payload.dependency} (${main.payload.severity}).`
    : '';
  const keys = alerts.map((alert) => alert.key).toSorted().join('|');

  return {
    schema_version: 1,
    bot: 'sentinela',
    kind: 'security_alert',
    source_key: `alerts:${createHash('sha256').update(keys).digest('hex').slice(0, 40)}`,
    title: clip(`${messages.length} alertas em ${repository}`, 300),
    summary: clip(`${parts.join(' e ')}.${worst}`, 2000),
    priority: main.priority,
    payload: {
      ...main.payload,
      recommendation: vulnerabilities
        ? 'Atualize primeiro as dependências vulneráveis, da mais grave para a menos grave, e rode os testes do projeto.'
        : 'Planeje as atualizações e valide os testes do projeto.',
      alert_count: messages.length,
      alerts: messages.map(({ payload }) => ({
        alert_type: payload.alert_type,
        severity: payload.severity,
        dependency: payload.dependency,
        ecosystem: payload.ecosystem,
        installed_version: payload.installed_version,
        fixed_version: payload.fixed_version,
        latest_version: payload.latest_version,
        update_type: payload.update_type,
        advisory_url: payload.advisory_url,
        file: payload.file
      }))
    }
  };
}
