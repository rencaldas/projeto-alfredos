import test from 'node:test';
import assert from 'node:assert/strict';
import { contributionStats, parseContributions, parseSteamProfile, summarizeGithub } from '../scripts/perfil.mjs';
import { validateRequest } from '../supabase/functions/_shared/contract.mjs';
import { handleIngest } from '../supabase/functions/_shared/ingest-core.mjs';
import { signBody } from '../supabase/functions/_shared/signature.mjs';

const SECRET = 'segredo-de-teste-com-mais-de-32-caracteres';
const OWNER = '00000000-0000-4000-8000-00000000000a';

const CONTRIBUTIONS_HTML = `
  <h2 class="f4 text-normal mb-2">
    1,310 contributions
    in the last year
  </h2>
  <table><tbody><tr>
    <td tabindex="0" data-ix="0" aria-selected="false" data-date="2026-12-10" id="contribution-day-component-0-0" data-level="0" role="gridcell" class="ContributionCalendar-day"></td>
    <td tabindex="0" data-ix="1" data-date="2026-12-12" id="contribution-day-component-0-2" data-level="4" class="ContributionCalendar-day"></td>
    <td tabindex="0" data-ix="2" data-date="2026-12-11" id="contribution-day-component-0-1" data-level="2" class="ContributionCalendar-day"></td>
    <td class="ContributionCalendar-label">Mon</td>
  </tr></tbody></table>
  <tool-tip for="contribution-day-component-0-0" popover="manual">No contributions on December 10th.</tool-tip>
  <tool-tip for="contribution-day-component-0-1" popover="manual">3 contributions on December 11th.</tool-tip>
  <tool-tip for="contribution-day-component-0-2" popover="manual">1,024 contributions on December 12th.</tool-tip>
`;

test('perfil: lê o gráfico de contribuições do GitHub, em ordem de data', () => {
  const data = parseContributions(CONTRIBUTIONS_HTML);
  assert.equal(data.total, 1310);
  assert.deepEqual(data.days, [['2026-12-10', 0, 0], ['2026-12-11', 2, 3], ['2026-12-12', 4, 1024]]);
  assert.equal(data.streak, 2);
  assert.equal(data.longest, 2);
  assert.deepEqual(data.best, { date: '2026-12-12', count: 1024 });
  assert.equal(data.active_days, 2);
});

test('perfil: a sequência atual ignora o dia de hoje ainda vazio e mede a maior', () => {
  const days = [['d1', 1, 1], ['d2', 1, 2], ['d3', 1, 1], ['d4', 0, 0], ['d5', 1, 5], ['d6', 0, 0]];
  assert.deepEqual(contributionStats(days), { streak: 1, longest: 3, best: { date: 'd5', count: 5 }, active_days: 4 });
  assert.deepEqual(contributionStats([]), { streak: 0, longest: 0, best: null, active_days: 0 });
});

test('perfil: resume o GitHub sem forks nem arquivados e prefere os repositórios fixados', () => {
  const user = { login: 'dev', name: 'Dev', avatar_url: 'https://avatars.example/u/1', html_url: 'https://github.com/dev', followers: 3, public_repos: 4, bio: '  Faz   coisas ' };
  const repos = [
    { name: 'a', language: 'TypeScript', stargazers_count: 5, pushed_at: '2026-12-01', html_url: 'https://github.com/dev/a' },
    { name: 'b', language: 'Python', stargazers_count: 9, pushed_at: '2026-12-10', html_url: 'https://github.com/dev/b' },
    { name: 'c', language: 'TypeScript', stargazers_count: 1, pushed_at: '2026-11-01', html_url: 'https://github.com/dev/c' },
    { name: 'fork', fork: true, language: 'Go', stargazers_count: 100 },
    { name: 'velho', archived: true, language: 'PHP', stargazers_count: 50 }
  ];
  const summary = summarizeGithub({ user, repos, now: new Date('2026-12-14T00:00:00Z') });
  assert.equal(summary.bio, 'Faz coisas');
  assert.equal(summary.stars, 15);
  assert.deepEqual(summary.languages.map((l) => [l.name, l.repos]), [['TypeScript', 2], ['Python', 1]]);
  assert.equal(summary.languages[0].color, '#3178c6');
  assert.deepEqual(summary.repos.map((r) => r.name), ['b', 'a', 'c']);
  assert.equal(summary.pinned, false);
  assert.deepEqual(summary.recent.map((r) => r.name), ['b', 'a', 'c']);

  const pinned = [
    { name: 'fixado', url: 'https://github.com/dev/fixado', stargazerCount: 2, forkCount: 1, primaryLanguage: { name: 'Rust', color: '#dea584' }, openGraphImageUrl: 'https://opengraph.githubassets.com/x/dev/fixado', usesCustomOpenGraphImage: false },
    { name: 'capa', url: 'https://github.com/dev/capa', openGraphImageUrl: 'https://repository-images.githubusercontent.com/1/capa', usesCustomOpenGraphImage: true }
  ];
  const withPins = summarizeGithub({ user, repos, pinned });
  assert.equal(withPins.pinned, true);
  assert.deepEqual(withPins.repos, [
    { name: 'fixado', description: '', url: 'https://github.com/dev/fixado', stars: 2, forks: 1, language: 'Rust', color: '#dea584', pushed_at: '', image: '' },
    { name: 'capa', description: '', url: 'https://github.com/dev/capa', stars: 0, forks: 0, language: '', color: '', pushed_at: '', image: 'https://repository-images.githubusercontent.com/1/capa' }
  ]);
});

test('perfil: recusa links que não são https', () => {
  const summary = summarizeGithub({ user: { login: 'dev', avatar_url: 'javascript:alert(1)', html_url: 'http://github.com/dev' } });
  assert.equal(summary.avatar, '');
  assert.equal(summary.url, '');
});

const STEAM_XML = `<?xml version="1.0" encoding="UTF-8"?>
<profile>
  <steamID64>76561198000000001</steamID64>
  <steamID><![CDATA[Jogador]]></steamID>
  <onlineState>online</onlineState>
  <privacyState>public</privacyState>
  <avatarFull><![CDATA[https://avatars.steamstatic.com/abc_full.jpg]]></avatarFull>
  <customURL><![CDATA[jogador]]></customURL>
  <memberSince>March 3, 2012</memberSince>
  <location><![CDATA[Rio de Janeiro, Brazil]]></location>
  <summary><![CDATA[Oi<br>Gosto de <b>jogos</b> &amp; código]]></summary>
  <mostPlayedGames>
    <mostPlayedGame>
      <gameName><![CDATA[Hollow Knight]]></gameName>
      <gameLink><![CDATA[https://steamcommunity.com/app/367520]]></gameLink>
      <gameLogo><![CDATA[https://cdn.example/hk.jpg]]></gameLogo>
      <hoursPlayed>12.5</hoursPlayed>
      <hoursOnRecord>1,204</hoursOnRecord>
    </mostPlayedGame>
  </mostPlayedGames>
</profile>`;

test('perfil: lê o perfil público da Steam com os jogos mais jogados', () => {
  const data = parseSteamProfile(STEAM_XML, { wishlist: 42, now: new Date('2026-12-14T00:00:00Z') });
  assert.equal(data.id, '76561198000000001');
  assert.equal(data.name, 'Jogador');
  assert.equal(data.url, 'https://steamcommunity.com/profiles/76561198000000001');
  assert.equal(data.summary, 'Oi Gosto de jogos & código');
  assert.equal(data.public, true);
  assert.equal(data.wishlist, 42);
  assert.deepEqual(data.games, [{ name: 'Hollow Knight', url: 'https://steamcommunity.com/app/367520', appid: '367520', image: 'https://cdn.example/hk.jpg', hours_2wk: 12.5, hours_total: 1204 }]);
  assert.throws(() => parseSteamProfile('<profile></profile>'), /steamID64/);
});

test('contrato: profile_put aceita só github ou steam, com um objeto', () => {
  assert.deepEqual(validateRequest({ op: 'profile_put', source: 'github', value: { login: 'dev' } }),
    { ok: true, value: { op: 'profile_put', source: 'github', value: { login: 'dev' } } });
  assert.equal(validateRequest({ op: 'profile_put', source: 'twitter', value: {} }).ok, false);
  assert.equal(validateRequest({ op: 'profile_put', source: 'steam', value: [] }).ok, false);
  assert.equal(validateRequest({ op: 'profile_put', source: 'steam', value: {}, extra: 1 }).ok, false);
});

test('ingest: profile_put grava a foto do perfil e aceita mais que 64 KB', async () => {
  const calls = [];
  const db = { putProfile: async (owner, source, value) => { calls.push([owner, source, Object.keys(value).length]); } };
  const value = { contributions: { days: Array.from({ length: 4000 }, (_, i) => [`2026-01-${i}`, 1, i]) } };
  const bodyText = JSON.stringify({ op: 'profile_put', source: 'github', value });
  assert.ok(bodyText.length > 64 * 1024);
  const result = await handleIngest({ method: 'POST', headers: await signBody(SECRET, bodyText), bodyText }, { secret: SECRET, ownerId: OWNER, db });
  assert.deepEqual(result, { status: 200, body: { ok: true } });
  assert.deepEqual(calls, [[OWNER, 'github', 1]]);
});
