export type Topic = 'JavaScript' | 'TypeScript' | 'Python' | 'PHP' | 'SQL' | 'Git' | 'Docker' | 'Linux' | 'Web' | 'CSS' | 'Segurança' | 'Algoritmos';

/** Pergunta de escolher. A resposta certa é sempre a primeira de `options`; a tela embaralha. */
export interface Choice { id: string; topic: Topic; ask: string; code?: string; options: string[]; why: string; /** Saída esperada do código completo; só para os testes. */ out?: string }

/** Código com uma linha errada. `bad` conta a partir de 1. */
export interface Bug { id: string; topic: Topic; title: string; code: string; bad: number; fix: string; why: string; check?: Check }

/** Linhas na ordem certa; a tela embaralha. */
export interface Puzzle { id: string; topic: Topic; title: string; lines: string[]; why: string; check: Check }

/** Como o teste confere o gabarito: roda o código e depois `call`, que precisa dar `ok`. */
export interface Check { call: string; ok: string }

export interface Claim { id: string; topic: Topic; text: string; truth: boolean; why: string }

/** Id que não muda quando a lista muda de ordem: é por ele que o progresso lembra o que você já acertou. */
export function idOf(game: string, text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${game}:${hash.toString(36)}`;
}
