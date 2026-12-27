import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { GameInfo } from '../../lib/tutor/catalogo';
import { pickRound, type Play, type Progress } from '../../lib/tutor/progress';
import type { Topic } from '../../lib/tutor/types';
import { tapFeedback } from '../../lib/native';
import { Icon } from '../ui';

/** O que todo jogo recebe. `play` grava na hora; `again` recomeça do zero; `leave` volta para a lista. */
export interface GameProps {
  info: GameInfo;
  progress: Progress;
  play: (what: Play) => void;
  again: () => void;
  leave: () => void;
}

const KEYWORDS = /^(?:const|let|var|function|return|if|else|for|while|of|in|new|async|await|try|catch|finally|throw|break|continue|class|extends|public|typeof|def|print|not|and|or|with|as|None|True|False|echo|foreach|fn|null|undefined|true|false|SELECT|FROM|WHERE|GROUP|BY|ORDER|HAVING|JOIN|LEFT|INNER|ON|UPDATE|SET|DELETE|BEGIN|COMMIT|AS|DESC|COUNT|FROM|WORKDIR|COPY|RUN|CMD|interface|type|import|export)$/;
const COMMENT: Partial<Record<Topic, string>> = { Python: '#.*', Docker: '#.*', Linux: '#.*', SQL: '--.*', CSS: '\\/\\*.*?\\*\\/' };

/** Cores de editor, em uma linha de código. Só para leitura: não precisa entender a linguagem toda. */
export function Line({ text, topic }: { text: string; topic?: Topic }) {
  const parts = useMemo(() => {
    const comment = (topic && COMMENT[topic]) ?? '\\/\\/.*';
    const pattern = new RegExp(`(${comment})|("[^"]*"|'[^']*'|\`[^\`]*\`)|(___)|(\\b\\d+(?:\\.\\d+)?\\b)|([A-Za-z_$][\\w$]*)`, 'g');
    const out: ReactNode[] = [];
    let last = 0;
    for (const found of text.matchAll(pattern)) {
      const kind = found[1] ? 'c' : found[2] ? 's' : found[3] ? 'gap' : found[4] ? 'n' : KEYWORDS.test(found[0]) ? 'k' : '';
      if (!kind) continue;
      out.push(text.slice(last, found.index), <span key={found.index} className={`tk-${kind}`}>{kind === 'gap' ? '   ?   ' : found[0]}</span>);
      last = found.index + found[0].length;
    }
    out.push(text.slice(last));
    return out;
  }, [text, topic]);
  return <>{parts}</>;
}

export function Code({ code, topic }: { code: string; topic?: Topic }) {
  return (
    <pre className="tutor-code" tabIndex={0} aria-label="Código"><code>
      {code.split('\n').map((line, i) => <span key={i} className="code-line"><i aria-hidden="true">{i + 1}</i><span><Line text={line} topic={topic} />{'\n'}</span></span>)}
    </code></pre>
  );
}

/** Certo ou errado, com o porquê e o botão de seguir. */
export function Verdict({ ok, title, children, action, onNext }: { ok: boolean; title?: string; children?: ReactNode; action: string; onNext: () => void }) {
  return (
    <div className={`tutor-verdict ${ok ? 'ok' : 'no'}`} role="status">
      <strong><Icon name={ok ? 'i-check' : 'i-close'} />{title ?? (ok ? 'Isso mesmo!' : 'Não foi dessa vez')}</strong>
      {children && <div className="verdict-why">{children}</div>}
      <button type="button" className="primary-btn" autoFocus onClick={onNext}>{action}</button>
    </div>
  );
}

export function Result({ title, text, again, leave, children }: { title: string; text?: string; again?: () => void; leave: () => void; children?: ReactNode }) {
  return (
    <div className="tutor-result" role="status">
      <strong className="result-title">{title}</strong>
      {text && <p>{text}</p>}
      {children}
      <div className="result-actions">
        {again && <button type="button" className="primary-btn" autoFocus onClick={again}>Jogar de novo</button>}
        <button type="button" className="toolbar-btn" onClick={leave}>Escolher outro jogo</button>
      </div>
    </div>
  );
}

export function RoundBar({ step, total, combo, marks }: { step: number; total: number; combo: number; marks: boolean[] }) {
  return (
    <div className="round-bar">
      <span className="sr-only">Pergunta {step + 1} de {total}</span>
      <span className="round-dots" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => <i key={i} className={i < marks.length ? (marks[i] ? 'ok' : 'no') : i === step ? 'now' : ''} />)}
      </span>
      {combo > 1 && <span key={combo} className="combo">{combo} seguidas</span>}
    </div>
  );
}

const roundTitle = (right: number, total: number) => (right === total ? 'Perfeito!' : right >= total * 0.7 ? 'Mandou bem' : right >= total * 0.4 ? 'Está pegando o jeito' : 'Essa rodada foi dura');

/** Uma rodada de perguntas: escolhe, conta os acertos e a sequência, e grava cada resposta. */
export function useRound<T extends { id: string; topic: Topic }>({ pool, size, xp, daily = false, progress, play }: {
  pool: readonly T[]; size: number; xp: number; daily?: boolean; progress: Progress; play: GameProps['play'];
}) {
  const [items] = useState(() => (daily ? [...pool] : pickRound(pool, progress, size)));
  const [marks, setMarks] = useState<boolean[]>([]);
  const [step, setStep] = useState(0);
  const [combo, setCombo] = useState(0);
  const [done, setDone] = useState(false);
  const item = items[step];
  const answered = marks.length > step;
  const right = marks.filter(Boolean).length;
  const last = step === items.length - 1;
  return {
    item, step, total: items.length, marks, combo, answered, right, done, last,
    title: roundTitle(right, items.length),
    answer(ok: boolean) {
      if (answered) return;
      tapFeedback();
      play({ xp: ok ? xp + Math.min(combo, 5) * 2 : 0, [ok ? 'hit' : 'miss']: item.id, topic: item.topic });
      setCombo(ok ? combo + 1 : 0);
      setMarks([...marks, ok]);
    },
    next() {
      if (!last) { setStep(step + 1); return; }
      play({ xp: daily ? 50 : 0, end: { daily } });
      setDone(true);
    }
  };
}

/** Contagem regressiva. Usa o relógio, então não atrasa se o celular engasgar. */
export function useCountdown(active: boolean, seconds: number, onEnd: () => void) {
  const [left, setLeft] = useState(seconds);
  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    if (!active) return;
    const until = Date.now() + seconds * 1000;
    setLeft(seconds);
    const timer = window.setInterval(() => {
      const now = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLeft(now);
      if (now === 0) { window.clearInterval(timer); end.current(); }
    }, 200);
    return () => window.clearInterval(timer);
  }, [active, seconds]);
  return left;
}

export function TimeBar({ left, seconds, score }: { left: number; seconds: number; score: number }) {
  return (
    <div className={`time-bar${left <= 10 ? ' ending' : ''}`}>
      <span className="time-track" aria-hidden="true"><i style={{ transform: `scaleX(${left / seconds})` }} /></span>
      <span>{left}s</span><strong>{score} {score === 1 ? 'acerto' : 'acertos'}</strong>
    </div>
  );
}

export function Ready({ text, best, onStart }: { text: string; best?: string; onStart: () => void }) {
  return (
    <div className="tutor-result">
      <p>{text}</p>
      {best && <p className="result-best">{best}</p>}
      <div className="result-actions"><button type="button" className="primary-btn" autoFocus onClick={onStart}>Começar</button></div>
    </div>
  );
}

export function Lives({ lives, score }: { lives: number; score: number }) {
  return (
    <div className="time-bar">
      <span className="lives" role="img" aria-label={`${lives} de 3 vidas`}>{[1, 2, 3].map((n) => <i key={n} className={n <= lives ? 'on' : ''} />)}</span>
      <strong>{score} {score === 1 ? 'acerto' : 'acertos'}</strong>
    </div>
  );
}

export const bestText = (info: GameInfo, progress: Progress) => {
  const best = progress.games[info.id]?.best;
  return best === undefined || !info.best ? undefined : info.best(best);
};

/** Jogos de fases: escolhe a fase, guarda as resolvidas e oferece a próxima. */
export function Levels({ info, progress, play, leave, names, children }: Omit<GameProps, 'again'> & {
  names: string[]; children: (level: number, win: (note?: string) => void, won: boolean) => ReactNode;
}) {
  const solved = (i: number) => progress.solved.includes(`${info.id}:${i}`);
  const [level, setLevel] = useState(() => Math.max(0, names.findIndex((_, i) => !solved(i))));
  const [run, setRun] = useState(0);
  const [won, setWon] = useState<string | null>(null);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const now = row.current?.children[level] as HTMLElement | undefined;
    if (row.current && now) row.current.scrollTo({ left: now.offsetLeft - (row.current.clientWidth - now.offsetWidth) / 2, behavior: 'smooth' });
  }, [level]);
  const open = (i: number) => { setLevel(i); setRun(run + 1); setWon(null); };
  const win = (note = '') => {
    if (won !== null) return;
    tapFeedback();
    play({ xp: solved(level) ? 5 : 25, hit: `${info.id}:${level}`, end: {} });
    setWon(note);
  };
  const last = level === names.length - 1;
  return (
    <>
      <div ref={row} className="level-row" role="group" aria-label="Fases">
        {names.map((name, i) => (
          <button key={name} type="button" className={`level${i === level ? ' now' : ''}${solved(i) ? ' ok' : ''}`} aria-current={i === level ? 'step' : undefined}
            aria-label={`${name === `Fase ${i + 1}` ? name : `Fase ${i + 1}: ${name}`}${solved(i) ? ', resolvida' : ''}`} onClick={() => open(i)}>{i + 1}</button>
        ))}
      </div>
      <h2 className={names[level].startsWith('Fase ') ? 'sr-only' : 'level-name'}>{names[level]}</h2>
      <div key={`${level}:${run}`}>{children(level, win, won !== null)}</div>
      {won !== null && (
        <div className="level-won">
        <span className="sparks" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ '--i': i } as CSSProperties} />)}</span>
        <Verdict ok title="Fase resolvida!" action={last ? 'Escolher outro jogo' : 'Próxima fase'} onNext={() => (last ? leave() : open(level + 1))}>{won}</Verdict>
        </div>
      )}
    </>
  );
}
