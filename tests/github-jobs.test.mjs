import test from 'node:test';
import assert from 'node:assert/strict';
import { markdownToText, normalizeGithubJob, searchGithubJobs } from '../scripts/github-jobs.mjs';
import { filterJobs, pickBalanced } from '../scripts/vagas.mjs';

const issue = (over = {}) => ({
  number: 45,
  title: '[Rio de Janeiro - Híbrido] Desenvolvedor(a) Júnior Python na Acme',
  labels: [{ name: 'CLT' }, { name: 'Júnior' }, { name: 'Python' }, { name: 'Híbrido' }],
  body: '### Sobre a empresa\n\nA **Acme** faz software.\n\n<!-- modelo -->\n![logo](https://x/y.png)\n- Python\n- [Docs](https://acme.dev)',
  created_at: '2026-12-10T12:00:00Z',
  html_url: 'https://github.com/backend-br/vagas/issues/45',
  ...over
});

const config = {
  local: { cidade: 'Rio de Janeiro', estado: 'Rio de Janeiro', siglaEstado: 'RJ' },
  palavrasExcluidasNoTitulo: ['senior', 'pleno'],
  tiposExcluidos: ['vacancy_type_talent_pool'],
  diasMaximosDesdePublicacao: 15
};
const NOW = new Date('2026-12-12T12:00:00Z');

test('converte a issue no formato de vaga do Secretário', () => {
  const job = normalizeGithubJob(issue(), 'backend-br/vagas');
  assert.equal(job.id, 'github:backend-br/vagas#45');
  assert.equal(job.source, 'GitHub');
  assert.equal(job.title, 'Desenvolvedor(a) Júnior Python');
  assert.equal(job.company, 'Acme');
  assert.equal(job.city, 'Rio de Janeiro');
  assert.equal(job.state, '');
  assert.equal(job.workplace, 'hibrido');
  assert.equal(job.typeLabel, 'Efetivo (CLT)');
  assert.equal(job.url, 'https://github.com/backend-br/vagas/issues/45');
  assert.equal(job.description, 'Sobre a empresa\nA Acme faz software.\n- Python\n- Docs (https://acme.dev)');
});

test('lê local, modelo, contrato e empresa dos formatos mais comuns de título', () => {
  const cases = [
    ['[Valinhos/SP] Dev .NET na Hause Tech', [{ name: 'Presencial' }], { city: 'Valinhos', state: 'SP', workplace: 'presencial', company: 'Hause Tech' }],
    ['[Remoto] Dev java junior - DB1', [], { city: '', workplace: 'remoto', company: 'DB1', title: 'Dev java junior' }],
    ['[Híbrido / São Paulo, Brasil] Engenheiro de Software na Coodesh', [], { city: 'São Paulo', state: '', workplace: 'hibrido', company: 'Coodesh' }],
    ['[Belo Horizonte ou Rio de Janeiro, Brasil] Estágio em Dados', [], { city: 'Rio de Janeiro', workplace: 'desconhecido', typeLabel: 'Estágio', company: 'Empresa não informada' }],
    ['[Remote] Senior Full-stack Engineer - React.js, Nest.js, Kafka', [], { company: 'Empresa não informada' }]
  ];
  for (const [title, labels, expected] of cases) {
    const job = normalizeGithubJob(issue({ title, labels }), 'r/vagas');
    for (const [key, value] of Object.entries(expected)) assert.equal(job[key], value, `${title} -> ${key}`);
  }
});

test('ignora pull requests e issues sem título', () => {
  assert.equal(normalizeGithubJob(issue({ pull_request: {} }), 'r/v'), null);
  assert.equal(normalizeGithubJob(issue({ title: '' }), 'r/v'), null);
});

test('etiquetas de nível contam como palavras excluídas do título', () => {
  const pleno = normalizeGithubJob(issue({ number: 1, title: '[Remoto] Desenvolvedor Backend na X', labels: [{ name: 'Pleno' }, { name: 'Remoto' }] }), 'r/v');
  const junior = normalizeGithubJob(issue({ number: 2 }), 'r/v');
  const sp = normalizeGithubJob(issue({ number: 3, title: '[São Paulo - Híbrido] Dev Jr na Y' }), 'r/v');
  assert.deepEqual(filterJobs([pleno, junior, sp], config, NOW).map((job) => job.id), ['github:r/v#2']);
});

test('vagas do GitHub têm janela própria e a mesma vaga em dois repositórios entra uma vez', () => {
  const old = normalizeGithubJob(issue({ number: 7, created_at: '2026-11-07T12:00:00Z' }), 'a/vagas');
  const twin = normalizeGithubJob(issue({ number: 8 }), 'b/vagas');
  const recent = normalizeGithubJob(issue({ number: 9 }), 'a/vagas');
  assert.deepEqual(filterJobs([old, recent, twin], config, NOW).map((job) => job.id), ['github:a/vagas#9']);
  const ids = filterJobs([old, recent, twin], { ...config, diasMaximosGithub: 45 }, NOW).map((job) => job.id);
  assert.deepEqual(ids, ['github:a/vagas#9']);
  const other = normalizeGithubJob(issue({ number: 10, title: '[Remoto] Outra vaga Jr na Z', labels: [{ name: 'Remoto' }], created_at: '2026-11-07T12:00:00Z' }), 'a/vagas');
  assert.deepEqual(filterJobs([other], { ...config, diasMaximosGithub: 45 }, NOW).map((job) => job.id), ['github:a/vagas#10']);
  assert.deepEqual(filterJobs([other], config, NOW), []);
});

test('pickBalanced alterna as fontes sem perder a ordem de cada uma', () => {
  const jobs = ['gupy:1', 'gupy:2', 'gupy:3', 'gupy:4', 'github:a#1', 'github:a#2'].map((id) => ({ id }));
  assert.deepEqual(pickBalanced(jobs, 5).map((job) => job.id), ['gupy:1', 'github:a#1', 'gupy:2', 'github:a#2', 'gupy:3']);
  assert.equal(pickBalanced(jobs, 50).length, 6);
});

test('searchGithubJobs pede as issues recentes, manda o token e descarta PRs', async () => {
  let called;
  const fetchImpl = async (url, init) => {
    called = { url: String(url), headers: init.headers };
    return { ok: true, json: async () => [issue(), issue({ number: 46, pull_request: {} })] };
  };
  const jobs = await searchGithubJobs({ repo: 'backend-br/vagas', maxAgeDays: 15, token: 'tkn', fetchImpl, now: NOW });
  assert.equal(jobs.length, 1);
  assert.match(called.url, /^https:\/\/api\.github\.com\/repos\/backend-br\/vagas\/issues\?state=open&sort=created/);
  assert.match(called.url, /since=2026-11-27T12%3A00%3A00\.000Z/);
  assert.equal(called.headers.authorization, 'Bearer tkn');
  assert.match(called.headers['user-agent'], /Projeto Alfredo/);
});

test('searchGithubJobs falha com mensagem clara quando o repositório não existe', async () => {
  const fetchImpl = async () => ({ ok: false, status: 404, json: async () => ({}) });
  await assert.rejects(searchGithubJobs({ repo: 'x/y', maxAgeDays: 15, fetchImpl }), /GitHub respondeu 404 para x\/y/);
});

test('markdownToText tira comentários, imagens e marcações', () => {
  assert.equal(markdownToText('# Título\n\n**forte** `code`\n<!-- x -->\n![a](b)'), 'Título\nforte code');
});

test('searchGithubJobs explica quando o limite de consultas acabou', async () => {
  const fetchImpl = async () => ({ ok: false, status: 403, headers: new Headers({ 'x-ratelimit-remaining': '0' }), json: async () => ({}) });
  await assert.rejects(searchGithubJobs({ repo: 'x/y', maxAgeDays: 15, fetchImpl }), /Limite de consultas do GitHub atingido em x\/y \(sem GITHUB_TOKEN/);
});
