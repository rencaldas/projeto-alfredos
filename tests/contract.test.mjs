import test from 'node:test';
import assert from 'node:assert/strict';
import { validateMessage, validateRequest } from '../supabase/functions/_shared/contract.mjs';
import { EXAMPLES } from './fixtures/messages.mjs';

test('aceita um exemplo de cada tipo e aplica padrões', () => {
  for (const [kind, example] of Object.entries(EXAMPLES)) {
    const result = validateMessage(example);
    assert.equal(result.ok, true, `${kind}: ${result.errors?.join('; ')}`);
  }
  const news = validateMessage(EXAMPLES.news).value;
  assert.equal(news.priority, 'normal');
  assert.equal(news.occurred_at, null);
  assert.equal(validateMessage(EXAMPLES.security_alert).value.priority, 'high');
});

test('rejeita campos desconhecidos em qualquer nível', () => {
  const result = validateMessage({ ...EXAMPLES.game, html: '<b>x</b>', payload: { ...EXAMPLES.game.payload, extra: 1 } });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes('message.html')));
  assert.ok(result.errors.some((error) => error.includes('message.payload.extra')));
});

test('rejeita tipo que não é do bot e versão de esquema errada', () => {
  assert.equal(validateMessage({ ...EXAMPLES.game, kind: 'news' }).ok, false);
  assert.equal(validateMessage({ ...EXAMPLES.game, schema_version: 2 }).ok, false);
  assert.equal(validateMessage({ ...EXAMPLES.game, bot: 'telegram' }).ok, false);
});

test('só aceita links http(s) sem credenciais', () => {
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'https://user:pass@exemplo.com', 'nao é url']) {
    const result = validateMessage({ ...EXAMPLES.game, payload: { ...EXAMPLES.game.payload, url: bad } });
    assert.equal(result.ok, false, bad);
  }
});

test('limpa caracteres de controle e confere limites e source_key', () => {
  const cleaned = validateMessage({ ...EXAMPLES.game, title: '  Jogo\u0000 grátis\u0007  ' });
  assert.equal(cleaned.value.title, 'Jogo grátis');
  assert.equal(validateMessage({ ...EXAMPLES.game, title: 'x'.repeat(301) }).ok, false);
  assert.equal(validateMessage({ ...EXAMPLES.game, title: '   ' }).ok, false);
  assert.equal(validateMessage({ ...EXAMPLES.game, source_key: 'a b' }).ok, false);
  assert.equal(validateMessage({ ...EXAMPLES.news, payload: { ...EXAMPLES.news.payload, score: 11 } }).ok, false);
});

test('valida as operações expire e run', () => {
  assert.equal(validateRequest({ op: 'expire', bot: 'gamer', source_key: 'game:123' }).ok, true);
  assert.equal(validateRequest({ op: 'expire', bot: 'gamer' }).ok, false);
  const run = { bot: 'jornalista', run_id: 'gh-1', started_at: '2026-12-10T10:00:00Z', status: 'running', details: { evaluated: 4 } };
  assert.equal(validateRequest({ op: 'run', run }).ok, true);
  assert.equal(validateRequest({ op: 'run', run: { ...run, details: { texto: 'privado' } } }).ok, false);
  assert.equal(validateRequest({ op: 'delete' }).ok, false);
  assert.equal(validateRequest({ op: 'publish', message: EXAMPLES.game, extra: true }).ok, false);
});
