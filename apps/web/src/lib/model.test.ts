import { describe, expect, it } from 'vitest';
import {
  canVote, botHealth, cardKicker, cardNote, dashboardData, dashboardFlags, dashboardShelves, DASH_SECTIONS, dayLabel, directLink, gameCta, gamePromotionShelves, isSale, jobSource, joinPt, latestRuns, mediaUrl, needsAttention, phrase, shelves, toMsg,
  alertText, bellFeed, bellSync, newSince, projectOf, unreadCount, visibleMessages, applicationsData, deadlineLabel, needsFollowUp, isWishlist, storeOffers, repoHealth,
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

  it('abre pelo link uma mensagem que a limpeza já tirou da caixa', () => {
    expect(ids(view({ pinned: new Set(['archived-saved']) }))).toContain('archived-saved');
  });

  it('mantém em Salvos o que foi salvo e depois arquivado', () => {
    expect(ids(view({ category: 'saved' }))).toEqual(['archived-saved']);
  });

  it('filtra Salvos por Alfredo', () => {
    expect(ids(view({ category: 'saved', bot: 'news' }))).toEqual(['archived-saved']);
    expect(ids(view({ category: 'saved', bot: 'job' }))).toEqual([]);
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

describe('sino de notificações', () => {
  const at = (hour: number) => `2026-12-11T${String(hour).padStart(2, '0')}:00:00-03:00`;
  const feed = bellFeed(msgs(
    row({ id: 'noticia', published_at: at(8) }),
    row({ id: 'promocao', bot: 'gamer', kind: 'game', published_at: at(11), payload: { offer: 'discount', price: 'R$ 9,99' } }),
    row({ id: 'vaga-lida', bot: 'secretario', kind: 'job', published_at: at(10), read_at: NOW.toISOString() }),
    row({ id: 'relatorio', bot: 'sentinela', kind: 'security_report', published_at: at(9) }),
    row({ id: 'limpa', published_at: at(12), archived_at: NOW.toISOString() }),
    row({ id: 'encerrado', bot: 'gamer', kind: 'game', status: 'expired', published_at: at(12) })
  ));

  it('junta os cards de todos os Alfredos, do mais novo para o mais antigo, sem encerrados', () => {
    expect(feed.map((m) => m.id)).toEqual(['promocao', 'vaga-lida', 'relatorio', 'noticia']);
  });

  it('não traz de volta o que foi limpo, e a caixa continua com a mensagem', () => {
    const all = msgs(row({ id: 'nova', published_at: at(11) }), row({ id: 'limpa', published_at: at(10), read_at: NOW.toISOString() }));
    expect(bellFeed(all, new Set(['limpa'])).map((m) => m.id)).toEqual(['nova']);
    expect(visibleMessages(all, view()).map((m) => m.id)).toEqual(['nova', 'limpa']);
  });

  it('esconde o que foi limpo em outro aparelho, mesmo sem nada guardado neste', () => {
    const all = msgs(row({ id: 'nova', published_at: at(11) }), row({ id: 'limpa', published_at: at(10), bell_cleared_at: NOW.toISOString() }));
    expect(bellFeed(all).map((m) => m.id)).toEqual(['nova']);
    expect(visibleMessages(all, view()).map((m) => m.id)).toEqual(['nova', 'limpa']);
    expect(unreadCount(all)).toBe(2);
  });

  it('envia ao banco só as limpas daqui que ele ainda não tem', () => {
    const all = msgs(row({ id: 'nova' }), row({ id: 'enviar' }), row({ id: 'gravada', bell_cleared_at: NOW.toISOString() }));
    expect(bellSync(all, new Set(['enviar', 'gravada', 'de-outra-conta']))).toEqual({ confirmed: ['gravada'], unsent: ['enviar'] });
  });

  it('conta as não lidas que chegaram depois da última visita', () => {
    expect(newSince(feed, 0)).toHaveLength(3);
    expect(newSince(feed, Date.parse(at(9))).map((m) => m.id)).toEqual(['promocao']);
    expect(newSince(feed, Date.parse(at(11)))).toEqual([]);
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

  it('mantém um jogo no destaque mesmo com notícia não lida e prefere o jogo não lido', () => {
    const all = msgs(
      row({ id: 'n', payload: { source: 'Fonte', media: [{ url: 'x' }] } }),
      row({ id: 'lido', bot: 'gamer', kind: 'game', read_at: '2026-12-11T13:00:00-03:00', payload: { store: 'Loja' } }),
      row({ id: 'novo', bot: 'gamer', kind: 'game', published_at: '2026-12-10T12:00:00-03:00', payload: { store: 'Loja' } })
    );
    const d = dashboardData(all, NOW);
    expect(d.focus?.id).toBe('novo');
    expect(d.side.map((m) => m.id)).toEqual(['n', 'lido']);
  });

  it('entre jogos não lidos, destaca o que acaba antes', () => {
    const all = msgs(
      row({ id: 'semana', bot: 'gamer', kind: 'game', payload: { ends_at: '2026-12-18T12:00:00-03:00' } }),
      row({ id: 'amanha', bot: 'gamer', kind: 'game', published_at: '2026-12-10T12:00:00-03:00', payload: { ends_at: '2026-12-12T12:00:00-03:00' } })
    );
    expect(dashboardData(all, NOW).focus?.id).toBe('amanha');
  });

  it('usa a lista de desejos no destaque só quando não há outro jogo, sem repetir a vitrine', () => {
    const all = msgs(row({ id: 'w', bot: 'gamer', kind: 'game', payload: { offer: 'wishlist' } }), row({ id: 'n' }));
    const d = dashboardData(all, NOW);
    expect(d.focus?.id).toBe('w');
    expect(d.wishlist).toEqual([]);
    expect(dashboardData(msgs(row({ id: 'n' })), NOW).focus).toBeUndefined();
  });

  it('põe os cartões não lidos primeiro', () => {
    const all = msgs(
      row({ id: 'n', read_at: '2026-12-11T13:00:00-03:00' }),
      row({ id: 'j', bot: 'secretario', kind: 'job', payload: { company: 'X', score: 8 } })
    );
    expect(dashboardData(all, NOW).side.map((m) => m.id)).toEqual(['j', 'n']);
  });

  it('na conta só com o Gamer, completa a lateral com jogos grátis e promoções alternados', () => {
    const game = (id: string, payload: Record<string, unknown>, extra = {}) => row({ id, bot: 'gamer', kind: 'game', payload, ...extra });
    const all = msgs(
      game('p1', { offer: 'discount', discount: 70 }), game('p2', { offer: 'discount', discount: 90 }), game('p3', { offer: 'discount', discount: 80 }),
      game('g1', {}), game('g2', {}), game('w', { offer: 'wishlist', discount: 40 }), game('fim', {}, { status: 'expired' })
    );
    const d = dashboardData(all, NOW, true);
    expect(d.focus?.id).toBe('p1');
    expect(d.side.map((m) => m.id)).toEqual(['g1', 'p2', 'g2']);
    expect(d.offers.map((o) => [o.key, o.value])).toEqual([['wishlist', 1], ['free', 2], ['sales', 3]]);
    expect(d.offers[2].note).toBe('Maior desconto: 90%');
    expect(dashboardData(all, NOW).side).toHaveLength(1);
  });

  it('pega a execução mais recente de cada bot', () => {
    const runs = latestRuns([
      { bot: 'gamer', status: 'failure', started_at: '2026-12-10T10:00:00Z', finished_at: null, published_count: 0 },
      { bot: 'gamer', status: 'success', started_at: '2026-12-11T10:00:00Z', finished_at: null, published_count: 2 }
    ]);
    expect(runs.get('game')?.status).toBe('success');
  });
});

describe('vitrines por assunto do início', () => {
  const READ = '2026-12-11T13:00:00-03:00';
  const game = (id: string, payload: Record<string, unknown>, extra = {}) => row({ id, bot: 'gamer', kind: 'game', payload, ...extra });
  const shelvesOf = (...rows: InboxRow[]) => {
    const all = msgs(...rows);
    const s = dashboardShelves(all, dashboardData(all, NOW), NOW);
    return Object.fromEntries(Object.entries(s).map(([key, list]) => [key, list.map((m) => m.id)]));
  };

  it('não repete o que está no Em foco nem na lista de desejos', () => {
    const s = shelvesOf(game('foco', {}), game('lateral', { offer: 'discount' }), game('w', { offer: 'wishlist' }), row({ id: 'noticia' }));
    expect(Object.values(s).flat()).toEqual([]);
  });

  it('ordena grátis pelo prazo e promoções por menor preço já visto e avaliação, com as lidas no fim', () => {
    const s = shelvesOf(
      game('foco', { ends_at: '2026-12-12T10:00:00-03:00' }),
      game('lateral', { ends_at: '2026-12-12T12:00:00-03:00' }),
      game('sem-prazo', {}), game('seis-dias', { ends_at: '2026-12-17T12:00:00-03:00' }), game('tres-dias', { ends_at: '2026-12-14T12:00:00-03:00' }),
      game('boa', { offer: 'discount', rating: 98 }), game('media', { offer: 'discount', rating: 80 }),
      game('historica', { offer: 'discount', rating: 70, historical_low: true }),
      game('lida', { offer: 'discount', rating: 99, historical_low: true }, { read_at: READ }),
      game('encerrada', { offer: 'discount' }, { status: 'expired' })
    );
    expect(s.free).toEqual(['tres-dias', 'seis-dias', 'sem-prazo']);
    expect(s.deals).toEqual(['historica', 'boa', 'media', 'lida']);
  });

  it('traz notícias da semana por nota, vagas sem candidatura e alertas que pedem atenção', () => {
    const job = (id: string, score: number, extra = {}) => row({ id, bot: 'secretario', kind: 'job', payload: { company: 'X', score }, ...extra });
    const alert = (id: string, extra = {}) => row({ id, bot: 'sentinela', kind: 'security_alert', payload: { repository: 'a/b' }, ...extra });
    const s = shelvesOf(
      row({ id: 'n0', payload: { media: [{ url: 'x' }] } }), row({ id: 'n7', payload: { score: 7 } }), row({ id: 'n9', payload: { score: 9 } }),
      row({ id: 'velha', published_at: '2026-12-01T12:00:00-03:00', payload: { score: 10 } }),
      row({ id: 'ruim', payload: { score: 10 }, vote: -1 }),
      job('j9', 9), job('j7', 7), job('j8', 8), job('enviada', 8, { application_status: 'applied' }),
      alert('a0', { priority: 'high' }), alert('normal'), alert('alta', { priority: 'high', published_at: '2026-12-10T12:00:00-03:00' }), alert('resolvida', { read_at: READ })
    );
    expect(s.news).toEqual(['n9', 'n7']);
    expect(s.jobs).toEqual(['j8', 'j7']);
    expect(s.alerts).toEqual(['alta', 'normal']);
  });

  it('mostra nos Salvos tudo o que foi guardado, até o que a limpeza tirou da caixa', () => {
    const s = shelvesOf(row({ id: 'a', saved_at: READ }), row({ id: 'b', saved_at: READ, archived_at: READ, published_at: '2026-11-01T12:00:00-03:00' }));
    expect(s.saved).toEqual(['a', 'b']);
  });
});

describe('avisos do início', () => {
  it('segue a ordem fixa: lista de desejos, em foco, nesta semana', () => {
    expect(DASH_SECTIONS.slice(0, 3)).toEqual(['wishlist', 'focus', 'week']);
  });

  it('sem nada urgente, não mostra aviso', () => {
    const all = msgs(row({ id: 'g', bot: 'gamer', kind: 'game', read_at: '2026-12-11T13:00:00-03:00' }));
    expect(dashboardFlags(all, 0, NOW)).toEqual({});
  });

  it('avisa quando o jogo grátis não lido do destaque acaba em breve', () => {
    const all = msgs(row({ id: 'g', bot: 'gamer', kind: 'game', payload: { ends_at: '2026-12-12T12:00:00-03:00' } }));
    expect(dashboardFlags(all, 0, NOW)).toEqual({ focus: 'Grátis por pouco tempo' });
  });

  it('avisa follow-up, bot com problema e alerta alto não lido', () => {
    const job = msgs(row({
      id: 'j', bot: 'secretario', kind: 'job', read_at: '2026-12-11T13:00:00-03:00', payload: { company: 'X', score: 7 },
      application_status: 'applied', applied_at: '2026-11-20T12:00:00-03:00', application_status_at: '2026-11-20T12:00:00-03:00'
    }));
    expect(dashboardFlags(job, 1, NOW)).toEqual({ applications: 'Uma vaga pede follow-up', activity: 'Um bot precisa de atenção' });
    const alert = msgs(row({ id: 's', bot: 'sentinela', kind: 'security_alert', priority: 'high', payload: { repository: 'r' } }));
    expect(dashboardFlags(alert, 0, NOW)).toEqual({ focus: 'Alerta de segurança alto' });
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

describe('lista de desejos da Steam', () => {
  const offers = [
    { store: 'Nuuvem', price: 'R$ 18,79', regular_price: 'R$ 46,99', discount: 60, url: 'https://www.nuuvem.com/' },
    { store: 'Steam', price: 'R$ 23,49', discount: 50, url: 'https://store.steampowered.com/app/367520/' },
    { store: 'Sem link', price: 'R$ 1,00', url: '' }
  ];
  const wish = toMsg(row({
    id: 'w1', bot: 'gamer', kind: 'game', title: 'Hollow Knight',
    payload: { offer: 'wishlist', store: 'Nuuvem', url: 'https://www.nuuvem.com/', price: 'R$ 18,79', regular_price: 'R$ 46,99', discount: 60, historical_low: true, offers }
  }), NOW);
  const sale = toMsg(row({ id: 's1', bot: 'gamer', kind: 'game', title: 'Celeste', payload: { offer: 'discount', store: 'Steam', url: 'https://example.com/', price: 'R$ 9,24', discount: 75 } }), NOW);

  it('é uma promoção com rótulo próprio e lista as lojas válidas', () => {
    expect(isWishlist(wish)).toBe(true);
    expect(isSale(wish)).toBe(true);
    expect(isWishlist(sale)).toBe(false);
    expect(cardKicker(wish)).toBe('Lista de desejos · menor preço já visto');
    expect(cardNote(wish)).toBe('De R$ 46,99 · 2 lojas em promoção');
    expect(gameCta(wish)).toBe('Ver oferta na Nuuvem');
    expect(storeOffers(wish).map((offer) => offer.store)).toEqual(['Nuuvem', 'Steam']);
    expect(storeOffers(sale)).toEqual([]);
  });

  it('vai para o topo do painel sem repetir no destaque e abre o detalhe quando há várias lojas', () => {
    const d = dashboardData([wish, sale], NOW);
    expect(d.wishlist.map((m) => m.id)).toEqual(['w1']);
    expect(d.focus?.id).toBe('s1');
    expect(d.side.map((m) => m.id)).not.toContain('w1');
    expect(directLink(wish)).toBeNull();
    expect(directLink(sale)).toBe('https://example.com/');
  });

  it('separa os jogos grátis das promoções avulsas quando pedido', () => {
    const free = toMsg(row({ id: 'f1', bot: 'gamer', kind: 'game', title: 'Grátis', payload: { offer: 'free', store: 'Epic Games Store', url: 'https://example.com/' } }), NOW);
    const oldFree = toMsg(row({ id: 'f0', bot: 'gamer', kind: 'game', title: 'Grátis sem tipo', read_at: '2026-12-11T13:00:00-03:00', payload: { url: 'https://example.com/' } }), NOW);
    const gone = toMsg(row({ id: 'f2', bot: 'gamer', kind: 'game', status: 'expired', payload: { offer: 'free' } }), NOW);
    const split = shelves([wish, free, sale, oldFree, gone], new Set(['f0']), { splitWishlist: true, splitFree: true });
    expect(split.wishlist.map((m) => m.id)).toEqual(['w1']);
    expect(split.free.map((m) => m.id)).toEqual(['f1']);
    expect(split.fresh.map((m) => m.id)).toEqual(['s1']);
    expect(split.seen.map((m) => m.id)).toEqual(['f0']);
    expect(split.ended.map((m) => m.id)).toEqual(['f2']);
    expect(shelves([free, sale], new Set()).free).toEqual([]);
  });

  it('ganha uma prateleira separada só quando pedido', () => {
    const split = shelves([wish, sale], new Set(), { splitWishlist: true });
    expect(split.wishlist.map((m) => m.id)).toEqual(['w1']);
    expect(split.fresh.map((m) => m.id)).toEqual(['s1']);
    const together = shelves([wish, sale], new Set());
    expect(together.wishlist).toEqual([]);
    expect(together.fresh.map((m) => m.id)).toEqual(['w1', 's1']);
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

  describe('vitrines de promoções por preço', () => {
    it('põe cada jogo em uma faixa só e deixa de fora o que passa de R$ 100', () => {
      const deals = msgs(
        row({ id: '10', bot: 'gamer', kind: 'game', payload: { offer: 'discount', price: 'R$ 10,00' } }),
        row({ id: '10.01', bot: 'gamer', kind: 'game', payload: { offer: 'discount', price: 'R$ 10,01' } }),
        row({ id: '20', bot: 'gamer', kind: 'game', payload: { offer: 'discount', price: 'R$ 20,00' } }),
        row({ id: '50', bot: 'gamer', kind: 'game', payload: { offer: 'discount', price: 'R$ 50,00' } }),
        row({ id: '100', bot: 'gamer', kind: 'game', payload: { offer: 'discount', price: 'R$ 100,00' } }),
        row({ id: 'over', bot: 'gamer', kind: 'game', payload: { offer: 'discount', price: 'R$ 1.234,56' } }),
        row({ id: 'missing', bot: 'gamer', kind: 'game', payload: { offer: 'discount' } }),
        row({ id: 'free', bot: 'gamer', kind: 'game', payload: { offer: 'free', price: 'R$ 0,00' } }),
        row({ id: 'wish', bot: 'gamer', kind: 'game', payload: { offer: 'wishlist', price: 'R$ 5,00' } })
      );
      const result = gamePromotionShelves(deals);

      expect(result[0].messages.map((m) => m.id)).toEqual(['10']);
      expect(result[1].messages.map((m) => m.id)).toEqual(['10.01', '20']);
      expect(result[2].messages.map((m) => m.id)).toEqual(['50']);
      expect(result[3].messages.map((m) => m.id)).toEqual(['100']);
      expect(result[4].messages.map((m) => m.id)).toEqual(['missing']);
      expect(result.flatMap((s) => s.messages.map((m) => m.id))).not.toContain('over');
    });

    it('ordena cada faixa do mais barato ao mais caro', () => {
      const deal = (id: string, price: string) => row({ id, bot: 'gamer', kind: 'game', payload: { offer: 'discount', price } });
      const result = gamePromotionShelves(msgs(deal('c', 'R$ 47,49'), deal('a', 'R$ 20,99'), deal('b', 'R$ 25,00')));
      expect(result[2].messages.map((m) => m.id)).toEqual(['a', 'b', 'c']);
    });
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

  it('separa o projeto do que aconteceu nele', () => {
    const [g, s] = msgs({ ...group, summary: '3 atualizações.' }, { ...single, summary: 'Versão instalada 1; última versão 2.' });
    expect(projectOf(g)).toEqual({ owner: 'rencaldas', name: 'app' });
    expect(alertText(g)).toBe('3 atualizações.');
    expect(alertText(s)).toBe('b · Versão instalada 1; última versão 2.');
    expect(projectOf(msgs(row())[0])).toBeNull();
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
    expect(botHealth('news', run(4), NOW)).toBe('success');
    expect(botHealth('news', run(6), NOW)).toBe('stale');
    expect(botHealth('game', run(2), NOW)).toBe('success');
    expect(botHealth('game', run(4), NOW)).toBe('stale');
    expect(botHealth('job', run(2), NOW)).toBe('success');
    expect(botHealth('job', run(4), NOW)).toBe('stale');
    expect(botHealth('security', run(20), NOW)).toBe('success');
    expect(botHealth('security', run(31), NOW)).toBe('stale');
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

describe('candidaturas', () => {
  const job = (id: string, over: Partial<InboxRow> = {}, payload: Record<string, unknown> = {}) => toMsg(row({
    id, bot: 'secretario', kind: 'job', source_key: `job:${id}`, title: `Vaga ${id}`,
    payload: { company: 'Acme', score: 7, reason: 'ok', ...payload }, ...over
  }), NOW);
  const daysAgo = (days: number) => new Date(NOW.valueOf() - days * 86_400_000).toISOString();

  it('lê a candidatura da caixa e trata vaga encerrada como encerrada', () => {
    const applied = job('a', { application_status: 'interview', applied_at: daysAgo(5), application_status_at: daysAgo(1) });
    expect(applied.application?.status).toBe('interview');
    expect(cardKicker(applied)).toBe('Entrevista');
    const closed = job('b', { status: 'expired' });
    expect(closed.expired).toBe(true);
    expect(cardKicker(closed)).toBe('Aderência 7/10 · vaga encerrada');
    expect(visibleMessages([closed], view({ category: 'all' }))).toHaveLength(0);
    expect(shelves(visibleMessages([closed], view({ category: 'job' })), new Set()).ended).toHaveLength(1);
    expect(toMsg(row({ application_status: 'applied' }), NOW).application).toBeNull();
  });

  it('pede follow-up depois de 10 dias sem resposta, e só para vaga aberta', () => {
    expect(needsFollowUp(job('a', { application_status: 'applied', applied_at: daysAgo(12), application_status_at: daysAgo(12) }), NOW)).toBe(true);
    expect(needsFollowUp(job('b', { application_status: 'applied', applied_at: daysAgo(3), application_status_at: daysAgo(3) }), NOW)).toBe(false);
    expect(needsFollowUp(job('c', { application_status: 'interview', applied_at: daysAgo(20), application_status_at: daysAgo(15) }), NOW)).toBe(false);
    expect(needsFollowUp(job('d', { status: 'expired', application_status: 'applied', applied_at: daysAgo(20), application_status_at: daysAgo(20) }), NOW)).toBe(false);
  });

  it('monta o funil, as vagas pendentes e as finalizadas', () => {
    const data = applicationsData([
      job('a', { application_status: 'applied', applied_at: daysAgo(12), application_status_at: daysAgo(12) }),
      job('b', { application_status: 'offer', applied_at: daysAgo(20), application_status_at: daysAgo(2) }),
      job('c', { application_status: 'rejected', applied_at: daysAgo(30), application_status_at: daysAgo(9) }),
      job('d', { published_at: daysAgo(2) }, { score: 9 }),
      job('e', { published_at: daysAgo(1) }, { score: 7 }),
      job('f', { published_at: daysAgo(30) }),
      job('g', { status: 'expired' }),
      toMsg(row({ id: 'n' }), NOW)
    ], NOW);
    expect(data.funnel).toEqual({ applied: 3, interview: 1, offer: 1, closed: 1 });
    expect(data.active.map((m) => m.id)).toEqual(['b', 'a']);
    expect(data.followUp.map((m) => m.id)).toEqual(['a']);
    expect(data.finished.map((m) => m.id)).toEqual(['c']);
    expect(data.pending.map((m) => m.id)).toEqual(['d', 'e']);
  });

  it('mostra o prazo de inscrição', () => {
    expect(deadlineLabel(job('a', {}, { application_deadline: '2026-12-20T12:00:00Z' }), NOW)).toBe('Inscrições até 20/12');
    expect(deadlineLabel(job('b', {}, { application_deadline: '2026-12-01T12:00:00Z' }), NOW)).toBe('Inscrições encerradas');
    expect(deadlineLabel(job('c'), NOW)).toBeUndefined();
  });
});

describe('opinião', () => {
  it('vale para notícia, vaga e jogo, mas não para alerta nem lista de desejos', () => {
    const can = (over: Partial<InboxRow>) => canVote(toMsg(row(over), NOW));
    expect(can({ bot: 'jornalista', kind: 'news' })).toBe(true);
    expect(can({ bot: 'secretario', kind: 'job' })).toBe(true);
    expect(can({ bot: 'gamer', kind: 'game', payload: { offer: 'discount' } })).toBe(true);
    expect(can({ bot: 'gamer', kind: 'game', payload: { offer: 'wishlist' } })).toBe(false);
    expect(can({ bot: 'sentinela', kind: 'security_alert' })).toBe(false);
  });

  it('o que não agradou sai de Em foco', () => {
    const news = [
      toMsg(row({ id: 'ruim', bot: 'jornalista', kind: 'news', vote: -1, published_at: '2026-12-11T11:00:00-03:00' }), NOW),
      toMsg(row({ id: 'boa', bot: 'jornalista', kind: 'news', published_at: '2026-12-11T09:00:00-03:00' }), NOW)
    ];
    expect(dashboardData(news, NOW).side.map((m) => m.id)).toEqual(['boa']);
  });
});

describe('saúde dos repositórios', () => {
  const report = (repos: unknown) => toMsg(row({ bot: 'sentinela', kind: 'security_report', payload: { repositories: 3, repos } }), NOW);

  it('lê do pior para o melhor e ignora entradas quebradas', () => {
    const m = report([
      { name: 'b', grade: 'A', score: 100 },
      { name: 'a', grade: 'D', score: 55, reasons: ['1 vulnerabilidade crítica ou explorada'] },
      { name: 'x', grade: 'Z', score: 1 },
      null
    ]);
    expect(repoHealth(m).map((repo) => repo.name)).toEqual(['a', 'b']);
    expect(cardNote(m)).toBe('3 repositórios verificados · pior nota: D');
  });

  it('relatório antigo continua como antes', () => {
    const m = report(undefined);
    expect(repoHealth(m)).toEqual([]);
    expect(cardNote(m)).toBe('3 repositórios verificados');
  });
});
