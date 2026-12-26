import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  COOP_SORTS, MODES, MODE_LABEL, NO_FILTER, PRICE_LIMITS, STYLE_LABEL, browseCoop, coopShelves, isFiltering, modeFrom, openDeals, pricesSeen, stylesIn,
  type CoopFilter, type CoopGame, type CoopSort
} from '../lib/coop';
import { useCoop, useLibrary } from '../lib/gamesData';
import { titleKey } from '../lib/games';
import { COOP_PATH } from '../lib/routes';
import { Carousel } from './Carousel';
import { GameArt } from './Games';
import { DashEmpty, Icon, Skeleton } from './ui';

/** Os jogos das vitrines ainda em promoção e o que a pessoa já tem na biblioteca. */
function useCoopGames() {
  const coop = useCoop();
  const library = useLibrary();
  const games = useMemo(() => openDeals(coop.data?.games ?? []), [coop.data]);
  const owned = useMemo(() => {
    const appids = new Set((library.data ?? []).map((game) => game.appid));
    const titles = new Set((library.data ?? []).map((game) => titleKey(game.title)));
    return (game: CoopGame) => appids.has(game.appid) || titles.has(titleKey(game.title));
  }, [library.data]);
  return { coop, games, owned };
}

function CoopCard({ game, owned }: { game: CoopGame; owned: boolean }) {
  const [best, ...others] = game.offers;
  return (
    <article className="coop-card">
      <a className="coop-main" href={best.url} target="_blank" rel="noopener noreferrer"
        aria-label={`${game.title}: ${best.price}, ${best.discount}% de desconto. Abrir na ${best.store}`}>
        <span className="together-art">
          <GameArt game={{ ...game }} kind="cover" />
          <span className="together-sale"><b>-{best.discount}%</b>{best.price}</span>
          {owned && <span className="coop-owned"><Icon name="i-check" />Você já tem</span>}
        </span>
        <span className="coop-body">
          <strong>{game.title}</strong>
          <span className="coop-modes">{game.modes.map((mode) => <span key={mode} className={`coop-mode ${mode}`}>{MODE_LABEL[mode]}</span>)}</span>
          <span className="coop-facts">
            <span>{game.rating}% positivas</span>
            {game.historical_low && <span className="coop-low">Menor preço já visto</span>}
          </span>
          <span className="coop-store">
            <span>Na <b>{best.store}</b></span>
            {game.regular_price && <s>{game.regular_price}</s>}
          </span>
        </span>
      </a>
      {others.length > 0 && (
        <details className="coop-others">
          <summary>{others.length === 1 ? 'Mais 1 loja em promoção' : `Mais ${others.length} lojas em promoção`}</summary>
          <ul>
            {others.map((offer) => (
              <li key={offer.store}><a href={offer.url} target="_blank" rel="noopener noreferrer"><span>{offer.store}</span><b>{offer.price}</b></a></li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}

/** As duas vitrines principais, na tela do Gamer. Sem catálogo (ou com erro), nada aparece. */
export function CoopShelves() {
  const { games, owned } = useCoopGames();
  const shelves = useMemo(() => coopShelves(games).flatMap((shelf) => {
    if (shelf.key === 'online') return [{ ...shelf, label: 'Para jogar com amigos', note: 'Cooperativo online, em promoção: cada um na sua casa' }];
    return shelf.key === 'local' ? [shelf] : [];
  }), [games]);
  return shelves.map((shelf) => (
    <section key={shelf.key} className="shelf coop-shelf carousel-shelf" aria-label={shelf.label}>
      <div className="shelf-head">
        <span className="pulse" aria-hidden="true" />
        <h2>{shelf.label}</h2>
        <Link className="filter-btn apps-link" to={`${COOP_PATH}?modo=${shelf.key}`} aria-label={`Ver todos: ${shelf.label}`}>Ver todos</Link>
        <span className="shelf-note">{shelf.note}</span>
      </div>
      <Carousel label={shelf.label}>{shelf.games.map((game) => <CoopCard key={game.appid} game={game} owned={owned(game)} />)}</Carousel>
    </section>
  ));
}

/** Para jogar com amigos: jogos cooperativos em promoção, com busca, filtros e uma vitrine por estilo. */
export function Coop() {
  const { coop, games, owned } = useCoopGames();
  const [search] = useSearchParams();
  const [filter, setFilter] = useState<CoopFilter>(() => ({ ...NO_FILTER, mode: modeFrom(search.get('modo')) }));
  const change = (next: Partial<CoopFilter>) => setFilter((current) => ({ ...current, ...next }));
  const shown = useMemo(() => browseCoop(games, filter, owned), [games, filter, owned]);
  const filtering = isFiltering(filter);
  const shelves = useMemo(() => (filtering ? [] : coopShelves(shown)), [filtering, shown]);
  const styles = useMemo(() => stylesIn(games), [games]);

  if (coop.isPending) return <Skeleton label="Buscando jogos para a turma…" />;
  if (coop.isError) {
    return (
      <div className="empty state-box">
        <Icon name="i-close" /><h3>Não consegui abrir as vitrines</h3>
        <p>Confira a conexão e tente de novo.</p>
        <button className="primary-btn" type="button" onClick={() => coop.refetch()}>Tentar de novo</button>
      </div>
    );
  }

  const chip = (key: string, label: string, active: boolean, onClick: () => void) => (
    <button key={key} type="button" className={`filter-btn${active ? ' active' : ''}`} aria-pressed={active} onClick={onClick}>{label}</button>
  );
  const openShelf = (next: Partial<CoopFilter>) => { change(next); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  return (
    <section className="library coop together">
      <header className="coop-head">
        <span className="together-icon" aria-hidden="true"><Icon name="i-users" /></span>
        <div>
          <h1>Para jogar com amigos</h1>
          <p>Jogos cooperativos bem avaliados e em promoção, com o menor preço entre as lojas. {pricesSeen(coop.data.updated_at)}</p>
        </div>
      </header>

      {games.length === 0 ? (
        <DashEmpty icon="i-game" title="Nenhum jogo na vitrine ainda" text="O Alfredo Gamer procura jogos cooperativos em promoção a cada rodada. Quando achar, eles aparecem aqui." />
      ) : (
        <>
          <div className="lib-tools">
            <label className="search-wrap">
              <span className="sr-only">Buscar jogo cooperativo</span><Icon name="i-search" />
              <input type="search" placeholder="Buscar jogo" autoComplete="off" value={filter.query} onChange={(event) => change({ query: event.target.value })} />
            </label>
            <label className="lib-sort">
              <span className="sr-only">Preço máximo</span><Icon name="i-cart" />
              <select value={filter.maxCents} onChange={(event) => change({ maxCents: Number(event.target.value) })}>
                {PRICE_LIMITS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="lib-sort">
              <span className="sr-only">Ordenar</span><Icon name="i-sort" />
              <select value={filter.sort} onChange={(event) => change({ sort: event.target.value as CoopSort })}>
                {COOP_SORTS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <div className="filter-row" role="group" aria-label="Como jogar">
              {MODES.map((mode) => chip(mode, MODE_LABEL[mode], filter.mode === mode, () => change({ mode: filter.mode === mode ? null : mode })))}
              {games.some(owned) && chip('owned', 'Esconder os que já tenho', filter.hideOwned, () => change({ hideOwned: !filter.hideOwned }))}
            </div>
            <div className="filter-row" role="group" aria-label="Estilo do jogo">
              {styles.map((style) => chip(style, STYLE_LABEL[style], filter.style === style, () => change({ style: filter.style === style ? null : style })))}
            </div>
          </div>

          {filtering && (
            <section aria-live="polite">
              <div className="coop-result">
                <strong>{shown.length === 1 ? '1 jogo' : `${shown.length} jogos`}</strong>
                <button type="button" className="filter-btn" onClick={() => change({ query: '', mode: null, style: null, maxCents: 0 })}>Limpar filtros</button>
              </div>
              {shown.length > 0
                ? <div className="coop-grid">{shown.map((game) => <CoopCard key={game.appid} game={game} owned={owned(game)} />)}</div>
                : <p className="library-none">Nenhum jogo em promoção com esses filtros.</p>}
            </section>
          )}

          {shelves.map((shelf) => (
            <section key={shelf.key} className="coop-shelf carousel-shelf" aria-label={shelf.label}>
              <div className="shelf-head">
                <span className="pulse" aria-hidden="true" />
                <h2>{shelf.label}</h2>
                <button type="button" className="filter-btn" aria-label={`Ver todos: ${shelf.label}`} onClick={() => openShelf(shelf.all)}>Ver todos</button>
                {shelf.note && <span className="shelf-note">{shelf.note}</span>}
              </div>
              <Carousel label={shelf.label}>{shelf.games.map((game) => <CoopCard key={game.appid} game={game} owned={owned(game)} />)}</Carousel>
            </section>
          ))}
        </>
      )}
    </section>
  );
}
