import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { Dir } from '../../lib/tutor/jogos';
import {
  BYTE_SIZE, FIELDS, SNAKE_SIZE, addByte, bugsNear, bytesStuck, fieldAround, hideBugs, openField, slide, startSnake, stepSnake, type Snake, type Tile
} from '../../lib/tutor/puzzles';
import { useViewing } from '../../lib/assist';
import { tapFeedback } from '../../lib/native';
import { Icon } from '../ui';
import { cellUnder, useSwipe } from './gestos';
import { Levels, Result, bestText, type GameProps } from './play';

const vars = (values: Record<string, string | number>) => values as CSSProperties;

/* Bytes */
const BYTES_KEY = 'alfredos.tutor.bytes';
interface BytesGameState { tiles: Tile[]; score: number }
const freshBytes = (): BytesGameState => ({ tiles: addByte(addByte([])), score: 0 });

/** A partida é longa: fica guardada para continuar depois. */
function loadBytes(): BytesGameState {
  try {
    const saved = JSON.parse(localStorage.getItem(BYTES_KEY) ?? 'null') as BytesGameState | null;
    const ok = saved && Number.isFinite(saved.score) && Array.isArray(saved.tiles) && saved.tiles.length > 0
      && saved.tiles.every((t) => t && Number.isInteger(t.id) && Number.isInteger(Math.log2(t.value)) && Number.isInteger(t.at) && t.at >= 0 && t.at < BYTE_SIZE ** 2);
    if (ok && !bytesStuck(saved.tiles)) return saved;
  } catch {}
  return freshBytes();
}
const storeBytes = (state: BytesGameState | null) => {
  try { if (state) localStorage.setItem(BYTES_KEY, JSON.stringify(state)); else localStorage.removeItem(BYTES_KEY); } catch {}
};
const byteLabel = (value: number) => (value >= 1024 ? `${value / 1024}K` : String(value));

export function BytesGame({ info, progress, play, again, leave }: GameProps) {
  // Em "Ver como a pessoa", a partida guardada é a de quem está vendo: não lê nem grava.
  const viewing = useViewing();
  const [{ tiles, score }, setState] = useState(() => (viewing ? freshBytes() : loadBytes()));
  const saveBytes = viewing ? () => {} : storeBytes;
  const [over, setOver] = useState(false);
  const finish = (final: number) => { play({ xp: Math.min(60, Math.round(final / 40)), end: { score: final } }); saveBytes(null); setOver(true); };
  const swipe = useSwipe((dir) => {
    if (over) return;
    const next = slide(tiles, dir);
    if (!next.moved) return;
    const top = Math.max(...next.tiles.map((t) => t.value));
    if (next.gained) tapFeedback();
    if (top >= 32 && top > Math.max(...tiles.map((t) => t.value))) play({ xp: Math.log2(top) * 2 });
    const state = { tiles: addByte(next.tiles), score: score + next.gained };
    setState(state);
    if (bytesStuck(state.tiles)) finish(state.score); else saveBytes(state);
  }, { repeat: false, step: 24 });
  const top = Math.max(...tiles.map((t) => t.value));
  return (
    <>
      <div className="time-bar"><span className="tutor-count">Maior: {byteLabel(top)}</span><strong>{score} pontos</strong></div>
      <div className="bytes no-pull" {...swipe} role="application" aria-label={`Tabuleiro. Maior peça: ${top}. ${score} pontos`}>
        {Array.from({ length: BYTE_SIZE ** 2 }, (_, i) => <span key={`c${i}`} className="byte-cell" />)}
        {[...tiles].sort((a, b) => a.id - b.id).map((t) => (
          <span key={t.id} className="byte-tile" style={{ transform: `translate(${(t.at % BYTE_SIZE) * 100}%, ${Math.floor(t.at / BYTE_SIZE) * 100}%)` }}>
            <b key={t.value} className={t.merged ? 'merged' : 'new'} style={vars({ '--heat': Math.min(1, Math.log2(t.value) / 11) })}>{byteLabel(t.value)}</b>
          </span>
        ))}
      </div>
      {over
        ? <Result title={`${score} pontos`} text={`Você chegou a ${top}, que é 2 elevado a ${Math.log2(top)}. ${bestText(info, progress) ?? ''}`} again={again} leave={leave} />
        : (
          <>
            <p className="tutor-hint center">Deslize para juntar números iguais. Meta: 1K (1024).</p>
            <div className="tutor-actions board-tools"><button type="button" className="toolbar-btn" onClick={() => { const state = freshBytes(); saveBytes(state); setState(state); }}>Recomeçar</button></div>
          </>
        )}
    </>
  );
}

/* Python */
export function SnakeGame({ info, progress, play, again, leave }: GameProps) {
  const [snake, setSnake] = useState<Snake>(startSnake);
  const [running, setRunning] = useState(false);
  // Até duas curvas na fila: dá para fazer um "U" rápido sem perder toque.
  const turns = useRef<Dir[]>([]);
  const swipe = useSwipe((dir) => {
    if (snake.dead) return;
    // Tecla segurada repete a mesma direção: não ocupa a fila.
    if (turns.current.length < 2 && dir !== (turns.current.at(-1) ?? snake.dir)) turns.current.push(dir);
    if (!running) setRunning(true);
  }, { step: 20 });
  const report = useRef(play);
  report.current = play;
  useEffect(() => {
    if (!running || snake.dead) return;
    const timer = window.setTimeout(() => {
      const next = stepSnake(snake, turns.current.shift() ?? snake.dir);
      if (next.score > snake.score) { tapFeedback(); report.current({ xp: 2 }); }
      if (next.dead) report.current({ end: { score: next.score } });
      setSnake(next);
    }, Math.max(80, 175 - snake.score * 4));
    return () => window.clearTimeout(timer);
  }, [running, snake]);
  useEffect(() => {
    const pause = () => { if (document.hidden) setRunning(false); };
    document.addEventListener('visibilitychange', pause);
    return () => document.removeEventListener('visibilitychange', pause);
  }, []);
  const unit = 100 / SNAKE_SIZE;
  const place = (at: number) => ({ left: `${(at % SNAKE_SIZE) * unit}%`, top: `${Math.floor(at / SNAKE_SIZE) * unit}%`, width: `${unit}%`, height: `${unit}%` });
  return (
    <>
      <div className="time-bar"><span className="tutor-count">{bestText(info, progress)}</span><strong>{snake.score} {snake.score === 1 ? 'byte' : 'bytes'}</strong></div>
      <div className={`snake no-pull${snake.dead ? ' dead' : ''}`} {...swipe} role="application" aria-label={`Cobrinha. ${snake.score} bytes`}>
        {snake.food >= 0 && <span className="snake-food" style={place(snake.food)}><b>{snake.score % 2}</b></span>}
        {snake.body.map((at, i) => <span key={i} className={i === 0 ? `snake-head d${snake.dir}` : 'snake-body'} style={{ ...place(at), opacity: 1 - (i / snake.body.length) * 0.5 }}>{i === 0 && <i />}</span>)}
        {!running && !snake.dead && <p className="snake-start">{snake.score ? 'Pausado. Deslize para continuar' : 'Deslize ou use as setas para começar'}</p>}
      </div>
      {snake.dead && <Result title={`${snake.score} ${snake.score === 1 ? 'byte' : 'bytes'}`} text={bestText(info, progress)} again={again} leave={leave} />}
    </>
  );
}

/* Bug minado */
const HOLD_MS = 380;

function FieldBoard({ level, win, won }: { level: number; win: (note?: string) => void; won: boolean }) {
  const field = FIELDS[level];
  const cells = field.rows * field.cols;
  const [bugs, setBugs] = useState<Set<number>>(new Set());
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [flags, setFlags] = useState<Set<number>>(new Set());
  const [flagging, setFlagging] = useState(false);
  const [hit, setHit] = useState<number | null>(null);
  const hold = useRef<{ at: number; timer: number } | null>(null);
  const over = won || hit !== null;
  const reveal = (targets: number[]) => {
    const hidden = bugs.size ? bugs : hideBugs(field, targets[0]);
    if (!bugs.size) setBugs(hidden);
    const next = targets.reduce((now, at) => openField(at, field, hidden, now, flags), open as ReadonlySet<number>) as Set<number>;
    setOpen(next);
    const boom = targets.find((at) => next.has(at) && hidden.has(at));
    if (boom !== undefined) { setHit(boom); return; }
    if (next.size === cells - field.bugs) win('Nenhum bug foi para produção.');
  };
  const flag = (at: number) => {
    if (over || open.has(at)) return;
    tapFeedback();
    const next = new Set(flags);
    if (!next.delete(at)) next.add(at);
    setFlags(next);
  };
  const tap = (at: number) => {
    if (over) return;
    if (open.has(at)) {
      // Número com todas as bandeiras em volta: abre o resto.
      const near = fieldAround(at, field);
      if (near.filter((n) => flags.has(n)).length === bugsNear(at, field, bugs) && near.some((n) => !open.has(n) && !flags.has(n))) reveal(near.filter((n) => !flags.has(n)));
      return;
    }
    if (flagging) flag(at); else if (!flags.has(at)) reveal([at]);
  };
  const drop = () => { if (hold.current) window.clearTimeout(hold.current.timer); hold.current = null; };
  const down = (event: PointerEvent) => {
    const at = cellUnder(event);
    if (at === null) return;
    if (event.button === 2) { flag(at); return; }
    if (event.button !== 0) return;
    hold.current = { at, timer: window.setTimeout(() => { hold.current = null; flag(at); }, HOLD_MS) };
  };
  const up = (event: PointerEvent) => { const at = hold.current?.at; drop(); if (at !== undefined && at === cellUnder(event)) tap(at); };
  return (
    <>
      <p className="tutor-hint center">O número diz quantos bugs há em volta. Segure para pôr bandeira.</p>
      <div className="mines" style={vars({ '--cols': field.cols })} onPointerDown={down} onPointerUp={up} onPointerCancel={drop} onPointerLeave={drop} onContextMenu={(event) => event.preventDefault()}>
        {Array.from({ length: cells }, (_, at) => {
          const bug = over && bugs.has(at);
          const shown = open.has(at) && !bugs.has(at);
          const near = shown ? bugsNear(at, field, bugs) : 0;
          return (
            <button key={at} type="button" data-at={at} className={`mine-cell${shown ? ` open n${near}` : ''}${bug ? ' bug' : ''}${hit === at ? ' hit' : ''}`}
              aria-label={`Linha ${Math.floor(at / field.cols) + 1}, coluna ${(at % field.cols) + 1}: ${bug ? 'bug' : shown ? near || 'vazia' : flags.has(at) ? 'bandeira' : 'fechada'}`}
              onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); tap(at); } }}>
              {bug ? <svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="13" rx="5" ry="6" /><path d="M12 7v12M7 11H3M17 11h4M7.5 16 4 18M16.5 16 20 18M9 7 7 4M15 7l2-3" /></svg>
                : shown ? near || '' : flags.has(at) ? <svg className="flag" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 21V4l11 4.5L7 13" /></svg> : ''}
            </button>
          );
        })}
      </div>
      {hit !== null && <div className="tutor-verdict no" role="status"><strong><Icon name="i-close" />Esse bug foi para produção</strong><button type="button" className="primary-btn" autoFocus
        onClick={() => { setBugs(new Set()); setOpen(new Set()); setFlags(new Set()); setHit(null); }}>Tentar de novo</button></div>}
      {!over && (
        <div className="tutor-actions board-tools">
          <span className="tutor-count">{field.bugs - flags.size} bugs</span>
          <div className="brush" role="group" aria-label="O que o toque faz">
            <button type="button" className={flagging ? '' : 'on'} aria-pressed={!flagging} onClick={() => setFlagging(false)}>Abrir</button>
            <button type="button" className={flagging ? 'on' : ''} aria-pressed={flagging} onClick={() => setFlagging(true)}>Bandeira</button>
          </div>
        </div>
      )}
    </>
  );
}
export const FieldGame = (props: GameProps) => <Levels {...props} names={FIELDS.map((f) => f.name)}>{(level, win, won) => <FieldBoard level={level} win={win} won={won} />}</Levels>;
