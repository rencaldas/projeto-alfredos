import { test } from 'node:test';
import assert from 'node:assert/strict';

import { hashAlertId } from '../scripts/sentinela-security.mjs';
import { parseCsprojPackages, parsePomDependencies } from '../scripts/sentinela-xml.mjs';

test('Sentinela guarda apenas HMAC dos alertas', () => {
  const id = 'vuln|owner/private|npm|package|1.0|GHSA-example';
  const hash = hashAlertId(id, 'secret');
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.ok(!hash.includes('private'));
  assert.notEqual(hash, hashAlertId(id, 'other-secret'));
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
