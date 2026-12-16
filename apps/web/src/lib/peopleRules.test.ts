import { describe, expect, it } from 'vitest';
import { NO_ACCESS, accessBots, peopleError, readSteamId } from './peopleRules';

describe('accessBots', () => {
  it('lista só os Alfredos liberados e marca o Gamer próprio', () => {
    expect(accessBots(NO_ACCESS)).toEqual([]);
    expect(accessBots({ ...NO_ACCESS, gamer: 'own', sentinela: true })).toEqual([{ bot: 'game', own: true }, { bot: 'security', own: false }]);
    expect(accessBots({ ...NO_ACCESS, gamer: 'shared', jornalista: true, secretario: true }).map(({ bot, own }) => [bot, own]))
      .toEqual([['game', false], ['news', false], ['job', false]]);
  });
});

describe('readSteamId', () => {
  const id = '76561190000000002';
  it('aceita o número e o link do perfil', () => {
    expect(readSteamId(` ${id} `)).toBe(id);
    expect(readSteamId(`https://steamcommunity.com/profiles/${id}/`)).toBe(id);
    expect(readSteamId('  ')).toBeNull();
  });
  it('recusa apelido, número curto e outro site', () => {
    for (const text of ['amigo', '123', 'https://steamcommunity.com/id/amigo', `https://exemplo.com/profiles/${id}`]) expect(readSteamId(text)).toBeUndefined();
  });
});

describe('peopleError', () => {
  it('explica o código da função e cai num texto geral', () => {
    expect(peopleError({ code: 'email_exists' })).toContain('Já existe');
    expect(peopleError(new TypeError('x'))).toContain('tente de novo');
  });
});
