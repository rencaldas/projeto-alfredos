import { randomInt, seeded, shuffle, type Rand } from './random';
import type { Dir } from './jogos';

// Regras dos puzzles de tocar, arrastar e deslizar. As fases saem de uma semente: a fase 7 é sempre a mesma.

const STEP: [row: number, col: number][] = [[-1, 0], [0, 1], [1, 0], [0, -1]];

/** A casa vizinha numa grade de `cols` colunas, ou -1 se sair dela. */
export function neighbor(at: number, dir: Dir, rows: number, cols: number): number {
  const row = Math.floor(at / cols) + STEP[dir][0];
  const col = (at % cols) + STEP[dir][1];
  return row < 0 || col < 0 || row >= rows || col >= cols ? -1 : row * cols + col;
}
const DIRS: Dir[] = [0, 1, 2, 3];
const around = (at: number, rows: number, cols: number) => DIRS.map((dir) => neighbor(at, dir, rows, cols)).filter((n) => n >= 0);

/* Rede: cada peça é um mapa de bits das saídas (1 cima, 2 direita, 4 baixo, 8 esquerda). */
export interface Net { size: number; server: number; cells: number[]; turns: number[] }
export const NET_LEVELS = 30;

export const spin = (mask: number, turns: number) => {
  let out = mask;
  for (let i = 0; i < turns % 4; i += 1) out = ((out << 1) & 15) | (out >> 3);
  return out;
};

/** Quem está ligado ao servidor: a saída de uma peça precisa encontrar a da vizinha. */
export function netPower(net: Net, turns: readonly number[]): Set<number> {
  const on = new Set([net.server]);
  for (const at of on) {
    for (const dir of DIRS) {
      const next = neighbor(at, dir, net.size, net.size);
      if (next >= 0 && spin(net.cells[at], turns[at]) & (1 << dir) && spin(net.cells[next], turns[next]) & (1 << ((dir + 2) % 4))) on.add(next);
    }
  }
  return on;
}

export function makeNet(level: number): Net {
  const size = level < 3 ? 3 : level < 9 ? 4 : level < 17 ? 5 : level < 24 ? 6 : 7;
  for (let attempt = 0; ; attempt += 1) {
    const rand = seeded(`rede:${level}:${attempt}`);
    const cells = Array<number>(size * size).fill(0);
    const server = Math.floor(size / 2) * size + Math.floor(size / 2);
    const seen = new Set([server]);
    const active = [server];
    while (active.length) {
      const pick = rand() < 0.6 ? active.length - 1 : randomInt(0, active.length - 1, rand);
      const at = active[pick];
      const ways = DIRS.filter((dir) => { const n = neighbor(at, dir, size, size); return n >= 0 && !seen.has(n); });
      const exits = DIRS.filter((dir) => cells[at] & (1 << dir)).length;
      if (!ways.length || exits >= 3) { active.splice(pick, 1); continue; }
      const dir = ways[randomInt(0, ways.length - 1, rand)];
      const next = neighbor(at, dir, size, size);
      cells[at] |= 1 << dir;
      cells[next] |= 1 << ((dir + 2) % 4);
      seen.add(next);
      active.push(next);
    }
    const net: Net = { size, server, cells, turns: cells.map(() => randomInt(0, 3, rand)) };
    if (seen.size === cells.length && netPower(net, net.turns).size < cells.length / 2) return net;
  }
}

/* Fios: ligar os pares sem cruzar e sem deixar casa vazia. */
export interface Wires { size: number; ends: [number, number][]; answer: number[][] }
export type Paths = number[][];
export const WIRE_LEVELS = 30;

/** Um caminho que passa por toda a grade, embaralhado e cortado em pedaços: cada pedaço vira um fio. */
export function makeWires(level: number): Wires {
  const size = level < 4 ? 4 : level < 11 ? 5 : level < 19 ? 6 : level < 26 ? 7 : 8;
  const count = size === 4 ? 3 : size - 1 + (level % 2);
  for (let attempt = 0; ; attempt += 1) {
    const rand = seeded(`fios:${level}:${attempt}`);
    let path = Array.from({ length: size * size }, (_, i) => { const row = Math.floor(i / size); return row * size + (row % 2 ? size - 1 - (i % size) : i % size); });
    for (let i = 0; i < size * size * 12; i += 1) {
      if (rand() < 0.5) path.reverse();
      const end = path[path.length - 1];
      const options = around(end, size, size).filter((n) => n !== path[path.length - 2]);
      const at = path.indexOf(options[randomInt(0, options.length - 1, rand)]);
      path = [...path.slice(0, at + 1), ...path.slice(at + 1).reverse()];
    }
    const lengths = Array<number>(count).fill(3);
    for (let left = size * size - 3 * count; left > 0; left -= 1) lengths[randomInt(0, count - 1, rand)] += 1;
    let from = 0;
    const answer = lengths.map((length) => path.slice(from, (from += length)));
    const ends = answer.map((p): [number, number] => [p[0], p[p.length - 1]]);
    // Pontas coladas entregam o fio de graça.
    if (ends.every(([a, b]) => !around(a, size, size).includes(b)) || attempt > 400) return { size, ends, answer };
  }
}

const wireAt = (paths: Paths, at: number) => paths.findIndex((path) => path.includes(at));
export const wireDone = (wires: Wires, paths: Paths, wire: number) => {
  const path = paths[wire];
  const [a, b] = wires.ends[wire];
  return path.length > 1 && path.includes(a) && path.includes(b);
};
export const wiresSolved = (wires: Wires, paths: Paths) =>
  wires.ends.every((_, wire) => wireDone(wires, paths, wire)) && paths.reduce((sum, path) => sum + path.length, 0) === wires.size ** 2;

/** Dedo encostou: numa ponta recomeça o fio; no meio de um fio, volta até ali. Devolve null se não há fio. */
export function grabWire(wires: Wires, paths: Paths, at: number): { wire: number; paths: Paths } | null {
  const end = wires.ends.findIndex((pair) => pair.includes(at));
  if (end >= 0) return { wire: end, paths: paths.map((path, i) => (i === end ? [at] : path)) };
  const wire = wireAt(paths, at);
  if (wire < 0) return null;
  return { wire, paths: paths.map((path, i) => (i === wire ? path.slice(0, path.indexOf(at) + 1) : path)) };
}

/** Leva o fio até uma casa vizinha. Voltar desfaz, passar por cima de outro fio corta o outro. */
export function pullWire(wires: Wires, paths: Paths, wire: number, at: number): Paths {
  const path = paths[wire];
  const head = path[path.length - 1];
  if (head === undefined || !around(head, wires.size, wires.size).includes(at)) return paths;
  const back = path.indexOf(at);
  if (back >= 0) return paths.map((p, i) => (i === wire ? p.slice(0, back + 1) : p));
  if (wireDone(wires, paths, wire)) return paths;
  const owner = wires.ends.findIndex((pair) => pair.includes(at));
  if (owner >= 0 && owner !== wire) return paths;
  return paths.map((p, i) => (i === wire ? [...p, at] : p.includes(at) ? p.slice(0, p.indexOf(at)) : p));
}

/** O dedo rápido pula casas: anda uma por vez até onde ele está. */
export function dragWire(wires: Wires, paths: Paths, wire: number, to: number): Paths {
  let now = paths;
  for (let i = 0; i < wires.size * 2; i += 1) {
    const head = now[wire].at(-1)!;
    if (head === to) break;
    const rows = Math.floor(to / wires.size) - Math.floor(head / wires.size);
    const cols = (to % wires.size) - (head % wires.size);
    const dir: Dir = Math.abs(rows) > Math.abs(cols) ? (rows < 0 ? 0 : 2) : cols < 0 ? 3 : 1;
    const next = pullWire(wires, now, wire, neighbor(head, dir, wires.size, wires.size));
    if (next === now) break;
    now = next;
  }
  return now;
}

/* Pilhas: só o topo se mexe (LIFO). Cada pilha vai de baixo para cima. */
export type Tubes = number[][];
export const TUBE_SIZE = 4;
export const TUBE_LEVELS = 30;

export function pour(tubes: Tubes, from: number, to: number): Tubes | null {
  const source = tubes[from];
  const target = tubes[to];
  const color = source.at(-1);
  if (color === undefined || from === to || target.length >= TUBE_SIZE || (target.length > 0 && target.at(-1) !== color)) return null;
  let run = 0;
  while (source.at(-1 - run) === color) run += 1;
  const moved = Math.min(run, TUBE_SIZE - target.length);
  return tubes.map((tube, i) => (i === from ? tube.slice(0, -moved) : i === to ? [...tube, ...Array<number>(moved).fill(color)] : tube));
}
const uniform = (tube: number[]) => tube.every((color) => color === tube[0]);
export const tubeDone = (tube: number[]) => tube.length === TUBE_SIZE && uniform(tube);
export const tubesSolved = (tubes: Tubes) => tubes.every((tube) => tube.length === 0 || tubeDone(tube));

/** Uma solução (não a menor), ou null se não achar dentro do limite. */
export function solveTubes(start: Tubes, limit = 6000): [number, number][] | null {
  const seen = new Set<string>();
  const moves: [number, number][] = [];
  const walk = (tubes: Tubes): boolean => {
    if (tubesSolved(tubes)) return true;
    const key = tubes.map((tube) => tube.join('')).sort().join('|');
    if (seen.has(key) || seen.size > limit) return false;
    seen.add(key);
    const empty = tubes.findIndex((tube) => tube.length === 0);
    for (let from = 0; from < tubes.length; from += 1) {
      if (tubeDone(tubes[from])) continue;
      for (let to = 0; to < tubes.length; to += 1) {
        if (tubes[to].length === 0 && (to !== empty || uniform(tubes[from]))) continue;
        const next = pour(tubes, from, to);
        if (!next) continue;
        moves.push([from, to]);
        if (walk(next)) return true;
        moves.pop();
      }
    }
    return false;
  };
  return walk(start) ? moves : null;
}

export function makeTubes(level: number): Tubes {
  const colors = Math.min(9, 3 + Math.floor((level + 1) / 4));
  for (let attempt = 0; ; attempt += 1) {
    const all = shuffle(Array.from({ length: colors * TUBE_SIZE }, (_, i) => i % colors), seeded(`pilhas:${level}:${attempt}`));
    const tubes: Tubes = [...Array.from({ length: colors }, (_, i) => all.slice(i * TUBE_SIZE, (i + 1) * TUBE_SIZE)), [], []];
    if (!tubes.some(tubeDone) && solveTubes(tubes)) return tubes;
  }
}

/* Deploy (Sokoban): # parede, @ você, $ caixa, . destino, + você sobre um destino. */
export interface Depot { rows: number; cols: number; walls: Set<number>; goals: Set<number> }
export interface DepotState { me: number; boxes: number[] }
export const DEPOT_LEVELS: string[][] = [
  ['######', '#+   #', '# $  #', '###  #', '######'],
  ['######', '#@  .#', '#  $ #', '#  # #', '######'],
  ['######', '#@  ##', '#  $ #', '# #  #', '#.#  #', '######'],
  ['######', '#   ##', '#  $+#', '##$ .#', '#   ##', '######'],
  ['######', '#+  ##', '# .$ #', '# $  #', '###  #', '######'],
  ['#######', '#@  #.#', '#    .#', '# $$  #', '###   #', '#######'],
  ['#######', '#@##  #', '# $   #', '#. $  #', '#.#  ##', '#######'],
  ['#######', '###@ .#', '# # # #', '#  $  #', '# .$  #', '#######'],
  ['#######', '#+ #  #', '#  #  #', '# $   #', '# .$ ##', '#######'],
  ['#######', '#+ $ ##', '#.$   #', '# #$  #', '###   #', '###  .#', '#######'],
  ['#######', '##  ..#', '#   ###', '#   $@#', '##$## #', '#.  $ #', '#######'],
  ['#######', '#  #  #', '#  $  #', '#  #  #', '#. .$##', '#  #@##', '#######'],
  ['#######', '#   #@#', '#   $ #', '##$#.##', '#     #', '#   . #', '#######'],
  ['########', '##.. # #', '#@$ $# #', '###$ # #', '#      #', '#.    ##', '########'],
  ['########', '#+ #   #', '# $# $ #', '#      #', '#.$# #.#', '#   ####', '########']
];

export function readDepot(map: string[]): { depot: Depot; start: DepotState } {
  const cols = map[0].length;
  const cells = [...map.join('')];
  const where = (kinds: string) => cells.flatMap((cell, i) => (kinds.includes(cell) ? [i] : []));
  return { depot: { rows: map.length, cols, walls: new Set(where('#')), goals: new Set(where('.+*')) }, start: { me: where('@+')[0], boxes: where('$*') } };
}

export function push({ rows, cols, walls }: Depot, { me, boxes }: DepotState, dir: Dir): DepotState | null {
  const to = neighbor(me, dir, rows, cols);
  if (to < 0 || walls.has(to)) return null;
  if (!boxes.includes(to)) return { me: to, boxes };
  const beyond = neighbor(to, dir, rows, cols);
  if (beyond < 0 || walls.has(beyond) || boxes.includes(beyond)) return null;
  return { me: to, boxes: boxes.map((box) => (box === to ? beyond : box)) };
}
export const depotSolved = ({ goals }: Depot, { boxes }: DepotState) => boxes.every((box) => goals.has(box));

/* Pixels (nonograma) */
export const PICTURES: [name: string, rows: string[]][] = ([
  ['Coração', '.#.#. ##### ##### .###. ..#..'],
  ['Play', '#.... ###.. ##### ###.. #....'],
  ['Casa', '..#.. .###. ##### ##.## ##.##'],
  ['Café', '####. ##### ##### ####. .##..'],
  ['Raio', '..##. .##.. ##### ..##. .##..'],
  ['Seta', '..#.. .###. #.#.# ..#.. ..#..'],
  ['Fantasma', '..####.. .######. #..#..## #..#..## ######## ######## ######## #.##.##.'],
  ['Invasor', '...##... ..####.. .######. ##.##.## ######## ..#..#.. .#.##.#. #.#..#.#'],
  ['Disquete', '#######. #.###.## #.###.## #.....## ######## ##....## ##....## ########'],
  ['Caveira', '.######. ######## #..##..# #..##..# ######## .##..##. .######. .#.##.#.'],
  ['Cadeado', '..####.. .##..##. .#....#. ######## ###..### ###..### ######## ########'],
  ['Cogumelo', '...####... ..######.. .##.##.##. .##.##.##. ########## ########## ...####... ...#..#... ...#..#... ...####...'],
  ['Monitor', '########## #........# #.##..##.# #.##..##.# #........# #.######.# ########## ....##.... ....##.... ..######..'],
  ['Gato', '#........# ##......## ########## #..####..# #..####..# ########## ####..#### .########. ..######.. ...####...'],
  ['Bug', '..#....#.. ...#..#... ...####... #.######.# .########. ####..#### .########. #.######.# ...####... ..#....#..'],
  ['Controle', '.......... ..#....#.. .########. ##.####.## #...##.#.# ##.####.## ########## ###....### ##......## ..........'],
  ['Pinguim', '...####... ..######.. ..#.##.#.. ..######.. .###..###. .##....##. ###....### ###....### .###..###. ###.##.###']
] satisfies [string, string][]).map(([name, rows]) => [name, rows.split(' ')]);

/** Os números da linha: o tamanho de cada bloco pintado, em ordem. Linha vazia é 0. */
export function clueOf(line: readonly boolean[]): number[] {
  const out: number[] = [];
  line.forEach((on, i) => { if (on) { if (i > 0 && line[i - 1]) out[out.length - 1] += 1; else out.push(1); } });
  return out.length ? out : [0];
}
export const rowOf = <T,>(grid: readonly T[], size: number, row: number) => grid.slice(row * size, (row + 1) * size);
export const colOf = <T,>(grid: readonly T[], size: number, col: number) => Array.from({ length: size }, (_, row) => grid[row * size + col]);
export const pictureGrid = (level: number) => [...PICTURES[level][1].join('')].map((cell) => cell === '#');

/* Bytes (2048 começando do 1) */
export interface Tile { id: number; value: number; at: number; merged?: boolean }
export const BYTE_SIZE = 4;

export function slide(tiles: readonly Tile[], dir: Dir): { tiles: Tile[]; gained: number; moved: boolean } {
  const out: Tile[] = [];
  let gained = 0;
  let moved = false;
  for (let lane = 0; lane < BYTE_SIZE; lane += 1) {
    // As casas da faixa, começando pela parede para onde tudo desliza.
    const cells = Array.from({ length: BYTE_SIZE }, (_, i) => {
      const along = dir === 1 || dir === 2 ? BYTE_SIZE - 1 - i : i;
      return dir % 2 ? lane * BYTE_SIZE + along : along * BYTE_SIZE + lane;
    });
    let slot = 0;
    let last: Tile | null = null;
    for (const cell of cells) {
      const tile = tiles.find((t) => t.at === cell);
      if (!tile) continue;
      if (last && !last.merged && last.value === tile.value) {
        last.value *= 2;
        last.merged = true;
        gained += last.value;
        moved = true;
        continue;
      }
      last = { id: tile.id, value: tile.value, at: cells[slot] };
      if (last.at !== tile.at) moved = true;
      out.push(last);
      slot += 1;
    }
  }
  return { tiles: out, gained, moved };
}

export function addByte(tiles: readonly Tile[], rand: Rand = Math.random): Tile[] {
  const free = Array.from({ length: BYTE_SIZE ** 2 }, (_, i) => i).filter((i) => !tiles.some((t) => t.at === i));
  if (!free.length) return [...tiles];
  const id = Math.max(0, ...tiles.map((t) => t.id)) + 1;
  return [...tiles, { id, value: rand() < 0.9 ? 1 : 2, at: free[randomInt(0, free.length - 1, rand)] }];
}
export const bytesStuck = (tiles: readonly Tile[]) => DIRS.every((dir) => !slide(tiles, dir).moved);

/* Python (a cobrinha) */
export const SNAKE_SIZE = 13;
export interface Snake { body: number[]; dir: Dir; food: number; score: number; dead: boolean }

const placeFood = (body: number[], rand: Rand) => {
  const free = Array.from({ length: SNAKE_SIZE ** 2 }, (_, i) => i).filter((i) => !body.includes(i));
  return free.length ? free[randomInt(0, free.length - 1, rand)] : -1;
};
export function startSnake(rand: Rand = Math.random): Snake {
  const middle = Math.floor(SNAKE_SIZE / 2) * SNAKE_SIZE + 4;
  const body = [middle, middle - 1, middle - 2];
  return { body, dir: 1, food: placeFood(body, rand), score: 0, dead: false };
}
export function stepSnake(snake: Snake, turn: Dir, rand: Rand = Math.random): Snake {
  // Meia-volta não existe: ela morderia o próprio pescoço.
  const dir = (turn + 2) % 4 === snake.dir ? snake.dir : turn;
  const head = neighbor(snake.body[0], dir, SNAKE_SIZE, SNAKE_SIZE);
  const ate = head === snake.food;
  // A ponta do rabo sai do lugar no mesmo passo, então dá para ocupar a casa dela.
  const rest = ate ? snake.body : snake.body.slice(0, -1);
  if (head < 0 || rest.includes(head)) return { ...snake, dir, dead: true };
  const body = [head, ...rest];
  if (!ate) return { ...snake, body, dir };
  const food = placeFood(body, rand);
  return { body, dir, food, score: snake.score + 1, dead: food < 0 };
}

/* Bug minado */
export interface Field { rows: number; cols: number; bugs: number }
export const FIELDS: (Field & { name: string })[] = [
  { name: 'Fácil', rows: 8, cols: 7, bugs: 7 }, { name: 'Médio', rows: 10, cols: 8, bugs: 13 }, { name: 'Difícil', rows: 12, cols: 9, bugs: 21 }
];

export function fieldAround(at: number, { rows, cols }: Field): number[] {
  const row = Math.floor(at / cols);
  const col = at % cols;
  const out: number[] = [];
  for (let r = Math.max(0, row - 1); r <= Math.min(rows - 1, row + 1); r += 1) {
    for (let c = Math.max(0, col - 1); c <= Math.min(cols - 1, col + 1); c += 1) if (r * cols + c !== at) out.push(r * cols + c);
  }
  return out;
}
/** O primeiro toque e as casas em volta nunca têm bug. */
export function hideBugs(field: Field, first: number, rand: Rand = Math.random): Set<number> {
  const safe = new Set([first, ...fieldAround(first, field)]);
  return new Set(shuffle(Array.from({ length: field.rows * field.cols }, (_, i) => i).filter((i) => !safe.has(i)), rand).slice(0, field.bugs));
}
export const bugsNear = (at: number, field: Field, bugs: ReadonlySet<number>) => fieldAround(at, field).filter((n) => bugs.has(n)).length;
/** Abre uma casa; se não há bug por perto, abre as vizinhas também. */
export function openField(at: number, field: Field, bugs: ReadonlySet<number>, open: ReadonlySet<number>, flags: ReadonlySet<number>): Set<number> {
  const out = new Set(open);
  const queue = [at];
  for (const cell of queue) {
    if (out.has(cell) || flags.has(cell)) continue;
    out.add(cell);
    if (!bugs.has(cell) && bugsNear(cell, field, bugs) === 0) queue.push(...fieldAround(cell, field));
  }
  return out;
}
