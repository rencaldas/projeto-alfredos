import test from 'node:test';
import assert from 'node:assert/strict';

import { validateMessage } from '../supabase/functions/_shared/contract.mjs';
import { applyCuration, listPublished, recentPublished, rememberPublished } from '../scripts/jornalista-curadoria.mjs';
import { buildNewsMessage } from '../scripts/jornalista-inbox.mjs';
import { buildJobMessage } from '../scripts/secretario-inbox.mjs';
import { filterJobs } from '../scripts/vagas.mjs';
import { checkJobOpen, gupyStatusFromHtml, loadTracked, recheckTracked, trackJob } from '../scripts/vaga-aberta.mjs';

const news = (n, source) => ({ id: `exemplo.com/${n}`, title: `Notícia ${n}`, link: `https://exemplo.com/${n}`, source, publishedAt: new Date(2026, 11, 12, n) });

test('curadoria: a mesma notícia de outra fonte vira link extra da principal', () => {
  const items = [news(1, 'GitHub Changelog'), news(2, 'InfoQ'), news(3, 'Hacker News'), news(4, 'Docker')];
  const scores = new Map([
    ['n1', { nota: 9, mesmoFatoQue: '' }],
    ['n2', { nota: 0, mesmoFatoQue: 'n1' }],
    ['n3', { nota: 0, mesmoFatoQue: 'n1' }],
    ['n4', { nota: 5, mesmoFatoQue: '' }]
  ]);
  const { good, discarded } = applyCuration(items, scores, { notaMinima: 7 });
  assert.deepEqual(good.map((item) => item.source), ['GitHub Changelog']);
  assert.deepEqual(good[0].outrasFontes.map((item) => item.source), ['InfoQ', 'Hacker News']);
  assert.deepEqual(discarded.map((item) => item.source).sort(), ['Docker', 'Hacker News', 'InfoQ']);

  const message = buildNewsMessage({ ...good[0], titulo: 'Novidade', resumo: 'Resumo.', categoria: 'Ferramentas' });
  assert.equal(validateMessage(message).ok, true);
  assert.deepEqual(message.payload.attachments.map((a) => a.title), ['InfoQ: Notícia 2', 'Hacker News: Notícia 3']);
});

test('curadoria: notícia de fato já publicado é descartada; referências quebradas ou em ciclo não somem com nada', () => {
  const items = [news(1, 'A'), news(2, 'B'), news(3, 'C'), news(4, 'D')];
  const scores = new Map([
    ['n1', { nota: 9, mesmoFatoQue: 'P2' }],
    ['n2', { nota: 8, mesmoFatoQue: 'n3' }],
    ['n3', { nota: 8, mesmoFatoQue: 'n2' }],
    ['n4', { nota: 8, mesmoFatoQue: 'n99' }]
  ]);
  const { good, discarded } = applyCuration(items, scores, { notaMinima: 7 });
  assert.deepEqual(discarded.map((item) => item.source), ['A']);
  assert.deepEqual(good.map((item) => item.source).sort(), ['B', 'C', 'D']);
});

test('curadoria: lembra as publicadas por 7 dias e lista a mais recente primeiro', () => {
  const now = new Date('2026-12-12T12:00:00Z');
  const list = recentPublished({ itens: [
    { titulo: 'Velha', fonte: 'X', em: '2026-11-01T00:00:00Z' },
    { titulo: 'Recente', fonte: 'Y', em: '2026-12-10T00:00:00Z' }
  ] }, now);
  assert.deepEqual(list.map((item) => item.titulo), ['Recente']);
  rememberPublished(list, { title: 'Nova', payload: { source: 'Z' } }, now);
  assert.match(listPublished(list), /^P1: Nova — Z \(12\/12\)\nP2: Recente — Y/);
});

const ok = (body, { status = 200, url = 'https://acme.gupy.io/jobs/1' } = {}) => {
  const response = new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  Object.defineProperty(response, 'url', { value: url });
  return response;
};
const nextData = (status) => `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { job: { status } } } })}</script></html>`;

test('vaga aberta: GitHub pela issue, Gupy pela página, prazo vencido sem consultar nada', async () => {
  const github = { id: 'github:backend-br/vagas#42', url: 'https://github.com/backend-br/vagas/issues/42' };
  assert.equal(await checkJobOpen(github, { fetchImpl: async () => ok({ state: 'open' }) }), 'open');
  assert.equal(await checkJobOpen(github, { fetchImpl: async () => ok({ state: 'closed' }) }), 'closed');
  assert.equal(await checkJobOpen(github, { fetchImpl: async () => ok({}, { status: 404 }) }), 'closed');
  assert.equal(await checkJobOpen(github, { fetchImpl: async () => ok({}, { status: 503 }) }), 'unknown');
  assert.equal(await checkJobOpen(github, { fetchImpl: async () => { throw new Error('rede'); } }), 'unknown');

  const gupy = { id: 'gupy:1', url: 'https://acme.gupy.io/job/abc' };
  assert.equal(await checkJobOpen(gupy, { fetchImpl: async () => ok(nextData('published')) }), 'open');
  assert.equal(await checkJobOpen(gupy, { fetchImpl: async () => ok(nextData('closed')) }), 'closed');
  assert.equal(await checkJobOpen(gupy, { fetchImpl: async () => ok('<html></html>', { url: 'https://acme.gupy.io/candidates/signin' }) }), 'closed');
  assert.equal(await checkJobOpen(gupy, { fetchImpl: async () => ok('<html>mudou</html>') }), 'unknown');

  const expired = { ...gupy, deadline: '2026-12-01T00:00:00Z' };
  assert.equal(await checkJobOpen(expired, { now: new Date('2026-12-12'), fetchImpl: async () => { throw new Error('não devia buscar'); } }), 'closed');
  assert.equal(gupyStatusFromHtml('<script id="__NEXT_DATA__">{quebrado</script>'), 'unknown');
});

test('vaga aberta: confere as publicadas aos poucos e encerra as que fecharam', async () => {
  const tracked = loadTracked(null);
  const t0 = new Date('2026-12-12T08:00:00Z');
  trackJob(tracked, 'job:a', { id: 'github:r/v#1', url: 'https://github.com/r/v/issues/1' }, t0);
  trackJob(tracked, 'job:b', { id: 'gupy:2', url: 'https://acme.gupy.io/job/2' }, t0);
  trackJob(tracked, 'job:velha', { id: 'gupy:3', url: 'https://acme.gupy.io/job/3' }, new Date('2026-09-01T00:00:00Z'));
  const expired = [];
  const check = async (job) => (job.id === 'gupy:2' ? 'closed' : 'open');

  const early = await recheckTracked(tracked, { expire: async (key) => expired.push(key), check, now: new Date('2026-12-12T10:00:00Z') });
  assert.deepEqual(early, { checked: 0, closed: 0 }, 'espera 6 horas entre conferências');
  assert.equal(tracked.vagas['job:velha'], undefined, 'esquece vagas com mais de 60 dias');

  const later = await recheckTracked(tracked, { expire: async (key) => expired.push(key), check, now: new Date('2026-12-12T15:00:00Z') });
  assert.deepEqual(later, { checked: 2, closed: 1 });
  assert.deepEqual(expired, ['job:b']);
  assert.deepEqual(Object.keys(tracked.vagas), ['job:a']);
});

test('Secretário: prazo de inscrição vencido sai no filtro e o prazo vai para o app', () => {
  const config = { local: { cidade: 'Rio de Janeiro', estado: 'Rio de Janeiro', siglaEstado: 'RJ' }, diasMaximosDesdePublicacao: 30 };
  const base = { source: 'Gupy', title: 'Dev Júnior', company: 'Acme', description: '', city: '', state: '', workplace: 'remoto', type: '', typeLabel: 'Efetivo (CLT)', publishedAt: '2026-12-10T00:00:00Z', url: 'https://acme.gupy.io/job/1' };
  const now = new Date('2026-12-12T12:00:00Z');
  const kept = filterJobs([
    { ...base, id: 'gupy:1', deadline: '2026-12-11T00:00:00Z' },
    { ...base, id: 'gupy:2', deadline: '2026-12-20T00:00:00Z' },
    { ...base, id: 'gupy:3', deadline: null }
  ], config, now);
  assert.deepEqual(kept.map((job) => job.id).sort(), ['gupy:2', 'gupy:3']);

  const message = buildJobMessage({ job: kept.find((job) => job.id === 'gupy:2'), nota: 8, motivo: 'Combina.' }, 'abc123');
  assert.equal(validateMessage(message).ok, true);
  assert.equal(message.payload.application_deadline, '2026-12-20T00:00:00.000Z');
});
