import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createVerify } from 'node:crypto';

import { failureData, previewText, pushData, urgentPush } from '../supabase/functions/_shared/push.mjs';
import { createFcmClient, parseServiceAccount, signedAssertion } from '../supabase/functions/_shared/fcm.mjs';

const ID = '7b1f0d5e-1111-4222-8333-944455556666';

test('push: notícia e jogo levam o texto público', () => {
  const news = pushData({
    bot: 'jornalista', kind: 'news', title: 'Node.js 26 lançado', summary: 'Novidades do runtime.', priority: 'low',
    payload: { media: [{ url: 'https://exemplo.com/capa.png', type: 'image' }] }
  }, ID);
  assert.deepEqual(news, {
    message_id: ID, bot: 'jornalista', kind: 'news', priority: 'low',
    title: 'Node.js 26 lançado', body: 'Novidades do runtime.', image: 'https://exemplo.com/capa.png'
  });
  assert.equal(urgentPush(news), false);

  const game = pushData({
    bot: 'gamer', kind: 'game', title: 'Jogo X', summary: '',
    payload: { store: 'Epic Games Store', thumbnail: 'https://img.exemplo.com/x.jpg', ends_at: '2026-12-18T16:00:00Z', url: 'https://store' }
  }, ID);
  assert.equal(game.body, 'Grátis até 18/12 na Epic Games Store');
  assert.equal(game.image, 'https://img.exemplo.com/x.jpg');
  assert.equal(urgentPush(game), true);
});

test('push: vaga e alerta não levam nenhum detalhe pelo Google', () => {
  const secret = 'Empresa Secreta Ltda repositorio-privado';
  const job = pushData({ bot: 'secretario', kind: 'job', title: `Dev na ${secret}`, summary: secret, payload: { company: secret } }, ID);
  const alert = pushData({ bot: 'sentinela', kind: 'security_alert', title: secret, summary: secret, priority: 'high', payload: { repository: secret } }, ID);
  for (const data of [job, alert]) {
    assert.doesNotMatch(JSON.stringify(data), /Secreta|repositorio-privado/);
    assert.equal(data.image, '');
  }
  assert.equal(job.title, 'Nova vaga do Secretário');
  assert.equal(alert.title, 'Alerta de segurança importante');
});

test('push: relatório diário do Sentinela não avisa', () => {
  assert.equal(pushData({ bot: 'sentinela', kind: 'security_report', title: 'Relatório' }, ID), null);
});

test('push: corta textos longos, ignora imagem sem https e todos os valores são texto', () => {
  const data = pushData({ bot: 'jornalista', kind: 'news', title: 'x'.repeat(500), summary: 'y'.repeat(900), payload: { media: [{ url: 'http://inseguro/img.png' }] } }, ID);
  assert.ok(data.title.length <= 120 && data.body.length <= 240);
  assert.equal(data.image, '');
  assert.ok(Object.values(data).every((value) => typeof value === 'string'));
});

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const account = {
  projectId: 'projeto-teste',
  clientEmail: 'push@projeto-teste.iam.gserviceaccount.com',
  privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' })
};

test('FCM: lê a conta de serviço e recusa JSON incompleto', () => {
  const parsed = parseServiceAccount(JSON.stringify({ project_id: 'p', client_email: 'e@x', private_key: account.privateKey }));
  assert.equal(parsed.projectId, 'p');
  assert.equal(parseServiceAccount('{"project_id":"p"}'), null);
  assert.equal(parseServiceAccount('não é json'), null);
});

test('FCM: assina o JWT com RS256 e os campos que a Google pede', async () => {
  const jwt = await signedAssertion(account, 1_800_000_000);
  const [header, claims, signature] = jwt.split('.');
  const decode = (part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  assert.deepEqual(decode(header), { alg: 'RS256', typ: 'JWT' });
  assert.deepEqual(decode(claims), {
    iss: account.clientEmail, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: 1_800_000_000, exp: 1_800_003_600
  });
  const verify = createVerify('RSA-SHA256');
  verify.update(`${header}.${claims}`);
  assert.equal(verify.verify(publicKey, Buffer.from(signature, 'base64url')), true);
});

test('FCM: troca o JWT por token uma vez, envia só dados e reconhece token inválido', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    if (url.includes('oauth2')) return new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 });
    if (calls.filter((c) => c.url.includes('fcm')).length === 1) return new Response('{}', { status: 200 });
    return new Response(JSON.stringify({ error: { details: [{ errorCode: 'UNREGISTERED' }] } }), { status: 404 });
  };
  const client = createFcmClient(account, { fetchImpl });
  assert.deepEqual(await client.send('aparelho-1', { message_id: ID }, { urgent: true }), { ok: true });
  assert.deepEqual(await client.send('aparelho-2', { message_id: ID }), { ok: false, status: 404, unregistered: true });

  assert.equal(calls.filter((c) => c.url.includes('oauth2')).length, 1);
  const first = calls.find((c) => c.url.includes('fcm'));
  assert.equal(first.url, 'https://fcm.googleapis.com/v1/projects/projeto-teste/messages:send');
  assert.equal(first.init.headers.authorization, 'Bearer tok');
  const body = JSON.parse(first.init.body);
  assert.deepEqual(body.message.data, { message_id: ID });
  assert.equal(body.message.notification, undefined);
  assert.equal(body.message.android.priority, 'HIGH');
});
