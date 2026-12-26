import { useMemo, useState, type CSSProperties } from 'react';
import type { Msg } from '../lib/model';
import { artSources, ownedIndex } from '../lib/games';
import { useClaimGame, useLibrary } from '../lib/gamesData';
import { useViewOnly } from './Assist';
import { Icon, useToast } from './ui';

const hueOf = (text: string) => [...text].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 360, 7);

/**
 * Capa de um jogo da Steam. Tenta os endereços em ordem (o com código, gravado pelo Gamer, e depois o antigo).
 * Na capa em pé, se só a larga existir, ela aparece inteira sobre um fundo desfocado dela mesma.
 * Sem nenhuma, fica um cartão com o nome do jogo.
 */
export function GameArt({ game, kind, className = '' }: { game: { appid: number | null; title: string; cover?: string; poster?: string }; kind: 'poster' | 'cover'; className?: string }) {
  const sources = useMemo(() => artSources(game, kind), [game.appid, game.cover, game.poster, kind]);
  const [index, setIndex] = useState(0);
  const source = sources[index];
  const next = () => setIndex((current) => current + 1);
  const classes = `game-art game-art-${kind} ${className}`;
  if (!source) {
    return (
      <span className={`${classes} game-art-empty`} style={{ '--hue': hueOf(game.title || String(game.appid)) } as CSSProperties} aria-hidden="true">
        <Icon name="i-game" /><b>{game.title}</b>
      </span>
    );
  }
  const img = <img key={source.url} src={source.url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={next} />;
  if (kind === 'poster' && source.wide) {
    return (
      <span className={`${classes} game-art-letterbox`} aria-hidden="true">
        <img className="game-art-blur" src={source.url} alt="" loading="lazy" referrerPolicy="no-referrer" />
        {img}
      </span>
    );
  }
  return <span className={classes} aria-hidden="true">{img}</span>;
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
