import { test } from 'node:test';
import assert from 'node:assert/strict';

import { validateMessage } from '../supabase/functions/_shared/contract.mjs';
import { sourceKeyFor } from '../scripts/app-inbox.mjs';
import { buildNewsMessage } from '../scripts/jornalista-inbox.mjs';
import { buildJobMessage } from '../scripts/secretario-inbox.mjs';
import { buildAlertBatches, buildAlertMessage, buildAlertMessages, buildReportMessage } from '../scripts/sentinela-inbox.mjs';
import { previewText, pushData } from '../supabase/functions/_shared/push.mjs';

const assertValid = (message) => {
  const result = validateMessage(message);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  return result.value;
};

test('chaves: ids simples ficam legíveis, URLs viram hash estável', () => {
  assert.equal(sourceKeyFor('game', '3806'), 'game:3806');
  const key = sourceKeyFor('news', 'https://nodejs.org/en/blog/release/v26.0.0');
  assert.match(key, /^news:h-[0-9a-f]{32}$/);
  assert.equal(sourceKeyFor('news', 'https://nodejs.org/en/blog/release/v26.0.0'), key);
});

test('Jornalista: notícia curada pelo Gemini', () => {
  const value = assertValid(buildNewsMessage({
    id: 'https://news.ycombinator.com/item?id=1',
    title: 'Original title',
    titulo: 'Node.js 26 lançado',
    resumo: 'O Node.js 26 chegou com novidades.',
    porQueImporta: 'Atualize os projetos.',
    categoria: 'Linguagens e frameworks',
    nota: 9,
    source: 'Hacker News',
    link: 'https://nodejs.org/en/blog/release/v26.0.0',
    discussionUrl: 'https://news.ycombinator.com/item?id=1',
    comments: 120,
    points: 450,
    publishedAt: new Date('2026-12-10T12:00:00Z')
  }));
  assert.equal(value.priority, 'low');
  assert.equal(value.title, 'Node.js 26 lançado');
  assert.equal(value.payload.original_title, 'Original title');
  assert.equal(value.payload.discussion_url, 'https://news.ycombinator.com/item?id=1');
  assert.equal(value.payload.score, 9);
});

test('Jornalista: notícia sem curadoria (sem Gemini) continua válida', () => {
  const value = assertValid(buildNewsMessage({
    id: 'guid-123',
    title: 'Release notes',
    summary: 'Trecho do feed.',
    source: 'GitHub Blog',
    link: 'https://github.blog/x',
    publishedAt: new Date('2026-12-10T12:00:00Z')
  }));
  assert.equal(value.payload.category, 'Outros');
  assert.equal(value.payload.score, 0);
  assert.equal(value.payload.original_title, undefined);
});

const job = {
  id: 'gupy:123',
  title: 'Desenvolvedor Front-end Júnior',
  company: 'Horizonte Digital',
  city: 'Rio de Janeiro',
  state: 'Rio de Janeiro',
  workplace: 'hibrido',
  typeLabel: 'Efetivo',
  publishedAt: '2026-12-09T10:00:00.000Z',
  url: 'https://horizonte.gupy.io/jobs/123'
};

test('Secretário: vaga com textos de candidatura', () => {
  const value = assertValid(buildJobMessage({
    job,
    nota: 8,
    motivo: 'Boa combinação de React.',
    texts: {
      resumoProfissional: 'Resumo.',
      areasDeInteresse: 'Front-end, React',
      sobreVoce: 'Sobre mim.',
      pontosDeAtencao: ['Confirmar inglês.', 'Estudar testes.', 'Ver horário.', 'Quarto item ignorado.']
    }
  }, 'a'.repeat(32)));
  assert.equal(value.source_key, `job:${'a'.repeat(32)}`);
  assert.equal(value.payload.location, 'Híbrido · Rio de Janeiro');
  assert.equal(value.payload.work_mode, 'Híbrido');
  assert.equal(value.payload.texts.interest_areas, 'Front-end, React');
  assert.equal(value.payload.attention_points.length, 3);
});

test('Secretário: vaga extra (sem textos) e vaga sem link', () => {
  const value = assertValid(buildJobMessage({ job: { ...job, url: '', workplace: 'desconhecido' }, nota: 7, motivo: '' }, 'b'.repeat(32)));
  assert.equal(value.payload.texts, undefined);
  assert.equal(value.payload.url, undefined);
  assert.equal(value.payload.reason, 'Sem avaliação.');
  assert.equal(value.payload.work_mode, undefined);
});

test('Sentinela: relatório da execução', () => {
  const value = assertValid(buildReportMessage({
    repositories: 12,
    dependencies: 340,
    ecosystems: ['npm', 'PyPI'],
    criticalProjects: 1,
    vulnerableProjects: 2,
    outdatedProjects: 3,
    vulnerabilities: 4,
    criticalVulnerabilities: 1,
    updates: 9,
    newAlerts: 2,
    errors: ['repo/x: falhou'.repeat(40)]
  }, { runKey: '123-1', date: new Date('2026-12-11T12:00:00Z') }));
  assert.equal(value.source_key, 'report:123-1');
  assert.equal(value.title, 'Relatório de segurança de 11/12');
  assert.equal(value.payload.errors[0].length, 300);
});

test('Sentinela: alerta de vulnerabilidade crítica e de atualização', () => {
  const vuln = assertValid(buildAlertMessage({
    key: 'c'.repeat(64),
    type: 'vulnerability',
    critical: true,
    repository: 'rencaldas/portfolio-app',
    repositoryUrl: 'https://github.com/rencaldas/portfolio-app',
    severity: 'CRITICAL',
    dependency: 'lodash',
    ecosystem: 'npm',
    installed: '4.17.15',
    fixed: '4.17.21',
    advisoryIds: ['GHSA-p6mc-m468-83gw', 'CVE-2020-8203'],
    file: 'package-lock.json'
  }));
  assert.equal(vuln.priority, 'high');
  assert.equal(vuln.source_key, `alert:${'c'.repeat(64)}`);
  assert.equal(vuln.payload.advisory_url, 'https://osv.dev/vulnerability/GHSA-p6mc-m468-83gw');

  const update = assertValid(buildAlertMessage({
    key: 'd'.repeat(64),
    type: 'update',
    repository: 'rencaldas/portfolio-app',
    dependency: 'react',
    ecosystem: 'npm',
    installed: '',
    latest: '20.0.0',
    updateKind: 'major',
    file: 'package.json'
  }));
  assert.equal(update.priority, 'low');
  assert.equal(update.payload.severity, undefined);
  assert.equal(update.payload.installed_version, 'desconhecida');
  assert.equal(update.title, 'Atualização major de react em rencaldas/portfolio-app');
});

test('Sentinela: versões gigantes são cortadas e não derrubam a mensagem', () => {
  const huge = '9'.repeat(5000);
  for (const type of ['vulnerability', 'update']) {
    assertValid(buildAlertMessage({
      key: 'e'.repeat(64), type, severity: 'HIGH', repository: 'rencaldas/app', dependency: huge, ecosystem: huge,
      installed: huge, fixed: huge, latest: huge, updateKind: 'major', file: huge
    }));
  }
});

test('Sentinela: cada mensagem diz quais alertas leva', () => {
  const alert = (key, repository) => ({ key, type: 'update', repository, dependency: key, ecosystem: 'npm', installed: '1.0.0', latest: '3.0.0', updateKind: 'major', file: 'package.json' });
  const batches = buildAlertBatches([alert('a', 'r/um'), alert('b', 'r/um'), alert('c', 'r/dois')]);
  assert.deepEqual(batches.map(({ keys }) => keys), [['a', 'b'], ['c']]);
});

test('Sentinela: alertas do mesmo repositório chegam numa mensagem só', () => {
  const alert = (key, repository, extra = {}) => ({
    key: key.repeat(64), type: 'update', repository, dependency: `pacote-${key}`, ecosystem: 'npm',
    installed: '1.0.0', latest: '3.0.0', updateKind: 'major', file: 'package.json', ...extra
  });
  const messages = buildAlertMessages([
    alert('a', 'rencaldas/app', { type: 'vulnerability', critical: true, severity: 'CRITICAL', fixed: '1.0.1', advisoryIds: ['GHSA-xxxx'] }),
    alert('b', 'rencaldas/app'),
    alert('c', 'rencaldas/app', { type: 'vulnerability', severity: 'MEDIUM' }),
    alert('d', 'rencaldas/outro')
  ]);

  assert.equal(messages.length, 2);
  const group = assertValid(messages[0]);
  assert.equal(group.title, '3 alertas em rencaldas/app');
  assert.equal(group.summary, '2 vulnerabilidades e 1 atualização. A mais grave: pacote-a (CRITICAL).');
  assert.equal(group.priority, 'high');
  assert.equal(group.payload.dependency, 'pacote-a');
  assert.equal(group.payload.alert_count, 3);
  assert.deepEqual(group.payload.alerts.map((item) => item.dependency), ['pacote-a', 'pacote-b', 'pacote-c']);
  assert.match(group.source_key, /^alerts:[0-9a-f]{40}$/);
  assert.doesNotMatch(group.source_key, /rencaldas/);

  const single = assertValid(messages[1]);
  assert.equal(single.source_key, `alert:${'d'.repeat(64)}`);
  assert.equal(single.payload.alert_count, undefined);

  assert.equal(pushData({ ...group, priority: 'normal' }, 'id').title, '3 alertas novos do Sentinela');
  assert.equal(previewText(group).body, group.summary);
});
