import test from 'node:test';
import assert from 'node:assert/strict';

import { validateRequest } from '../supabase/functions/_shared/contract.mjs';
import { handleIngest } from '../supabase/functions/_shared/ingest-core.mjs';
import { signBody } from '../supabase/functions/_shared/signature.mjs';
import { fetchOwnedGames, fetchSteamArt, ownedSets, parseOwnedGames, parseSteamArt, sharedCounts, syncLibrary, withArt } from '../scripts/biblioteca.mjs';
import { memoryStore } from '../scripts/state-store.mjs';
import { loadWishlistState, syncWishlist } from '../scripts/wishlist.mjs';

const STEAM_ID = '76561198000000001';
const SECRET = 'segredo-de-teste-com-mais-de-32-caracteres';
const OWNER = '00000000-0000-4000-8000-00000000000a';
const OTHER = '00000000-0000-4000-8000-00000000000b';
const quiet = { warn: () => {} };

const OWNED = {
  response: {
    game_count: 3,
    games: [
      { appid: 620, name: 'Portal 2', playtime_forever: 1200, rtime_last_played: 1700000000 },
      { appid: 730, name: '  Counter-Strike   2 ', playtime_forever: 9000 },
      { appid: 400, name: 'Portal', playtime_forever: 0, rtime_last_played: 0 },
      { appid: 'x', name: 'inválido' }
    ]
  }
};

test('biblioteca da Steam: mais jogados primeiro, com nome limpo e sem entradas inválidas', () => {
  assert.deepEqual(parseOwnedGames(OWNED), [
    { appid: 730, title: 'Counter-Strike 2', minutes: 9000 },
    { appid: 620, title: 'Portal 2', minutes: 1200, last_played_at: '2023-11-14T22:13:20.000Z' },
    { appid: 400, title: 'Portal', minutes: 0 }
  ]);
  assert.deepEqual(parseOwnedGames({ response: {} }), [], 'perfil com jogos privados');
});

test('biblioteca da Steam: a chave vai na URL só para a Steam e os jogos grátis jogados entram', async () => {
  let asked = '';
  await fetchOwnedGames(STEAM_ID, 'chave-steam', async (url) => { asked = url; return OWNED; });
  const url = new URL(asked);
  assert.equal(url.hostname, 'api.steampowered.com');
  assert.equal(url.searchParams.get('key'), 'chave-steam');
  assert.equal(url.searchParams.get('steamid'), STEAM_ID);
  assert.equal(url.searchParams.get('include_played_free_games'), '1');
});

test('ownedSets: appids e títulos normalizados, igual às opiniões', () => {
  const { appids, titles } = ownedSets([{ appid: 620, title: 'Portal 2' }, { appid: null, title: 'Hades™' }, { title: '' }]);
  assert.deepEqual([...appids], ['620']);
  assert.deepEqual([...titles], ['portal 2', 'hades']);
});

test('syncLibrary: grava a da Steam e devolve com os resgatados; sem chave ou com perfil privado não apaga nada', async () => {
  const store = memoryStore();
  store.library = async () => [{ appid: 730, title: 'Counter-Strike 2' }, { appid: null, title: 'Jogo da Epic' }];

  const full = await syncLibrary({ store, steamid: STEAM_ID, key: 'k', getJson: async () => OWNED, log: quiet });
  assert.equal(full.steam, 3);
  assert.deepEqual(store.games.get('library').map((game) => game.appid), [730, 620, 400]);
  assert.ok(full.titles.has('jogo da epic'));

  const privateStore = memoryStore();
  const warnings = [];
  await syncLibrary({ store: privateStore, steamid: STEAM_ID, key: 'k', getJson: async () => ({ response: {} }), log: { warn: (text) => warnings.push(text) } });
  assert.equal(privateStore.games.has('library'), false);
  assert.match(warnings[0], /Detalhes dos jogos/);

  const noKey = memoryStore();
  let called = false;
  const result = await syncLibrary({ store: noKey, steamid: STEAM_ID, key: '', getJson: async () => { called = true; return OWNED; }, log: quiet });
  assert.equal(called, false);
  assert.equal(result.total, 0);
});

test('syncLibrary: a Steam fora do ar não impede o resto', async () => {
  const store = memoryStore();
  store.library = async () => [{ appid: 1, title: 'Resgatado' }];
  const result = await syncLibrary({ store, steamid: STEAM_ID, key: 'k', getJson: async () => { throw new Error('api.steampowered.com respondeu 503'); }, log: quiet });
  assert.deepEqual([...result.appids], ['1']);
});

test('sharedCounts: conta as outras contas que querem o jogo, não a própria nem repetidos', () => {
  const shared = sharedCounts([['1', '2', '2'], ['2', '3'], ['2'], []]);
  assert.equal(shared('2'), 2);
  assert.equal(shared('1'), 0);
  assert.equal(shared('9'), 0);
});

test('lista de desejos em comum: o aviso diz quantas pessoas querem e a lista vai para o app com os nomes', async () => {
  const published = [];
  const inbox = {
    enabled: true,
    publish: async (message) => {
      const check = validateRequest({ op: 'publish', message });
      assert.equal(check.ok, true, JSON.stringify(check.errors));
      published.push(message);
      return { created: true };
    },
    expire: async () => true
  };
  const getJson = async (url) => {
    if (url.includes('filters=price_overview')) {
      return { 10: { success: true, data: { price_overview: { currency: 'BRL', initial: 5000, final: 2500, discount_percent: 50, initial_formatted: 'R$ 50,00', final_formatted: 'R$ 25,00' } } }, 20: { success: true, data: {} } };
    }
    const appid = /appids=(\d+)/.exec(url)[1];
    return { [appid]: { success: true, data: { name: `Jogo ${appid}`, header_image: `https://cdn.exemplo/${appid}.jpg` } } };
  };
  const saved = [];
  const state = await loadWishlistState(memoryStore(), 'lista-de-desejos');
  await syncWishlist({
    inbox, state, profile: STEAM_ID, getJson, getText: async () => '', postJson: async () => [],
    prefetched: { steamid: STEAM_ID, appids: ['10', '20', '30'] },
    sharedWith: (appid) => (appid === '10' ? 1 : appid === '20' ? 2 : 0),
    saveList: async (games) => { saved.push(games); },
    log: quiet
  });

  assert.equal(published.length, 1);
  assert.equal(published[0].payload.appid, 10);
  assert.equal(published[0].payload.shared, 1);
  assert.match(published[0].summary, /mais 1 pessoa da conta/);
  assert.deepEqual(saved[0], [{ appid: 10, title: 'Jogo 10' }, { appid: 20, title: 'Jogo 20' }, { appid: 30 }],
    'busca o nome dos jogos em comum mesmo sem promoção');
});

test('contrato: games_put e games_get só do Gamer, com a conta e listas grandes', () => {
  const games = Array.from({ length: 3000 }, (_, index) => ({ appid: index + 1, title: `Jogo ${index + 1}`, minutes: index }));
  const put = validateRequest({ op: 'games_put', list: 'library', games, account: OTHER });
  assert.equal(put.ok, true, JSON.stringify(put.errors));
  assert.equal(put.value.bot, 'gamer');
  assert.equal(put.value.account, OTHER);

  assert.equal(validateRequest({ op: 'games_get' }).ok, true);
  assert.equal(validateRequest({ op: 'games_put', list: 'favoritos', games: [] }).ok, false);
  assert.equal(validateRequest({ op: 'games_put', list: 'wishlist', games: [{ appid: 0 }] }).ok, false);
  assert.equal(validateRequest({ op: 'games_put', list: 'wishlist', games: [{ appid: 1, extra: true }] }).ok, false);
  assert.equal(validateRequest({ op: 'games_get', bot: 'gamer' }).ok, false);
});

function gamesDb(accounts = []) {
  const calls = [];
  return {
    calls,
    getAccounts: async (bot) => { calls.push(['accounts', bot]); return accounts; },
    putGames: async (owner, list, games) => { calls.push(['put', owner, list, games.length]); return games.length; },
    getLibrary: async (owner) => { calls.push(['library', owner]); return [{ appid: 620, title: 'Portal 2', source: 'steam' }]; }
  };
}

const signed = async (payload) => {
  const bodyText = JSON.stringify(payload);
  return { method: 'POST', headers: await signBody(SECRET, bodyText), bodyText };
};

test('ingest: grava e lê a biblioteca do dono e de uma conta do Gamer, e recusa conta desconhecida', async () => {
  const db = gamesDb([{ account: OTHER }]);
  const deps = { secret: SECRET, ownerId: OWNER, db };

  const big = Array.from({ length: 2500 }, (_, index) => ({ appid: index + 1, title: `Um jogo com nome comprido ${index + 1}`, minutes: 100 }));
  const put = await handleIngest(await signed({ op: 'games_put', list: 'library', games: big }), deps);
  assert.equal(put.status, 200, 'passa de 64 KB como o estado');
  assert.deepEqual(put.body, { ok: true, count: 2500 });

  const get = await handleIngest(await signed({ op: 'games_get', account: OTHER }), deps);
  assert.equal(get.status, 200);
  assert.deepEqual(get.body.library, [{ appid: 620, title: 'Portal 2', source: 'steam' }]);
  assert.deepEqual(db.calls, [['put', OWNER, 'library', 2500], ['accounts', 'gamer'], ['library', OTHER]]);

  const stranger = await handleIngest(await signed({ op: 'games_get', account: '00000000-0000-4000-8000-0000000000cc' }), deps);
  assert.equal(stranger.status, 403);
});

const ART = {
  response: {
    store_items: [
      { appid: 2215200, assets: { header: 'a07a9a6c0c9c1225f5b260b4f29fe40e6f099f6b/header.jpg', library_capsule: 'f40c725261e949ef758d80bb067d09794635927e/library_capsule.jpg' } },
      { appid: 730, assets: { header: '162664aa5da85f418105350c5d67ca565f6c3713/header.jpg?t=1793054556', library_capsule: 'library_600x900.jpg' } },
      { appid: 313690, assets: { header: 'header.jpg', library_capsule: 'library_600x900.jpg' } },
      { appid: 99, assets: { header: '../../evil/header.jpg', library_capsule: 'https://outro.site/x.jpg' } },
      { appid: 0, assets: { header: 'a07a9a6c0c9c1225f5b260b4f29fe40e6f099f6b/header.jpg' } },
      { id: 5, success: 2 }
    ]
  }
};

test('capas: guarda só o final com código, sem ?t= e sem nada fora do padrão da Steam', () => {
  const art = parseSteamArt(ART);
  assert.deepEqual([...art.keys()], [2215200, 730]);
  assert.deepEqual(art.get(2215200), {
    cover: 'a07a9a6c0c9c1225f5b260b4f29fe40e6f099f6b/header.jpg',
    poster: 'f40c725261e949ef758d80bb067d09794635927e/library_capsule.jpg'
  });
  assert.deepEqual(art.get(730), { cover: '162664aa5da85f418105350c5d67ca565f6c3713/header.jpg' }, 'o endereço antigo o app já monta');
  assert.equal(parseSteamArt(null).size, 0);
});

test('capas: pergunta em lotes de 200, junta aos jogos e segue sem capa quando a Steam falha', async () => {
  const urls = [];
  const games = Array.from({ length: 450 }, (_, index) => ({ appid: index + 1 }));
  games[0] = { appid: 2215200, title: 'LEGO Batman' };
  const getJson = async (url) => {
    urls.push(url);
    if (urls.length === 2) throw new Error('fora do ar');
    return ART;
  };
  const result = await withArt(games, getJson, quiet);
  assert.equal(urls.length, 3);
  assert.ok(urls.every((url) => url.startsWith('https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=')));
  const asked = JSON.parse(decodeURIComponent(urls[0].split('input_json=')[1]));
  assert.equal(asked.ids.length, 200);
  assert.equal(asked.data_request.include_assets, true);
  assert.equal(result[0].title, 'LEGO Batman');
  assert.equal(result[0].poster, 'f40c725261e949ef758d80bb067d09794635927e/library_capsule.jpg');
  assert.deepEqual(result[1], { appid: 2 });
  assert.equal((await fetchSteamArt([], getJson, quiet)).size, 0);
});

test('contrato: games_put aceita a arte da Steam e recusa endereço de fora', () => {
  const ok = validateRequest({ op: 'games_put', list: 'wishlist', games: [{ appid: 1, cover: 'a07a9a6c0c9c1225f5b260b4f29fe40e6f099f6b/header.jpg', poster: 'library_600x900.jpg' }] });
  assert.equal(ok.ok, true, JSON.stringify(ok.errors));
  assert.equal(ok.value.games[0].cover, 'a07a9a6c0c9c1225f5b260b4f29fe40e6f099f6b/header.jpg');
  for (const cover of ['https://evil.example/header.jpg', '../header.jpg', 'a07a/header.jpg', 'header.jpg?t=1', 'x'.repeat(70) + '.jpg']) {
    assert.equal(validateRequest({ op: 'games_put', list: 'wishlist', games: [{ appid: 1, cover }] }).ok, false, cover);
  }
});
