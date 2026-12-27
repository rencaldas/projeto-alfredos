import { useEffect, useMemo, useRef, useState } from 'react';
import { makeBinary, makeColors, scoreGuess, type Mark } from '../../lib/tutor/jogos';
import { pickRound } from '../../lib/tutor/progress';
import { CLAIMS, DECKS, WORDS } from '../../lib/tutor/quiz';
import { scramble, shuffle } from '../../lib/tutor/random';
import type { Claim } from '../../lib/tutor/types';
import { tapFeedback } from '../../lib/native';
import { Icon } from '../ui';
import { Lives, Ready, Result, TimeBar, Verdict, bestText, useCountdown, type GameProps } from './play';

const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
const CHANCES = 6;
const MARK_LABEL: Record<Mark, string> = { hit: 'no lugar certo', near: 'em outro lugar', miss: 'não tem' };

export function WordGame({ progress, play, again, leave }: GameProps) {
  const [[word, hint]] = useState(() => {
    const pool = WORDS.map((entry) => ({ id: `termo:${entry[0]}`, entry }));
    // Aqui a palavra errada não volta logo: você acabou de ver a resposta.
    return pickRound(pool, { solved: [...progress.solved, ...progress.missed], missed: [] }, 1)[0].entry;
  });
  const [guesses, setGuesses] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [help, setHelp] = useState(false);
  const won = guesses.at(-1) === word;
  const over = won || guesses.length === CHANCES;
  const type = (key: string) => {
    if (over) return;
    if (key === 'BACK') setText(text.slice(0, -1));
    else if (key === 'ENTER') {
      if (text.length < 5) return;
      tapFeedback();
      setGuesses([...guesses, text]);
      setText('');
      if (text === word) play({ xp: help ? 15 : 30, hit: `termo:${word}`, end: {} });
      else if (guesses.length + 1 === CHANCES) play({ miss: `termo:${word}`, end: {} });
    } else if (text.length < 5) setText(text + key);
  };
  const press = useRef(type);
  press.current = type;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'Backspace') press.current('BACK');
      // Enter com o foco num botão da tela é o clique dele.
      else if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)) {
        // Sem isto, o mesmo Enter clicaria no "Jogar de novo", que ganha o foco quando a palavra fecha.
        event.preventDefault();
        press.current('ENTER');
      }
      else if (/^[a-z]$/i.test(event.key)) {
        if (event.target instanceof HTMLButtonElement) event.target.blur();
        press.current(event.key.toUpperCase());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const keys = useMemo(() => {
    const best: Record<string, Mark> = {};
    for (const guess of guesses) scoreGuess(guess, word).forEach((mark, i) => {
      if (best[guess[i]] !== 'hit' && !(best[guess[i]] === 'near' && mark === 'miss')) best[guess[i]] = mark;
    });
    return best;
  }, [guesses, word]);
  return (
    <>
      <div className="word-grid">
        {Array.from({ length: CHANCES }, (_, row) => {
          const guess = guesses[row];
          const marks = guess ? scoreGuess(guess, word) : [];
          const shown = guess ?? (row === guesses.length ? text : '');
          return (
            <div key={row} className={`word-row${guess ? ' done' : ''}`} role="img" aria-label={guess ? [...guess].map((c, i) => `${c} ${MARK_LABEL[marks[i]]}`).join(', ') : `Tentativa ${row + 1}: ${shown || 'vazia'}`}>
              {[0, 1, 2, 3, 4].map((i) => <span key={i} className={marks[i] ?? (shown[i] ? 'typed' : '')} style={{ animationDelay: `${i * 70}ms` }}>{shown[i] ?? ''}</span>)}
            </div>
          );
        })}
      </div>
      {over ? (
        <Result title={won ? 'Acertou!' : `Era ${word}`} text={hint} again={again} leave={leave} />
      ) : (
        <>
          <p className="tutor-hint center">{help ? hint : 'Verde: lugar certo. Amarelo: tem, mas em outro lugar.'}{!help && guesses.length >= 2 && <> <button type="button" className="link-btn" onClick={() => setHelp(true)}>Quero uma dica</button></>}</p>
          <div className="word-keys">
            {ROWS.map((row, i) => (
              <div key={row}>
                {i === 2 && <button type="button" className="key-wide" disabled={text.length < 5} onClick={() => type('ENTER')}>Enter</button>}
                {[...row].map((c) => <button key={c} type="button" className={keys[c] ?? ''} aria-label={keys[c] ? `${c}, ${MARK_LABEL[keys[c]]}` : c} onClick={() => type(c)}>{c}</button>)}
                {i === 2 && <button type="button" className="key-wide" aria-label="Apagar" onClick={() => type('BACK')}>⌫</button>}
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}

const CLAIM_SECONDS = 60;

export function ClaimGame({ info, progress, play, again, leave }: GameProps) {
  const [items] = useState(() => pickRound(CLAIMS, progress, CLAIMS.length));
  const [phase, setPhase] = useState<'ready' | 'on' | 'over'>('ready');
  const [step, setStep] = useState(0);
  const [score, setScore] = useState(0);
  const [wrong, setWrong] = useState<Claim[]>([]);
  const [flash, setFlash] = useState<'ok' | 'no' | ''>('');
  const end = (final: number) => { play({ end: { score: final } }); setPhase('over'); };
  const left = useCountdown(phase === 'on', CLAIM_SECONDS, () => end(score));
  const item = items[step];
  const answer = (value: boolean) => {
    if (phase !== 'on') return;
    const ok = item.truth === value;
    tapFeedback();
    play({ xp: ok ? 4 : 0, [ok ? 'hit' : 'miss']: item.id, topic: item.topic });
    setFlash(ok ? 'ok' : 'no');
    if (ok) setScore(score + 1); else setWrong([...wrong, item]);
    if (step === items.length - 1) end(score + (ok ? 1 : 0)); else setStep(step + 1);
  };
  const press = useRef(answer);
  press.current = answer;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.key === 'ArrowLeft') press.current(true);
      if (event.key === 'ArrowRight') press.current(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (phase === 'ready') return <Ready text="São 60 segundos. Leia a frase e responda. No teclado, seta para a esquerda é verdadeiro e para a direita é falso." best={bestText(info, progress)} onStart={() => setPhase('on')} />;
  if (phase === 'over') {
    return (
      <Result title={`${score} ${score === 1 ? 'acerto' : 'acertos'}`} text={bestText(info, progress)} again={again} leave={leave}>
        {wrong.length > 0 && (
          <div className="claim-review"><h3>O que você errou</h3>
            <ul>{wrong.map((c) => <li key={c.id}><strong>{c.text}</strong><span>{c.truth ? 'Verdadeiro' : 'Falso'}. {c.why}</span></li>)}</ul>
          </div>
        )}
      </Result>
    );
  }
  return (
    <>
      <TimeBar left={left} seconds={CLAIM_SECONDS} score={score} />
      <div key={step} className={`claim-card ${flash}`}><span className="tutor-topic">{item.topic}</span><p>{item.text}</p></div>
      <div className="claim-buttons">
        <button type="button" className="yes" onClick={() => answer(true)}><Icon name="i-check" />Verdadeiro</button>
        <button type="button" className="nope" onClick={() => answer(false)}><Icon name="i-close" />Falso</button>
      </div>
    </>
  );
}

const BINARY_SECONDS = 60;

export function BinaryGame({ info, progress, play, again, leave }: GameProps) {
  const [phase, setPhase] = useState<'ready' | 'on' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const [{ bits, target }, setTask] = useState(() => makeBinary(0));
  const [value, setValue] = useState(0);
  const left = useCountdown(phase === 'on', BINARY_SECONDS, () => { play({ end: { score } }); setPhase('over'); });
  if (phase === 'ready') return <Ready text="Ligue os bits até somar o número pedido. Cada casa vale o dobro da casa à direita. Depois de 5 acertos, os valores somem." best={bestText(info, progress)} onStart={() => setPhase('on')} />;
  if (phase === 'over') return <Result title={`${score} ${score === 1 ? 'número' : 'números'}`} text={bestText(info, progress)} again={again} leave={leave} />;
  const flip = (bit: number) => {
    const next = value ^ (1 << bit);
    if (next !== target) { setValue(next); return; }
    tapFeedback();
    play({ xp: bits });
    setScore(score + 1);
    setValue(0);
    setTask(makeBinary(score + 1, target));
  };
  return (
    <>
      <TimeBar left={left} seconds={BINARY_SECONDS} score={score} />
      <div key={score} className="binary-target"><span>Faça o número</span><strong>{target}</strong></div>
      <div className="bits" style={{ '--cols': bits } as React.CSSProperties}>
        {Array.from({ length: bits }, (_, i) => bits - 1 - i).map((bit) => {
          const on = Boolean(value & (1 << bit));
          return <button key={bit} type="button" className={on ? 'on' : ''} aria-pressed={on} aria-label={`Bit de valor ${2 ** bit}`} onClick={() => flip(bit)}><strong>{on ? 1 : 0}</strong>{score < 5 && <span>{2 ** bit}</span>}</button>;
        })}
      </div>
      <p className="tutor-hint center">Agora está em {value}</p>
    </>
  );
}

export function ColorGame({ info, progress, play, again, leave }: GameProps) {
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [{ target, options }, setTask] = useState(() => makeColors(0));
  const [picked, setPicked] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const pick = (hex: string) => {
    if (picked) return;
    tapFeedback();
    setPicked(hex);
    if (hex === target) { setScore(score + 1); play({ xp: 5 }); } else setLives(lives - 1);
  };
  const next = () => {
    if (lives === 0) { play({ end: { score } }); setOver(true); return; }
    setTask(makeColors(score));
    setPicked(null);
  };
  if (over) return <Result title={`${score} ${score === 1 ? 'cor' : 'cores'}`} text={bestText(info, progress)} again={again} leave={leave} />;
  const parts = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const [r, g, b] = parts(target);
  return (
    <>
      <Lives lives={lives} score={score} />
      <div className="color-swatch" style={{ background: target }} role="img" aria-label="Cor para adivinhar" />
      <p className="tutor-hint center">#RRGGBB: quanto de vermelho, verde e azul, de 00 a FF.</p>
      <div className="tutor-options mono">
        {options.map((hex) => (
          <button key={hex} type="button" aria-disabled={picked !== null} className={`tutor-option${picked && hex === target ? ' ok' : picked === hex ? ' no' : ''}`} onClick={() => pick(hex)}>
            {picked && <i className="color-dot" style={{ background: hex }} aria-hidden="true" />}<span>{hex}</span>
          </button>
        ))}
      </div>
      {picked && <Verdict ok={picked === target} action={lives === 0 ? 'Ver resultado' : 'Próxima cor'} onNext={next}>Em decimal: {r} de vermelho, {g} de verde e {b} de azul.</Verdict>}
    </>
  );
}

const PAIRS = 6;

export function MemoryGame({ info, progress, play, again, leave }: GameProps) {
  const [deck] = useState(() => shuffle(DECKS)[0]);
  const [cards] = useState(() => scramble(shuffle(deck.pairs).slice(0, PAIRS).flatMap(([term, text], pair) => [{ pair, text: term, term: true }, { pair, text, term: false }])));
  const [open, setOpen] = useState<number[]>([]);
  const [found, setFound] = useState<number[]>([]);
  const [turns, setTurns] = useState(0);
  const done = found.length === PAIRS;
  useEffect(() => {
    if (open.length < 2) return;
    const timer = window.setTimeout(() => setOpen([]), 1100);
    return () => window.clearTimeout(timer);
  }, [open]);
  const flip = (at: number) => {
    if (open.includes(at) || found.includes(cards[at].pair)) return;
    // Um terceiro toque já fecha as duas erradas, sem fazer esperar.
    if (open.length !== 1) { setOpen([at]); return; }
    const match = cards[open[0]].pair === cards[at].pair;
    setTurns(turns + 1);
    if (!match) { setOpen([open[0], at]); return; }
    tapFeedback();
    setOpen([]);
    setFound([...found, cards[at].pair]);
    if (found.length + 1 === PAIRS) play({ xp: Math.max(15, 40 - turns), end: { score: turns + 1, lowerIsBetter: true } });
  };
  return (
    <>
      <div className="time-bar"><span className="tutor-topic">{deck.name}</span><strong>{turns} {turns === 1 ? 'jogada' : 'jogadas'}</strong></div>
      <div className="memory">
        {cards.map((card, i) => {
          const matched = found.includes(card.pair);
          const up = matched || open.includes(i);
          return (
            <button key={i} type="button" className={`memory-card${up ? ' up' : ''}${matched ? ' ok' : ''}${card.term ? ' term' : ''}`} aria-label={up ? card.text : `Carta ${i + 1}, virada para baixo`} onClick={() => flip(i)}>
              {up ? <span>{card.text}</span> : <svg viewBox="0 0 24 24" aria-hidden="true"><use href="#b-tutor" /></svg>}
            </button>
          );
        })}
      </div>
      {done && <Result title={`Fechou em ${turns} jogadas`} text={bestText(info, progress)} again={again} leave={leave} />}
    </>
  );
}
