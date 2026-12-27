import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { BUGS, PUZZLES } from '../../lib/tutor/codigo';
import { FLEX_DEFAULT, FLEX_LEVELS, FLEX_PROPS, REGEX_LEVELS, readRegex, regexSolves, type FlexStyle } from '../../lib/tutor/jogos';
import { scramble, shuffle } from '../../lib/tutor/random';
import type { Choice, Puzzle } from '../../lib/tutor/types';
import { Icon } from '../ui';
import { Code, Levels, Line, Result, RoundBar, Verdict, useRound, type GameProps } from './play';

/** Perguntas de escolher: saída, lacuna, Big-O, quiz, por assunto e desafio do dia. No teclado, 1 a 4 respondem. */
export function ChoiceGame({ pool, daily = false, ...props }: GameProps & { pool: Choice[]; daily?: boolean }) {
  const round = useRound({ pool, size: 8, xp: 10, daily, progress: props.progress, play: props.play });
  const { item, answered } = round;
  const options = useMemo(() => shuffle(item.options), [item]);
  const [picked, setPicked] = useState<string | null>(null);
  const choose = (option: string) => {
    if (answered) return;
    setPicked(option);
    round.answer(option === item.options[0]);
  };
  const pick = useRef(choose);
  pick.current = choose;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const option = event.ctrlKey || event.metaKey || event.altKey ? undefined : options[Number(event.key) - 1];
      if (option) pick.current(option);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [options]);

  if (round.done) {
    return <Result title={round.title} again={daily ? undefined : props.again} leave={props.leave}
      text={`Você acertou ${round.right} de ${round.total}.${daily ? ' Amanhã tem mais cinco. +50 XP pelo desafio completo.' : round.right < round.total ? ' As que você errou voltam nas próximas rodadas.' : ''}`} />;
  }
  // Respostas de código usam letra de editor; as frases do quiz, não.
  const mono = !item.id.startsWith('quiz:');
  return (
    <>
      <RoundBar {...round} />
      <div key={item.id} className="tutor-step">
        <span className="tutor-topic">{item.topic}</span>
        <h2 className="tutor-ask">{item.ask}</h2>
        {item.code && <Code code={item.code} topic={item.topic} />}
        {item.id.startsWith('saida:') && item.options.some((o) => o.includes(' | ')) && <p className="tutor-hint">Cada print é separado por uma barra: |</p>}
        <div className={`tutor-options${mono ? ' mono' : ''}`}>
          {options.map((option, i) => (
            <button key={option} type="button" aria-disabled={answered}
              className={`tutor-option${answered && option === item.options[0] ? ' ok' : answered && option === picked ? ' no' : ''}`} onClick={() => choose(option)}>
              <kbd aria-hidden="true">{i + 1}</kbd><span>{option}</span>
              {answered && option === item.options[0] && <><Icon name="i-check" /><span className="sr-only">Resposta certa</span></>}
            </button>
          ))}
        </div>
        {answered && <Verdict ok={round.marks[round.step]} action={round.last ? 'Ver resultado' : 'Próxima'} onNext={round.next}>{item.why}</Verdict>}
      </div>
    </>
  );
}

export function BugGame(props: GameProps) {
  const round = useRound({ pool: BUGS, size: 5, xp: 15, progress: props.progress, play: props.play });
  const { item, answered } = round;
  const [picked, setPicked] = useState(0);
  if (round.done) return <Result title={round.title} text={`Você achou ${round.right} de ${round.total} bugs.`} again={props.again} leave={props.leave} />;
  return (
    <>
      <RoundBar {...round} />
      <div key={item.id} className="tutor-step">
        <span className="tutor-topic">{item.topic}</span>
        <h2 className="tutor-ask">{item.title}</h2>
        <p className="tutor-hint">Toque na linha com o problema.</p>
        <div className="tutor-code bug-code">
          {item.code.split('\n').map((line, i) => {
            const n = i + 1;
            const bad = answered && n === item.bad;
            return (
              <div key={n}>
                <button type="button" aria-disabled={answered} aria-label={`Linha ${n}: ${line.trim()}`}
                  className={`code-line${bad ? ' bad' : answered && n === picked ? ' wrong' : ''}`} onClick={() => { if (!answered) { setPicked(n); round.answer(n === item.bad); } }}>
                  <i aria-hidden="true">{n}</i><span><Line text={line} topic={item.topic} /></span>
                </button>
                {bad && <div className="code-line fix"><i aria-hidden="true">+</i><span><span className="sr-only">Corrigido: </span><Line text={item.fix} topic={item.topic} /></span></div>}
              </div>
            );
          })}
        </div>
        {answered && <Verdict ok={round.marks[round.step]} title={round.marks[round.step] ? 'Achou!' : `Era a linha ${item.bad}`} action={round.last ? 'Ver resultado' : 'Próximo bug'} onNext={round.next}>{item.why}</Verdict>}
      </div>
    </>
  );
}

const TRIES = 3;

function PuzzleBoard({ item, answered, onAnswer }: { item: Puzzle; answered: boolean; onAnswer: (ok: boolean) => void }) {
  const [bag] = useState(() => scramble(item.lines.map((_, i) => i)));
  const [placed, setPlaced] = useState<number[]>([]);
  const [tries, setTries] = useState(0);
  const [checked, setChecked] = useState(false);
  // Na sacola não há recuo, então duas chaves são idênticas: valem uma pela outra, e entra primeiro a de dentro.
  const words = (line: number) => item.lines[line].trim();
  const right = (at: number) => words(placed[at]) === words(at);
  const take = (line: number) => item.lines.findIndex((_, i) => words(i) === words(line) && !placed.includes(i));
  const full = placed.length === item.lines.length;
  const move = (next: number[]) => { if (!answered) { setPlaced(next); setChecked(false); } };
  const check = () => {
    setChecked(true);
    if (placed.every((_, at) => right(at))) onAnswer(true);
    else if (tries + 1 >= TRIES) { setPlaced(item.lines.map((_, i) => i)); onAnswer(false); }
    else setTries(tries + 1);
  };
  return (
    <>
      <div className="tutor-code build-code" aria-label="Seu programa">
        {placed.map((line, at) => (
          <button key={line} type="button" aria-disabled={answered} className={`code-line${checked ? (right(at) ? ' good' : ' wrong') : ''}`} aria-label={`Tirar: ${item.lines[line].trim()}`}
            onClick={() => move(placed.filter((n) => n !== line))}>
            <i aria-hidden="true">{at + 1}</i><span><Line text={item.lines[line]} topic={item.topic} /></span>
          </button>
        ))}
        {!full && <span className="code-line next-line"><i aria-hidden="true">{placed.length + 1}</i><span>Toque na próxima linha, aqui embaixo</span></span>}
      </div>
      {!answered && (
        <>
          <div className="build-bag">
            {bag.filter((line) => !placed.includes(line)).map((line) => (
              <button key={line} type="button" className="bag-line" onClick={() => move([...placed, take(line)])}><Line text={item.lines[line].trim()} topic={item.topic} /></button>
            ))}
          </div>
          <div className="tutor-actions">
            <button type="button" className="primary-btn" disabled={!full || checked} onClick={check}>Conferir</button>
            <button type="button" className="toolbar-btn" disabled={placed.length === 0} onClick={() => move([])}>Limpar</button>
            <span className="tutor-hint" role="status">{checked ? `As linhas em vermelho estão fora do lugar. Toque nelas para tirar. Restam ${TRIES - tries} ${TRIES - tries === 1 ? 'tentativa' : 'tentativas'}.` : `${TRIES - tries} ${TRIES - tries === 1 ? 'tentativa' : 'tentativas'}`}</span>
          </div>
        </>
      )}
    </>
  );
}

export function PuzzleGame(props: GameProps) {
  const round = useRound({ pool: PUZZLES, size: 3, xp: 20, progress: props.progress, play: props.play });
  const { item } = round;
  if (round.done) return <Result title={round.title} text={`Você montou ${round.right} de ${round.total} programas.`} again={props.again} leave={props.leave} />;
  return (
    <>
      <RoundBar {...round} />
      <div key={item.id} className="tutor-step">
        <span className="tutor-topic">{item.topic}</span>
        <h2 className="tutor-ask">{item.title}</h2>
        <PuzzleBoard item={item} answered={round.answered} onAnswer={round.answer} />
        {round.answered && <Verdict ok={round.marks[round.step]} title={round.marks[round.step] ? 'Compilou!' : 'A ordem certa é esta'} action={round.last ? 'Ver resultado' : 'Próximo'} onNext={round.next}>{item.why}</Verdict>}
      </div>
    </>
  );
}

function RegexBoard({ level, win, won }: { level: number; win: (note?: string) => void; won: boolean }) {
  const { goal, match, reject, tip, answer } = REGEX_LEVELS[level];
  const [text, setText] = useState('');
  const [help, setHelp] = useState(0);
  const regex = readRegex(text);
  const invalid = text !== '' && !regex;
  const change = (value: string) => {
    if (won) return;
    setText(value);
  };
  const solves = regexSolves(regex, REGEX_LEVELS[level]);
  const row = (sample: string, wanted: boolean) => {
    const hit = regex?.test(sample) ?? false;
    return (
      <li key={sample} className={regex ? (hit === wanted ? 'ok' : 'no') : ''}>
        <code>{sample || '(vazio)'}</code><span>{regex ? (hit ? 'pegou' : 'não pegou') : ''}</span>
      </li>
    );
  };
  return (
    <form onSubmit={(event) => { event.preventDefault(); if (solves) win(`Uma resposta curta: /${answer}/. A sua tem ${text.length} caracteres, e essa tem ${answer.length}.`); }}>
      <p className="tutor-goal">{goal}</p>
      <label className={`regex-field${invalid ? ' invalid' : ''}`}>
        <span aria-hidden="true">/</span>
        <input value={text} onChange={(event) => change(event.target.value)} aria-label="Sua expressão regular" aria-invalid={invalid} placeholder="escreva aqui" maxLength={80}
          autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
        <span aria-hidden="true">/</span>
      </label>
      <p className="tutor-hint" role="status">{invalid ? 'Ainda não é uma expressão válida.' : solves ? 'Pegou tudo que devia!' : ' '}</p>
      <div className="regex-lists">
        <div><h3>Deve pegar</h3><ul>{match.map((s) => row(s, true))}</ul></div>
        <div><h3>Não pode pegar</h3><ul>{reject.map((s) => row(s, false))}</ul></div>
      </div>
      {!won && (
        <div className="tutor-actions">
          <button type="submit" className="primary-btn" disabled={!solves}>Confirmar</button>
          {help < 2 && <button type="button" className="toolbar-btn" onClick={() => setHelp(help + 1)}>{help === 0 ? 'Dica' : 'Ver uma resposta'}</button>}
          {help > 0 && <span className="tutor-hint">{tip}{help > 1 && <> Uma resposta: <code>{answer}</code></>}</span>}
        </div>
      )}
    </form>
  );
}

export function RegexGame(props: GameProps) {
  return <Levels {...props} names={REGEX_LEVELS.map((l) => l.name)}>{(level, win, won) => <RegexBoard level={level} win={win} won={won} />}</Levels>;
}

const boxStyle = (s: FlexStyle) => ({ flexDirection: s.direction, justifyContent: s.justify, alignItems: s.align, flexWrap: s.wrap }) as CSSProperties;

function FlexBoard({ level, win, won }: { level: number; win: () => void; won: boolean }) {
  const { tip, items, props, goal } = FLEX_LEVELS[level];
  const [style, setStyle] = useState(FLEX_DEFAULT);
  const mine = useRef<HTMLDivElement>(null);
  const target = useRef<HTMLDivElement>(null);
  const boxes = (s: FlexStyle) => Array.from({ length: items }, (_, i) => <span key={i} style={{ alignSelf: i === items - 1 ? s.self : undefined }}>{i + 1}</span>);
  // Compara onde cada caixa parou, não o CSS: se ficou igual, está certo por qualquer caminho.
  useLayoutEffect(() => {
    if (won || !mine.current || !target.current) return;
    const spots = (box: HTMLDivElement) => [...box.children].map((el) => [(el as HTMLElement).offsetLeft, (el as HTMLElement).offsetTop]);
    const goals = spots(target.current);
    if (spots(mine.current).every(([x, y], i) => Math.abs(x - goals[i][0]) <= 1 && Math.abs(y - goals[i][1]) <= 1)) win();
  }, [style, won, win]);
  return (
    <>
      <p className="tutor-hint">{tip}</p>
      <div className="flex-stage" role="img" aria-label="Caixas coloridas que precisam cobrir os contornos">
        <div ref={target} className="flex-box goal" style={boxStyle({ ...FLEX_DEFAULT, ...goal })}>{boxes({ ...FLEX_DEFAULT, ...goal })}</div>
        <div ref={mine} className="flex-box mine" style={boxStyle(style)}>{boxes(style)}</div>
      </div>
      {props.map((prop) => (
        <fieldset key={prop} className="flex-prop" disabled={won}>
          <legend>{FLEX_PROPS[prop].css}</legend>
          {FLEX_PROPS[prop].values.map((value) => (
            <button key={value} type="button" className={`filter-btn${style[prop] === value ? ' active' : ''}`} aria-pressed={style[prop] === value} onClick={() => setStyle({ ...style, [prop]: value })}>{value}</button>
          ))}
        </fieldset>
      ))}
    </>
  );
}

export function FlexGame(props: GameProps) {
  return <Levels {...props} names={FLEX_LEVELS.map((l) => l.name)}>{(level, win, won) => <FlexBoard level={level} win={win} won={won} />}</Levels>;
}
