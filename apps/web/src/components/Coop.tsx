import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  COOP_SORTS, MODES, MODE_LABEL, NO_FILTER, PRICE_LIMITS, STYLE_LABEL, browseCoop, coopMsg, coopShelves, isFiltering, modeFrom, openDeals, pricesSeen, stylesIn,
  type CoopFilter, type CoopGame, type CoopSort
} from '../lib/coop';
import { useCoop, useLibrary } from '../lib/gamesData';
import { titleKey } from '../lib/games';
import { plural } from '../lib/model';
import { COOP_PATH } from '../lib/routes';
import { Carousel, revealInCarousel } from './Carousel';
import { OfferDetail } from './Detail';
import { DashEmpty, Icon, Skeleton, TileContent } from './ui';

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

/** O card das outras vitrines: com uma loja ele leva à oferta; com várias, abre a comparação, como na lista de desejos. */
function useCoopCards(seenAt: string | null, owned: (game: CoopGame) => boolean) {
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(null); };
    document.addEventListener('keydown', onKey);
    // Com o card já na largura toda, encosta ele no começo da faixa e abaixo da barra do topo.
    const frame = requestAnimationFrame(() => {
      const card = document.querySelector<HTMLElement>(`[data-coop="${CSS.escape(open)}"]`);
      if (!card) return;
      revealInCarousel(card);
      const top = card.getBoundingClientRect().top - (document.getElementById('topbar')?.offsetHeight ?? 0) - 14;
      window.scrollBy({ top, behavior: 'smooth' });
    });
    return () => { document.removeEventListener('keydown', onKey); cancelAnimationFrame(frame); };
  }, [open]);

  return (shelf: string) => (game: CoopGame) => {
    const m = coopMsg(game, seenAt);
    const key = `${shelf}:${game.appid}`;
    const isOpen = open === key;
    const single = game.offers.length === 1;
    return (
      <article key={game.appid} data-coop={key} className={`showcase still is-new bot-game${single ? ' is-link' : ''}${isOpen ? ' open' : ''}`}>
        <div className="showcase-top">
          {single ? (
            <a className="showcase-head" href={game.offers[0].url} target="_blank" rel="noopener noreferrer"
              aria-label={`${game.title}: abrir a oferta na ${game.offers[0].store}`}><TileContent m={m} /></a>
          ) : (
            <button type="button" className="showcase-head" aria-expanded={isOpen} aria-label={`${isOpen ? 'Fechar' : 'Comparar lojas'}: ${game.title}`}
              onClick={() => setOpen(isOpen ? null : key)}>
              <TileContent m={m} />
              {isOpen && <span className="showcase-chevron" aria-hidden="true"><Icon name="i-chevron" /></span>}
            </button>
          )}
          {owned(game) && !isOpen && <span className="claim-pill owned"><Icon name="i-check" />Na biblioteca</span>}
        </div>
        {!single && <div className="showcase-body"><div className="showcase-inner">{isOpen && <OfferDetail m={m} />}</div></div>}
      </article>
    );
  };
}

function Shelf({ label, note, count, action, children }: { label: string; note?: string; count: number; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="shelf coop-shelf carousel-shelf" aria-label={label}>
      <div className="shelf-head">
        <span className="pulse" aria-hidden="true" />
        <h2>{label}</h2>
        <span className="shelf-count">{count}</span>
        {action}
        {note && <span className="shelf-note">{note}</span>}
      </div>
      {children}
    </section>
  );
}

/** As duas vitrines principais, na tela do Gamer. Sem catálogo (ou com erro), nada aparece. */
export function CoopShelves() {
  const { coop, games, owned } = useCoopGames();
  const card = useCoopCards(coop.data?.updated_at ?? null, owned);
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
  const card = useCoopCards(coop.data?.updated_at ?? null, owned);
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
  const select = (label: string, icon: string, value: string | number, onChange: (value: string) => void, options: readonly (readonly [string | number, string])[]) => (
    <label className="lib-sort">
      <span className="sr-only">{label}</span><Icon name={icon} />
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </label>
  );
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
              {MODES.map((mode) => chip(mode, MODE_LABEL[mode], filter.mode === mode, () => change({ mode: filter.mode === mode ? null : mode })))}
              {games.some(owned) && chip('owned', 'Esconder os que já tenho', filter.hideOwned, () => change({ hideOwned: !filter.hideOwned }))}
            </div>
            <div className="filter-row">
              {select('Estilo do jogo', 'i-game', filter.style ?? '', (value) => change({ style: value || null }), [['', 'Todos os estilos'], ...styles.map((style) => [style, STYLE_LABEL[style]] as const)])}
              {select('Preço máximo', 'i-cart', filter.maxCents, (value) => change({ maxCents: Number(value) }), PRICE_LIMITS)}
              {select('Ordenar', 'i-sort', filter.sort, (value) => change({ sort: value as CoopSort }), COOP_SORTS)}
            </div>
          </div>

          {filtering && (
            <Shelf label="Resultado" count={shown.length} action={chip('clear', 'Limpar filtros', false, () => change({ query: '', mode: null, style: null, maxCents: 0 }))}>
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
