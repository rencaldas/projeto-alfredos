import { describe, expect, it } from 'vitest';
import { NO_ACCESS, accessBots, jobDraft, newsDraft, peopleError, readJob, readList, readNews, readSteamId } from './peopleRules';

describe('accessBots', () => {
  it('lista só os Alfredos liberados e marca os próprios', () => {
    expect(accessBots(NO_ACCESS)).toEqual([]);
    expect(accessBots({ ...NO_ACCESS, tutor: true })).toEqual([]);
    expect(accessBots({ ...NO_ACCESS, gamer: 'own', sentinela: true })).toEqual([{ bot: 'game', own: true }, { bot: 'security', own: false }]);
    expect(accessBots({ ...NO_ACCESS, gamer: 'shared', jornalista: 'shared', secretario: 'own' }).map(({ bot, own }) => [bot, own]))
      .toEqual([['game', false], ['news', false], ['job', true]]);
  });
});

describe('configuração do Jornalista e do Secretário próprios', () => {
  const job = { perfil: 'Editor de vídeo há dois anos, com CapCut.', termos: 'editor de vídeo, Social media\nsocial media;', cidade: 'Niterói', uf: 'RJ', ignorar: '' };

  it('lê listas com vírgula, ponto e vírgula ou linha, sem repetir', () => {
    expect(readList(' a b,  c\nC ; d,,')).toEqual(['a b', 'C', 'd']);
    expect(readJob(job)).toEqual({ value: { perfil: job.perfil, termos: ['editor de vídeo', 'social media'], cidade: 'Niterói', uf: 'RJ', ignorar: [] } });
  });
  it('volta para o formulário como foi salvo', () => {
    const saved = readJob(job);
    if ('error' in saved) throw new Error(saved.error);
    expect(readJob(jobDraft(saved.value))).toEqual(saved);
    const news = { interesses: 'Vídeos para redes sociais', assuntos: ['edição de vídeo', 'TikTok'] };
    expect(readNews(newsDraft(news))).toEqual({ value: news });
  });
  it('explica o que falta', () => {
    expect(readNews(newsDraft(null))).toHaveProperty('error');
    expect(readNews({ interesses: 'Vídeos para redes sociais', assuntos: '' })).toEqual({ error: 'Escreva pelo menos um item em "Assuntos para buscar".' });
    expect(readJob({ ...job, perfil: 'curto' })).toHaveProperty('error');
    expect(readJob({ ...job, uf: '' })).toEqual({ error: expect.stringContaining('cidade e o estado') });
    expect(readJob({ ...job, cidade: '', uf: '' })).toHaveProperty('value');
    expect(readJob({ ...job, termos: Array.from({ length: 16 }, (_, i) => `vaga ${i}`).join() })).toEqual({ error: expect.stringContaining('até 15') });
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
