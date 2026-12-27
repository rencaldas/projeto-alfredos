import { useEffect, useMemo, useRef, useState } from 'react';
import {
  HANOI_DISCS, LIGHTS_LEVELS, ROBOT_LEVELS, gateText, gateValue, hanoiMin, hanoiMove, hanoiStart, isSorted, makeCircuit, makeLights, makeSwaps, minSwaps, pressLight,
  robotStart, runRobot, type Move, type Switches
} from '../../lib/tutor/jogos';
import { tapFeedback } from '../../lib/native';
import { Icon } from '../ui';
import { Levels, Lives, Result, RoundBar, Verdict, bestText, type GameProps } from './play';

type Win = (note?: string) => void;

const MOVES: { move: Move; label: string; path: string }[] = [
  { move: 'F', label: 'Andar', path: 'M12 20V5M6 11l6-6 6 6' },
  { move: 'L', label: 'Virar à esquerda', path: 'M18 20v-6a5 5 0 0 0-5-5H5M9 5 5 9l4 4' },
  { move: 'R', label: 'Virar à direita', path: 'M6 20v-6a5 5 0 0 1 5-5h8M15 5l4 4-4 4' },
  { move: 'P', label: 'Chamar P1', path: '' }
];
const MoveIcon = ({ move }: { move: Move }) => (move === 'P' ? <b>P1</b> : <svg viewBox="0 0 24 24" aria-hidden="true"><path d={MOVES.find((m) => m.move === move)!.path} /></svg>);
const moveLabel = (move: Move) => MOVES.find((m) => m.move === move)!.label;

function RobotBoard({ level, win, won }: { level: number; win: Win; won: boolean }) {
  const { map, main: mainSize, proc: procSize, hint } = ROBOT_LEVELS[level];
  const [main, setMain] = useState<Move[]>([]);
  const [proc, setProc] = useState<Move[]>([]);
  const [target, setTarget] = useState<'main' | 'proc'>('main');
  const [run, setRun] = useState<ReturnType<typeof runRobot> | null>(null);
  const [frame, setFrame] = useState(0);
  const [note, setNote] = useState('');
  const finish = useRef(win);
  finish.current = win;

  // Um laço sem fim só precisa ser mostrado por alguns passos.
  const frames = run ? (run.looped ? Math.min(run.steps.length, 24) : run.steps.length) : 0;
  useEffect(() => {
    if (!run) return;
    const timer = window.setTimeout(() => {
      if (frame < frames) { setFrame(frame + 1); return; }
      if (run.won) { finish.current(`Seu programa usou ${main.length + proc.length} comandos.`); return; }
      setRun(null);
      setNote(run.looped ? 'O programa entrou em laço infinito. Mude algum comando.' : 'O robô parou antes de pegar todas as estrelas.');
    }, frame < frames ? 230 : 450);
    return () => window.clearTimeout(timer);
  }, [run, frame, frames, main.length, proc.length]);

  const start = robotStart(map);
  const now = run && frame > 0 ? run.steps[frame - 1] : null;
  const robot = now ?? start;
  const running = run !== null;
  const lists = { main: { code: main, set: setMain, size: mainSize, name: 'Programa' }, proc: { code: proc, set: setProc, size: procSize, name: 'P1' } };
  const add = (move: Move) => {
    const { code, set, size } = lists[target];
    if (running || code.length >= size) return;
    set([...code, move]);
    setNote('');
  };
  const cols = map[0].length;
  return (
    <>
      <p className="tutor-hint">{hint}</p>
      <div className="robot-map" style={{ '--cols': cols, '--rows': map.length } as React.CSSProperties} role="img" aria-label={`Mapa. Faltam ${now ? now.stars.length : start.stars.length} estrelas.`}>
        {map.flatMap((line, row) => [...line].map((cell, col) => {
          const star = (now ? now.stars : start.stars).includes(`${row},${col}`);
          return <span key={`${row},${col}`} className={cell === '#' ? 'wall' : 'floor'}>{star && <Icon name="i-star" />}</span>;
        }))}
        <span className="robot" style={{ transform: `translate(${robot.col * 100}%, ${robot.row * 100}%)` }}>
          <svg viewBox="0 0 24 24" aria-hidden="true" style={{ transform: `rotate(${robot.dir * 90}deg)` }}><path d="M12 3 20 20 12 16 4 20Z" /></svg>
        </span>
      </div>
      {(['main', 'proc'] as const).filter((key) => lists[key].size > 0).map((key) => {
        const { code, set, size, name } = lists[key];
        return (
          <div key={key} className={`robot-list${target === key && procSize > 0 ? ' on' : ''}`}>
            {procSize > 0
              ? <button type="button" className="robot-name" aria-pressed={target === key} onClick={() => setTarget(key)}>{name}</button>
              : <span className="robot-name">{name}</span>}
            <div className="robot-slots">
              {Array.from({ length: size }, (_, i) => (code[i]
                ? <button key={i} type="button" disabled={running} className={`slot full${now?.from === key && now.index === i ? ' now' : ''}`} aria-label={`Tirar ${moveLabel(code[i])}`} onClick={() => set(code.filter((_, at) => at !== i))}><MoveIcon move={code[i]} /></button>
                : <button key={i} type="button" className="slot" aria-label={`Vaga ${i + 1} de ${name}`} onClick={() => setTarget(key)} />))}
            </div>
          </div>
        );
      })}
      {!won && (
        <>
          <div className="robot-moves">
            {MOVES.filter(({ move }) => move !== 'P' || procSize > 0).map(({ move, label }) => (
              <button key={move} type="button" className="slot full" disabled={running || lists[target].code.length >= lists[target].size} aria-label={label} title={label} onClick={() => add(move)}><MoveIcon move={move} /></button>
            ))}
          </div>
          <div className="tutor-actions">
            {running
              ? <button type="button" className="toolbar-btn" onClick={() => setRun(null)}>Parar</button>
              : <button type="button" className="primary-btn" disabled={main.length === 0} onClick={() => { setNote(''); setFrame(0); setRun(runRobot(map, main, proc)); }}>Rodar</button>}
            <button type="button" className="toolbar-btn" disabled={running || main.length + proc.length === 0} onClick={() => { setMain([]); setProc([]); setNote(''); }}>Limpar</button>
            <span className="tutor-hint" role="status">{note || 'Toque num comando já colocado para tirar.'}</span>
          </div>
        </>
      )}
    </>
  );
}

export function RobotGame(props: GameProps) {
  return <Levels {...props} names={ROBOT_LEVELS.map((l) => l.name)}>{(level, win, won) => <RobotBoard level={level} win={win} won={won} />}</Levels>;
}

export function CircuitGame(props: GameProps) {
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [round, setRound] = useState(0);
  const [circuit, setCircuit] = useState(() => makeCircuit(0));
  const [on, setOn] = useState<Switches>({});
  const [lit, setLit] = useState<boolean | null>(null);
  const [over, setOver] = useState(false);
  const values = Object.fromEntries(circuit.names.map((name) => [name, on[name] ?? false]));
  const test = () => {
    const ok = gateValue(circuit.gate, values);
    tapFeedback();
    setLit(ok);
    if (ok) { setScore(score + 1); props.play({ xp: 8 + circuit.names.length }); } else setLives(lives - 1);
  };
  const next = () => {
    if (lives === 0) { props.play({ end: { score } }); setOver(true); return; }
    setLit(null);
    if (!lit) return;
    setRound(round + 1);
    setCircuit(makeCircuit(round + 1));
    setOn({});
  };
  if (over) return <Result title={score === 1 ? '1 lâmpada acesa' : `${score} lâmpadas acesas`} text={bestText(props.info, props.progress)} again={props.again} leave={props.leave} />;
  return (
    <>
      <Lives lives={lives} score={score} />
      <div className={`circuit${lit ? ' lit' : lit === false ? ' dark' : ''}`}>
        <svg className="bulb" viewBox="0 0 24 24" role="img" aria-label={lit ? 'Lâmpada acesa' : 'Lâmpada apagada'}><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.7 10.7c.7.6 1.2 1.4 1.2 2.3h5c0-.9.5-1.7 1.2-2.3A6 6 0 0 0 12 3Z" /></svg>
        <code>{gateText(circuit.gate)}</code>
      </div>
      <p className="tutor-hint">Ligue as chaves para a expressão dar true. && é E, || é OU, ^ é um ou outro (nunca os dois), ! inverte.</p>
      <div className="switches">
        {circuit.names.map((name) => (
          <button key={name} type="button" className={`switch-key${values[name] ? ' on' : ''}`} aria-pressed={values[name]} disabled={lit !== null} onClick={() => setOn({ ...values, [name]: !values[name] })}>
            <strong>{name}</strong><span>{String(values[name])}</span>
          </button>
        ))}
      </div>
      {lit === null
        ? <div className="tutor-actions"><button type="button" className="primary-btn" onClick={test}>Ligar a energia</button></div>
        : <Verdict ok={lit} title={lit ? 'Acendeu!' : 'Continuou apagada'} action={lives === 0 ? 'Ver resultado' : lit ? 'Próxima' : 'Tentar de novo'} onNext={next}>{lit ? undefined : 'Com essas chaves, a expressão dá false. Resolva primeiro o que está entre parênteses.'}</Verdict>}
    </>
  );
}

function LightsBoard({ level, win, won }: { level: number; win: Win; won: boolean }) {
  const { size, grid: first, answer } = useMemo(() => makeLights(level), [level]);
  const [grid, setGrid] = useState(first);
  const [taps, setTaps] = useState(0);
  const press = (at: number) => {
    if (won) return;
    const next = pressLight(grid, size, at);
    setGrid(next);
    setTaps(taps + 1);
    if (!next.some(Boolean)) win(`Você usou ${taps + 1} ${taps === 0 ? 'toque' : 'toques'}. Dá para fazer em ${answer.length}${taps + 1 < answer.length ? ', ou até menos, como você provou' : ''}.`);
  };
  return (
    <>
      <p className="tutor-hint">Cada toque inverte a luz e as vizinhas. Apague todas.</p>
      <div className="lights" style={{ '--cols': size } as React.CSSProperties}>
        {grid.map((on, i) => <button key={i} type="button" className={on ? 'on' : ''} aria-label={`Linha ${Math.floor(i / size) + 1}, coluna ${(i % size) + 1}: ${on ? 'acesa' : 'apagada'}`} onClick={() => press(i)} />)}
      </div>
      <div className="tutor-actions">
        <span className="tutor-count">{taps} {taps === 1 ? 'toque' : 'toques'}</span>
        {!won && <button type="button" className="toolbar-btn" disabled={taps === 0} onClick={() => { setGrid(first); setTaps(0); }}>Recomeçar</button>}
      </div>
    </>
  );
}

export function LightsGame(props: GameProps) {
  return <Levels {...props} names={LIGHTS_LEVELS.map(([size], i) => `Sala ${i + 1} (${size} × ${size})`)}>{(level, win, won) => <LightsBoard level={level} win={win} won={won} />}</Levels>;
}

function HanoiBoard({ discs, win, won }: { discs: number; win: Win; won: boolean }) {
  const [pegs, setPegs] = useState(() => hanoiStart(discs));
  const [held, setHeld] = useState<number | null>(null);
  const [count, setCount] = useState(0);
  const [note, setNote] = useState('');
  const min = hanoiMin(discs);
  const tap = (peg: number) => {
    if (won) return;
    setNote('');
    if (held === null) { if (pegs[peg].length) setHeld(peg); return; }
    setHeld(null);
    if (held === peg) return;
    const next = hanoiMove(pegs, held, peg);
    if (!next) { setNote('Um disco maior não pode ficar em cima de um menor.'); return; }
    setPegs(next);
    setCount(count + 1);
    if (next[2].length === discs) {
      win(count + 1 === min ? `Perfeito: ${min} jogadas é o mínimo (2ⁿ - 1).` : `Você usou ${count + 1} jogadas. O mínimo é ${min}: mova a pilha de cima para o meio, o maior para o fim e repita.`);
    }
  };
  return (
    <>
      <p className="tutor-hint">Leve a torre para o último pino. Nunca um disco maior sobre um menor.</p>
      <div className="hanoi">
        {pegs.map((peg, i) => (
          <button key={i} type="button" className={`peg${held === i ? ' held' : ''}`} onClick={() => tap(i)}
            aria-label={`Pino ${i + 1}: ${peg.length ? `discos ${[...peg].reverse().join(', ')}` : 'vazio'}${held === i ? ', disco na mão' : ''}`}>
            {[...peg].reverse().map((disc) => <span key={disc} className="disc" style={{ width: `${26 + (disc / discs) * 66}%`, '--tone': disc / discs } as React.CSSProperties} />)}
          </button>
        ))}
      </div>
      <div className="tutor-actions">
        <span className="tutor-count">{count} {count === 1 ? 'jogada' : 'jogadas'} (mínimo: {min})</span>
        {!won && <button type="button" className="toolbar-btn" disabled={count === 0} onClick={() => { setPegs(hanoiStart(discs)); setHeld(null); setCount(0); setNote(''); }}>Recomeçar</button>}
        <span className="tutor-hint" role="status">{note}</span>
      </div>
    </>
  );
}

export function HanoiGame(props: GameProps) {
  return <Levels {...props} names={HANOI_DISCS.map((n) => `${n} discos`)}>{(level, win, won) => <HanoiBoard discs={HANOI_DISCS[level]} win={win} won={won} />}</Levels>;
}

const SWAP_SIZES = [4, 5, 6, 7, 8];

export function SwapsGame(props: GameProps) {
  const [step, setStep] = useState(0);
  const [first, setFirst] = useState(() => makeSwaps(SWAP_SIZES[0]));
  const [list, setList] = useState(first);
  const [held, setHeld] = useState<number | null>(null);
  const [count, setCount] = useState(0);
  const [marks, setMarks] = useState<boolean[]>([]);
  const [over, setOver] = useState(false);
  const min = minSwaps(first);
  const sorted = marks.length > step;
  const right = marks.filter(Boolean).length;
  const tap = (at: number) => {
    if (sorted) return;
    if (held === null) { setHeld(at); return; }
    setHeld(null);
    if (held === at) return;
    const next = [...list];
    [next[held], next[at]] = [next[at], next[held]];
    setList(next);
    setCount(count + 1);
    if (!isSorted(next)) return;
    const ok = count + 1 === min;
    tapFeedback();
    props.play({ xp: ok ? 12 : 4 });
    setMarks([...marks, ok]);
  };
  const next = () => {
    if (step === SWAP_SIZES.length - 1) { props.play({ end: { score: right } }); setOver(true); return; }
    const fresh = makeSwaps(SWAP_SIZES[step + 1]);
    setStep(step + 1); setFirst(fresh); setList(fresh); setCount(0);
  };
  if (over) return <Result title={`${right} de ${SWAP_SIZES.length} no mínimo`} text={bestText(props.info, props.progress)} again={props.again} leave={props.leave} />;
  return (
    <>
      <RoundBar step={step} total={SWAP_SIZES.length} combo={0} marks={marks} />
      <h2 className="tutor-ask">Ordene do menor para o maior com {min} trocas</h2>
      <p className="tutor-hint">Toque em dois números para trocá-los de lugar.</p>
      <div className="swap-row">
        {list.map((n, i) => (
          <button key={n} type="button" className={`${held === i ? 'held' : ''}${sorted ? ' ok' : ''}`} aria-pressed={held === i} aria-label={`${n}, posição ${i + 1}`} onClick={() => tap(i)}>
            <i style={{ height: `${10 + (n / 30) * 90}%` }} aria-hidden="true" /><strong>{n}</strong>
          </button>
        ))}
      </div>
      <div className="tutor-actions">
        <span className="tutor-count">{count} {count === 1 ? 'troca' : 'trocas'}</span>
        {!sorted && <button type="button" className="toolbar-btn" disabled={count === 0} onClick={() => { setList(first); setCount(0); setHeld(null); }}>Recomeçar</button>}
      </div>
      {sorted && (
        <Verdict ok={marks[step]} title={marks[step] ? 'No mínimo!' : `Ordenou em ${count}, dava em ${min}`} action={step === SWAP_SIZES.length - 1 ? 'Ver resultado' : 'Próxima'} onNext={next}>
          O segredo: ponha a cada troca pelo menos um número na posição final. É a ideia do selection sort.
        </Verdict>
      )}
    </>
  );
}
