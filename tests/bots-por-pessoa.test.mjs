import test from 'node:test';
import assert from 'node:assert/strict';

import { readJobSettings, readNewsSettings } from '../supabase/functions/_shared/bot-settings.mjs';
import { accountsWith, jobConfigFor, newsConfigFor } from '../scripts/configuracoes.mjs';
import { newsPrompt } from '../scripts/jornalista-prompt.mjs';
import { loadNoticiasConfig, parseTopicFeed } from '../scripts/noticias.mjs';
import { normalizeTramposJob, searchTramposJobs, withDescription } from '../scripts/trampos.mjs';
import { checkJobOpen } from '../scripts/vaga-aberta.mjs';
import { filterJobs, loadVagasConfig } from '../scripts/vagas.mjs';

const NEWS = { interesses: 'Produção de vídeos para redes sociais.', assuntos: ['YouTube', 'edição de vídeo'] };
const JOB = { perfil: 'Editor de vídeo há dois anos, usa CapCut e Premiere.', termos: ['editor de vídeo', 'social media'], cidade: 'Rio de Janeiro', uf: 'RJ', ignorar: ['gerente'] };
const RAW = { id: 10, name: 'Social Media ', type_name: 'Freela', state: 'RJ', city: 'Rio de Janeiro ', hybrid: true, published_at: '2026-12-16T09:00:00-03:00', company: { name: 'Agência' } };
const reply = (body, status = 200) => async () => new Response(JSON.stringify(body), { status });

test('configuração: limpa, tira repetidos e recusa o que não dá para rodar', () => {
  assert.deepEqual(readNewsSettings({ ...NEWS, assuntos: [' YouTube ', 'youtube', 'edição  de vídeo'] }).assuntos, ['youtube', 'edição de vídeo']);
  assert.deepEqual(readJobSettings({ perfil: JOB.perfil, termos: ['redator'] }), { perfil: JOB.perfil, termos: ['redator'], cidade: '', uf: '', ignorar: [] });
  for (const bad of [null, [], {}, { ...NEWS, assuntos: [] }, { ...NEWS, interesses: 'curto' }, { ...NEWS, assuntos: [1] }, { ...NEWS, assuntos: Array.from({ length: 11 }, (_, i) => `assunto ${i}`) }]) {
    assert.equal(readNewsSettings(bad), null);
  }
  for (const bad of [null, {}, { ...JOB, termos: [] }, { ...JOB, perfil: '' }, { ...JOB, uf: 'XX' }, { ...JOB, uf: 'toString' }, { ...JOB, uf: '' }, { ...JOB, cidade: '' }]) {
    assert.equal(readJobSettings(bad), null);
  }
});

test('outra pessoa: nada das buscas, dos sites e do perfil do dono entra na configuração dela', async () => {
  const jobs = await loadVagasConfig('config/vagas.json');
  const { config, perfil } = jobConfigFor(jobs, JOB);
  assert.equal(perfil, JOB.perfil);
  assert.deepEqual(config.termosDeBusca, JOB.termos);
  assert.deepEqual(config.repositoriosGithub, []);
  assert.deepEqual(config.palavrasExcluidasNoTitulo, ['gerente']);
  assert.deepEqual(config.local, { cidade: 'Rio de Janeiro', estado: 'Rio de Janeiro', siglaEstado: 'RJ' });
  assert.ok(config.maxTextosPorDia < jobs.maxTextosPorDia);
  assert.equal(jobConfigFor(jobs, { ...JOB, cidade: '', uf: '' }).config.local, null);

  const news = newsConfigFor(await loadNoticiasConfig('config/noticias.json'), NEWS);
  assert.deepEqual(news.fontes.map((fonte) => fonte.assunto), NEWS.assuntos);
  assert.ok(!/youtube|vídeo/i.test(news.fontes.map((fonte) => fonte.nome).join()), 'o nome da fonte aparece no log público');
  const prompt = newsPrompt({ ...news, opinions: '', recentes: [], listing: '### n1' });
  assert.match(prompt, /Produção de vídeos/);
  assert.doesNotMatch(prompt, /\bdevs?\b|desenvolvedor|Laravel/);
});

test('contas: configuração que não serve é pulada, sem aparecer no log', async () => {
  const warnings = [];
  const store = { accounts: async () => [{ account: 'a', settings: JOB }, { account: 'b', settings: { perfil: 'segredo' } }, { account: 'c', settings: null }] };
  const accounts = await accountsWith(store, (settings) => jobConfigFor({}, settings), { log: { warn: (text) => warnings.push(text) } });
  assert.deepEqual(accounts.map((item) => [item.account, item.perfil]), [['a', JOB.perfil]]);
  assert.equal(warnings.length, 2);
  assert.ok(!warnings.join().includes('segredo'));
});

test('vagas: sem cidade, só as remotas passam', () => {
  const job = (id, workplace) => ({ id, title: 'Editor', workplace, city: '', state: '' });
  assert.deepEqual(filterJobs([job('a:1', 'remoto'), job('a:2', 'presencial'), job('a:3', 'hibrido')], { local: null }).map((item) => item.id), ['a:1']);
});

test('notícias por assunto: tira o redirecionador do Bing e usa o site como fonte', () => {
  const item = (link) => `<item><title>Novidade</title><link>${link}</link><pubDate>Wed, 16 Dec 2026 10:00:00 GMT</pubDate></item>`;
  const bing = (target) => `http://www.bing.com/news/apiclick.aspx?ref=x&amp;url=${encodeURIComponent(target)}&amp;c=1`;
  const items = parseTopicFeed(`<rss>${item(bing('https://www.exemplo.com.br/noticia?id=1'))}${item(bing('javascript:alert(1)'))}${item('http://www.bing.com/news/apiclick.aspx')}</rss>`);
  assert.deepEqual(items.map(({ link, source }) => [link, source]), [['https://www.exemplo.com.br/noticia?id=1', 'exemplo.com.br']]);
});

test('trampos.co: normaliza a vaga, para na última página e completa a descrição', async () => {
  const pages = [];
  const jobs = await searchTramposJobs({
    term: 'edição de vídeo',
    fetchImpl: async (url) => { pages.push(url); return new Response(JSON.stringify({ opportunities: [RAW, { id: 11 }], pagination: { total_pages: 1 } })); }
  });
  assert.equal(pages.length, 1);
  assert.deepEqual(jobs.map(({ id, title, company, workplace, city, typeLabel, url }) => ({ id, title, company, workplace, city, typeLabel, url })), [{
    id: 'trampos:10', title: 'Social Media', company: 'Agência', workplace: 'hibrido', city: 'Rio de Janeiro', typeLabel: 'Freela', url: 'https://trampos.co/oportunidades/10'
  }]);
  assert.equal(normalizeTramposJob({ ...RAW, home_office: true }).workplace, 'remoto');

  const full = await withDescription(jobs[0], { fetchImpl: reply({ opportunity: { ...RAW, description: '<p>Criar vídeos</p>', prerequisite: 'CapCut' } }) });
  assert.equal(full.description, 'Criar vídeos\nRequisitos: CapCut');
  assert.equal((await withDescription(jobs[0], { fetchImpl: reply({}, 404) })).id, 'trampos:10');
});

test('trampos.co: vaga que saiu do ar conta como encerrada', async () => {
  const check = (fetchImpl) => checkJobOpen({ id: 'trampos:10' }, { fetchImpl });
  assert.equal(await check(reply({ status: 'not_found' })), 'closed');
  assert.equal(await check(reply({ opportunity: RAW })), 'open');
  assert.equal(await check(reply({}, 404)), 'unknown');
});
