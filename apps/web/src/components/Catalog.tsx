import { useEffect, useState, type ReactNode } from 'react';
import type { CatalogItem } from '../lib/coop';
import type { Msg } from '../lib/model';
import { revealInCarousel } from './Carousel';
import { OfferDetail } from './Detail';
import { Icon, TileContent } from './ui';

// O que as vitrines do catálogo (jogos com amigos e DLCs) têm em comum.

/** O card das outras vitrines: com uma loja ele leva à oferta; com várias, abre a comparação, como na lista de desejos. */
export function useCatalogCards<T extends CatalogItem>(toMsg: (game: T) => Msg, ownedLabel: (game: T) => string | null) {
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(null); };
    document.addEventListener('keydown', onKey);
    // Com o card já na largura toda, encosta ele no começo da faixa e abaixo da barra do topo.
    const frame = requestAnimationFrame(() => {
      const card = document.querySelector<HTMLElement>(`[data-catalog="${CSS.escape(open)}"]`);
      if (!card) return;
      revealInCarousel(card);
      const top = card.getBoundingClientRect().top - (document.getElementById('topbar')?.offsetHeight ?? 0) - 14;
      window.scrollBy({ top, behavior: 'smooth' });
    });
    return () => { document.removeEventListener('keydown', onKey); cancelAnimationFrame(frame); };
  }, [open]);

  return (shelf: string) => (game: T) => {
    const m = toMsg(game);
    const label = ownedLabel(game);
    const key = `${shelf}:${game.appid}`;
    const isOpen = open === key;
    const single = game.offers.length === 1;
    return (
      <article key={game.appid} data-catalog={key} className={`showcase still is-new bot-game${single ? ' is-link' : ''}${isOpen ? ' open' : ''}`}>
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
          {label && !isOpen && <span className="claim-pill owned"><Icon name="i-check" />{label}</span>}
        </div>
        {!single && <div className="showcase-body"><div className="showcase-inner">{isOpen && <OfferDetail m={m} />}</div></div>}
      </article>
    );
  };
}

export function Shelf({ label, note, count, action, children }: { label: string; note?: string; count: number; action?: ReactNode; children: ReactNode }) {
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

export function Chip({ label, active = false, onClick }: { label: string; active?: boolean; onClick: () => void }) {
  return <button type="button" className={`filter-btn${active ? ' active' : ''}`} aria-pressed={active} onClick={onClick}>{label}</button>;
}

export function Select({ label, icon, value, onChange, options }: {
  label: string; icon: string; value: string | number; onChange: (value: string) => void; options: readonly (readonly [string | number, string])[];
}) {
  return (
    <label className="lib-sort">
      <span className="sr-only">{label}</span><Icon name={icon} />
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </label>
  );
}

export function CatalogError({ retry }: { retry: () => void }) {
  return (
    <div className="empty state-box">
      <Icon name="i-close" /><h3>Não consegui abrir as vitrines</h3>
      <p>Confira a conexão e tente de novo.</p>
      <button className="primary-btn" type="button" onClick={retry}>Tentar de novo</button>
    </div>
  );
}
