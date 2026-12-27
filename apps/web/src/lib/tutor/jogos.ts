import { randomInt, seeded, shuffle, type Rand } from './random';

// Regras dos minigames, sem tela: dá para testar sem navegador.

/* Termo dev */
export type Mark = 'hit' | 'near' | 'miss';

/** Letra repetida só fica amarela enquanto ainda sobrar na palavra. */
export function scoreGuess(guess: string, word: string): Mark[] {
  const marks: Mark[] = [...guess].map((c, i) => (c === word[i] ? 'hit' : 'miss'));
  const left = [...word].filter((c, i) => c !== guess[i]);
  [...guess].forEach((c, i) => {
    const at = marks[i] === 'hit' ? -1 : left.indexOf(c);
    if (at >= 0) { marks[i] = 'near'; left.splice(at, 1); }
  });
  return marks;
}

/* Robô */
export type Move = 'F' | 'L' | 'R' | 'P';
export type Dir = 0 | 1 | 2 | 3;
export interface RobotLevel { name: string; hint: string; map: string[]; main: number; proc: number; /** Uma solução, para os testes. */ answer: [main: string, proc: string] }
export interface RobotStep { row: number; col: number; dir: Dir; stars: string[]; from: 'main' | 'proc'; index: number }

const DIRS = '^>v<';
const DELTA: [number, number][] = [[-1, 0], [0, 1], [1, 0], [0, -1]];
const MAX_STEPS = 300;

export function robotStart(map: string[]) {
  let start = { row: 0, col: 0, dir: 1 as Dir };
  const stars: string[] = [];
  map.forEach((line, row) => [...line].forEach((c, col) => {
    if (DIRS.includes(c)) start = { row, col, dir: DIRS.indexOf(c) as Dir };
    if (c === '*') stars.push(`${row},${col}`);
  }));
  return { ...start, stars };
}

/** Roda o programa e devolve cada passo. Termina ao pegar todas as estrelas, ao acabar o programa ou no limite de passos. */
export function runRobot(map: string[], main: readonly Move[], proc: readonly Move[]): { steps: RobotStep[]; won: boolean; looped: boolean } {
  let { row, col, dir, stars } = robotStart(map);
  const steps: RobotStep[] = [];
  const stack: { from: 'main' | 'proc'; index: number }[] = [{ from: 'main', index: 0 }];
  let turns = 0;
  while (stack.length && stars.length) {
    turns += 1;
    if (turns > MAX_STEPS) return { steps, won: false, looped: true };
    const top = stack[stack.length - 1];
    const code = top.from === 'main' ? main : proc;
    if (top.index >= code.length) { stack.pop(); continue; }
    const { from, index } = top;
    const move = code[index];
    top.index += 1;
    if (move === 'P') {
      // Chamada na última posição não empilha: o P1 pode chamar a si mesmo à vontade.
      if (top.index >= code.length) stack.pop();
      stack.push({ from: 'proc', index: 0 });
    } else if (move === 'F') {
      const next = map[row + DELTA[dir][0]]?.[col + DELTA[dir][1]];
      if (next && next !== '#') { row += DELTA[dir][0]; col += DELTA[dir][1]; }
      stars = stars.filter((star) => star !== `${row},${col}`);
    } else {
      dir = ((dir + (move === 'R' ? 1 : 3)) % 4) as Dir;
    }
    steps.push({ row, col, dir, stars, from, index });
  }
  return { steps, won: stars.length === 0, looped: false };
}

export const ROBOT_LEVELS: RobotLevel[] = [
  { name: 'Primeiros passos', hint: 'Cada seta para cima anda uma casa para a frente.', map: ['>.*'], main: 3, proc: 0, answer: ['FF', ''] },
  { name: 'Virando a esquina', hint: 'Virar não anda: o robô gira no lugar.', map: ['>.#', '#.#', '#*#'], main: 4, proc: 0, answer: ['FRFF', ''] },
  { name: 'Zigue-zague', hint: 'Direita e esquerda são do ponto de vista do robô.', map: ['>.##', '#..#', '##.*'], main: 9, proc: 0, answer: ['FRFLFRFLF', ''] },
  { name: 'Não se repita', hint: 'Ponha os passos repetidos no P1 e chame P1 no programa.', map: ['>.....*'], main: 2, proc: 3, answer: ['PP', 'FFF'] },
  { name: 'Escada', hint: 'Qual é o desenho de um degrau?', map: ['>.###', '#..##', '##..#', '###.*'], main: 4, proc: 4, answer: ['PPPF', 'FRFL'] },
  { name: 'Volta completa', hint: 'O P1 pode chamar o próprio P1: isso é recursão.', map: ['>..*', '.##.', '.##.', '*..*'], main: 1, proc: 5, answer: ['P', 'FFFRP'] },
  { name: 'Escada sem fim', hint: 'Só um lugar no programa. Pense em recursão.', map: ['>.####', '#..###', '##..##', '###..#', '####.*'], main: 1, proc: 5, answer: ['P', 'FRFLP'] },
  { name: 'Serpente', hint: 'Os trechos longos são iguais; as curvas, não.', map: ['>...', '###.', '....', '.###', '...*'], main: 11, proc: 3, answer: ['PRFFRPLFFLP', 'FFF'] },
  { name: 'Deixa bater', hint: 'Andar contra a parede não faz nada. Use isso a seu favor.', map: ['>....', '.###.', '*###.', '.....'], main: 1, proc: 6, answer: ['P', 'FFFFRP'] },
  { name: 'Pente', hint: 'Vá até o dente, volte e termine virado para a frente.', map: ['>.....', '#*#*#*'], main: 3, proc: 8, answer: ['PPP', 'FRFRRFRF'] },
  { name: 'Quatro pontas', hint: 'Ida, meia-volta, volta. O que muda para a próxima ponta?', map: ['##*##', '##.##', '*.>.*', '##.##', '##*##'], main: 1, proc: 8, answer: ['P', 'FFRRFFRP'] },
  { name: 'Caracol', hint: 'As paredes param o robô na hora certa.', map: ['>....', '####.', '..*#.', '.###.', '.....'], main: 1, proc: 6, answer: ['P', 'FFFFRP'] }
];

/* Regex */
export interface RegexLevel { name: string; goal: string; match: string[]; reject: string[]; answer: string; tip: string }

/** A expressão do jogador, ou null se ela não for válida. */
export function readRegex(text: string): RegExp | null {
  if (!text) return null;
  try { return new RegExp(text); } catch { return null; }
}

export const regexSolves = (regex: RegExp | null, level: Pick<RegexLevel, 'match' | 'reject'>) =>
  regex !== null && level.match.every((s) => regex.test(s)) && !level.reject.some((s) => regex.test(s));

export const REGEX_LEVELS: RegexLevel[] = [
  { name: 'Tem número', goal: 'Textos com pelo menos um número', match: ['php8', '2026', 'v1'], reject: ['laravel', 'node', ''], answer: '\\d', tip: '\\d é qualquer dígito.' },
  { name: 'Começa com get', goal: 'Funções que começam com get', match: ['getUser', 'getAll', 'get'], reject: ['forget', 'target', 'setUser'], answer: '^get', tip: '^ marca o começo do texto.' },
  { name: 'Arquivos .js', goal: 'Só arquivos que terminam em .js', match: ['app.js', 'index.js'], reject: ['app.json', 'app.jsx', 'appjs'], answer: '\\.js$', tip: 'O ponto sozinho é qualquer caractere; \\. é o ponto de verdade. $ marca o fim.' },
  { name: 'Só números', goal: 'O texto inteiro é número', match: ['7', '123', '2026'], reject: ['12a', '1 2', '-5', ''], answer: '^\\d+$', tip: '+ quer dizer um ou mais.' },
  { name: 'Color ou colour', goal: 'As duas grafias em inglês', match: ['color', 'colour'], reject: ['colr', 'colouur', 'cor'], answer: 'colou?r', tip: '? deixa o anterior opcional.' },
  { name: 'CEP', goal: 'CEP com hífen', match: ['22041-001', '01310-100'], reject: ['22041001', '2204-1001', '220411-001'], answer: '^\\d{5}-\\d{3}$', tip: '{5} repete exatamente cinco vezes.' },
  { name: 'Vogais só', goal: 'Só vogais minúsculas', match: ['aei', 'ou', 'a'], reject: ['oi!', 'casa', 'AE', ''], answer: '^[aeiou]+$', tip: '[abc] aceita um caractere da lista.' },
  { name: 'Versão', goal: 'Versão com três números', match: ['1.0.0', '12.4.7'], reject: ['1.0', 'v1.0.0', '1.0.0.0', '1a0b0'], answer: '^\\d+\\.\\d+\\.\\d+$', tip: 'Junte \\d+, \\. e as duas âncoras.' },
  { name: 'Cor em hex', goal: 'Cor com 3 ou 6 dígitos', match: ['#fff', '#A1b2C3', '#000000'], reject: ['#ggg', '#ffff', 'fff', '#12'], answer: '^#([0-9a-fA-F]{3}){1,2}$', tip: 'Um grupo (…) também pode ser repetido com {1,2}.' },
  { name: 'Relógio', goal: 'Hora de 00:00 a 23:59', match: ['00:00', '19:45', '23:59'], reject: ['24:00', '12:60', '7:30', '99:99'], answer: '^([01]\\d|2[0-3]):[0-5]\\d$', tip: '(a|b) aceita um ou outro. A dezena 2 tem regra própria.' },
  { name: 'camelCase', goal: 'Nomes em camelCase', match: ['userName', 'id', 'getUserById'], reject: ['UserName', 'user_name', 'user-name', '2fa'], answer: '^[a-z][a-zA-Z]*$', tip: 'O primeiro caractere tem uma regra; o resto, outra.' },
  { name: 'Letra dobrada', goal: 'Duas letras iguais seguidas', match: ['carro', 'passa', 'class'], reject: ['casa', 'livro', 'arara'], answer: '(.)\\1', tip: '\\1 repete o que o primeiro grupo pegou.' },
  { name: 'E-mail simples', goal: 'Algo, arroba, algo, ponto, algo', match: ['ana@site.com', 'j.s@dev.io'], reject: ['ana@', '@site.com', 'ana@site', 'ana b@site.com'], answer: '^\\S+@\\S+\\.\\S+$', tip: '\\S é tudo que não é espaço.' },
  { name: 'Senha forte', goal: '6 ou mais, com maiúscula e número', match: ['Senha1', 'ABC123x'], reject: ['senha1', 'SENHAX', 'Ab1', '123456'], answer: '^(?=.*\\d)(?=.*[A-Z]).{6,}$', tip: '(?=…) espia à frente sem andar. Dá para usar vários.' },
  { name: 'Menos os testes', goal: 'Arquivos .ts que não são de teste', match: ['app.ts', 'user.ts'], reject: ['app.test.ts', 'user.test.ts', 'app.js'], answer: '^(?!.*\\.test).*\\.ts$', tip: '(?!…) exige que algo não apareça.' }
];

/* Circuito */
export type Gate = { op: 'var'; name: string } | { op: '!'; a: Gate } | { op: '&&' | '||' | '^'; a: Gate; b: Gate };
export type Switches = Record<string, boolean>;

export function gateValue(gate: Gate, on: Switches): boolean {
  if (gate.op === 'var') return on[gate.name];
  if (gate.op === '!') return !gateValue(gate.a, on);
  const a = gateValue(gate.a, on);
  const b = gateValue(gate.b, on);
  return gate.op === '&&' ? a && b : gate.op === '||' ? a || b : a !== b;
}

export function gateText(gate: Gate, top = true): string {
  if (gate.op === 'var') return gate.name;
  if (gate.op === '!') return `!${gateText(gate.a, false)}`;
  const text = `${gateText(gate.a, false)} ${gate.op} ${gateText(gate.b, false)}`;
  return top ? text : `(${text})`;
}

const NAMES = ['A', 'B', 'C', 'D', 'E'];

export function allSwitches(names: readonly string[]): Switches[] {
  return Array.from({ length: 2 ** names.length }, (_, n) => Object.fromEntries(names.map((name, i) => [name, Boolean(n & (1 << i))])));
}

/** Uma expressão em que cada chave aparece ao menos uma vez e poucas combinações acendem a lâmpada. */
export function makeCircuit(round: number, rand: Rand = Math.random): { gate: Gate; names: string[] } {
  const names = NAMES.slice(0, Math.min(5, 2 + Math.floor((round + 1) / 2)));
  const build = (leaves: Gate[]): Gate => {
    const parts = shuffle(leaves, rand);
    while (parts.length > 1) {
      const [a, b] = parts.splice(0, 2);
      const op = (['&&', '&&', '||', '^'] as const)[randomInt(0, 3, rand)];
      const node: Gate = { op, a, b };
      parts.push(parts.length > 0 && rand() < 0.25 ? { op: '!', a: node } : node);
    }
    return parts[0];
  };
  const all = allSwitches(names);
  for (let i = 0; i < 400; i += 1) {
    const extra = names.length > 2 ? [names[randomInt(0, names.length - 1, rand)]] : [];
    const gate = build([...names, ...extra].map((name): Gate => (rand() < 0.35 ? { op: '!', a: { op: 'var', name } } : { op: 'var', name })));
    const wins = all.filter((on) => gateValue(gate, on)).length;
    const start = Object.fromEntries(names.map((name) => [name, false]));
    if (wins >= 1 && wins <= Math.max(1, all.length / 4) && !gateValue(gate, start)) return { gate, names };
  }
  return { gate: names.map((name): Gate => ({ op: 'var', name })).reduce((a, b) => ({ op: '&&', a, b })), names };
}

/* Trocas */

/** O mínimo de trocas para ordenar: cada ciclo de n posições custa n - 1. */
export function minSwaps(list: readonly number[]): number {
  const sorted = [...list].sort((a, b) => a - b);
  const target = list.map((n) => sorted.indexOf(n));
  const seen = new Set<number>();
  let swaps = 0;
  target.forEach((_, start) => {
    for (let i = start; !seen.has(i); i = target[i]) {
      seen.add(i);
      if (target[i] !== start) swaps += 1;
    }
  });
  return swaps;
}

export function makeSwaps(size: number, rand: Rand = Math.random): number[] {
  const values = shuffle(Array.from({ length: 30 }, (_, i) => i + 1), rand).slice(0, size);
  while (minSwaps(values) < 2) values.splice(0, size, ...shuffle(values, rand));
  return values;
}

export const isSorted = (list: readonly number[]) => list.every((n, i) => i === 0 || list[i - 1] <= n);

/* Torre de Hanói: cada pino é uma pilha, do maior disco (embaixo) para o menor. */
export type Pegs = number[][];
export const hanoiStart = (discs: number): Pegs => [Array.from({ length: discs }, (_, i) => discs - i), [], []];
export function hanoiMove(pegs: Pegs, from: number, to: number): Pegs | null {
  const disc = pegs[from].at(-1);
  if (disc === undefined || from === to || (pegs[to].at(-1) ?? Infinity) < disc) return null;
  return pegs.map((peg, i) => (i === from ? peg.slice(0, -1) : i === to ? [...peg, disc] : peg));
}
export const hanoiMin = (discs: number) => 2 ** discs - 1;
export const HANOI_DISCS = [2, 3, 4, 5, 6];

/* Apagão */
export function pressLight(grid: readonly boolean[], size: number, at: number): boolean[] {
  const row = Math.floor(at / size);
  const col = at % size;
  return grid.map((on, i) => {
    const far = Math.abs(Math.floor(i / size) - row) + Math.abs((i % size) - col);
    return far <= 1 ? !on : on;
  });
}

export const LIGHTS_LEVELS: [size: number, presses: number][] = [[3, 1], [3, 2], [3, 3], [3, 4], [4, 3], [4, 4], [4, 5], [5, 4], [5, 6], [5, 8]];

/** Parte de tudo apagado e aperta casas sorteadas: assim sempre tem solução. */
export function makeLights(level: number): { size: number; grid: boolean[]; answer: number[] } {
  const [size, presses] = LIGHTS_LEVELS[level];
  const cells = Array.from({ length: size * size }, (_, i) => i);
  for (let attempt = 0; ; attempt += 1) {
    const answer = shuffle(cells, seeded(`apagao:${level}:${attempt}`)).slice(0, presses);
    const grid = answer.reduce<boolean[]>((g, at) => pressLight(g, size, at), cells.map(() => false));
    if (grid.some(Boolean)) return { size, grid, answer };
  }
}

/* Cores */
export type Rgb = [number, number, number];
export const toHex = (rgb: Rgb) => `#${rgb.map((n) => n.toString(16).padStart(2, '0')).join('').toUpperCase()}`;

/** Uma cor e três parecidas, que chegam mais perto conforme você acerta. */
export function makeColors(score: number, rand: Rand = Math.random): { target: string; options: string[] } {
  const gap = Math.max(34, 130 - score * 8);
  const target: Rgb = [randomInt(0, 255, rand), randomInt(0, 255, rand), randomInt(0, 255, rand)];
  const options = [toHex(target)];
  while (options.length < 4) {
    const other = target.map((n) => {
      const move = randomInt(Math.ceil(gap / 2), gap, rand) * (rand() < 0.5 ? -1 : 1);
      return n + move < 0 || n + move > 255 ? n - move : n + move;
    }) as Rgb;
    const hex = toHex(other);
    if (!options.includes(hex)) options.push(hex);
  }
  return { target: options[0], options: shuffle(options, rand) };
}

/* Binário */
export function makeBinary(score: number, last = -1, rand: Rand = Math.random): { bits: number; target: number } {
  const bits = score < 3 ? 4 : score < 7 ? 6 : 8;
  let target = last;
  while (target === last) target = randomInt(1, 2 ** bits - 1, rand);
  return { bits, target };
}

/* Flexbox: `goal` diz só o que muda em relação ao padrão. */
export interface FlexStyle { direction: string; justify: string; align: string; wrap: string; self: string }
export const FLEX_DEFAULT: FlexStyle = { direction: 'row', justify: 'flex-start', align: 'flex-start', wrap: 'nowrap', self: 'auto' };
export const FLEX_PROPS: Record<keyof FlexStyle, { css: string; values: string[] }> = {
  direction: { css: 'flex-direction', values: ['row', 'row-reverse', 'column', 'column-reverse'] },
  justify: { css: 'justify-content', values: ['flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly'] },
  align: { css: 'align-items', values: ['flex-start', 'center', 'flex-end'] },
  wrap: { css: 'flex-wrap', values: ['nowrap', 'wrap'] },
  self: { css: 'align-self (só no último)', values: ['auto', 'flex-start', 'center', 'flex-end'] }
};
export interface FlexLevel { name: string; tip: string; items: number; props: (keyof FlexStyle)[]; goal: Partial<FlexStyle> }
export const FLEX_LEVELS: FlexLevel[] = [
  { name: 'No meio', tip: 'justify-content move os itens no eixo principal: aqui, na horizontal.', items: 3, props: ['justify'], goal: { justify: 'center' } },
  { name: 'Nas pontas', tip: 'space-between encosta o primeiro e o último nas bordas.', items: 3, props: ['justify'], goal: { justify: 'space-between' } },
  { name: 'Centro perfeito', tip: 'align-items move no eixo cruzado: aqui, na vertical.', items: 1, props: ['justify', 'align'], goal: { justify: 'center', align: 'center' } },
  { name: 'Canto de baixo', tip: 'As duas propriedades vão para o fim.', items: 2, props: ['justify', 'align'], goal: { justify: 'flex-end', align: 'flex-end' } },
  { name: 'Em pé', tip: 'flex-direction muda o eixo principal.', items: 3, props: ['direction', 'justify'], goal: { direction: 'column' } },
  { name: 'De trás para a frente', tip: 'No row-reverse, o começo é do lado direito.', items: 3, props: ['direction', 'justify'], goal: { direction: 'row-reverse', justify: 'flex-end' } },
  { name: 'Coluna central', tip: 'Em coluna, justify vira vertical e align vira horizontal.', items: 3, props: ['direction', 'justify', 'align'], goal: { direction: 'column', justify: 'center', align: 'center' } },
  { name: 'Espaços iguais', tip: 'space-evenly deixa todos os vãos do mesmo tamanho, até os das bordas.', items: 3, props: ['justify', 'align'], goal: { justify: 'space-evenly', align: 'center' } },
  { name: 'Um fora da linha', tip: 'align-self muda um item só.', items: 3, props: ['justify', 'align', 'self'], goal: { justify: 'space-between', self: 'flex-end' } },
  { name: 'Não cabe', tip: 'flex-wrap deixa os itens passarem para a linha de baixo.', items: 8, props: ['justify', 'wrap'], goal: { wrap: 'wrap', justify: 'center' } },
  { name: 'De baixo para cima', tip: 'column-reverse começa embaixo.', items: 3, props: ['direction', 'justify', 'align'], goal: { direction: 'column-reverse', align: 'flex-end' } },
  { name: 'Chefe final', tip: 'Coluna, pontas e um rebelde.', items: 3, props: ['direction', 'justify', 'align', 'self'], goal: { direction: 'column', justify: 'space-between', align: 'flex-end', self: 'flex-start' } }
];
