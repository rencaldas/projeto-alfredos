import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  COOP_SORTS, MODES, MODE_LABEL, NO_FILTER, PRICE_LIMITS, STYLE_LABEL, browseCoop, coopMsg, coopShelves, isFiltering, modeFrom, openDeals, pricesSeen, stylesIn,
  type CoopFilter, type CoopGame, type CoopSort
} from '../lib/coop';
import { useCoop, useLibrary } from '../lib/gamesData';
import { ownsGame } from '../lib/games';
import { plural } from '../lib/model';
import { COOP_PATH } from '../lib/routes';
import { Carousel } from './Carousel';
import { CatalogError, Chip, Select, Shelf, useCatalogCards } from './Catalog';
import { DashEmpty, Icon, Skeleton } from './ui';

/** Os jogos das vitrines ainda em promoção e o que a pessoa já tem na biblioteca. */
function useCoopGames() {
  const coop = useCoop();
  const library = useLibrary();
  const games = useMemo(() => openDeals(coop.data?.games ?? []), [coop.data]);
  const owned = useMemo(() => ownsGame(library.data ?? []), [library.data]);
  return { coop, games, owned };
}

/** As duas vitrines principais, na tela do Gamer. Sem catálogo (ou com erro), nada aparece. */
export function CoopShelves() {
  const { coop, games, owned } = useCoopGames();
  const card = useCatalogCards<CoopGame>((game) => coopMsg(game, coop.data?.updated_at ?? null), (game) => (owned(game) ? 'Na biblioteca' : null));
  const shelves = useMemo(() => coopShelves(games).flatMap((shelf) => {
    if (shelf.key === 'online') return [{ ...shelf, label: 'Para jogar com amigos', note: 'Cooperativo online, em promoção: cada um na sua casa' }];
    return shelf.key === 'local' ? [shelf] : [];
  }), [games]);
  return shelves.map((shelf) => (
    <Shelf key={shelf.key} label={shelf.label} note={shelf.note} count={shelf.total}
      action={<Link className="filter-btn apps-link" to={`${COOP_PATH}?modo=${shelf.key}`} aria-label={`Ver todos: ${shelf.label}`}>Ver todos</Link>}>
      <Carousel label={shelf.label}>{shelf.games.map(card(shelf.key))}</Carousel>
    </Shelf>
  ));
}

/** Para jogar com amigos: jogos cooperativos em promoção, com busca, filtros e uma vitrine por estilo. */
export function Coop() {
  const { coop, games, owned } = useCoopGames();
  const card = useCatalogCards<CoopGame>((game) => coopMsg(game, coop.data?.updated_at ?? null), (game) => (owned(game) ? 'Na biblioteca' : null));
  const [search] = useSearchParams();
  const [filter, setFilter] = useState<CoopFilter>(() => ({ ...NO_FILTER, mode: modeFrom(search.get('modo')) }));
  const change = (next: Partial<CoopFilter>) => setFilter((current) => ({ ...current, ...next }));
  const shown = useMemo(() => browseCoop(games, filter, owned), [games, filter, owned]);
  const filtering = isFiltering(filter);
  const shelves = useMemo(() => (filtering ? [] : coopShelves(shown)), [filtering, shown]);
  const styles = useMemo(() => stylesIn(games), [games]);

  if (coop.isPending) return <Skeleton label="Buscando jogos para a turma…" />;
  if (coop.isError) return <CatalogError retry={() => coop.refetch()} />;

  const openShelf = (next: Partial<CoopFilter>) => { change(next); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  return (
    <section className="inbox coop">
      <div className="inbox-head">
        <h1>Para jogar com amigos</h1>
        <span className="inbox-count">{[plural(games.length, 'jogo em promoção', 'jogos em promoção'), pricesSeen(coop.data.updated_at)].filter(Boolean).join(' · ')}</span>
      </div>
      {games.length === 0 ? (
        <DashEmpty icon="i-game" title="Nenhum jogo na vitrine ainda" text="O Alfredo Gamer procura jogos cooperativos em promoção a cada rodada. Quando achar, eles aparecem aqui." />
      ) : (
        <>
          <div className="inbox-tools">
            <div className="search-row">
              <label className="search-wrap">
                <span className="sr-only">Buscar jogo cooperativo</span><Icon name="i-search" />
                <input type="search" placeholder="Buscar jogo" autoComplete="off" value={filter.query} onChange={(event) => change({ query: event.target.value })} />
              </label>
            </div>
            <div className="filter-row" role="group" aria-label="Filtros de jogos">
              {MODES.map((mode) => <Chip key={mode} label={MODE_LABEL[mode]} active={filter.mode === mode} onClick={() => change({ mode: filter.mode === mode ? null : mode })} />)}
              {games.some(owned) && <Chip label="Esconder os que já tenho" active={filter.hideOwned} onClick={() => change({ hideOwned: !filter.hideOwned })} />}
            </div>
            <div className="filter-row">
              <Select label="Estilo do jogo" icon="i-game" value={filter.style ?? ''} onChange={(value) => change({ style: value || null })} options={[['', 'Todos os estilos'], ...styles.map((style) => [style, STYLE_LABEL[style]] as const)]} />
              <Select label="Preço máximo" icon="i-cart" value={filter.maxCents} onChange={(value) => change({ maxCents: Number(value) })} options={PRICE_LIMITS} />
              <Select label="Ordenar" icon="i-sort" value={filter.sort} onChange={(value) => change({ sort: value as CoopSort })} options={COOP_SORTS} />
            </div>
          </div>

          {filtering && (
            <Shelf label="Resultado" count={shown.length} action={<Chip label="Limpar filtros" onClick={() => change({ query: '', mode: null, style: null, maxCents: 0 })} />}>
              {shown.length > 0
                ? <div className="shelf-grid">{shown.map(card('busca'))}</div>
                : <DashEmpty icon="i-game" title="Nenhum jogo com esses filtros" text="Tente outro estilo ou um preço maior." />}
            </Shelf>
          )}
          {shelves.map((shelf) => (
            <Shelf key={shelf.key} label={shelf.label} note={shelf.note} count={shelf.total}
              action={<button type="button" className="filter-btn" aria-label={`Ver todos: ${shelf.label}`} onClick={() => openShelf(shelf.all)}>Ver todos</button>}>
              <Carousel label={shelf.label}>{shelf.games.map(card(shelf.key))}</Carousel>
            </Shelf>
          ))}
        </>
      )}
    </section>
  );
}
