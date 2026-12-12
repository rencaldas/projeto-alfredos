import { describe, expect, it } from 'vitest';
import {
  botHealth, cardKicker, cardNote, dashboardData, dayLabel, directLink, gameCta, isSale, jobSource, joinPt, latestRuns, mediaUrl, needsAttention, phrase, shelves, toMsg,
  unreadCount, visibleMessages,
  type InboxRow, type Msg, type ViewFilter
} from './model';

const NOW = new Date('2026-12-11T15:00:00-03:00');

function row(over: Partial<InboxRow> = {}): InboxRow {
  return {
    id: over.id ?? 'm1',
    bot: 'jornalista',
    kind: 'news',
    source_key: 'news:1',
    title: 'Título',
    summary: 'Resumo',
    payload: { source: 'Fonte' },
    priority: 'normal',
    status: 'active',
    occurred_at: null,
    published_at: '2026-12-11T12:00:00-03:00',
    read_at: null,
    saved_at: null,
    archived_at: null,
    ...over
  };
}

const view = (over: Partial<ViewFilter> = {}): ViewFilter => ({ category: 'all', filter: 'all', query: '', sort: 'newest', pinned: new Set(), ...over });
const msgs = (...rows: InboxRow[]): Msg[] => rows.map((r) => toMsg(r, NOW));

describe('toMsg', () => {
  it('mapeia bot e estados', () => {
    const m = toMsg(row({ bot: 'secretario', kind: 'job', read_at: NOW.toISOString(), saved_at: NOW.toISOString() }), NOW);
    expect(m).toMatchObject({ bot: 'job', read: true, saved: true, archived: false, expired: false });
  });

  it('marca jogo encerrado pelo status ou pelo prazo', () => {
    const base = { bot: 'gamer', kind: 'game' as const };
    expect(toMsg(row({ ...base, status: 'expired' }), NOW).expired).toBe(true);
    expect(toMsg(row({ ...base, payload: { ends_at: '2026-12-11T14:00:00-03:00' } }), NOW).expired).toBe(true);
    expect(toMsg(row({ ...base, payload: { ends_at: '2026-12-12T14:00:00-03:00' } }), NOW).expired).toBe(false);
  });

  it('nunca marca como encerrado o que não é jogo', () => {
    expect(toMsg(row({ status: 'expired' }), NOW).expired).toBe(false);
  });
});

describe('visibleMessages', () => {
  const all = msgs(
    row({ id: 'news', published_at: '2026-12-11T10:00:00-03:00' }),
    row({ id: 'job', bot: 'secretario', kind: 'job', payload: { company: 'Horizonte Digital' }, read_at: NOW.toISOString() }),
    row({ id: 'archived-saved', archived_at: NOW.toISOString(), saved_at: NOW.toISOString() }),
    row({ id: 'game-ended', bot: 'gamer', kind: 'game', status: 'expired' })
  );
  const ids = (v: ViewFilter) => visibleMessages(all, v).map((m) => m.id);

  it('esconde arquivadas e jogos encerrados na caixa geral', () => {
    expect(ids(view())).toEqual(['job', 'news']);
  });

  it('mostra só arquivadas em Arquivadas', () => {
    expect(ids(view({ category: 'archived' }))).toEqual(['archived-saved']);
  });

  it('mantém em Salvos o que foi salvo e depois arquivado', () => {
    expect(ids(view({ category: 'saved' }))).toEqual(['archived-saved']);
  });

  it('filtra Salvos e Arquivadas por Alfredo', () => {
    expect(ids(view({ category: 'saved', bot: 'news' }))).toEqual(['archived-saved']);
    expect(ids(view({ category: 'saved', bot: 'job' }))).toEqual([]);
    expect(ids(view({ category: 'archived', bot: 'game' }))).toEqual([]);
  });

  it('mostra encerradas no Gamer', () => {
    expect(ids(view({ category: 'game' }))).toEqual(['game-ended']);
  });

  it('filtra não lidas, mas mantém as fixadas', () => {
    expect(ids(view({ filter: 'unread' }))).toEqual(['news']);
    expect(ids(view({ filter: 'unread', pinned: new Set(['job']) }))).toEqual(['job', 'news']);
  });

  it('busca no título e nos campos do payload, sem diferenciar maiúsculas', () => {
    expect(ids(view({ query: 'horizonte' }))).toEqual(['job']);
  });

  it('ordena pelas mais antigas', () => {
    expect(ids(view({ sort: 'oldest' }))).toEqual(['news', 'job']);
  });
});

describe('prateleiras e contagens', () => {
  const all = msgs(
    row({ id: 'a' }),
    row({ id: 'b', read_at: NOW.toISOString() }),
    row({ id: 'c', bot: 'gamer', kind: 'game', status: 'expired' }),
    row({ id: 'd', archived_at: NOW.toISOString() })
  );

  it('separa novas, lidas e encerradas', () => {
    const s = shelves(all.filter((m) => !m.archived), new Set(['b']));
    expect(s.fresh.map((m) => m.id)).toEqual(['a', 'b']);
    expect(s.seen).toEqual([]);
    expect(s.ended.map((m) => m.id)).toEqual(['c']);
  });

  it('conta não lidas sem arquivadas nem encerradas', () => {
    expect(unreadCount(all)).toBe(1);
    expect(unreadCount(all, 'game')).toBe(0);
  });
});

describe('links e imagens', () => {
  it('só jogo disponível leva direto à loja', () => {
    const [open, ended, news] = msgs(
      row({ bot: 'gamer', kind: 'game', payload: { url: 'https://loja/jogo' } }),
      row({ bot: 'gamer', kind: 'game', status: 'expired', payload: { url: 'https://loja/jogo' } }),
      row({ payload: { url: 'https://noticia' } })
    );
    expect(directLink(open)).toBe('https://loja/jogo');
    expect(directLink(ended)).toBeNull();
    expect(directLink(news)).toBeNull();
  });

  it('diz onde a vaga foi anunciada pelo link', () => {
    const [gupy, github, other, none] = msgs(
      row({ bot: 'secretario', kind: 'job', payload: { url: 'https://acme.gupy.io/jobs/1' } }),
      row({ bot: 'secretario', kind: 'job', payload: { url: 'https://github.com/backend-br/vagas/issues/45' } }),
      row({ bot: 'secretario', kind: 'job', payload: { url: 'https://www.vagas.example/123' } }),
      row({ bot: 'secretario', kind: 'job', payload: {} })
    );
    expect(jobSource(gupy)).toBe('Gupy');
    expect(jobSource(github)).toBe('GitHub · backend-br/vagas');
    expect(jobSource(other)).toBe('vagas.example');
    expect(jobSource(none)).toBeUndefined();
  });

  it('escolhe a imagem do cartão por bot', () => {
    const [job, alert, news] = msgs(
      row({ bot: 'secretario', kind: 'job' }),
      row({ bot: 'sentinela', kind: 'security_alert' }),
      row({ payload: { media: [{ url: 'https://img/1.jpg' }] } })
    );
    expect(mediaUrl(job)).toBe('/assets/secretario.png');
    expect(mediaUrl(alert)).toBeNull();
    expect(mediaUrl(news)).toBe('https://img/1.jpg');
  });
});

describe('painel', () => {
  it('põe o jogo disponível em foco e não repete nos cartões laterais', () => {
    const all = msgs(
      row({ id: 'n', payload: { source: 'Fonte', media: [{ url: 'x' }] } }),
      row({ id: 'g', bot: 'gamer', kind: 'game', payload: { store: 'Loja' } }),
      row({ id: 'old', bot: 'gamer', kind: 'game', status: 'expired' })
    );
    const d = dashboardData(all, NOW);
    expect(d.focus?.id).toBe('g');
    expect(d.side.map((m) => m.id)).toEqual(['n']);
    expect(d.week.game).toMatchObject({ value: 1, title: 'jogo disponível' });
  });

  it('pega a execução mais recente de cada bot', () => {
    const runs = latestRuns([
      { bot: 'gamer', status: 'failure', started_at: '2026-12-10T10:00:00Z', finished_at: null, published_count: 0 },
      { bot: 'gamer', status: 'success', started_at: '2026-12-11T10:00:00Z', finished_at: null, published_count: 2 }
    ]);
    expect(runs.get('game')?.status).toBe('success');
  });
});

describe('texto', () => {
  it('rotula hoje, ontem e dia da semana', () => {
    expect(dayLabel(new Date('2026-12-11T08:00:00-03:00'), NOW)).toBe('Hoje');
    expect(dayLabel(new Date('2026-12-10T08:00:00-03:00'), NOW)).toBe('Ontem');
    expect(dayLabel(new Date('2026-12-08T08:00:00-03:00'), NOW)).toBe('Terça-feira');
  });

  it('junta itens com "e"', () => {
    expect(joinPt(['a', 'b', 'c'])).toBe('a, b e c');
    expect(joinPt(['a'])).toBe('a');
    expect(joinPt([])).toBe('');
  });
});

describe('promoções de jogos', () => {
  const sale = toMsg(row({
    bot: 'gamer', kind: 'game', title: 'Hollow Knight',
    payload: { offer: 'discount', store: 'Steam', url: 'https://example.com/', price: 'R$ 23,49', regular_price: 'R$ 46,99', discount: 50, rating: 97 }
  }), NOW);
  const free = toMsg(row({ bot: 'gamer', kind: 'game', title: 'Jogo', payload: { store: 'Epic Games Store', url: 'https://example.com/', platforms: 'PC' } }), NOW);

  it('diferencia promoção de jogo grátis no cartão e no botão', () => {
    expect(isSale(sale)).toBe(true);
    expect(isSale(free)).toBe(false);
    expect(cardKicker(sale)).toBe('Promoção');
    expect(cardNote(sale)).toBe('De R$ 46,99 · 97% positivas');
    expect(gameCta(sale)).toBe('Ver oferta na Steam');
    expect(gameCta(free)).toBe('Resgatar na Epic Games Store');
    expect(phrase(sale)).toBe('Hollow Knight por R$ 23,49 na Steam');
    expect(phrase(free)).toBe('Jogo grátis na Epic Games Store');
  });
});

describe('menor preço já visto', () => {
  it('troca o rótulo da promoção', () => {
    const low = toMsg(row({
      bot: 'gamer', kind: 'game', title: 'Undertale',
      payload: { offer: 'discount', store: 'Steam', url: 'https://example.com/', price: 'R$ 7,39', discount: 80, historical_low: true }
    }), NOW);
    expect(cardKicker(low)).toBe('Menor preço já visto');
  });
});

describe('alertas agrupados do Sentinela', () => {
  const group = row({
    id: 'g1', bot: 'sentinela', kind: 'security_alert', title: '3 alertas em rencaldas/app', priority: 'high',
    payload: { alert_type: 'vulnerability', severity: 'HIGH', repository: 'rencaldas/app', dependency: 'a', alert_count: 3, alerts: [] }
  });
  const single = row({
    id: 's1', bot: 'sentinela', kind: 'security_alert', title: 'Atualização de b',
    payload: { alert_type: 'update', update_type: 'major', repository: 'rencaldas/outro', dependency: 'b' }
  });

  it('mostra quantos alertas o grupo tem', () => {
    const [g, s] = msgs(group, single);
    expect(cardKicker(g)).toBe('3 alertas · severidade alta');
    expect(cardNote(g)).toBe('rencaldas/app · 3 alertas');
    expect(phrase(g)).toBe('3 alertas de segurança no rencaldas/app');
    expect(cardKicker(s)).toBe('Atualização major');
  });

  it('conta todos os alertas do grupo na semana', () => {
    expect(dashboardData(msgs(group, single), NOW).week.security).toMatchObject({ value: 4, title: 'alertas novos' });
  });
});

describe('saúde dos bots', () => {
  const run = (hoursAgo: number, status: 'running' | 'success' | 'failure' = 'success') => ({
    bot: 'x', status, started_at: new Date(NOW.valueOf() - hoursAgo * 3_600_000).toISOString(), finished_at: null, published_count: 0
  });

  it('mostra "Parado" quando passa do horário esperado', () => {
    expect(botHealth('news', run(1), NOW)).toBe('success');
    expect(botHealth('news', run(3), NOW)).toBe('success');
    expect(botHealth('news', run(5), NOW)).toBe('stale');
    expect(botHealth('game', run(20), NOW)).toBe('success');
    expect(botHealth('game', run(31), NOW)).toBe('stale');
    // O Secretário não roda no fim de semana: de sexta a segunda ainda está em dia.
    expect(botHealth('job', run(72), NOW)).toBe('success');
    expect(botHealth('job', run(90), NOW)).toBe('stale');
  });

  it('separa falha, execução travada e bot que nunca rodou', () => {
    expect(botHealth('game', run(1, 'failure'), NOW)).toBe('failure');
    expect(botHealth('game', run(0.5, 'running'), NOW)).toBe('running');
    expect(botHealth('game', run(3, 'running'), NOW)).toBe('stuck');
    expect(botHealth('game', undefined, NOW)).toBe('never');
    expect(['failure', 'stale', 'stuck', 'never'].every((state) => needsAttention(state as never))).toBe(true);
    expect(needsAttention('success')).toBe(false);
    expect(needsAttention('running')).toBe(false);
  });
});
