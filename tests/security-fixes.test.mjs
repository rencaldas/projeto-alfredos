import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { loadGameMessages, recordGameMessages, saveGameMessages } from '../scripts/games-messages.mjs';
import { escapeHtml, hashAlertId } from '../scripts/sentinela-security.mjs';
import { parseCsprojPackages, parsePomDependencies } from '../scripts/sentinela-xml.mjs';
import { splitMessage, truncateText } from '../scripts/telegram.mjs';

test('Sentinela guarda apenas HMAC e escapa campos controlados por manifestos', () => {
  const id = 'vuln|owner/private|npm|package|1.0|GHSA-example';
  const hash = hashAlertId(id, 'secret');
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.ok(!hash.includes('private'));
  assert.notEqual(hash, hashAlertId(id, 'other-secret'));
  assert.equal(escapeHtml('<a href="x&y">'), '&lt;a href=&quot;x&amp;y&quot;&gt;');
});

test('parsers XML aceitam dependências normais e terminam com entrada malformada grande', () => {
  assert.deepEqual(parseCsprojPackages('<PackageReference Include="A" Version="1.2" />'), [{ name: 'A', version: '1.2' }]);
  assert.deepEqual(parseCsprojPackages('<PackageReference Include="B"><Version>2.0</Version></PackageReference>'), [{ name: 'B', version: '2.0' }]);
  assert.deepEqual(parsePomDependencies('<dependency><groupId>g</groupId><artifactId>a</artifactId><version>1</version></dependency>'), [{ name: 'g:a', version: '1' }]);
  const malformed = '<PackageReference Include="A"' + ' '.repeat(1_000_000);
  const malformedPom = '<dependency><groupId>g</groupId>' + ' '.repeat(1_000_000);
  assert.deepEqual(parseCsprojPackages(malformed), []);
  assert.deepEqual(parsePomDependencies(malformedPom), []);
});

test('mensagens longas preservam tags e entidades completas', () => {
  const html = `<b>${'x'.repeat(100)}&amp;${'y'.repeat(100)}</b>`;
  const chunks = splitMessage(html, 40);
  assert.ok(chunks.length > 1);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 40);
    assert.match(chunk, /^<b>.*<\/b>$/s);
    assert.ok(!chunk.includes('&am</b>'));
  }
  const caption = truncateText(html, 40);
  assert.ok(caption.length <= 40);
  assert.match(caption, /^<b>.*<\/b>…$/s);

  const nested = `<b><a href="https://example.org?a=1&amp;b=2">${'&amp;'.repeat(40)}</a></b>`;
  const nestedChunks = splitMessage(nested, 100);
  assert.ok(nestedChunks.length > 1);
  for (const chunk of nestedChunks) {
    assert.ok(chunk.length <= 100);
    assert.match(chunk, /^<b><a href="[^"]+">(?:&amp;)+<\/a><\/b>$/);
  }

  const oversizedLink = `<a href="https://example.org/${'x'.repeat(100)}">texto</a>${'y'.repeat(100)}`;
  const fallback = splitMessage(oversizedLink, 40);
  assert.ok(fallback.every((chunk) => chunk.length <= 40 && !chunk.includes('<a')));
});

test('estado do Gamer armazena apenas índice, sem chat ID', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'alfredos-security-'));
  try {
    const path = join(dir, 'messages.json');
    const store = await loadGameMessages(path);
    recordGameMessages(store, 'game', {
      title: 'Game', endDate: '2026-12-14',
      messages: [{ chatIndex: 0, messageId: 123 }]
    });
    await saveGameMessages(store);
    const raw = await readFile(path, 'utf8');
    assert.ok(!raw.includes('chatId'));
    assert.deepEqual((await loadGameMessages(path)).games.game.messages, [{ chatIndex: 0, messageId: 123 }]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
