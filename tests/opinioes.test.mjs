import test from 'node:test';
import assert from 'node:assert/strict';

import { handleIngest } from '../supabase/functions/_shared/ingest-core.mjs';
import { validateRequest } from '../supabase/functions/_shared/contract.mjs';
import { createPublisher } from '../scripts/publisher.mjs';
import { createStateStore } from '../scripts/state-store.mjs';
import { opinionsPrompt, rejectedTitles, titleKey } from '../scripts/opinioes.mjs';
import { syncGamesToApp } from '../scripts/gamer-inbox.mjs';

const SECRET = 'segredo-de-teste-com-mais-de-32-caracteres';
const OWNER = '00000000-0000-4000-8000-00000000000a';

test('contrato: feedback_get só aceita bot conhecido e nenhum campo a mais', () => {
  assert.equal(validateRequest({ op: 'feedback_get', bot: 'jornalista' }).ok, true);
  assert.equal(validateRequest({ op: 'feedback_get', bot: 'telegram' }).ok, false);
  assert.equal(validateRequest({ op: 'feedback_get', bot: 'gamer', owner: OWNER }).ok, false);
});

test('o bot lê as opiniões do dono pela ingest assinada', async () => {
  const asked = [];
  const db = { getFeedback: async (owner, bot) => { asked.push([owner, bot]); return [{ title: 'Laravel 13', vote: 1 }]; } };
  const fetchImpl = async (url, init) => {
    const result = await handleIngest({ method: init.method, headers: init.headers, bodyText: init.body }, { secret: SECRET, ownerId: OWNER, db });
    return new Response(JSON.stringify(result.body), { status: result.status });
  };
  const publisher = createPublisher({ url: 'https://exemplo.supabase.co/functions/v1/ingest', secret: SECRET, fetchImpl, retries: 0 });
  assert.deepEqual(await createStateStore('jornalista', { publisher }).opinions(), [{ title: 'Laravel 13', vote: 1 }]);
  assert.deepEqual(asked, [[OWNER, 'jornalista']]);
});

test('sem conexão ou com a função antiga no ar, o bot segue sem opiniões', async () => {
  const warnings = [];
  const log = { warn: (text) => warnings.push(text) };
  const broken = { getFeedback: async () => { throw new Error('ingest respondeu 422'); } };
  assert.deepEqual(await createStateStore('gamer', { publisher: broken, log }).opinions(), []);
  assert.equal(warnings.length, 1);
  assert.deepEqual(await createStateStore('gamer', { env: {} }).opinions(), []);
});

test('prompt: separa gostou de não gostou, traduz o motivo e limita os exemplos', () => {
  assert.equal(opinionsPrompt([]), '');
  const text = opinionsPrompt([
    { title: 'Vaga\nA', vote: 1, source: 'Acme' },
    { title: 'Vaga B', vote: -1, source: 'Beta', reason: 'level' }
  ], { subject: 'vagas' });
  assert.match(text, /Gostou:\n- Vaga A \(Acme\)\nNão gostou:\n- Vaga B \(Beta\) \[motivo: nível\]/);
  const many = opinionsPrompt(Array.from({ length: 50 }, (_, i) => ({ title: `N${i}`, vote: 1 })));
  assert.equal(many.match(/^- /gm).length, 20);
});

test('jogos: vale a última opinião, e o rejeitado não volta como grátis', async () => {
  const rejected = rejectedTitles([
    { title: 'Jogo B', vote: 1 }, { title: 'Jogo  A™', vote: -1 }, { title: 'jogo b', vote: -1 }
  ]);
  assert.deepEqual([...rejected], [titleKey('Jogo A')]);

  const published = [];
  const inbox = { enabled: true, publish: async (m) => { published.push(m.title); return { created: true }; }, expire: async () => true };
  const giveaway = (id, title) => ({ historyId: id, title, open_giveaway: 'https://exemplo.com/x', platforms: 'PC, Steam', thumbnail: 'https://exemplo.com/i.jpg' });
  const summary = await syncGamesToApp({ inbox, state: { games: {} }, rejected, giveaways: [giveaway('1', 'Jogo A (Steam) Giveaway'), giveaway('2', 'Jogo B')] });
  assert.deepEqual(published, ['Jogo B']);
  assert.equal(summary.skipped, 1);
});
