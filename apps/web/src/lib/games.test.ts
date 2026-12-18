import { describe, expect, it } from 'vitest';
import { commonNote, hoursLabel, ownedIndex, summarizeLibrary, titleKey, type LibraryGame } from './games';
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
