import { useMemo, useState } from 'react';
import { isWishlist, plural, type Msg } from '../lib/model';
import { commonNote, hoursLabel, ownedIndex, steamCover, steamPage, summarizeLibrary, titleKey, type CommonGame, type LibraryGame } from '../lib/games';
import { useClaimGame, useCommonGames, useLibrary, useRemoveClaimed } from '../lib/gamesData';
import { useViewOnly } from './Assist';
import { Carousel } from './Carousel';
import { DashEmpty, Icon, useToast } from './ui';

const MAX_LISTED = 200;

function Cover({ appid, title }: { appid: number | null; title: string }) {
  const [failed, setFailed] = useState(false);
  if (!appid || failed) return <span className="lib-cover lib-cover-empty" aria-hidden="true"><Icon name="i-game" /></span>;
  return <img className="lib-cover" src={steamCover(appid)} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} title={title} />;
}

function ShelfHead({ title, count, note }: { title: string; count: number; note: string }) {
  return (
    <div className="shelf-head">
      <h2>{title}</h2>
      <span className="shelf-count">{count}</span>
      <span className="shelf-note">{note}</span>
    </div>
  );
}

/** Jogos da sua lista de desejos que mais alguém da conta quer ou já tem. Some quando não há nenhum. */
export function CommonShelf({ messages }: { messages: Msg[] }) {
  const common = useCommonGames();
  const onSale = useMemo(() => {
    const byAppid = new Map<number, Msg>();
    for (const m of messages) if (isWishlist(m) && !m.expired && Number.isInteger(m.p.appid)) byAppid.set(m.p.appid, m);
    return byAppid;
  }, [messages]);
  const games = common.data ?? [];
  if (!games.length) return null;

  const card = (game: CommonGame) => {
    const sale = onSale.get(game.appid);
    const title = game.title || `Jogo ${game.appid}`;
    return (
      <a key={game.appid} className="lib-card common-card" href={sale?.p.url ?? steamPage(game.appid)} target="_blank" rel="noopener noreferrer"
        aria-label={`${title}: ${commonNote(game)}${sale ? `, em promoção por ${sale.p.price}` : ''}`}>
        <Cover appid={game.appid} title={title} />
        <span className="lib-copy">
          <strong>{title}</strong>
          <small>{commonNote(game)}</small>
          {sale && <em className="lib-sale">Em promoção: {sale.p.price}{sale.p.discount ? ` (-${sale.p.discount}%)` : ''}</em>}
        </span>
      </a>
    );
  };

  return (
    <section className="shelf carousel-shelf common-shelf">
      <ShelfHead title="Em comum com a conta" count={games.length} note="Jogos da sua lista de desejos que outra pessoa também quer ou já tem: dá para jogar junto" />
      <Carousel label="Em comum com a conta">{games.map(card)}</Carousel>
    </section>
  );
}

/** Botão "Resgatei" dos jogos grátis: o jogo vai para a biblioteca e o Gamer não avisa de novo. */
export function ClaimButton({ m }: { m: Msg }) {
  const library = useLibrary();
  const claim = useClaimGame();
  const toast = useToast();
  const viewOnly = useViewOnly();
  const owned = useMemo(() => ownedIndex(library.data ?? []), [library.data]);
  if (library.isError || !library.data) return null;
  const has = owned(m);
  const toggle = () => {
    if (viewOnly()) return;
    const claimed = !has;
    claim.mutate({ m, claimed }, {
      onSuccess: () => toast(claimed ? 'Foi para a sua biblioteca' : 'Saiu da sua biblioteca',
        claimed ? { label: 'Desfazer', run: () => claim.mutate({ m, claimed: false }) } : undefined),
      onError: () => toast('Não consegui atualizar a biblioteca. Tente de novo.')
    });
  };
  return (
    <button type="button" className={`claim-pill${has ? ' owned' : ''}`} aria-pressed={has} disabled={claim.isPending} onClick={toggle}
      title={has ? 'Está na sua biblioteca. Tocar para tirar' : 'Marque quando resgatar: o jogo vai para a sua biblioteca'}>
      <Icon name={has ? 'i-check' : 'i-plus'} />{has ? 'Na biblioteca' : 'Resgatei'}
    </button>
  );
}

/** Minha biblioteca: os jogos da Steam (com a chave do Gamer) e os grátis que você marcou como resgatados. */
export function LibraryShelf() {
  const library = useLibrary();
  const remove = useRemoveClaimed();
  const toast = useToast();
  const viewOnly = useViewOnly();
  const [query, setQuery] = useState('');
  const games = library.data ?? [];
  const summary = useMemo(() => summarizeLibrary(games), [games]);
  const found = useMemo(() => {
    const key = titleKey(query);
    return (key ? games.filter((game) => titleKey(game.title).includes(key)) : games).slice(0, MAX_LISTED);
  }, [games, query]);
  if (library.isPending || library.isError) return null;

  const drop = (game: LibraryGame) => {
    if (viewOnly()) return;
    remove.mutate(game, {
      onSuccess: () => toast(`${game.title} saiu da biblioteca`),
      onError: () => toast('Não consegui tirar o jogo. Tente de novo.')
    });
  };

  const note = summary.total
    ? `${plural(summary.total, 'jogo', 'jogos')}${summary.minutes ? ` · ${hoursLabel(summary.minutes)} jogadas` : ''} · o Gamer não avisa o que você já tem`
    : 'O Gamer não avisa jogo grátis nem promoção do que você já tem';

  return (
    <section className="shelf library-shelf" aria-labelledby="library-title">
      <div className="shelf-head">
        <h2 id="library-title">Minha biblioteca</h2>
        <span className="shelf-count">{summary.total}</span>
        <span className="shelf-note">{note}</span>
      </div>
      {!summary.total && (
        <DashEmpty icon="i-game" title="Sua biblioteca está vazia"
          text="Toque em Resgatei nos jogos grátis que você pegar. Com a chave da Steam configurada no Gamer, seus jogos da Steam aparecem aqui sozinhos." />
      )}
      {summary.played.length > 0 && (
        <div className="carousel-shelf">
          <Carousel label="Mais jogados">
            {summary.played.map((game) => (
              <a key={game.key} className="lib-card" href={steamPage(game.appid!)} target="_blank" rel="noopener noreferrer">
                <Cover appid={game.appid} title={game.title} />
                <span className="lib-copy"><strong>{game.title || `Jogo ${game.appid}`}</strong><small>{hoursLabel(game.minutes)}</small></span>
              </a>
            ))}
          </Carousel>
        </div>
      )}
      {summary.total > 0 && (
        <details className="library-all">
          <summary>Ver todos os jogos{summary.claimed.length ? ` · ${plural(summary.claimed.length, 'resgatado', 'resgatados')} por você` : ''}</summary>
          <label className="search-wrap">
            <span className="sr-only">Buscar na biblioteca</span><Icon name="i-search" />
            <input type="search" placeholder="Buscar na biblioteca" autoComplete="off" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <ul className="library-list">
            {found.map((game) => (
              <li key={game.key}>
                <span className="lib-name">{game.title || `Jogo ${game.appid}`}</span>
                <small>{game.source === 'resgate' ? `Resgatado${game.store ? ` na ${game.store}` : ''}` : hoursLabel(game.minutes)}</small>
                {game.source === 'resgate' && (
                  <button type="button" className="lib-remove" onClick={() => drop(game)} disabled={remove.isPending} aria-label={`Tirar ${game.title} da biblioteca`}>
                    <Icon name="i-close" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {!found.length && <p className="library-none">Nenhum jogo com esse nome.</p>}
          {games.length > MAX_LISTED && !query && <p className="library-none">Mostrando {MAX_LISTED} de {games.length}. Use a busca para achar os outros.</p>}
        </details>
      )}
    </section>
  );
}
