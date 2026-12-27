import { describe, expect, it } from 'vitest';
import type { Dir } from './jogos';
import {
  DEPOT_LEVELS, FIELDS, NET_LEVELS, PICTURES, SNAKE_SIZE, TUBE_LEVELS, WIRE_LEVELS, addByte, bugsNear, bytesStuck, clueOf, colOf, depotSolved, dragWire, fieldAround, grabWire,
  hideBugs, makeNet, makeTubes, makeWires, netPower, openField, pictureGrid, pour, pullWire, push, readDepot, rowOf, slide, solveTubes, spin, startSnake, stepSnake, tubesSolved,
  wireDone, wiresSolved, type DepotState, type Paths, type Tile
} from './puzzles';
import { seeded } from './random';

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const ALL: Dir[] = [0, 1, 2, 3];

describe('rede', () => {
  it('gira a peça', () => {
    expect(spin(1, 1)).toBe(2);
    expect(spin(8, 1)).toBe(1);
    expect(spin(3, 4)).toBe(3);
  });
  it('toda fase começa embaralhada e tem solução', () => {
    for (const level of range(NET_LEVELS)) {
      const net = makeNet(level);
      expect(netPower(net, net.turns).size).toBeLessThan(net.cells.length);
      expect(netPower(net, net.cells.map(() => 0)).size, `fase ${level}`).toBe(net.cells.length);
      expect(net.cells.every((mask) => mask > 0 && mask < 15)).toBe(true);
    }
  });
});

describe('fios', () => {
  it('toda fase tem solução, e ela pode ser desenhada com o dedo', () => {
    for (const level of range(WIRE_LEVELS)) {
      const wires = makeWires(level);
      let paths: Paths = wires.ends.map(() => []);
      wires.answer.forEach((path, wire) => {
        paths = grabWire(wires, paths, path[0])!.paths;
        for (const at of path.slice(1)) paths = pullWire(wires, paths, wire, at);
      });
      expect(paths, `fase ${level}`).toEqual(wires.answer);
      expect(wiresSolved(wires, paths)).toBe(true);
    }
  });
  it('volta, corta o outro fio e respeita as pontas', () => {
    // 0 a a a / b . . b, em 4 × 4
    const wires = { size: 4, ends: [[0, 3], [4, 7]] as [number, number][], answer: [] };
    let paths: Paths = [[], []];
    paths = grabWire(wires, paths, 0)!.paths;
    paths = dragWire(wires, paths, 0, 2);
    expect(paths[0]).toEqual([0, 1, 2]);
    paths = pullWire(wires, paths, 0, 1);
    expect(paths[0]).toEqual([0, 1]);
    expect(pullWire(wires, pullWire(wires, [[0], []], 0, 4), 0, 4)[0]).toEqual([0]);
    paths = dragWire(wires, paths, 0, 3);
    expect(wireDone(wires, paths, 0)).toBe(true);
    expect(pullWire(wires, paths, 0, 7)).toBe(paths);
    paths = pullWire(wires, pullWire(wires, [paths[0], [4, 5]], 1, 1), 1, 2);
    expect(paths).toEqual([[0], [4, 5, 1, 2]]);
    expect(grabWire(wires, paths, 5)).toEqual({ wire: 1, paths: [[0], [4, 5]] });
    expect(grabWire(wires, paths, 15)).toBeNull();
    expect(wiresSolved(wires, [[0, 1, 2, 3], [4, 5, 6, 7]])).toBe(false);
  });
});

describe('pilhas', () => {
  it('só despeja sobre a mesma cor, e leva o bloco inteiro que couber', () => {
    expect(pour([[1, 2, 2], [2], []], 0, 1)).toEqual([[1], [2, 2, 2], []]);
    expect(pour([[2, 2], [2, 2, 2]], 0, 1)).toEqual([[2], [2, 2, 2, 2]]);
    expect(pour([[1], [2]], 0, 1)).toBeNull();
    expect(pour([[], [2]], 0, 1)).toBeNull();
    expect(pour([[1]], 0, 0)).toBeNull();
  });
  it('toda fase tem solução', () => {
    for (const level of range(TUBE_LEVELS)) {
      const start = makeTubes(level);
      expect(tubesSolved(start)).toBe(false);
      const end = solveTubes(start)!.reduce((tubes, [from, to]) => pour(tubes, from, to)!, start);
      expect(tubesSolved(end), `fase ${level}`).toBe(true);
    }
  });
});

describe('deploy', () => {
  it.each(DEPOT_LEVELS.map((map, i) => [i + 1, map] as const))('a fase %i tem solução', (_, map) => {
    expect(new Set(map.map((row) => row.length)).size).toBe(1);
    const { depot, start } = readDepot(map);
    expect(start.boxes.length).toBe(depot.goals.size);
    expect(depotSolved(depot, start)).toBe(false);
    const key = (s: DepotState) => `${s.me}|${[...s.boxes].sort((a, b) => a - b)}`;
    const seen = new Set([key(start)]);
    const queue = [start];
    let solved = false;
    for (const state of queue) {
      if (depotSolved(depot, state)) { solved = true; break; }
      for (const dir of ALL) {
        const next = push(depot, state, dir);
        if (next && !seen.has(key(next))) { seen.add(key(next)); queue.push(next); }
      }
    }
    expect(solved).toBe(true);
  });
  it('não empurra duas caixas nem atravessa parede', () => {
    const { depot, start } = readDepot(['#######', '#@$$..#', '#######']);
    expect(push(depot, start, 1)).toBeNull();
    expect(push(depot, start, 0)).toBeNull();
  });
});

describe('pixels', () => {
  /** Resolve só com lógica, linha por linha, sem chutar: prova que a solução é única. */
  const fits = (clue: number[], known: (boolean | null)[]): (boolean | null)[] => {
    const options: boolean[][] = [];
    const go = (line: boolean[], rest: number[]) => {
      if (rest.length === 0 || rest[0] === 0) {
        const full = [...line, ...Array<boolean>(known.length - line.length).fill(false)];
        if (full.every((on, i) => known[i] === null || known[i] === on)) options.push(full);
        return;
      }
      for (let skip = 0; line.length + skip + rest[0] <= known.length; skip += 1) {
        const next = [...line, ...Array<boolean>(skip).fill(false), ...Array<boolean>(rest[0]).fill(true)];
        go(next.length < known.length ? [...next, false] : next, rest.slice(1));
      }
    };
    go([], clue);
    return known.map((_, i) => (options.every((o) => o[i] === options[0][i]) ? options[0][i] : null));
  };
  it.each(PICTURES.map(([name], i) => [name, i] as const))('%s se resolve sem chute', (_, level) => {
    const size = PICTURES[level][1].length;
    const picture = pictureGrid(level);
    expect(picture).toHaveLength(size * size);
    let grid = Array<boolean | null>(size * size).fill(null);
    for (let pass = 0; pass < 30; pass += 1) {
      grid = range(size).flatMap((row) => fits(clueOf(rowOf(picture, size, row)), rowOf(grid, size, row)));
      const cols = range(size).map((col) => fits(clueOf(colOf(picture, size, col)), colOf(grid, size, col)));
      grid = grid.map((_cell, i) => cols[i % size][Math.floor(i / size)]);
    }
    expect(grid).toEqual(picture);
  });
  it('conta os blocos', () => {
    expect(clueOf([true, true, false, true])).toEqual([2, 1]);
    expect(clueOf([false, false])).toEqual([0]);
  });
});

describe('bytes', () => {
  const tiles = (...row: number[]): Tile[] => row.flatMap((value, at) => (value ? [{ id: at + 1, value, at }] : []));
  const values = (list: Tile[]) => range(4).map((at) => list.find((t) => t.at === at)?.value ?? 0);
  it('junta pares iguais, uma vez por jogada', () => {
    expect(values(slide(tiles(1, 1, 1, 1), 3).tiles)).toEqual([2, 2, 0, 0]);
    expect(values(slide(tiles(1, 1, 2, 0), 3).tiles)).toEqual([2, 2, 0, 0]);
    expect(values(slide(tiles(1, 1, 1, 0), 1).tiles)).toEqual([0, 0, 1, 2]);
    expect(slide(tiles(1, 0, 0, 1), 3).gained).toBe(2);
    expect(slide(tiles(1, 2, 0, 0), 3).moved).toBe(false);
    expect(slide([{ id: 1, value: 4, at: 1 }, { id: 2, value: 4, at: 13 }], 2).tiles).toEqual([{ id: 2, value: 8, at: 13, merged: true }]);
  });
  it('sabe quando acabou, e peça nova só cai em casa vazia', () => {
    const full = range(16).map((at) => ({ id: at, at, value: (at + Math.floor(at / 4)) % 2 ? 1 : 2 }));
    expect(bytesStuck(full)).toBe(true);
    expect(bytesStuck(full.slice(1))).toBe(false);
    expect(addByte(full.slice(1)).at(-1)!.at).toBe(0);
    expect(addByte(full)).toHaveLength(16);
  });
});

describe('python', () => {
  it('anda, come, cresce e não dá meia-volta', () => {
    const start = { ...startSnake(seeded('a')), food: 0 };
    const moved = stepSnake(start, 3);
    expect(moved.body[0]).toBe(start.body[0] + 1);
    const fed = stepSnake({ ...start, food: start.body[0] + 1 }, 1);
    expect(fed).toMatchObject({ score: 1, dead: false });
    expect(fed.body).toHaveLength(4);
    expect(fed.body).not.toContain(fed.food);
  });
  it('morre na parede e no próprio corpo, mas pode seguir o rabo', () => {
    let snake = { ...startSnake(), food: 0 };
    for (let i = 0; i < SNAKE_SIZE; i += 1) snake = snake.dead ? snake : stepSnake(snake, 1);
    expect(snake.dead).toBe(true);
    const square = { body: [15, 16, 29, 28], dir: 3 as Dir, food: 0, score: 0, dead: false };
    expect(stepSnake(square, 2).dead).toBe(false);
    expect(stepSnake({ ...square, body: [15, 16, 29, 28, 27] }, 2).dead).toBe(true);
  });
});

describe('bug minado', () => {
  it('o primeiro toque sempre abre um espaço, e dá para ganhar', () => {
    const rand = seeded('minado');
    for (const field of FIELDS) {
      for (const first of [0, field.cols - 1, field.rows * field.cols - 1, 20]) {
        const bugs = hideBugs(field, first, rand);
        expect(bugs.size).toBe(field.bugs);
        expect(bugsNear(first, field, bugs)).toBe(0);
        const open = openField(first, field, bugs, new Set(), new Set());
        expect(open.size).toBeGreaterThanOrEqual(4);
        expect([...open].some((at) => bugs.has(at))).toBe(false);
      }
    }
    expect(fieldAround(0, FIELDS[0])).toHaveLength(3);
  });
  it('não abre casa com bandeira', () => {
    const field = { rows: 1, cols: 3, bugs: 0 };
    expect([...openField(0, field, new Set(), new Set(), new Set([1]))]).toEqual([0]);
  });
});
