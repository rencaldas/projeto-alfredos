import { useMemo, useState } from 'react';
import { isWishlist, type Msg } from '../lib/model';
import {
  LIBRARY_FILTERS, LIBRARY_SORTS, browseLibrary, filterCount, hoursLabel, initials, playedLabel, steamPage, summarizeLibrary,
  type CommonGame, type LibraryFilter, type LibraryGame, type LibrarySort
} from '../lib/games';
import { useCommonGames, useLibrary, useRemoveClaimed } from '../lib/gamesData';
import { useViewing } from '../lib/assist';
import { Carousel } from './Carousel';
import { DashEmpty, Icon, Skeleton, useToast } from './ui';
import { GameArt } from './Games';

const PAGE = 48;
const hoursShort = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.round(minutes / 60).toLocaleString('pt-BR')} h`);

/** O mais jogado em destaque, com a fatia do tempo total que ele leva. */
function Spotlight({ game, share, own }: { game: LibraryGame; share: number; own: boolean }) {
  const label = own ? 'Seu mais jogado' : 'Mais jogado';
  return (
    <a className="lib-spotlight" href={steamPage(game.appid!)} target="_blank" rel="noopener noreferrer" aria-label={`${label}: ${game.title}, ${hoursLabel(game.minutes)}`}>
      <GameArt game={game} kind="cover" className="lib-spotlight-art" />
      <span className="lib-spotlight-copy">
        <small>{label}</small>
        <strong>{game.title}</strong>
        <span className="lib-spotlight-hours">{hoursLabel(game.minutes)}{share > 0 && <em>{share}% do {own ? 'seu tempo' : 'tempo'}</em>}</span>
        {share > 0 && <span className="lib-share" aria-hidden="true"><span style={{ width: `${Math.max(4, share)}%` }} /></span>}
      </span>
    </a>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return <div className="lib-stat"><dt>{label}</dt><dd>{value}</dd></div>;
}

/** Quem da conta também quer o jogo ou já tem. */
function People({ game }: { game: CommonGame }) {
  const chip = (name: string, owns: boolean) => (
    <li key={`${owns ? 'tem' : 'quer'}-${name}`} className={`together-person ${owns ? 'owns' : 'wants'}`}>
      <span className="together-avatar" aria-hidden="true">{initials(name)}</span>
      <span className="together-name">{name}</span>
      <span className="together-tag">{owns ? 'já tem' : 'também quer'}</span>
    </li>
  );
  return <ul className="together-people">{game.owned_by.map((name) => chip(name, true))}{game.wanted_by.map((name) => chip(name, false))}</ul>;
}

/** Jogos da sua lista de desejos que mais alguém da conta quer ou já tem: dá para jogar junto. */
function Together({ games, onSale, viewed }: { games: CommonGame[]; onSale: Map<number, Msg>; viewed?: string }) {
  const card = (game: CommonGame) => {
    const sale = onSale.get(game.appid);
    const title = game.title || `Jogo ${game.appid}`;
    const someoneHas = game.owned_by.length > 0;
    return (
      <a key={game.appid} className="together-card" href={sale?.p.url ?? steamPage(game.appid)} target="_blank" rel="noopener noreferrer"
        aria-label={`${title}. ${[...game.owned_by.map((n) => `${n} já tem`), ...game.wanted_by.map((n) => `${n} também quer`)].join(', ')}${sale ? `. Em promoção por ${sale.p.price}` : ''}`}>
        <span className="together-art">
          <GameArt game={{ ...game, title }} kind="cover" />
          {sale && <span className="together-sale"><b>-{sale.p.discount}%</b>{sale.p.price}</span>}
        </span>
        <span className="together-body">
          <strong>{title}</strong>
          <People game={game} />
          <span className="together-hint">
            <Icon name="i-users" />
            {sale ? 'Em promoção agora: bom momento para comprar junto' : someoneHas ? viewed ? `Quem já tem pode jogar com ${viewed}` : 'Quem já tem pode jogar com você' : 'Combinem e comprem juntos'}
          </span>
        </span>
      </a>
    );
  };
  return (
    <section className="lib-section together" aria-labelledby="together-title">
      <div className="lib-section-head">
        <span className="together-icon" aria-hidden="true"><Icon name="i-users" /></span>
        <div>
          <h2 id="together-title">Jogar junto <span className="shelf-count">{games.length}</span></h2>
          <p>Jogos da {viewed ? `lista de desejos de ${viewed}` : 'sua lista de desejos'} que outra pessoa da conta também quer ou já tem.</p>
        </div>
      </div>
      <div className="carousel-shelf together-shelf"><Carousel label="Jogar junto">{games.map(card)}</Carousel></div>
    </section>
  );
}

function Poster({ game, onRemove, removing }: { game: LibraryGame; onRemove?: (game: LibraryGame) => void; removing: boolean }) {
  const claimed = game.source === 'resgate';
  const detail = claimed ? `Resgatado${game.store ? ` na ${game.store.replace(' Games Store', '')}` : ''}`
    : !game.minutes ? 'Nunca jogado' : playedLabel(game.last_played_at) || hoursLabel(game.minutes);
  const body = (
    <>
      <span className="poster-frame">
        <GameArt game={game} kind="poster" />
        {!claimed && game.minutes > 0 && <span className="poster-hours">{hoursShort(game.minutes)}</span>}
        {claimed && <span className="poster-flag">Resgatado</span>}
      </span>
      <span className="poster-copy"><strong>{game.title || `Jogo ${game.appid}`}</strong><small>{detail}</small></span>
    </>
  );
  return (
    <li className={`poster${!game.minutes && !claimed ? ' unplayed' : ''}`}>
      {game.appid
        ? <a href={steamPage(game.appid)} target="_blank" rel="noopener noreferrer" aria-label={`${game.title}: ${[game.minutes && !claimed ? hoursLabel(game.minutes) : '', detail].filter(Boolean).join(', ')}. Abrir na Steam`}>{body}</a>
        : <div>{body}</div>}
      {claimed && onRemove && (
        <button type="button" className="poster-remove" onClick={() => onRemove(game)} disabled={removing} aria-label={`Tirar ${game.title} da biblioteca`} title="Tirar da biblioteca">
          <Icon name="i-close" />
        </button>
      )}
    </li>
  );
}

/** Minha biblioteca: os jogos da Steam (com a chave do Gamer), os grátis resgatados e os jogos para jogar junto. Vendo outra pessoa, a dela, só para ler. */
export function Library({ messages }: { messages: Msg[] }) {
  const library = useLibrary();
  const common = useCommonGames();
  const remove = useRemoveClaimed();
  const toast = useToast();
  const viewed = useViewing()?.name;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [sort, setSort] = useState<LibrarySort>('played');
  const [limit, setLimit] = useState(PAGE);
  const games = library.data ?? [];
  const summary = useMemo(() => summarizeLibrary(games), [games]);
  const shown = useMemo(() => browseLibrary(games, { query, filter, sort }), [games, query, filter, sort]);
  const onSale = useMemo(() => {
    const byAppid = new Map<number, Msg>();
    for (const m of messages) if (isWishlist(m) && !m.expired && Number.isInteger(m.p.appid)) byAppid.set(m.p.appid, m);
    return byAppid;
  }, [messages]);

  if (library.isPending) return <Skeleton label={viewed ? `Abrindo a biblioteca de ${viewed}…` : 'Abrindo sua biblioteca…'} />;
  if (library.isError) {
    return (
      <div className="empty state-box">
        <Icon name="i-close" /><h3>Não consegui abrir a biblioteca</h3>
        <p>Confira a conexão e tente de novo.</p>
        <button className="primary-btn" type="button" onClick={() => library.refetch()}>Tentar de novo</button>
      </div>
    );
  }

  const drop = (game: LibraryGame) => {
    remove.mutate(game, {
      onSuccess: () => toast(`${game.title} saiu da biblioteca`),
      onError: () => toast('Não consegui tirar o jogo. Tente de novo.')
    });
  };
  const change = (apply: () => void) => { apply(); setLimit(PAGE); };
  const together = common.data ?? [];

  return (
    <section className="library">
      <header className="lib-hero bot-game">
        {summary.top && <GameArt game={summary.top} kind="cover" className="lib-hero-bg" />}
        <div className="lib-hero-main">
          <span className="eyebrow">Alfredo Gamer</span>
          <h1>{viewed ? `Biblioteca de ${viewed}` : 'Minha biblioteca'}</h1>
          <p>{viewed ? 'Os jogos da Steam e os grátis resgatados.' : 'Seus jogos da Steam e os grátis que você resgatou.'} O Gamer não avisa promoção nem jogo grátis do que já está aqui.</p>
          <dl className="lib-stats">
            <Stat value={summary.total.toLocaleString('pt-BR')} label={summary.total === 1 ? 'jogo' : 'jogos'} />
            <Stat value={hoursShort(summary.minutes)} label="jogadas" />
            <Stat value={summary.unplayed.toLocaleString('pt-BR')} label="nunca jogados" />
            <Stat value={summary.claimed.length.toLocaleString('pt-BR')} label={summary.claimed.length === 1 ? 'resgatado' : 'resgatados'} />
          </dl>
        </div>
        {summary.top && <Spotlight game={summary.top} share={summary.topShare} own={!viewed} />}
      </header>

      {together.length > 0 && <Together games={together} onSale={onSale} viewed={viewed} />}

      <section className="lib-section" aria-labelledby="all-games-title">
        <div className="lib-section-head">
          <div>
            <h2 id="all-games-title">Todos os jogos <span className="shelf-count">{summary.total}</span></h2>
            <p>Toque num jogo para abrir na Steam.</p>
          </div>
        </div>
        {summary.total === 0 ? (
          <DashEmpty icon="i-game" title={viewed ? 'A biblioteca está vazia' : 'Sua biblioteca está vazia'}
            text={viewed
              ? 'Confira o SteamID64 em Pessoas e se os detalhes dos jogos estão públicos na Steam.'
              : 'Toque em Resgatei nos jogos grátis que você pegar. Com a chave da Steam configurada no Gamer, seus jogos da Steam aparecem aqui sozinhos.'} />
        ) : (
          <>
            <div className="lib-tools">
              <label className="search-wrap">
                <span className="sr-only">Buscar na biblioteca</span><Icon name="i-search" />
                <input type="search" placeholder="Buscar na biblioteca" autoComplete="off" value={query} onChange={(event) => change(() => setQuery(event.target.value))} />
              </label>
              <label className="lib-sort">
                <span className="sr-only">Ordenar</span><Icon name="i-sort" />
                <select value={sort} onChange={(event) => change(() => setSort(event.target.value as LibrarySort))}>
                  {LIBRARY_SORTS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              <div className="filter-row" role="group" aria-label="Filtrar jogos">
                {LIBRARY_FILTERS.map(([key, label]) => {
                  const count = filterCount(games, key);
                  if (key !== 'all' && !count) return null;
                  return (
                    <button key={key} type="button" className={`filter-btn${filter === key ? ' active' : ''}`} aria-pressed={filter === key} onClick={() => change(() => setFilter(key))}>
                      {label} <span className="filter-count">{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            {shown.length > 0 ? (
              <ul className="poster-grid">
                {shown.slice(0, limit).map((game) => <Poster key={game.key} game={game} onRemove={viewed ? undefined : drop} removing={remove.isPending} />)}
              </ul>
            ) : (
              <p className="library-none">{query ? 'Nenhum jogo com esse nome.' : 'Nenhum jogo neste filtro.'}</p>
            )}
            {shown.length > limit && (
              <button type="button" className="lib-more" onClick={() => setLimit((current) => current + PAGE)}>
                Mostrar mais {Math.min(PAGE, shown.length - limit)} <small>· {shown.length - limit === 1 ? 'falta 1' : `faltam ${(shown.length - limit).toLocaleString('pt-BR')}`}</small>
              </button>
            )}
          </>
        )}
      </section>
    </section>
  );
}
