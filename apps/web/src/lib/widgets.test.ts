import { describe, expect, it } from 'vitest';
import { toMsg, type InboxRow } from './model';
import { buildWidgetSnapshot } from './widgets';

const NOW = new Date('2026-12-11T15:00:00-03:00');
const row = (over: Partial<InboxRow>): InboxRow => ({
  id: 'm1', bot: 'jornalista', kind: 'news', source_key: 'k', title: 'Título', summary: 'Resumo', payload: {},
  priority: 'normal', status: 'active', occurred_at: null, published_at: '2026-12-11T12:00:00-03:00',
  read_at: null, saved_at: null, archived_at: null, ...over
});

const all = [
  row({ id: 'n1', title: 'Node 26 sai', published_at: '2026-12-11T10:00:00-03:00' }),
  row({ id: 'j1', bot: 'secretario', kind: 'job', title: 'Dev React na Acme', payload: { score: 8 }, published_at: '2026-12-11T11:00:00-03:00' }),
  row({ id: 's1', bot: 'sentinela', kind: 'security_alert', title: '[HIGH] lodash em repo-secreto', published_at: '2026-12-11T12:00:00-03:00' }),
  row({ id: 'g1', bot: 'gamer', kind: 'game', title: 'Jogo X', payload: { store: 'Epic', url: 'https://store/x', thumbnail: 'https://img/x.jpg', ends_at: '2026-12-14T16:00:00Z' }, published_at: '2026-12-11T09:00:00-03:00' }),
  row({ id: 'n2', title: 'Lida', read_at: '2026-12-11T13:00:00-03:00' }),
  row({ id: 'g0', bot: 'gamer', kind: 'game', title: 'Encerrado', payload: { ends_at: '2026-12-10T00:00:00Z' } })
].map((r) => toMsg(r, NOW));

describe('resumo dos widgets', () => {
  it('conta só não lidas, ativas e não encerradas', () => {
    const s = buildWidgetSnapshot(all, false);
    expect(s.counts).toEqual({ game: 1, news: 1, security: 1, job: 1 });
    expect(s.total).toBe(4);
    expect(s.line).toBe('4 novidades: 1 gamer, 1 jornalista, 1 secretário, 1 sentinela.');
  });

  it('leva a lista de Alfredos da conta, para o Android esconder os outros', () => {
    expect(buildWidgetSnapshot(all, false).bots).toEqual(['game', 'news', 'job', 'security']);
    expect(buildWidgetSnapshot([], false, ['game']).bots).toEqual(['game']);
  });

  it('esconde detalhes de vagas e alertas por padrão', () => {
    const titles = buildWidgetSnapshot(all, false).items.map((i) => i.title);
    expect(titles).toEqual(['Alerta do Sentinela', 'Nova vaga do Secretário', 'Node 26 sai', 'Jogo X']);
    expect(titles.join(' ')).not.toContain('repo-secreto');
  });

  it('cada linha leva para a mensagem', () => {
    expect(buildWidgetSnapshot(all, false).items.map((i) => i.link)).toEqual(['m/s1', 'm/j1', 'm/n1', 'm/g1']);
  });

  it('sem detalhes, junta vários alertas numa linha que abre a caixa do Sentinela', () => {
    const alerts = [1, 2, 3].map((n) => toMsg(row({ id: `s${n}`, bot: 'sentinela', kind: 'security_alert', title: `[HIGH] pacote ${n}`, published_at: `2026-12-11T1${n}:00:00-03:00` }), NOW));
    const items = buildWidgetSnapshot([...alerts, ...all.filter((m) => m.id === 'n1')], false).items;
    expect(items).toEqual([
      { id: 's3', bot: 'security', title: '3 alertas do Sentinela', at: alerts[2].at.toISOString(), link: 'caixa/sentinela?filtro=nao-lidas' },
      { id: 'n1', bot: 'news', title: 'Node 26 sai', at: all[0].at.toISOString(), link: 'm/n1' }
    ]);
    expect(buildWidgetSnapshot(alerts, true).items).toHaveLength(3);
  });

  it('sem detalhes, conta os alertas de dentro das mensagens agrupadas', () => {
    const grupo = toMsg(row({ id: 'sg', bot: 'sentinela', kind: 'security_alert', title: '3 alertas em repo-secreto', payload: { alert_count: 3 } }), NOW);
    expect(buildWidgetSnapshot([grupo], false).items[0].title).toBe('3 alertas do Sentinela');
    const s1 = all.find((m) => m.id === 's1')!;
    expect(buildWidgetSnapshot([grupo, s1], false).items[0].title).toBe('4 alertas do Sentinela');
    expect(buildWidgetSnapshot([grupo], true).items[0].title).toBe('3 alertas em repo-secreto');
  });

  it('mostra os títulos reais quando liberado nos ajustes', () => {
    const titles = buildWidgetSnapshot(all, true).items.map((i) => i.title);
    expect(titles).toContain('[HIGH] lodash em repo-secreto');
    expect(titles).toContain('Dev React na Acme');
  });

  it('traz o jogo grátis ativo mais recente com loja, capa e prazo', () => {
    expect(buildWidgetSnapshot(all, false).game).toEqual({
      id: 'g1', title: 'Jogo X', store: 'Epic', url: 'https://store/x', image: 'https://img/x.jpg', endsAt: '2026-12-14T16:00:00Z'
    });
  });

  it('leva os ids e as últimas de cada Alfredo, para o Android atualizar com o app fechado', () => {
    const s = buildWidgetSnapshot(all, false);
    expect(s.ids).toEqual({ game: ['g1'], news: ['n1'], security: ['s1'], job: ['j1'] });
    expect(s.recent.news).toEqual([{ id: 'n1', bot: 'news', title: 'Node 26 sai', at: all[0].at.toISOString(), link: 'm/n1' }]);
    expect(s.details).toBe(false);
    expect(JSON.stringify(s)).not.toContain('repo-secreto');
  });

  it('guarda todos os ids, mas só as 12 mais novas de cada Alfredo', () => {
    const many = Array.from({ length: 20 }, (_, n) => toMsg(row({ id: `x${n}`, published_at: new Date(NOW.valueOf() - n * 60_000).toISOString() }), NOW));
    const s = buildWidgetSnapshot(many, false);
    expect(s.ids.news).toHaveLength(20);
    expect(s.recent.news.map((i) => i.id)).toEqual(many.slice(0, 12).map((m) => m.id));
  });

  it('no resumo do sino, entra só o que chegou depois da última visita e não foi limpo', () => {
    const seenAt = Date.parse('2026-12-11T10:00:00-03:00');
    const s = buildWidgetSnapshot(all, false, undefined, { seenAt, cleared: new Set(['j1']) });
    expect(s.bell.ids).toEqual({ game: [], news: [], security: ['s1'], job: [] });
    expect(s.bell.counts).toEqual({ game: 0, news: 0, security: 1, job: 0 });
    expect(s.bell.total).toBe(1);
    expect(s.bell.line).toBe('1 novidade: 1 sentinela.');
    expect(s.bell.recent.security[0].title).toBe('Alerta do Sentinela');
    expect(s.total).toBe(4);
  });

  it('o que foi limpo do sino em outro aparelho sai da tela de bloqueio, mas continua nas não lidas', () => {
    const s = buildWidgetSnapshot(all.map((m) => (m.id === 's1' ? { ...m, bellCleared: true } : m)), false);
    expect(s.bell.counts.security).toBe(0);
    expect(s.counts.security).toBe(1);
  });

  it('com o sino em dia, a tela de bloqueio não tem novidade mesmo com não lidas', () => {
    const s = buildWidgetSnapshot(all, false, undefined, { seenAt: NOW.valueOf(), cleared: new Set() });
    expect(s.bell.total).toBe(0);
    expect(s.total).toBe(4);
  });

  it('sem novidades, frase de tudo em dia e sem jogo encerrado', () => {
    const s = buildWidgetSnapshot(all.filter((m) => m.id === 'g0' || m.id === 'n2'), false);
    expect(s.total).toBe(0);
    expect(s.line).toBe('Tudo em dia por aqui.');
    expect(s.game).toBeNull();
  });
});
