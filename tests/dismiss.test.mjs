import { test } from 'node:test';
import assert from 'node:assert/strict';

import { allowedOrigin, DISMISS_BATCH, dismissData, handleDismiss } from '../supabase/functions/_shared/dismiss-core.mjs';

const A = '7b1f0d5e-1111-4222-8333-944455556666';
const B = '7b1f0d5e-1111-4222-8333-944455557777';

function fakeDeps({ owned = [A] } = {}) {
  const calls = [];
  return {
    calls,
    async recentOwned(userId, ids) { calls.push(['owned', userId, ids]); return ids.filter((id) => owned.includes(id)); },
    async send(userId, data) { calls.push(['send', userId, data]); return { devices: 1, sent: 1 }; }
  };
}
const call = (body, deps, userId = 'u1') => handleDismiss({ method: 'POST', bodyText: JSON.stringify(body), userId }, deps);

test('dismiss: avisa o celular só com ids de mensagens do próprio usuário', async () => {
  const deps = fakeDeps();
  const result = await call({ ids: [A, B, A.toUpperCase()] }, deps);
  assert.deepEqual(result, { status: 200, body: { messages: 1, sent: 1 } });
  assert.deepEqual(deps.calls[0], ['owned', 'u1', [A, B]]);
  assert.deepEqual(deps.calls[1], ['send', 'u1', { kind: 'dismiss', ids: A }]);
});

test('dismiss: sem mensagem recente do usuário, não manda nada', async () => {
  const deps = fakeDeps({ owned: [] });
  assert.deepEqual(await call({ ids: [B] }, deps), { status: 200, body: { messages: 0, sent: 0 } });
  assert.equal(deps.calls.filter(([name]) => name === 'send').length, 0);
});

test('dismiss: exige sessão, POST e lista válida de ids', async () => {
  assert.equal((await call({ ids: [A] }, fakeDeps(), null)).status, 401);
  assert.equal((await handleDismiss({ method: 'GET', bodyText: '', userId: 'u1' }, fakeDeps())).status, 405);
  assert.equal((await handleDismiss({ method: 'POST', bodyText: '{', userId: 'u1' }, fakeDeps())).status, 400);
  for (const ids of [[], ['nao-e-uuid'], 'texto', Array(501).fill(A)]) {
    assert.equal((await call({ ids }, fakeDeps())).status, 422, JSON.stringify(ids).slice(0, 40));
  }
});

test('dismiss: muitos ids viram "limpar tudo", para caber no limite do FCM', () => {
  assert.deepEqual(dismissData([A, B]), { kind: 'dismiss', ids: `${A},${B}` });
  assert.deepEqual(dismissData(Array(DISMISS_BATCH + 1).fill(A)), { kind: 'dismiss', all: '1' });
  assert.ok(dismissData(Array(DISMISS_BATCH).fill(A)).ids.length < 4000);
});

test('dismiss: aceita só as origens do app', () => {
  assert.equal(allowedOrigin('https://alfredos-caixa.pages.dev'), 'https://alfredos-caixa.pages.dev');
  assert.equal(allowedOrigin('https://1f9e1eae.alfredos-caixa.pages.dev'), 'https://1f9e1eae.alfredos-caixa.pages.dev');
  assert.equal(allowedOrigin('https://localhost'), 'https://localhost');
  assert.equal(allowedOrigin('https://evil.com'), '');
  assert.equal(allowedOrigin('https://x.alfredos-caixa.pages.dev.evil.com'), '');
  assert.equal(allowedOrigin(null), '');
});
