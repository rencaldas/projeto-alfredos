import test from 'node:test';
import assert from 'node:assert/strict';

import { validateRequest } from '../supabase/functions/_shared/contract.mjs';
import { buildReportMessage, healthLine } from '../scripts/sentinela-inbox.mjs';
import { gradeFor, rankHealth, repoHealth } from '../scripts/sentinela-saude.mjs';

const NOW = new Date('2026-12-17T12:00:00Z');
const recent = '2026-12-10T12:00:00Z';

test('nota: faixas de A a F e crítica nunca passa de D', () => {
  assert.deepEqual([100, 90, 89, 75, 74, 60, 59, 40, 39, 0].map((score) => gradeFor(score)), ['A', 'A', 'B', 'B', 'C', 'C', 'D', 'D', 'F', 'F']);
  assert.equal(gradeFor(95, { critical: true }), 'D');
  assert.equal(gradeFor(20, { critical: true }), 'F');
});

test('repositório em dia ganha A e diz por quê', () => {
  const health = repoHealth({ name: 'eu/app', url: 'https://github.com/eu/app', pushedAt: recent, dependencies: 40, now: NOW });
  assert.equal(health.grade, 'A');
  assert.equal(health.score, 100);
  assert.deepEqual(health.reasons, ['Dependências em dia e sem vulnerabilidades conhecidas']);
  assert.equal(health.pushed_at, '2026-12-10T12:00:00.000Z');
});

test('vulnerabilidades, atualizações e tempo parado pesam, com os motivos mais graves primeiro', () => {
  const health = repoHealth({
    name: 'eu/legado',
    pushedAt: '2025-10-01T00:00:00Z',
    vulnerabilities: [{ severity: 'CRITICAL', critical: true }, { severity: 'HIGH' }, { severity: 'MEDIUM' }, { severity: 'LOW' }],
    updates: [{ kind: 'major' }, { kind: 'major' }, { kind: 'minor' }],
    errors: 1,
    dependencies: 10,
    now: NOW
  });
  // 100 - 30 - 15 - 6 - 2 - 8 (majors) - 1 (minor) - 15 (parado há mais de um ano) - 5 (erro)
  assert.equal(health.score, 18);
  assert.equal(health.grade, 'F');
  assert.equal(health.critical, 1);
  assert.equal(health.major_updates, 2);
  assert.deepEqual(health.reasons, [
    '1 vulnerabilidade crítica ou explorada',
    '1 vulnerabilidade alta',
    '2 vulnerabilidades médias ou baixas',
    '2 atualizações major pendentes'
  ]);
});

test('atualizações têm teto: muitas majors não derrubam sozinhas um projeto seguro', () => {
  const health = repoHealth({ name: 'eu/x', pushedAt: recent, updates: Array.from({ length: 30 }, () => ({ kind: 'major' })), dependencies: 30, now: NOW });
  assert.equal(health.score, 80);
  assert.equal(health.grade, 'B');
});

test('parado há meses entra nos motivos', () => {
  const health = repoHealth({ name: 'eu/y', pushedAt: '2026-04-01T00:00:00Z', dependencies: 1, now: NOW });
  assert.equal(health.score, 92);
  assert.deepEqual(health.reasons, ['Sem commit há 8 meses']);
});

test('ranking do pior para o melhor e linha de resumo', () => {
  const ranked = rankHealth([
    repoHealth({ name: 'b', pushedAt: recent, dependencies: 1, now: NOW }),
    repoHealth({ name: 'a', pushedAt: recent, vulnerabilities: [{ severity: 'HIGH' }], now: NOW }),
    repoHealth({ name: 'c', pushedAt: recent, vulnerabilities: [{ severity: 'CRITICAL', critical: true }], now: NOW })
  ]);
  assert.deepEqual(ranked.map((repo) => [repo.name, repo.grade]), [['c', 'D'], ['a', 'B'], ['b', 'A']]);
  assert.equal(healthLine(ranked), 'Saúde dos repositórios: 1 A, 1 B e 1 D.');
  assert.equal(healthLine([]), '');
});

test('relatório leva a saúde de cada repositório e passa no contrato', () => {
  const repos = rankHealth(Array.from({ length: 70 }, (_, index) => repoHealth({
    name: `dono/repositorio-${index}`, url: `https://github.com/dono/repositorio-${index}`, pushedAt: recent,
    vulnerabilities: [{ severity: 'HIGH' }], updates: [{ kind: 'major' }], dependencies: 5, now: NOW
  })));
  const message = buildReportMessage({ repositories: 70, dependencies: 350, repos }, { runKey: '1-1', date: NOW });
  const check = validateRequest({ op: 'publish', message });
  assert.equal(check.ok, true, JSON.stringify(check.errors));
  assert.equal(check.value.message.payload.repos.length, 60);
  assert.match(message.summary, /Saúde dos repositórios: 60 B\./);
  assert.ok(Buffer.byteLength(JSON.stringify({ op: 'publish', message })) < 64 * 1024, 'cabe no limite de 64 KB');

  const old = buildReportMessage({ repositories: 1 }, { runKey: '1-2', date: NOW });
  assert.equal(old.payload.repos, undefined);
  assert.equal(validateRequest({ op: 'publish', message: old }).ok, true);
});

test('dependência sem resposta da OSV aparece no motivo, em vez de contar como em dia', () => {
  const health = repoHealth({ name: 'eu/z', pushedAt: recent, unchecked: 3, dependencies: 10, now: NOW });
  assert.equal(health.score, 95);
  assert.deepEqual(health.reasons, ['3 dependências sem consulta de vulnerabilidades']);
});
