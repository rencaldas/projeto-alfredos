export type Rand = () => number;

/** Sorteio que se repete para a mesma semente: o desafio do dia é o mesmo o dia todo. */
export function seeded(seed: string): Rand {
  let state = 1779033703;
  for (let i = 0; i < seed.length; i += 1) state = Math.imul(state ^ seed.charCodeAt(i), 3432918353);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const randomInt = (min: number, max: number, rand: Rand = Math.random) => min + Math.floor(rand() * (max - min + 1));

export function shuffle<T>(items: readonly T[], rand: Rand = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = randomInt(0, i, rand);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Embaralha sem devolver a ordem original (listas de um item só ficam como estão). */
export function scramble<T>(items: readonly T[], rand: Rand = Math.random): T[] {
  for (let i = 0; i < 20; i += 1) {
    const out = shuffle(items, rand);
    if (out.some((item, index) => item !== items[index])) return out;
  }
  return [...items].reverse();
}
