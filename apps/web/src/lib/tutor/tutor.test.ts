import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { CHOICES, DAILY_SIZE, GAMES, TOPICS, dailyChoices, dailyPuzzle } from './catalogo';
import { BUGS, PUZZLES } from './codigo';
import {
  FLEX_LEVELS, FLEX_PROPS, HANOI_DISCS, LIGHTS_LEVELS, REGEX_LEVELS, ROBOT_LEVELS, allSwitches, gateText, gateValue, hanoiMin, hanoiMove, hanoiStart, isSorted, makeBinary,
  makeCircuit, makeColors, makeLights, makeSwaps, minSwaps, pressLight, readRegex, regexSolves, runRobot, scoreGuess, type Move, type Pegs
} from './jogos';
import { EMPTY, applyPlay, dayKey, levelOf, parseProgress, pickRound, streakNow } from './progress';
import { CLAIMS, DECKS, QUIZ, WORDS } from './quiz';
import { scramble, seeded } from './random';
import { BIGO, LACUNA, SAIDA } from './saida';

const AsyncFunction = (async () => {}).constructor as new (...args: string[]) => (...values: unknown[]) => Promise<unknown>;

/** Roda o trecho como o Node faria e junta os prints. Um erro não tratado vira o nome dele. */
async function output(code: string): Promise<string> {
  const lines: string[] = [];
  const console = { log: (...args: unknown[]) => lines.push(args.map((a) => (typeof a === 'string' ? a : inspect(a))).join(' ')) };
  try {
    await new AsyncFunction('console', code)(console);
    await new Promise((resolve) => setTimeout(resolve, 15));
  } catch (error) { lines.push((error as Error).name); }
  return lines.join(' | ');
}
const evaluate = async (code: string, call: string) => {
  try { return String(await new AsyncFunction(`${code}\nreturn ${call};`)()); } catch (error) { return (error as Error).name; }
};

describe('gabarito', () => {
  it.each(SAIDA.filter((c) => c.topic === 'JavaScript').map((c) => [c.code!, c.options[0]]))('a saída está certa: %s', async (code, right) => {
    expect(await output(code)).toBe(right);
  });

  it.each(LACUNA.filter((c) => c.out).map((c) => [c.code!, c] as const))('só a resposta certa completa: %s', async (code, item) => {
    expect(await output(code.replace('___', item.options[0]))).toBe(item.out);
    for (const wrong of item.options.slice(1)) expect(await output(code.replace('___', wrong)), wrong).not.toBe(item.out);
  });

  it.each(BUGS.map((b) => [b.title, b] as const))('o conserto resolve: %s', async (_, b) => {
    const lines = b.code.split('\n');
    expect(lines[b.bad - 1]).toBeTruthy();
    expect(lines[b.bad - 1]).not.toBe(b.fix);
    if (!b.check) return;
    expect(await evaluate(b.code, b.check.call)).not.toBe(b.check.ok);
    lines[b.bad - 1] = b.fix;
    expect(await evaluate(lines.join('\n'), b.check.call)).toBe(b.check.ok);
  });

  it.each(PUZZLES.map((p) => [p.title, p] as const))('o código montado funciona: %s', async (_, p) => {
    expect(await evaluate(p.lines.join('\n'), p.check.call)).toBe(p.check.ok);
  });

  it('nenhuma pergunta tem opção repetida nem id repetido', () => {
    for (const c of CHOICES) {
      expect(new Set(c.options).size, c.ask + c.code).toBe(4);
      expect(c.why.length).toBeGreaterThan(10);
    }
    for (const c of LACUNA) expect(c.code).toContain('___');
    const ids = [...CHOICES, ...BUGS, ...PUZZLES, ...CLAIMS].map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(BIGO.length + QUIZ.length).toBeGreaterThan(70);
  });

  it('as palavras do Termo têm 5 letras sem acento, e os pares da memória não se repetem', () => {
    for (const [word] of WORDS) expect(word).toMatch(/^[A-Z]{5}$/);
    expect(new Set(WORDS.map(([word]) => word)).size).toBe(WORDS.length);
    for (const deck of DECKS) {
      expect(deck.pairs.length).toBeGreaterThanOrEqual(6);
      expect(new Set(deck.pairs.flat()).size, deck.name).toBe(deck.pairs.length * 2);
    }
    const truths = CLAIMS.filter((c) => c.truth).length / CLAIMS.length;
    expect(truths).toBeGreaterThan(0.4);
    expect(truths).toBeLessThan(0.6);
  });
});

describe('fases', () => {
  const moves = (text: string) => [...text] as Move[];
  it.each(ROBOT_LEVELS.map((l) => [l.name, l] as const))('o robô tem solução que cabe: %s', (_, level) => {
    const [main, proc] = level.answer;
    expect(main.length).toBeLessThanOrEqual(level.main);
    expect(proc.length).toBeLessThanOrEqual(level.proc);
    expect(new Set(level.map.map((line) => line.length)).size).toBe(1);
    expect(runRobot(level.map, moves(main), moves(proc)).won).toBe(true);
  });

  it('o robô para em laço infinito e não atravessa parede', () => {
    expect(runRobot(['>#*'], moves('P'), moves('P'))).toMatchObject({ won: false, looped: true });
    expect(runRobot(['>#*'], moves('FF'), []).steps.at(-1)).toMatchObject({ row: 0, col: 0 });
  });

  it('volta ao programa depois do P1', () => {
    expect(runRobot(['>..*'], moves('PF'), moves('FF')).won).toBe(true);
  });

  it.each(REGEX_LEVELS.map((l) => [l.name, l] as const))('a regex tem solução: %s', (_, level) => {
    expect(regexSolves(readRegex(level.answer), level)).toBe(true);
    expect(regexSolves(/./, level)).toBe(false);
  });

  it('regex inválida não quebra', () => {
    expect(readRegex('(')).toBeNull();
    expect(readRegex('')).toBeNull();
  });

  it('o apagão sempre tem solução', () => {
    LIGHTS_LEVELS.forEach((_, level) => {
      const { size, grid, answer } = makeLights(level);
      expect(grid.some(Boolean)).toBe(true);
      expect(answer.reduce<boolean[]>((g, at) => pressLight(g, size, at), grid).some(Boolean)).toBe(false);
    });
  });

  it('as fases de Flexbox usam valores que existem na tela', () => {
    for (const level of FLEX_LEVELS) {
      for (const [prop, value] of Object.entries(level.goal)) {
        expect(level.props).toContain(prop);
        expect(FLEX_PROPS[prop as keyof typeof FLEX_PROPS].values).toContain(value);
      }
    }
  });

  it('Hanói: recusa disco grande sobre pequeno e fecha no mínimo', () => {
    expect(hanoiMove([[3], [1], []], 0, 1)).toBeNull();
    expect(hanoiMove([[], [1], []], 0, 1)).toBeNull();
    for (const discs of HANOI_DISCS) {
      let pegs: Pegs = hanoiStart(discs);
      let count = 0;
      const solve = (n: number, from: number, to: number, via: number) => {
        if (n === 0) return;
        solve(n - 1, from, via, to);
        pegs = hanoiMove(pegs, from, to)!;
        count += 1;
        solve(n - 1, via, to, from);
      };
      solve(discs, 0, 2, 1);
      expect(pegs[2]).toHaveLength(discs);
      expect(count).toBe(hanoiMin(discs));
    }
  });
});

describe('sorteios', () => {
  it('circuito: tem solução, começa apagado e o texto diz o mesmo que o jogo', () => {
    const rand = seeded('circuito');
    for (let round = 0; round < 60; round += 1) {
      const { gate, names } = makeCircuit(round % 9, rand);
      const all = allSwitches(names);
      expect(all.some((on) => gateValue(gate, on))).toBe(true);
      expect(gateValue(gate, all[0])).toBe(false);
      const check = new Function(...names, `return Boolean(${gateText(gate)})`);
      for (const on of all) expect(check(...names.map((n) => on[n]))).toBe(gateValue(gate, on));
    }
  });

  it('trocas: calcula o mínimo', () => {
    expect(minSwaps([1, 2, 3])).toBe(0);
    expect(minSwaps([3, 2, 1])).toBe(1);
    expect(minSwaps([2, 3, 1])).toBe(2);
    expect(minSwaps([4, 3, 2, 1])).toBe(2);
    const rand = seeded('trocas');
    for (let i = 0; i < 30; i += 1) {
      const list = makeSwaps(4 + (i % 4), rand);
      expect(minSwaps(list)).toBeGreaterThanOrEqual(2);
      expect(isSorted(list)).toBe(false);
    }
  });

  it('cores e bits', () => {
    const rand = seeded('cores');
    for (let score = 0; score < 40; score += 1) {
      const { target, options } = makeColors(score, rand);
      expect(new Set(options).size).toBe(4);
      expect(options).toContain(target);
      for (const hex of options) expect(hex).toMatch(/^#[0-9A-F]{6}$/);
      const { bits, target: number } = makeBinary(score, 5, rand);
      expect(number).toBeGreaterThan(0);
      expect(number).toBeLessThan(2 ** bits);
      expect(number).not.toBe(5);
    }
  });

  it('embaralhar nunca devolve a ordem original', () => {
    for (let i = 0; i < 50; i += 1) expect(scramble(['a', 'b'])).toEqual(['b', 'a']);
  });

  it('o desafio do dia é o mesmo o dia todo e muda no dia seguinte', () => {
    const today = dailyChoices('2026-12-26');
    expect(today).toEqual(dailyChoices('2026-12-26'));
    expect(today).toHaveLength(DAILY_SIZE);
    expect(new Set(today.map((c) => c.topic)).size).toBe(DAILY_SIZE);
    expect(today.map((c) => c.id)).not.toEqual(dailyChoices('2026-12-27').map((c) => c.id));
  });

  it('Termo: letra repetida só conta enquanto sobra', () => {
    expect(scoreGuess('ARRAY', 'ARRAY')).toEqual(['hit', 'hit', 'hit', 'hit', 'hit']);
    expect(scoreGuess('RRRXX', 'ARRAY')).toEqual(['miss', 'hit', 'hit', 'miss', 'miss']);
    expect(scoreGuess('YAXXR', 'ARRAY')).toEqual(['near', 'near', 'miss', 'miss', 'near']);
  });
});

describe('progresso', () => {
  it('conta a sequência por dia, inclusive na virada do mês', () => {
    let p = applyPlay(EMPTY, 'quiz', { xp: 10 }, '2026-12-31');
    expect(p.streak).toBe(1);
    p = applyPlay(p, 'quiz', { xp: 10 }, '2026-12-31');
    expect(p.streak).toBe(1);
    p = applyPlay(p, 'quiz', { xp: 10 }, '2027-01-01');
    expect(p).toMatchObject({ streak: 2, xp: 30 });
    expect(streakNow(p, '2027-01-02')).toBe(2);
    expect(streakNow(p, '2027-01-03')).toBe(0);
    expect(applyPlay(p, 'quiz', {}, '2027-01-05').streak).toBe(1);
  });

  it('guarda o erro até você acertar, e o acerto por assunto', () => {
    let p = applyPlay(EMPTY, 'quiz', { miss: 'quiz:a', topic: 'SQL' });
    expect(p.missed).toEqual(['quiz:a']);
    p = applyPlay(p, 'quiz', { hit: 'quiz:a', topic: 'SQL' });
    expect(p.missed).toEqual([]);
    expect(p.solved).toEqual(['quiz:a']);
    expect(p.topics.SQL).toEqual({ right: 1, total: 2 });
  });

  it('guarda o melhor resultado, para mais ou para menos', () => {
    let p = applyPlay(EMPTY, 'vf', { end: { score: 5 } });
    p = applyPlay(p, 'vf', { end: { score: 3 } });
    expect(p.games.vf).toEqual({ plays: 2, best: 5 });
    p = applyPlay(p, 'memoria', { end: { score: 12, lowerIsBetter: true } });
    p = applyPlay(p, 'memoria', { end: { score: 9, lowerIsBetter: true } });
    expect(p.games.memoria.best).toBe(9);
  });

  it('a rodada traz de volta o que você errou e prefere o que ainda não acertou', () => {
    const pool = Array.from({ length: 20 }, (_, i) => ({ id: `q:${i}` }));
    const solved = pool.slice(0, 12).map((q) => q.id);
    const round = pickRound(pool, { solved, missed: ['q:1', 'q:2'] }, 8).map((q) => q.id);
    expect(round).toContain('q:1');
    expect(round).toContain('q:2');
    expect(round.filter((id) => !solved.includes(id))).toHaveLength(6);
    expect(new Set(round).size).toBe(8);
    expect(pickRound(pool.slice(0, 3), EMPTY, 8)).toHaveLength(3);
  });

  it('o puzzle do dia muda todo dia e só dá o bônus uma vez', () => {
    const week = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'].map((day) => dailyPuzzle(day).id);
    expect(new Set(week).size).toBe(7);
    let p = applyPlay(EMPTY, 'rede', { xp: 25, end: { puzzle: true } }, '2026-12-28');
    expect(p).toMatchObject({ xp: 75, puzzleDay: '2026-12-28' });
    p = applyPlay(p, 'rede', { xp: 25, end: { puzzle: true } }, '2026-12-28');
    expect(p.xp).toBe(100);
    expect(applyPlay(p, 'fios', { end: { puzzle: false } }, '2026-12-29').xp).toBe(100);
  });

  it('sobe de nível', () => {
    expect(levelOf(0)).toEqual({ level: 1, rank: 'Hello, world', into: 0, need: 60 });
    expect(levelOf(59).level).toBe(1);
    expect(levelOf(60)).toMatchObject({ level: 2, into: 0, need: 120 });
    expect(levelOf(180).rank).toBe('Estagiário');
  });

  it('lê progresso estragado sem quebrar', () => {
    expect(parseProgress(null)).toEqual(EMPTY);
    expect(parseProgress('{oi')).toEqual(EMPTY);
    expect(parseProgress('[]')).toEqual(EMPTY);
    expect(parseProgress(JSON.stringify({ xp: 'muito', solved: ['a', 3], games: { quiz: null, vf: { plays: 2, best: 4 } } })))
      .toEqual({ ...EMPTY, solved: ['a'], games: { vf: { plays: 2, best: 4 } } });
    const p = applyPlay(EMPTY, 'quiz', { xp: 5, hit: 'quiz:a', topic: 'Git', end: { score: 1, daily: true } });
    expect(parseProgress(JSON.stringify(p))).toEqual(p);
    expect(dayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('todo jogo tem id próprio, e todo assunto tem pergunta', () => {
    expect(new Set(GAMES.map((g) => g.id)).size).toBe(GAMES.length);
    expect(TOPICS).toHaveLength(12);
  });
});
