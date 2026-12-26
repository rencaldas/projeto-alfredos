import { describe, expect, it } from 'vitest';
import { artSources, browseLibrary, playedLabel, commonNote, filterCount, hoursLabel, initials, ownedIndex, summarizeLibrary, titleKey, type LibraryGame } from './games';
import { toMsg, type InboxRow } from './model';

const game = (over: Partial<LibraryGame>): LibraryGame => ({
  key: 'steam:1', appid: 1, title: 'Jogo', store: 'Steam', source: 'steam', minutes: 0, last_played_at: null, added_at: '2026-12-01T00:00:00Z', ...over
});

const message = (title: string, payload: Record<string, unknown> = {}) => toMsg({
  id: title, bot: 'gamer', kind: 'game', source_key: `game:${title}`, title, summary: '', payload: { url: 'https://loja.exemplo', ...payload },
  priority: 'normal', status: 'active', occurred_at: null, published_at: '2026-12-17T10:00:00Z', read_at: null, saved_at: null, archived_at: null
} as InboxRow);

describe('biblioteca', () => {
  it('reconhece jogo que você já tem pelo appid ou pelo nome, como o Gamer', () => {
    const owns = ownedIndex([game({ appid: 620, title: 'Portal 2' }), game({ key: 'title:hades', appid: null, title: 'Hades', source: 'resgate' })]);
    expect(owns(message('Outro nome', { appid: 620 }))).toBe(true);
    expect(owns(message('HADES™'))).toBe(true);
    expect(owns(message('Celeste'))).toBe(false);
    expect(titleKey('  Hollow   Knight® ')).toBe('hollow knight');
  });

  it('resume horas, mais jogados e resgatados', () => {
    const summary = summarizeLibrary([
      game({ key: 'steam:1', appid: 1, minutes: 30 }),
      game({ key: 'steam:2', appid: 2, minutes: 600 }),
      game({ key: 'steam:3', appid: 3, minutes: 0 }),
      game({ key: 'title:a', appid: null, source: 'resgate', added_at: '2026-12-02T00:00:00Z' }),
      game({ key: 'title:b', appid: null, source: 'resgate', added_at: '2026-12-09T00:00:00Z' })
    ]);
    expect(summary.total).toBe(5);
    expect(summary.minutes).toBe(630);
    expect(summary.played.map((item) => item.appid)).toEqual([2, 1]);
    expect(summary.claimed.map((item) => item.key)).toEqual(['title:b', 'title:a']);
  });

  it('horas em português', () => {
    expect(hoursLabel(0)).toBe('Nunca jogado');
    expect(hoursLabel(45)).toBe('45 min');
    expect(hoursLabel(90)).toBe('1,5 h');
    expect(hoursLabel(9000)).toBe('150 h');
  });

  it('diz quem também quer e quem já tem', () => {
    expect(commonNote({ appid: 1, title: '', wanted_by: ['Primo'], owned_by: [] })).toBe('Primo também quer');
    expect(commonNote({ appid: 1, title: '', wanted_by: ['Ana', 'Bia', 'Caio'], owned_by: ['Primo'] })).toBe('Ana, Bia e Caio também querem · Primo já tem');
    expect(commonNote({ appid: 1, title: '', wanted_by: [], owned_by: ['Ana', 'Primo'] })).toBe('Ana e Primo já têm');
  });
});

describe('capas e navegação da biblioteca', () => {
  const ART = 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps';
  const COVER = 'a07a9a6c0c9c1225f5b260b4f29fe40e6f099f6b/header.jpg';
  const POSTER = 'f40c725261e949ef758d80bb067d09794635927e/library_capsule.jpg';

  it('tenta primeiro a capa com código e depois o endereço antigo; a em pé cai na larga', () => {
    expect(artSources({ appid: 2215200, cover: COVER }, 'cover').map((s) => s.url)).toEqual([`${ART}/2215200/${COVER}`, `${ART}/2215200/header.jpg`]);
    expect(artSources({ appid: 2215200, cover: COVER, poster: POSTER }, 'poster')).toEqual([
      { url: `${ART}/2215200/${POSTER}`, wide: false },
      { url: `${ART}/2215200/library_600x900.jpg`, wide: false },
      { url: `${ART}/2215200/${COVER}`, wide: true },
      { url: `${ART}/2215200/header.jpg`, wide: true }
    ]);
    expect(artSources({ appid: 620 }, 'cover').map((s) => s.url)).toEqual([`${ART}/620/header.jpg`]);
  });

  it('ignora capa fora do padrão e jogo sem appid', () => {
    expect(artSources({ appid: 1, cover: 'https://evil.example/x.jpg', poster: '../x.jpg' }, 'cover').map((s) => s.url)).toEqual([`${ART}/1/header.jpg`]);
    expect(artSources({ appid: null }, 'poster')).toEqual([]);
  });

  const library = [
    game({ key: 'steam:1', appid: 1, title: 'Zelda-like', minutes: 30, last_played_at: '2026-12-01T00:00:00Z' }),
    game({ key: 'steam:2', appid: 2, title: 'Árvore', minutes: 600, last_played_at: '2026-11-01T00:00:00Z' }),
    game({ key: 'steam:3', appid: 3, title: 'Batman™', minutes: 0, added_at: '2026-12-05T00:00:00Z' }),
    game({ key: 'title:epic', appid: null, title: 'Grátis da Epic', source: 'resgate', added_at: '2026-12-09T00:00:00Z' })
  ];

  it('filtra, busca e ordena como a tela mostra', () => {
    const keys = (list: LibraryGame[]) => list.map((g) => g.key);
    expect(keys(browseLibrary(library, {}))).toEqual(['steam:2', 'steam:1', 'steam:3', 'title:epic']);
    expect(keys(browseLibrary(library, { sort: 'name' }))).toEqual(['steam:2', 'steam:3', 'title:epic', 'steam:1']);
    expect(keys(browseLibrary(library, { sort: 'recent' }))[0]).toBe('steam:1');
    expect(keys(browseLibrary(library, { sort: 'added' }))[0]).toBe('title:epic');
    expect(keys(browseLibrary(library, { filter: 'unplayed' }))).toEqual(['steam:3']);
    expect(keys(browseLibrary(library, { filter: 'claimed' }))).toEqual(['title:epic']);
    expect(keys(browseLibrary(library, { query: 'batman' }))).toEqual(['steam:3']);
    expect(filterCount(library, 'played')).toBe(2);
  });

  it('destaca o mais jogado com a fatia do tempo', () => {
    const summary = summarizeLibrary(library);
    expect(summary.top?.key).toBe('steam:2');
    expect(summary.topShare).toBe(95);
    expect(summary.unplayed).toBe(1);
    expect(initials('Titibson')).toBe('T');
    const now = new Date('2026-12-19T12:00:00Z');
    expect(playedLabel('2026-12-19T08:00:00Z', now)).toBe('Jogou hoje');
    expect(playedLabel('2026-12-14T08:00:00Z', now)).toBe('Jogou há 5 dias');
    expect(playedLabel('2026-10-01T08:00:00Z', now)).toBe('Jogou há 2 meses');
    expect(playedLabel('2024-01-01T08:00:00Z', now)).toBe('Jogou há 2 anos');
    expect(playedLabel(null, now)).toBe('');
    expect(initials(' ana  maria souza ')).toBe('AM');
  });
});
