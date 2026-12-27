import { BUGS, PUZZLES } from './codigo';
import { FLEX_LEVELS, HANOI_DISCS, LIGHTS_LEVELS, REGEX_LEVELS, ROBOT_LEVELS } from './jogos';
import { DEPOT_LEVELS, FIELDS, NET_LEVELS, PICTURES, TUBE_LEVELS, WIRE_LEVELS } from './puzzles';
import { CLAIMS, QUIZ, WORDS } from './quiz';
import { seeded, shuffle } from './random';
import { BIGO, LACUNA, SAIDA } from './saida';
import type { Choice, Topic } from './types';

/** Jogar é tocar, arrastar e pensar; Estudar é ler código e responder. */
export type Kind = 'puzzle' | 'arcade' | 'study';

export interface GameInfo {
  id: string;
  name: string;
  text: string;
  kind: Kind;
  /** Quantos desafios existem. Sem isso, o jogo sorteia sem fim. */
  total?: number;
  best?: (score: number) => string;
}

const points = (score: number) => `Recorde: ${score}`;

export const GAMES: GameInfo[] = [
  { id: 'rede', name: 'Rede', text: 'Gire os cabos e ligue tudo', kind: 'puzzle', total: NET_LEVELS },
  { id: 'fios', name: 'Fios', text: 'Ligue as cores sem cruzar', kind: 'puzzle', total: WIRE_LEVELS },
  { id: 'pilhas', name: 'Pilhas', text: 'Separe as cores, só pelo topo', kind: 'puzzle', total: TUBE_LEVELS },
  { id: 'deploy', name: 'Deploy', text: 'Empurre os pacotes ao destino', kind: 'puzzle', total: DEPOT_LEVELS.length },
  { id: 'pixels', name: 'Pixels', text: 'Descubra o desenho escondido', kind: 'puzzle', total: PICTURES.length },
  { id: 'robo', name: 'Robô programado', text: 'Programe o caminho às estrelas', kind: 'puzzle', total: ROBOT_LEVELS.length },
  { id: 'apagao', name: 'Apagão', text: 'Apague todas as luzes', kind: 'puzzle', total: LIGHTS_LEVELS.length },
  { id: 'circuito', name: 'Acende a luz', text: 'Ligue as chaves certas', kind: 'puzzle', best: points },
  { id: 'hanoi', name: 'Torre de Hanói', text: 'Mude a torre de lugar', kind: 'puzzle', total: HANOI_DISCS.length },
  { id: 'trocas', name: 'Ordena aí', text: 'Ordene com poucas trocas', kind: 'puzzle', best: (score) => `Recorde: ${score} de 5` },
  { id: 'flex', name: 'Arruma o Flexbox', text: 'Encaixe as caixas com CSS', kind: 'puzzle', total: FLEX_LEVELS.length },
  { id: 'bytes', name: 'Bytes', text: 'Junte até chegar em 1K', kind: 'arcade', best: points },
  { id: 'python', name: 'Python', text: 'A cobrinha que come bytes', kind: 'arcade', best: points },
  { id: 'minado', name: 'Bug minado', text: 'Abra tudo sem pisar num bug', kind: 'arcade', total: FIELDS.length },
  { id: 'binario', name: 'Binário relâmpago', text: 'Forme o número ligando bits', kind: 'arcade', best: points },
  { id: 'termo', name: 'Termo dev', text: 'Ache a palavra em 6 chances', kind: 'arcade', total: WORDS.length },
  { id: 'memoria', name: 'Memória', text: 'Vire e ache os pares', kind: 'arcade', best: (score) => `Recorde: ${score} jogadas` },
  { id: 'cor', name: 'Que cor é essa?', text: 'Acerte o código da cor', kind: 'arcade', best: points },
  { id: 'saida', name: 'Qual é a saída?', text: 'Leia o código e diga o que aparece na tela', kind: 'study', total: SAIDA.length },
  { id: 'bug', name: 'Caça ao bug', text: 'Toque na linha que está quebrando tudo', kind: 'study', total: BUGS.length },
  { id: 'monte', name: 'Monte o código', text: 'Ponha as linhas embaralhadas em ordem', kind: 'study', total: PUZZLES.length },
  { id: 'lacuna', name: 'Complete o código', text: 'Qual pedaço encaixa na lacuna?', kind: 'study', total: LACUNA.length },
  { id: 'bigo', name: 'Que custo é esse?', text: 'Descubra o Big-O de cada trecho', kind: 'study', total: BIGO.length },
  { id: 'regex', name: 'Regex na mosca', text: 'Escreva a expressão que pega só o que deve', kind: 'study', total: REGEX_LEVELS.length },
  { id: 'quiz', name: 'Quiz dev', text: 'SQL, Git, web, segurança, Docker, Laravel e mais', kind: 'study', total: QUIZ.length },
  { id: 'vf', name: 'Verdadeiro ou falso', text: '60 segundos. Quantas você acerta?', kind: 'study', total: CLAIMS.length, best: points }
];

/** Um puzzle por dia, entre os que têm fase para resolver. Não repete o de ontem. */
const DAILY_PUZZLES = ['rede', 'fios', 'pilhas', 'deploy', 'pixels', 'apagao', 'robo'];
export function dailyPuzzle(day: string): GameInfo {
  const [y, m, d] = day.split('-').map(Number);
  const days = Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
  return gameById(DAILY_PUZZLES[days % DAILY_PUZZLES.length])!;
}

export const gameById = (id: string | undefined) => GAMES.find((game) => game.id === id);

export const CHOICES: Choice[] = [...SAIDA, ...LACUNA, ...BIGO, ...QUIZ];
export const TOPICS: Topic[] = [...new Set(CHOICES.map((c) => c.topic))];

export const DAILY_SIZE = 5;
/** As mesmas cinco perguntas o dia todo, cada uma de um assunto. */
export function dailyChoices(day: string): Choice[] {
  const rand = seeded(`dia:${day}`);
  const topics = shuffle(TOPICS, rand).slice(0, DAILY_SIZE);
  return topics.map((topic) => shuffle(CHOICES.filter((c) => c.topic === topic), rand)[0]);
}
