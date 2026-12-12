import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed, safeImageUrl } from '../scripts/feeds.mjs';
import { extractMetaImage, findArticleImage } from '../scripts/noticias.mjs';
import { buildNewsMessage } from '../scripts/jornalista-inbox.mjs';
import { validateMessage } from '../supabase/functions/_shared/contract.mjs';

const rss = (body) => `<rss><channel><item><title>T</title><link>https://ex.com/a</link><pubDate>Thu, 10 Dec 2026 10:00:00 GMT</pubDate>${body}</item></channel></rss>`;

test('feed: pega a imagem de media:content, enclosure e da primeira <img>', () => {
  assert.equal(parseFeed(rss('<media:content url="https://cdn.ex.com/a.jpg" medium="image"/>'))[0].image, 'https://cdn.ex.com/a.jpg');
  assert.equal(parseFeed(rss('<media:thumbnail url="https://cdn.ex.com/t.png"/>'))[0].image, 'https://cdn.ex.com/t.png');
  assert.equal(parseFeed(rss('<enclosure url="https://cdn.ex.com/e.webp" type="image/webp" length="1"/>'))[0].image, 'https://cdn.ex.com/e.webp');
  assert.equal(parseFeed(rss('<description><![CDATA[<p><img src="/img/b.png"> texto</p>]]></description>'))[0].image, 'https://ex.com/img/b.png');
});

test('feed: ignora áudio, http e itens sem imagem', () => {
  assert.equal(parseFeed(rss('<enclosure url="https://cdn.ex.com/ep.mp3" type="audio/mpeg"/>'))[0].image, undefined);
  assert.equal(parseFeed(rss('<media:content url="http://cdn.ex.com/a.jpg" medium="image"/>'))[0].image, undefined);
  assert.equal(parseFeed(rss('<description>sem imagem</description>'))[0].image, undefined);
});

test('safeImageUrl recusa esquemas perigosos e credenciais', () => {
  assert.equal(safeImageUrl('javascript:alert(1)'), undefined);
  assert.equal(safeImageUrl('data:image/png;base64,AAAA'), undefined);
  assert.equal(safeImageUrl('https://user:pass@ex.com/a.jpg'), undefined);
  assert.equal(safeImageUrl('//cdn.ex.com/a.jpg', 'https://ex.com/post'), 'https://cdn.ex.com/a.jpg');
});

test('página: lê og:image em qualquer ordem de atributos e resolve caminho relativo', () => {
  const html = '<head><meta content="/og/capa.jpg" property="og:image"><meta name="twitter:image" content="https://ex.com/tw.jpg"></head>';
  assert.equal(extractMetaImage(html, 'https://ex.com/news/1'), 'https://ex.com/og/capa.jpg');
  assert.equal(extractMetaImage('<meta name="twitter:image" content="https://ex.com/tw.jpg">', 'https://ex.com'), 'https://ex.com/tw.jpg');
  assert.equal(extractMetaImage('<meta property="og:title" content="x">', 'https://ex.com'), undefined);
});

test('findArticleImage nunca lança erro e ignora o que não é HTML', async () => {
  const html = new Response('<html><head><meta property="og:image" content="https://cdn.ex.com/capa.jpg"></head><body>', { headers: { 'content-type': 'text/html' } });
  assert.equal(await findArticleImage('https://ex.com/a', { fetchImpl: async () => html }), 'https://cdn.ex.com/capa.jpg');
  const pdf = new Response('%PDF', { headers: { 'content-type': 'application/pdf' } });
  assert.equal(await findArticleImage('https://ex.com/a.pdf', { fetchImpl: async () => pdf }), undefined);
  assert.equal(await findArticleImage('https://ex.com/a', { fetchImpl: async () => { throw new Error('rede'); } }), undefined);
  assert.equal(await findArticleImage('http://ex.com/a', { fetchImpl: async () => html }), undefined);
});

test('a notícia publicada no app leva a imagem e passa no contrato', () => {
  const item = { id: 'https://ex.com/a', link: 'https://ex.com/a', title: 'T', titulo: 'Título', resumo: 'Resumo', source: 'Ex', categoria: 'IA', nota: 8, publishedAt: new Date('2026-12-10T10:00:00Z'), image: 'https://cdn.ex.com/a.jpg' };
  const message = buildNewsMessage(item);
  assert.deepEqual(message.payload.media, [{ url: 'https://cdn.ex.com/a.jpg', type: 'image', alt: 'Título' }]);
  assert.equal(validateMessage(message).ok, true);
  assert.equal(buildNewsMessage({ ...item, image: undefined }).payload.media, undefined);
});
