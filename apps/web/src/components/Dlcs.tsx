import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { COOP_SORTS, PRICE_LIMITS, openDeals, pricesSeen, type CoopSort } from '../lib/coop';
import { NO_DLC_FILTER, browseDlcs, dlcMsg, dlcShelf, type Dlc, type DlcFilter } from '../lib/dlc';
import { ownsGame } from '../lib/games';
import { useDlcs, useLibrary } from '../lib/gamesData';
import { plural } from '../lib/model';
import { DLC_PATH } from '../lib/routes';
import { Carousel } from './Carousel';
import { CatalogError, Chip, Select, Shelf, useCatalogCards } from './Catalog';
import { DashEmpty, Icon, Skeleton } from './ui';

/** As DLCs ainda em promoção e quais são de jogos da biblioteca. A Steam não conta quais DLCs a pessoa já tem. */
function useDlcCatalog() {
  const catalog = useDlcs();
  const library = useLibrary();
  const dlcs = useMemo(() => openDeals(catalog.data?.games ?? []), [catalog.data]);
  const mine = useMemo(() => {
    const owns = ownsGame(library.data ?? []);
    return (dlc: Dlc) => owns(dlc.parent);
  }, [library.data]);
  const card = useCatalogCards<Dlc>((dlc) => dlcMsg(dlc, catalog.data?.updated_at ?? null), (dlc) => (mine(dlc) ? 'Você tem o jogo' : null));
  // Espera a biblioteca para a ordem não mudar depois de aparecer na tela.
  return { catalog, dlcs, mine, card, pending: catalog.isPending || library.isPending };
}

/** A vitrine de DLCs na tela do Gamer. Sem catálogo (ou com erro), nada aparece. */
export function DlcShelf() {
  const { dlcs, mine, card, pending } = useDlcCatalog();
  const shown = useMemo(() => dlcShelf(dlcs, mine), [dlcs, mine]);
  if (pending || !shown.length) return null;
  return (
    <Shelf label="DLCs em promoção" count={dlcs.length}
      note={mine(shown[0]) ? 'Primeiro as dos jogos que você tem' : 'Expansões e conteúdo extra bem avaliados'}
      action={<Link className="filter-btn apps-link" to={DLC_PATH} aria-label="Ver todas: DLCs em promoção">Ver todas</Link>}>
      <Carousel label="DLCs em promoção">{shown.map(card('gamer'))}</Carousel>
    </Shelf>
  );
}

/** Todas as DLCs em promoção, com busca por DLC ou jogo, preço e ordem. */
export function Dlcs() {
  const { catalog, dlcs, mine, card, pending } = useDlcCatalog();
  const [filter, setFilter] = useState<DlcFilter>(NO_DLC_FILTER);
  const change = (next: Partial<DlcFilter>) => setFilter((current) => ({ ...current, ...next }));
  const owned = useMemo(() => browseDlcs(dlcs, { ...NO_DLC_FILTER, mine: true, sort: filter.sort }, mine), [dlcs, mine, filter.sort]);
  const shown = useMemo(() => browseDlcs(dlcs, filter, mine), [dlcs, filter, mine]);
  const filtering = Boolean(filter.query.trim() || filter.mine || filter.maxCents);

  if (catalog.isError) return <CatalogError retry={() => catalog.refetch()} />;
  if (pending) return <Skeleton label="Buscando DLCs em promoção…" />;

  return (
    <section className="inbox coop">
      <div className="inbox-head">
        <h1>DLCs em promoção</h1>
        <span className="inbox-count">{[plural(dlcs.length, 'DLC', 'DLCs'), pricesSeen(catalog.data?.updated_at ?? null)].filter(Boolean).join(' · ')}</span>
      </div>
      {dlcs.length === 0 ? (
        <DashEmpty icon="i-game" title="Nenhuma DLC na vitrine ainda" text="O Alfredo Gamer procura DLCs em promoção a cada rodada. Quando achar, elas aparecem aqui." />
      ) : (
        <>
          <div className="inbox-tools">
            <div className="search-row">
              <label className="search-wrap">
                <span className="sr-only">Buscar DLC ou jogo</span><Icon name="i-search" />
                <input type="search" placeholder="Buscar DLC ou jogo" autoComplete="off" value={filter.query} onChange={(event) => change({ query: event.target.value })} />
              </label>
            </div>
            {owned.length > 0 && (
              <div className="filter-row" role="group" aria-label="Filtros de DLCs">
                <Chip label="Dos jogos que tenho" active={filter.mine} onClick={() => change({ mine: !filter.mine })} />
              </div>
            )}
            <div className="filter-row">
              <Select label="Preço máximo" icon="i-cart" value={filter.maxCents} onChange={(value) => change({ maxCents: Number(value) })} options={PRICE_LIMITS} />
              <Select label="Ordenar" icon="i-sort" value={filter.sort} onChange={(value) => change({ sort: value as CoopSort })} options={COOP_SORTS} />
            </div>
          </div>

          {!filtering && owned.length > 0 && (
            <Shelf label="Dos jogos que você tem" note="A Steam não informa quais DLCs você já comprou" count={owned.length}>
              <Carousel label="Dos jogos que você tem">{owned.map(card('tenho'))}</Carousel>
            </Shelf>
          )}
          <Shelf label={filtering ? 'Resultado' : 'Todas as DLCs'} count={shown.length}
            action={filtering && <Chip label="Limpar filtros" onClick={() => change({ query: '', mine: false, maxCents: 0 })} />}>
            {shown.length > 0
              ? <div className="shelf-grid">{shown.map(card('todas'))}</div>
              : <DashEmpty icon="i-game" title="Nenhuma DLC com esses filtros" text="Tente outro nome ou um preço maior." />}
          </Shelf>
        </>
      )}
    </section>
  );
}
