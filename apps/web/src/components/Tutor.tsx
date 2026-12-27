import { useEffect, useRef, useState, type ComponentType } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { plural } from '../lib/model';
import { TUTOR_PATH, tutorPath } from '../lib/routes';
import { CHOICES, GAMES, TOPICS, dailyChoices, dailyPuzzle, gameById, type GameInfo, type Kind } from '../lib/tutor/catalogo';
import { DAILY_XP, EMPTY, applyPlay, dayKey, levelOf, loadProgress, saveProgress, solvedIn, streakNow, type Play, type Progress } from '../lib/tutor/progress';
import type { Topic } from '../lib/tutor/types';
import { BytesGame, FieldGame, SnakeGame } from './tutor/arcade';
import { GameArt } from './tutor/arte';
import { BugGame, ChoiceGame, FlexGame, PuzzleGame, RegexGame } from './tutor/codigo';
import { CircuitGame, HanoiGame, LightsGame, RobotGame, SwapsGame } from './tutor/logica';
import { Result, bestText, type GameProps } from './tutor/play';
import { DepotGame, NetGame, PixelGame, TubeGame, WireGame } from './tutor/puzzles';
import { BinaryGame, ClaimGame, ColorGame, MemoryGame, WordGame } from './tutor/rapidos';
import { Icon, useToast } from './ui';
import { useViewing } from '../lib/assist';
import '../tutor.css';

const SCREENS: Record<string, ComponentType<GameProps>> = {
  rede: NetGame, fios: WireGame, pilhas: TubeGame, deploy: DepotGame, pixels: PixelGame, bytes: BytesGame, python: SnakeGame, minado: FieldGame,
  bug: BugGame, monte: PuzzleGame, regex: RegexGame, flex: FlexGame, robo: RobotGame, circuito: CircuitGame, apagao: LightsGame, hanoi: HanoiGame, trocas: SwapsGame,
  termo: WordGame, vf: ClaimGame, binario: BinaryGame, cor: ColorGame, memoria: MemoryGame
};
const DAILY: GameInfo = { id: 'dia', name: 'Cinco perguntas', text: '', kind: 'study' };
const TOPIC: GameInfo = { id: 'tema', name: '', text: '', kind: 'study' };

export const TutorBadge = ({ size = '' }: { size?: 'sm' | '' }) => <span className={`bot-badge bot-tutor ${size}`}><svg aria-hidden="true"><use href="#b-tutor" /></svg></span>;

const streakText = (days: number) => (days === 0 ? 'Jogue hoje para começar uma sequência' : days === 1 ? '1 dia de sequência' : `${days} dias de sequência`);

/** O convite do Início: o puzzle de hoje e a sequência. */
export function TutorCard() {
  const viewing = useViewing();
  const [progress] = useState(() => (viewing ? EMPTY : loadProgress()));
  const today = dayKey();
  const done = progress.puzzleDay === today;
  const puzzle = dailyPuzzle(today);
  return (
    <section className="dash-section" aria-label="Alfredo Tutor">
      <Link className="tutor-banner bot-tutor" to={done ? TUTOR_PATH : tutorPath(puzzle.id)}>
        <TutorBadge />
        <span className="tutor-banner-copy">
          <strong>{done ? 'Puzzle do dia resolvido' : `Puzzle do dia: ${puzzle.name}`}</strong>
          <span>{streakText(streakNow(progress))}</span>
        </span>
        <span className="banner-go">{done ? 'Ver jogos' : 'Jogar'}</span>
      </Link>
    </section>
  );
}

function GameCard({ game, progress }: { game: GameInfo; progress: Progress }) {
  const solved = game.total ? Math.min(solvedIn(progress, game.id), game.total) : 0;
  const note = [game.total ? `${solved} de ${game.total}` : '', bestText(game, progress) ?? (game.total ? '' : 'Sem fim')].filter(Boolean).join(' · ');
  return (
    <Link className={`game-card kind-${game.kind}`} to={tutorPath(game.id)} state={{ hub: true }}>
      <GameArt id={game.id} />
      <span className="game-copy">
        <strong>{game.name}</strong>
        <span className="game-text">{game.text}</span>
        <span className="game-note">{note}</span>
      </span>
      {game.total && <span className="game-bar" aria-hidden="true"><i style={{ transform: `scaleX(${solved / game.total})` }} /></span>}
    </Link>
  );
}

const GameList = ({ kind, title, progress }: { kind: Kind; title: string; progress: Progress }) => (
  <section className="tutor-kind" aria-labelledby={`kind-${kind}`}>
    <div className="section-head"><h2 id={`kind-${kind}`}>{title}</h2></div>
    <div className="game-grid">{GAMES.filter((game) => game.kind === kind).map((game) => <GameCard key={game.id} game={game} progress={progress} />)}</div>
  </section>
);

function Topics({ progress }: { progress: Progress }) {
  return (
    <section className="tutor-kind" aria-labelledby="topics-title">
      <div className="section-head"><h2 id="topics-title">Treinar um assunto</h2></div>
      <div className="topic-grid">
        {TOPICS.map((topic) => {
          const t = progress.topics[topic];
          const rate = t ? Math.round((t.right / t.total) * 100) : 0;
          return (
            <Link key={topic} className="topic-row" to={`${tutorPath('tema')}?de=${encodeURIComponent(topic)}`} state={{ hub: true }}>
              <strong>{topic}</strong>
              <span className="topic-bar" aria-hidden="true"><i style={{ transform: `scaleX(${rate / 100})` }} /></span>
              <span className="topic-rate">{t ? `${rate}% de ${plural(t.total, 'resposta', 'respostas')}` : 'Ainda não treinou'}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

const STUDY_PATH = `${TUTOR_PATH}?modo=estudar`;

function Hub({ progress }: { progress: Progress }) {
  const viewing = useViewing();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const study = search.get('modo') === 'estudar';
  const { level, rank, into, need } = levelOf(progress.xp);
  const today = dayKey();
  const puzzle = dailyPuzzle(today);
  const done = (study ? progress.dailyDay : progress.puzzleDay) === today;
  const streak = streakNow(progress);
  const surprise = () => {
    const games = GAMES.filter((game) => (game.kind === 'study') === study);
    navigate(tutorPath(games[Math.floor(Math.random() * games.length)].id), { state: { hub: true } });
  };
  return (
    <section className="tutor bot-tutor">
      <div className="tutor-title">
        <h1>Alfredo Tutor</h1>
        <nav className="mode-tabs" aria-label="Modo">
          <Link to={TUTOR_PATH} replace className={study ? '' : 'on'} aria-current={study ? undefined : 'page'}>Jogar</Link>
          <Link to={STUDY_PATH} replace className={study ? 'on' : ''} aria-current={study ? 'page' : undefined}>Estudar</Link>
        </nav>
      </div>
      <div className="tutor-top">
        <div className="tutor-daily">
          {study ? <TutorBadge /> : <GameArt id={puzzle.id} />}
          <div>
            <strong>{study ? 'Cinco perguntas do dia' : `Puzzle do dia: ${puzzle.name}`}</strong>
            <p>{done ? 'Feito! Amanhã tem outro.' : study ? 'Cada uma de um assunto. +50 XP' : 'Resolva uma fase hoje e ganhe +50 XP'}</p>
            <div className="result-actions">
              <Link className={done ? 'toolbar-btn' : 'primary-btn'} hidden={study && done} to={tutorPath(study ? 'dia' : puzzle.id)} state={{ hub: true }}>{done ? 'Jogar mais' : 'Jogar agora'}</Link>
              <button type="button" className="toolbar-btn" onClick={surprise}>Sortear</button>
            </div>
          </div>
        </div>
        <div className="tutor-level">
          <strong>Nível {level}: {rank}</strong>
          <span className="xp-bar" role="progressbar" aria-label="Progresso do nível" aria-valuemin={0} aria-valuemax={need} aria-valuenow={into}><i style={{ transform: `scaleX(${into / need})` }} /></span>
          <span className="level-note">{into} de {need} XP para o próximo nível</span>
          <span className={`level-streak${streak ? ' on' : ''}`}><Icon name="i-flame" />{streakText(streak)}</span>
        </div>
      </div>
      {study
        ? <><GameList kind="study" title="Código e perguntas" progress={progress} /><Topics progress={progress} /></>
        : <><GameList kind="puzzle" title="Puzzles" progress={progress} /><GameList kind="arcade" title="Rapidinhos" progress={progress} /></>}
      <p className="tutor-hint tutor-end">{viewing ? 'O progresso da pessoa fica no aparelho dela. O que você jogar aqui não é guardado.' : 'Seu progresso fica guardado neste aparelho.'}</p>
    </section>
  );
}

function Game(props: GameProps & { topic: Topic | null }) {
  const { info, progress, leave, topic } = props;
  // Fixos na partida: terminar o desafio (ou passar da meia-noite) não troca a tela no meio.
  const [day] = useState(dayKey);
  const [wasDone] = useState(progress.dailyDay === day);
  const [pool] = useState(() => (info.id === 'dia' ? dailyChoices(day) : info.id === 'tema' ? CHOICES.filter((c) => c.topic === topic) : CHOICES.filter((c) => c.id.startsWith(`${info.id}:`))));
  if (info.id === 'dia' && wasDone) return <Result title="As cinco de hoje já foram" text="Amanhã tem mais cinco perguntas. Enquanto isso, que tal outro jogo?" leave={leave} />;
  const Screen = SCREENS[info.id];
  return Screen ? <Screen {...props} /> : <ChoiceGame {...props} pool={pool} daily={info.id === 'dia'} />;
}

/** Alfredo Tutor: minigames e puzzles de programação. Tudo roda no aparelho, até sem internet. */
export function Tutor() {
  const { jogo } = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  // O progresso guardado aqui é de quem entrou: em "Ver como a pessoa", começa do zero e nada é gravado.
  const viewing = useViewing();
  const [progress, setProgress] = useState(() => (viewing ? EMPTY : loadProgress()));
  const [run, setRun] = useState(0);
  const latest = useRef(progress);
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [jogo, run]);

  if (!jogo) return <Hub progress={progress} />;
  const topic = TOPICS.find((t) => t === search.get('de')) ?? null;
  const info = jogo === 'dia' ? DAILY : jogo === 'tema' && topic ? { ...TOPIC, name: `Treino de ${topic}` } : gameById(jogo);
  if (!info) return <Navigate to={TUTOR_PATH} replace />;

  const play = (what: Play) => {
    const before = levelOf(latest.current.xp).level;
    const wasDone = latest.current.puzzleDay === dayKey();
    const puzzle = dailyPuzzle(dayKey()).id === info.id;
    latest.current = applyPlay(latest.current, info.id, what.end ? { ...what, end: { ...what.end, puzzle } } : what);
    if (!viewing) saveProgress(latest.current);
    setProgress(latest.current);
    const now = levelOf(latest.current.xp);
    if (now.level > before) toast(`Nível ${now.level}: ${now.rank}`);
    else if (!wasDone && latest.current.puzzleDay === dayKey()) toast(`Puzzle do dia resolvido: +${DAILY_XP} XP`);
  };
  // Quem veio da lista volta para ela sem empilhar outra no histórico (o Voltar do Android agradece).
  const leave = () => { if ((location.state as { hub?: boolean } | null)?.hub) navigate(-1); else navigate(info.kind === 'study' ? STUDY_PATH : TUTOR_PATH, { replace: true }); };
  const { level, into, need } = levelOf(progress.xp);
  return (
    <section className="tutor tutor-play bot-tutor no-page-swipe">
      <header className="play-head">
        <button type="button" className="icon-btn" aria-label="Voltar para os jogos" onClick={leave}><Icon name="i-chevron" /></button>
        <h1>{info.name}</h1>
        <span className="play-xp"><span>Nível {level}</span><span className="xp-bar" aria-hidden="true"><i style={{ transform: `scaleX(${into / need})` }} /></span></span>
      </header>
      <Game key={`${jogo}:${topic}:${run}`} info={info} topic={topic} progress={progress} play={play} again={() => setRun(run + 1)} leave={leave} />
    </section>
  );
}
