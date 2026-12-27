import type { ReactNode } from 'react';

const [R, B, Y, G, V, O] = ['#ff5d6c', '#3fa9ff', '#ffd23f', '#35d07f', '#a78bff', '#ff9a3c'];
const box = (x: number, y: number, fill: string, w = 10, h = w, rx = 2) => <rect key={`${x},${y}`} x={x} y={y} width={w} height={h} rx={rx} fill={fill} />;
const DIM = 'currentColor';

/** Miniatura de cada jogo no card, em 48 × 48. */
const ART: Record<string, ReactNode> = {
  rede: <><g stroke={G} strokeWidth="5" fill="none"><path d="M24 24V8M24 24H40M24 24v16M24 24H8" /></g>{box(17, 17, V, 14, 14, 3)}{box(3, 20, G, 9, 8)}{box(36, 20, G, 9, 8)}{box(20, 2, G, 8, 8)}{box(20, 38, G, 8, 8)}</>,
  fios: <><g strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round"><path d="M8 8h32v16" stroke={R} /><path d="M8 24h16v16" stroke={B} /><path d="M40 40H8" stroke={Y} strokeDasharray="8 40" /></g><g><circle cx="8" cy="8" r="6" fill={R} /><circle cx="40" cy="24" r="6" fill={R} /><circle cx="8" cy="24" r="6" fill={B} /><circle cx="24" cy="40" r="6" fill={B} /></g></>,
  pilhas: <>{[[3, [R, Y, B]], [18, [G, G, G, G]], [33, [B, R]]].map(([x, colors]) => (colors as string[]).map((c, i) => box(x as number, 36 - i * 11, c, 12, 10)))}</>,
  deploy: <>{box(2, 2, `${O}`, 20, 20, 3)}<path d="M2 12h20M12 2v20" stroke="#0004" strokeWidth="2" /><path d="M32 12h12M39 6l6 6-6 6" stroke={G} strokeWidth="4" fill="none" transform="translate(-4)" /><rect x="27" y="27" width="18" height="18" rx="3" fill="none" stroke={G} strokeWidth="3" strokeDasharray="5 4" /></>,
  pixels: <>{['.#.#.', '#####', '#####', '.###.', '..#..'].flatMap((row, y) => [...row].map((c, x) => <rect key={`${x}${y}`} x={x * 9 + 2} y={y * 9 + 2} width="8" height="8" rx="1.5" fill={c === '#' ? R : DIM} opacity={c === '#' ? 1 : 0.15} />))}</>,
  bytes: <>{box(2, 2, V, 21, 21, 3)}{box(25, 2, B, 21, 21, 3)}{box(2, 25, O, 21, 21, 3)}{box(25, 25, R, 21, 21, 3)}<g fill="#fff" fontSize="12" fontWeight="800" textAnchor="middle"><text x="12.5" y="17">2</text><text x="35.5" y="17">4</text><text x="12.5" y="40">8</text><text x="35.5" y="40">16</text></g></>,
  python: <><path d="M6 40h22V26H12V12h20" stroke={G} strokeWidth="8" fill="none" strokeLinecap="round" strokeLinejoin="round" /><circle cx="33" cy="10.5" r="1.8" fill="#0b1a12" /><circle cx="42" cy="34" r="4.5" fill={R} /></>,
  minado: <>{[0, 1, 2].flatMap((y) => [0, 1, 2].map((x) => <rect key={`${x}${y}`} x={x * 16 + 1} y={y * 16 + 1} width="14" height="14" rx="2" fill={DIM} opacity={x === 1 && y === 1 ? 0.15 : 0.35} />))}<text x="24" y="29" fill={B} fontSize="14" fontWeight="800" textAnchor="middle">2</text><path d="M37 13V4l7 3-7 3" stroke={R} strokeWidth="2.5" fill={R} /><circle cx="8" cy="40" r="4" fill={R} /></>,
  robo: <><path d="M12 4 21 24l-9-4-9 4Z" fill={V} /><path d="M12 28v12h18" stroke={DIM} strokeWidth="3" strokeDasharray="4 4" fill="none" opacity=".5" /><path d="m39 30 3 6 6.5 1-4.7 4.6 1.1 6.4-5.9-3-5.9 3 1.1-6.4L29.5 37l6.5-1Z" fill={Y} transform="translate(-1 -3)" /></>,
  circuito: <><path d="M15 32c0-5-7-8-7-17a16 16 0 0 1 32 0c0 9-7 12-7 17Z" fill={Y} /><path d="M17 37h14M20 43h8" stroke={DIM} strokeWidth="3.5" /></>,
  apagao: <>{[0, 1, 2].flatMap((y) => [0, 1, 2].map((x) => { const on = x === 1 || y === 1; return <rect key={`${x}${y}`} x={x * 16 + 1} y={y * 16 + 1} width="14" height="14" rx="2" fill={on ? Y : DIM} opacity={on ? 1 : 0.2} />; }))}</>,
  hanoi: <><path d="M24 6v36M4 44h40" stroke={DIM} strokeWidth="3" opacity=".45" />{box(17, 13, G, 14, 8, 4)}{box(12, 23, B, 24, 8, 4)}{box(6, 33, V, 36, 8, 4)}</>,
  trocas: <>{[[2, 14, B], [11, 34, R], [20, 22, G], [29, 42, V], [38, 28, O]].map(([x, h, c]) => box(x as number, 46 - (h as number), c as string, 7, h as number))}</>,
  flex: <><rect x="2" y="2" width="44" height="44" rx="4" fill="none" stroke={DIM} strokeWidth="2" strokeDasharray="5 4" opacity=".6" />{box(7, 18, R, 10, 12)}{box(19, 18, B, 10, 12)}{box(31, 18, G, 10, 12)}</>,
  termo: <>{[G, DIM, Y].map((c, i) => <rect key={i} x={i * 16 + 1} y="6" width="14" height="16" rx="2" fill={c} opacity={c === DIM ? 0.3 : 1} />)}{[G, G, G].map((c, i) => <rect key={`b${i}`} x={i * 16 + 1} y="26" width="14" height="16" rx="2" fill={c} />)}</>,
  binario: <>{[1, 0, 1, 1].map((on, i) => <rect key={i} x={i * 12 + 1} y="10" width="10" height="28" rx="2" fill={on ? V : DIM} opacity={on ? 1 : 0.25} />)}<g fill="#fff" fontSize="12" fontWeight="800" textAnchor="middle">{[1, 0, 1, 1].map((on, i) => <text key={i} x={i * 12 + 6} y="28">{on}</text>)}</g></>,
  cor: <><circle cx="17" cy="17" r="15" fill={R} opacity=".85" /><circle cx="31" cy="17" r="15" fill={G} opacity=".75" /><circle cx="24" cy="31" r="15" fill={B} opacity=".75" /></>,
  memoria: <>{box(3, 4, V, 19, 40, 3)}{box(26, 4, G, 19, 40, 3)}<path d="m31 24 4 4 7-9" stroke="#fff" strokeWidth="3.5" fill="none" /><text x="12.5" y="30" fill="#fff" fontSize="17" fontWeight="800" textAnchor="middle">?</text></>
};

export const GameArt = ({ id }: { id: string }) => (ART[id] ? <svg className="tutor-mini" viewBox="0 0 48 48" aria-hidden="true">{ART[id]}</svg> : null);
