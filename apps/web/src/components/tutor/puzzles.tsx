import { useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import type { Dir } from '../../lib/tutor/jogos';
import {
  DEPOT_LEVELS, NET_LEVELS, PICTURES, TUBE_LEVELS, TUBE_SIZE, WIRE_LEVELS, clueOf, colOf, depotSolved, dragWire, grabWire, makeNet, makeTubes, makeWires, netPower, pictureGrid,
  pour, push, readDepot, rowOf, spin, tubeDone, tubesSolved, wireDone, wiresSolved, type DepotState, type Paths, type Tubes
} from '../../lib/tutor/puzzles';
import { tapFeedback } from '../../lib/native';
import { Icon } from '../ui';
import { cellUnder, useSwipe } from './gestos';
import { Levels, type GameProps } from './play';

interface BoardProps { level: number; win: (note?: string) => void; won: boolean }
const phases = (count: number) => Array.from({ length: count }, (_, i) => `Fase ${i + 1}`);
const COLORS = ['#ff5d6c', '#3fa9ff', '#ffd23f', '#35d07f', '#b57bff', '#ff9a3c', '#2fe0d6', '#ff8fd0', '#c9d3e6'];
const LETTERS = 'ABCDEFGHI';
const vars = (values: Record<string, string | number>) => values as CSSProperties;

function Tools({ onUndo, onReset, children }: { onUndo?: () => void; onReset?: () => void; children?: React.ReactNode }) {
  return (
    <div className="tutor-actions board-tools">
      {children}
      {onUndo && <button type="button" className="toolbar-btn" onClick={onUndo}>Desfazer</button>}
      {onReset && <button type="button" className="toolbar-btn" onClick={onReset}>Recomeçar</button>}
    </div>
  );
}

/* Rede */
function NetBoard({ level, win, won }: BoardProps) {
  const net = useMemo(() => makeNet(level), [level]);
  const [turns, setTurns] = useState(net.turns);
  const [taps, setTaps] = useState(0);
  const on = netPower(net, turns);
  const turn = (at: number) => {
    if (won) return;
    const next = turns.map((n, i) => (i === at ? n + 1 : n));
    setTurns(next);
    setTaps(taps + 1);
    if (netPower(net, next).size === net.cells.length) win(`Rede no ar com ${taps + 1} giros.`);
  };
  return (
    <>
      <p className="tutor-hint center">Gire as peças e ligue todos ao servidor.</p>
      <div className="net-board" style={vars({ '--cols': net.size })}>
        {net.cells.map((mask, at) => {
          const leaf = [1, 2, 4, 8].includes(mask);
          const live = on.has(at);
          return (
            <button key={at} type="button" className={`net-cell${live ? ' on' : ''}`} onClick={() => turn(at)}
              aria-label={`${at === net.server ? 'Servidor' : leaf ? 'Computador' : 'Cabo'}, saídas ${['cima', 'direita', 'baixo', 'esquerda'].filter((_, i) => spin(mask, turns[at]) & (1 << i)).join(', ')}, ${live ? 'ligado' : 'desligado'}`}>
              <svg viewBox="0 0 40 40" aria-hidden="true">
                <g className="cable" style={{ transform: `rotate(${turns[at] * 90}deg)` }}>
                  {mask & 1 ? <path d="M20 20V0" /> : null}{mask & 2 ? <path d="M20 20H40" /> : null}{mask & 4 ? <path d="M20 20V40" /> : null}{mask & 8 ? <path d="M20 20H0" /> : null}
                </g>
                {at === net.server
                  ? <g className="node server"><rect x="10" y="9" width="20" height="22" rx="3" /><path d="M14 16h12M14 23h12" /></g>
                  : leaf && <g className="node"><rect x="11" y="12" width="18" height="13" rx="2" /><path d="M16 29h8" /></g>}
              </svg>
            </button>
          );
        })}
      </div>
      <Tools><span className="tutor-count">{on.size} de {net.cells.length} ligados</span></Tools>
    </>
  );
}
export const NetGame = (props: GameProps) => <Levels {...props} names={phases(NET_LEVELS)}>{(level, win, won) => <NetBoard level={level} win={win} won={won} />}</Levels>;

/* Fios */
function WireBoard({ level, win, won }: BoardProps) {
  const wires = useMemo(() => makeWires(level), [level]);
  const { size, ends } = wires;
  const [paths, setPaths] = useState<Paths>(() => ends.map(() => []));
  // O dedo anda mais rápido que o React desenha: a última versão fica aqui.
  const live = useRef(paths);
  const held = useRef<number | null>(null);
  const save = (next: Paths) => { live.current = next; setPaths(next); };
  const down = (event: PointerEvent) => {
    const at = cellUnder(event);
    if (won || at === null) return;
    const grab = grabWire(wires, live.current, at);
    if (!grab) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    held.current = grab.wire;
    save(grab.paths);
  };
  const move = (event: PointerEvent) => {
    const wire = held.current;
    const at = wire === null || won ? null : cellUnder(event);
    if (wire === null || at === null) return;
    const next = dragWire(wires, live.current, wire, at);
    if (next === live.current) return;
    if (!wireDone(wires, live.current, wire) && wireDone(wires, next, wire)) tapFeedback();
    save(next);
    if (wiresSolved(wires, next)) { held.current = null; win(); }
  };
  const up = () => { held.current = null; };
  const done = ends.filter((_, wire) => wireDone(wires, paths, wire)).length;
  const filled = paths.reduce((sum, path) => sum + path.length, 0);
  const x = (at: number) => (at % size) + 0.5;
  const y = (at: number) => Math.floor(at / size) + 0.5;
  return (
    <>
      <p className="tutor-hint center">Arraste para ligar as letras iguais. Preencha tudo, sem cruzar.</p>
      <div className="wire-board no-pull" style={vars({ '--cols': size })} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        role="application" aria-label={`Grade ${size} por ${size} com ${ends.length} pares para ligar arrastando`}>
        {Array.from({ length: size * size }, (_, at) => {
          const wire = paths.findIndex((path) => path.includes(at));
          return <span key={at} data-at={at} style={wire >= 0 ? { background: `color-mix(in srgb, ${COLORS[wire]} 22%, #111827)` } : undefined} />;
        })}
        <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
          {paths.map((path, wire) => path.length > 1 && <polyline key={wire} points={path.map((at) => `${x(at)},${y(at)}`).join(' ')} stroke={COLORS[wire]} />)}
          {ends.flatMap((pair, wire) => pair.map((at) => (
            <g key={at}><circle cx={x(at)} cy={y(at)} r=".34" fill={COLORS[wire]} /><text x={x(at)} y={y(at)} dy=".12">{LETTERS[wire]}</text></g>
          )))}
        </svg>
      </div>
      <Tools onReset={won || filled === 0 ? undefined : () => save(ends.map(() => []))}>
        <span className="tutor-count" role="status">{done === ends.length && !won ? `Ligou tudo! Faltam ${size * size - filled} casas vazias` : `${done} de ${ends.length} ligados`}</span>
      </Tools>
    </>
  );
}
export const WireGame = (props: GameProps) => <Levels {...props} names={phases(WIRE_LEVELS)}>{(level, win, won) => <WireBoard level={level} win={win} won={won} />}</Levels>;

/* Pilhas */
function TubeBoard({ level, win, won }: BoardProps) {
  const start = useMemo(() => makeTubes(level), [level]);
  const [history, setHistory] = useState<Tubes[]>([start]);
  const [held, setHeld] = useState<number | null>(null);
  const [shake, setShake] = useState<number | null>(null);
  const tubes = history[history.length - 1];
  const tap = (at: number) => {
    if (won) return;
    setShake(null);
    if (held === null) { if (tubes[at].length && !tubeDone(tubes[at])) setHeld(at); return; }
    if (held === at) { setHeld(null); return; }
    const next = pour(tubes, held, at);
    // Toque numa pilha que não aceita: passa a segurar ela, que costuma ser a intenção.
    if (!next) { setShake(at); setHeld(tubes[at].length && !tubeDone(tubes[at]) ? at : null); return; }
    setHeld(null);
    setHistory([...history, next]);
    if (tubeDone(next[at])) tapFeedback();
    if (tubesSolved(next)) win(`Resolvido em ${history.length} jogadas.`);
  };
  return (
    <>
      <p className="tutor-hint center">Uma cor em cada pilha. Só o topo se move, e só para cima da mesma cor.</p>
      <div className="tube-board" style={vars({ '--cols': Math.min(6, Math.ceil(tubes.length / (tubes.length > 6 ? 2 : 1))) })}>
        {tubes.map((tube, at) => (
          <button key={at} type="button" className={`tube${held === at ? ' held' : ''}${tubeDone(tube) ? ' done' : ''}${shake === at ? ' shake' : ''}`} onClick={() => tap(at)}
            aria-label={`Pilha ${at + 1}${tube.length ? `, do topo: ${[...tube].reverse().map((c) => LETTERS[c]).join(', ')}` : ', vazia'}${held === at ? ', na mão' : ''}`}>
            {Array.from({ length: TUBE_SIZE }, (_, i) => TUBE_SIZE - 1 - i).map((i) => (
              <span key={i} className={tube[i] === undefined ? '' : `full${i === tube.length - 1 ? ' top' : ''}`} style={tube[i] === undefined ? undefined : { background: COLORS[tube[i]] }}>{tube[i] === undefined ? '' : LETTERS[tube[i]]}</span>
            ))}
          </button>
        ))}
      </div>
      <Tools onUndo={won || history.length < 2 ? undefined : () => { setHistory(history.slice(0, -1)); setHeld(null); }}
        onReset={won || history.length < 2 ? undefined : () => { setHistory([start]); setHeld(null); }}>
        <span className="tutor-count">{history.length - 1} {history.length === 2 ? 'jogada' : 'jogadas'}</span>
      </Tools>
    </>
  );
}
export const TubeGame = (props: GameProps) => <Levels {...props} names={phases(TUBE_LEVELS)}>{(level, win, won) => <TubeBoard level={level} win={win} won={won} />}</Levels>;

/* Deploy */
function DepotBoard({ level, win, won }: BoardProps) {
  const { depot, start } = useMemo(() => readDepot(DEPOT_LEVELS[level]), [level]);
  const [history, setHistory] = useState<DepotState[]>([start]);
  const state = history[history.length - 1];
  const go = (next: DepotState | null) => {
    if (!next || won) return;
    setHistory([...history, next]);
    if (next.boxes === state.boxes) return;
    if (next.boxes.some((box, i) => box !== state.boxes[i] && depot.goals.has(box))) tapFeedback();
    if (depotSolved(depot, next)) win('Tudo publicado!');
  };
  /** Toque: anda até lá se houver caminho livre; numa caixa ao lado, empurra. */
  const tap = (event: PointerEvent) => {
    const at = cellUnder(event);
    if (at === null || at === state.me) return;
    const near = ([0, 1, 2, 3] as Dir[]).map((dir) => push(depot, state, dir)).find((next) => next?.me === at);
    if (near) { go(near); return; }
    const seen = new Set([state.me]);
    for (const me of seen) for (const dir of [0, 1, 2, 3] as Dir[]) {
      const next = push(depot, { ...state, me }, dir);
      if (next && next.boxes === state.boxes) seen.add(next.me);
    }
    if (seen.has(at)) go({ ...state, me: at });
  };
  const swipe = useSwipe((dir) => go(push(depot, state, dir)), { onTap: tap });
  const spot = (at: number) => ({ transform: `translate(${(at % depot.cols) * 100}%, ${Math.floor(at / depot.cols) * 100}%)` });
  return (
    <>
      <p className="tutor-hint center">Empurre os pacotes até as marcas. Deslize, toque ou use as setas.</p>
      <div className="depot no-pull" style={vars({ '--cols': depot.cols, '--rows': depot.rows })} {...swipe} role="application"
        aria-label={`${state.boxes.filter((box) => depot.goals.has(box)).length} de ${state.boxes.length} pacotes no lugar`}>
        {Array.from({ length: depot.rows * depot.cols }, (_, at) => <span key={at} data-at={at} className={depot.walls.has(at) ? 'wall' : depot.goals.has(at) ? 'goal' : 'floor'} />)}
        {state.boxes.map((box, i) => (
          <span key={i} className={`depot-piece box${depot.goals.has(box) ? ' ok' : ''}`} style={spot(box)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5Z" /><path d="M3 7.5 12 12l9-4.5M12 12v9" /></svg></span>
        ))}
        <span className="depot-piece me" style={spot(state.me)}><svg className="brand-logo" aria-hidden="true"><use href="#logo-alfredos" /></svg></span>
      </div>
      <Tools onUndo={won || history.length < 2 ? undefined : () => setHistory(history.slice(0, -1))} onReset={won || history.length < 2 ? undefined : () => setHistory([start])}>
        <span className="tutor-count">{history.length - 1} {history.length === 2 ? 'passo' : 'passos'}</span>
      </Tools>
    </>
  );
}
export const DepotGame = (props: GameProps) => <Levels {...props} names={phases(DEPOT_LEVELS.length)}>{(level, win, won) => <DepotBoard level={level} win={win} won={won} />}</Levels>;

/* Pixels: 0 vazio, 1 pintado, 2 marcado como vazio */
function PixelBoard({ level, win, won }: BoardProps) {
  const [name, rows] = PICTURES[level];
  const size = rows.length;
  const picture = useMemo(() => pictureGrid(level), [level]);
  const [grid, setGrid] = useState<number[]>(() => picture.map(() => 0));
  const [cross, setCross] = useState(false);
  const live = useRef(grid);
  const brush = useRef<{ from: number; to: number } | null>(null);
  const paint = (at: number) => {
    const { from, to } = brush.current!;
    if (live.current[at] !== from) return;
    live.current = live.current.map((cell, i) => (i === at ? to : cell));
    setGrid(live.current);
    if (picture.every((on, i) => on === (live.current[i] === 1))) { brush.current = null; win(`Era: ${name.toLowerCase()}.`); }
  };
  const down = (event: PointerEvent) => {
    const at = cellUnder(event);
    if (won || at === null) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const from = live.current[at];
    const mark = cross || event.button === 2 ? 2 : 1;
    brush.current = { from, to: from === mark ? 0 : mark };
    paint(at);
  };
  const move = (event: PointerEvent) => { const at = brush.current ? cellUnder(event) : null; if (at !== null && brush.current) paint(at); };
  const up = () => { brush.current = null; };
  const clue = (wanted: boolean[], have: number[], key: string, side: string) => {
    const numbers = clueOf(wanted);
    return <span key={key} className={`pixel-clue ${side}${clueOf(have.map((c) => c === 1)).join() === numbers.join() ? ' ok' : ''}`}>{numbers.map((n, i) => <b key={i}>{n}</b>)}</span>;
  };
  return (
    <>
      <p className="tutor-hint center">Os números dizem quantos quadrados seguidos pintar. Arraste para pintar vários.</p>
      <div className={`pixel-board no-pull${won ? ' won' : ''}`} style={vars({ '--cols': size })} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onContextMenu={(event) => event.preventDefault()} role="application" aria-label={`Desenho escondido de ${size} por ${size}`}>
        <span />
        {rows.map((_, col) => clue(colOf(picture, size, col), colOf(grid, size, col), `c${col}`, 'col'))}
        {rows.flatMap((_, row) => [
          clue(rowOf(picture, size, row), rowOf(grid, size, row), `r${row}`, 'row'),
          ...rowOf(grid, size, row).map((cell, col) => <span key={`${row}-${col}`} data-at={row * size + col} className={`pixel${cell === 1 ? ' on' : cell === 2 && !won ? ' x' : ''}${row % 5 === 4 && row < size - 1 ? ' line-b' : ''}${col % 5 === 4 && col < size - 1 ? ' line-r' : ''}`} />)
        ])}
      </div>
      {!won && (
        <Tools onReset={grid.some(Boolean) ? () => { live.current = picture.map(() => 0); setGrid(live.current); } : undefined}>
          <div className="brush" role="group" aria-label="Pincel">
            <button type="button" className={cross ? '' : 'on'} aria-pressed={!cross} onClick={() => setCross(false)}><i className="brush-fill" />Pintar</button>
            <button type="button" className={cross ? 'on' : ''} aria-pressed={cross} onClick={() => setCross(true)}><Icon name="i-close" />Marcar vazio</button>
          </div>
        </Tools>
      )}
    </>
  );
}
export const PixelGame = (props: GameProps) => <Levels {...props} names={phases(PICTURES.length)}>{(level, win, won) => <PixelBoard level={level} win={win} won={won} />}</Levels>;
