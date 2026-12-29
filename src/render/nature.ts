import type { NodeType } from '../sim/types';
import type { Pt } from './camera';
import type { Pen } from './pen';
import { sprite, type Sprite } from './sprites';

type Rnd = () => number; type Snow = 0 | 1 | 2; type Tones3 = readonly [dark: string, mid: string, light: string];
const seeded = (n: number): Rnd => { let s = Math.imul(n + 11, 2654435761) | 1; return () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5; return (s >>> 0) / 4294967296; }; };
const WHITE = '#f4f8fc', SHADE = '#c9d7e8', BARK = '#5b4331', BARK_LIGHT = '#8a6a4c';

/** What grows in a wood. The first three shed their leaves. */
export const TREES = ['oak', 'beech', 'birch', 'fir', 'spruce', 'pine', 'cypress', 'olive'] as const;
export type Tree = (typeof TREES)[number];
/** Shapes of each kind. */
export const SHAPES = 3;
/** Which tree stands on a tile. Woods hold together: most trees in one place are of one kind. `cold` as in `season.ts`, `grove` and `luck` from 0 to 1. */
export function treeAt(cold: number, grove: number, luck: number): Tree {
  const v = luck < 0.68 ? grove : (luck - 0.68) / 0.32; const of = (all: readonly (readonly [Tree, number])[]): Tree => { let s = 0; for (const [t, share] of all) if (v < (s += share)) return t; return all.at(-1)![0]; };
  if (cold > 0.75) return of([['spruce', 0.32], ['fir', 0.25], ['birch', 0.18], ['beech', 0.25]]); if (cold > 0.42) return of([['beech', 0.32], ['oak', 0.32], ['fir', 0.22], ['birch', 0.14]]);
  if (cold > 0.12) return of([['oak', 0.42], ['beech', 0.2], ['pine', 0.2], ['cypress', 0.1], ['olive', 0.08]]); return of([['pine', 0.34], ['oak', 0.2], ['olive', 0.28], ['cypress', 0.18]]);
}
/** Colors of the leaves from fresh to red and gold. */
const LEAVES: Record<'oak' | 'beech' | 'birch', readonly Tones3[]> = {
  oak: [['#4e7a2c', '#77a83c', '#a9cf5c'], ['#2f5a2b', '#467a37', '#76a34a'], ['#5d6a2a', '#87903a', '#b9b250'], ['#8a4a1f', '#b86a28', '#dd9a3e']],
  beech: [['#5a8a34', '#88b84a', '#bcdc72'], ['#35642f', '#51873b', '#86b254'], ['#7a7a2c', '#a89c38', '#d6c552'], ['#9a3f20', '#c65f2a', '#ea9444']],
  birch: [['#6b9440', '#9cc45a', '#cbe387'], ['#477a3c', '#6a9c4a', '#a0c468'], ['#8f8f34', '#c0b043', '#e6d765'], ['#b07c1e', '#dba92e', '#f6d862']],
};
const GREEN: Record<'fir' | 'spruce' | 'pine' | 'cypress' | 'olive', Tones3> = { fir: ['#1d4438', '#2c5f49', '#4c8463'], spruce: ['#1b3b36', '#285349', '#457768'], pine: ['#2c5328', '#437236', '#6f9c4a'], cypress: ['#21452f', '#32603b', '#54814c'], olive: ['#59694a', '#7f8f66', '#b0ba8c'] };

/** A crown of leaves: round lobes, and small dabs that get lighter toward the light on the upper left. */
function crown(p: Pen, rnd: Rnd, lobes: readonly (readonly [x: number, y: number, r: number])[], [dark, mid, light]: Tones3, snow: Snow): void {
  for (const [x, y, r] of lobes) p.dot(x + 1.5, y + 2, r, dark, r * 0.86); for (const [x, y, r] of lobes) p.dot(x - r * 0.14, y - r * 0.16, r * 0.82, mid, r * 0.68);
  for (const [x, y, r] of lobes) for (let i = 0; i < r * 2.4; i++) {
    const a = rnd() * 6.3, d = Math.sqrt(rnd()) * r, u = Math.cos(a) * d, v = Math.sin(a) * d * 0.88, lit = (-u * 0.7 - v) / r + (rnd() - 0.5) * 0.5, s = 1.7 + rnd() * 1.9; p.dot(x + u, y + v, s, lit > 0.42 ? light : lit > -0.25 ? mid : dark, s * 0.74);
  }
  if (snow) for (const [x, y, r] of lobes) for (let i = 0; i < r * (snow > 1 ? 1.7 : 0.6); i++) { const q = (rnd() - 0.5) * 1.8, d = r * (0.95 - rnd() * (snow > 1 ? 0.75 : 0.35)), u = Math.sin(q) * d, v = -Math.cos(q) * d * 0.88, s = 2 + rnd() * 2.2; p.dot(x + u + 0.6, y + v + 1.3, s, SHADE, s * 0.7); p.dot(x + u, y + v, s, WHITE, s * 0.66); }
}
const trunk = (p: Pen, x: number, y: number, h: number, w: number, dark = BARK, light = BARK_LIGHT): void => { p.poly([[x - w * 0.8, y + 1], [x - w * 0.42, y - h], [x + w * 0.42, y - h], [x + w * 0.9, y + 1], [x, y + 3]], dark); p.poly([[x - w * 0.8, y + 1], [x - w * 0.42, y - h], [x - w * 0.02, y - h], [x - w * 0.15, y + 2]], light); };
/** Boughs of a tree without leaves. */
function bough(p: Pen, rnd: Rnd, x: number, y: number, a: number, l: number, w: number, color: string, snow: Snow): void {
  const u = x + Math.sin(a) * l, v = y - Math.cos(a) * l; p.line([[x, y], [u, v]], color, w); if (snow && l > 5 && Math.abs(a) > 0.25) p.line([[x + (u - x) * 0.2, y + (v - y) * 0.2 - w * 0.5], [u, v - w * 0.5]], WHITE, w * (snow > 1 ? 0.75 : 0.45));
  if (l < 5) return; const n = rnd() < 0.4 ? 3 : 2; for (let i = 0; i < n; i++) bough(p, rnd, u, v, a * 0.75 + (i - (n - 1) / 2) * (0.62 + rnd() * 0.3) + (rnd() - 0.5) * 0.25, l * (0.6 + rnd() * 0.16), Math.max(0.8, w * 0.62), color, snow);
}
/** Layers of drooping branches, for firs and spruces. */
function needles(p: Pen, rnd: Rnd, x: number, y: number, h: number, r: number, [dark, mid, light]: Tones3, snow: Snow): void {
  const n = Math.round(h / 9); for (let i = 0; i < n; i++) {
    const k = i / n, yy = y - k * h, rr = r * (1 - k) ** 0.85 + 2, top = yy - h / n * 1.9, edge: Pt[] = [], m = 6; for (let j = 0; j <= m; j++) { const q = (j / m) * 2 - 1; edge.push([x + q * rr, yy + (1 - q * q) * rr * 0.28 + (j % 2 ? -2.6 : 1.2) + (rnd() - 0.5) * 1.6]); }
    p.poly([[x, top], ...[...edge].reverse()], dark); p.poly([[x, top], edge[m >> 1]!, edge[2]!, edge[1]!, edge[0]!], mid); p.line([[x - rr * 0.16, top + (yy - top) * 0.45], [x - rr * 0.7, yy - 1]], light, 1.7); p.line([[x, top + 5], [x - rr * 0.3, yy]], light, 1.1);
    if (snow) { p.line([[x - rr * 0.92, yy - 0.5], [x - rr * 0.42, yy - (yy - top) * 0.42]], WHITE, snow > 1 ? 4.2 : 2); if (snow > 1) { p.line([[x + rr * 0.86, yy - 0.5], [x + rr * 0.4, yy - (yy - top) * 0.4]], SHADE, 3.6); p.line([[x - rr * 0.3, yy + 1], [x + rr * 0.1, yy - 4]], WHITE, 3); } }
  }
}
function paintTree(p: Pen, kind: Tree, shape: number, leaf: number, snow: Snow): void {
  const rnd = seeded(TREES.indexOf(kind) * 31 + shape * 7), j = (d: number): number => (rnd() - 0.5) * 2 * d; p.dot(10, 2, kind === 'cypress' ? 15 : 25, '#141c2a4d', kind === 'cypress' ? 6 : 10);
  // A little of everything grows at its foot.
  const shrub: Tones3 = kind === 'olive' || kind === 'pine' ? ['#4a5a34', '#6d7e48', '#98a566'] : leaf > 2 ? ['#6a4b28', '#8f6a36', '#b58c4c'] : ['#2e5230', '#456f3a', '#739a4e'];
  if (leaf < 4 || kind === 'pine' || kind === 'olive') for (const s of [-1, 1]) if (rnd() < 0.75) crown(p, rnd, [[s * (13 + rnd() * 8), -2 + j(3), 5 + rnd() * 3]], shrub, snow); 
  if (kind === 'oak' || kind === 'beech' || kind === 'birch') {
    const tall = kind === 'oak' ? 21 + shape * 3 : kind === 'beech' ? 30 + shape * 5 : 27 + shape * 6, wide = kind === 'oak' ? 1.15 : kind === 'beech' ? 0.95 : 0.7, bark = kind === 'birch' ? '#cfcabb' : kind === 'beech' ? '#6f665a' : BARK, light = kind === 'birch' ? '#f3f0e6' : kind === 'beech' ? '#9c9284' : BARK_LIGHT;
    if (leaf === 4) { trunk(p, 0, 0, tall * 0.8, kind === 'birch' ? 3.4 : 5); for (const a of [-0.55, 0.02, 0.6]) bough(p, rnd, 0, -tall * 0.74, a * wide + j(0.12), 15 + rnd() * 5, kind === 'birch' ? 2.4 : 3.4, bark, snow); if (kind === 'birch') for (let i = 0; i < 4; i++) p.line([[-1.6, -4 - i * 5], [0.4, -4.5 - i * 5]], '#3b352e', 1.2); return; }
    trunk(p, 0, 0, tall, kind === 'birch' ? 3.4 : 5.4, bark, light); if (kind === 'birch') for (let i = 0; i < 4; i++) p.line([[-1.8, -4 - i * 6], [0.6, -4.6 - i * 6]], '#3b352e', 1.3); p.line([[0, -tall * 0.7], [10 * wide, -tall - 5]], bark, 2.6); p.line([[0, -tall * 0.75], [-10 * wide, -tall - 7]], bark, 2.6);
    const R = kind === 'oak' ? 15 : kind === 'beech' ? 14 : 11, lobes = [[14 * wide, -tall - 5, R], [-14 * wide, -tall - 7, R], [1, -tall - 3, R + 1], [9 * wide, -tall - 18, R], [-8 * wide, -tall - 20, R], [j(3), -tall - (kind === 'oak' ? 27 : 33), R - 2]].map(([x, y, r]) => [x! + j(2.5), y! + j(2.5), r! + j(1.6)] as const);
    crown(p, rnd, lobes, LEAVES[kind][leaf]!, snow); if (leaf === 0 && shape === 1 && kind === 'beech') for (const [x, y, r] of lobes) for (let i = 0; i < 8; i++) p.dot(x + j(r * 0.8), y + j(r * 0.7), 1.7, i % 3 ? '#fbeef0' : '#f3c4cf'); return;
  }
  if (kind === 'fir' || kind === 'spruce') { const h = (kind === 'fir' ? 62 : 74) + shape * 9, r = kind === 'fir' ? 23 : 18; trunk(p, 0, 0, 12, 4.4); needles(p, rnd, 0, -7, h, r, GREEN[kind], snow); return; }
  if (kind === 'cypress') { const h = 66 + shape * 10; trunk(p, 0, 0, 9, 3.6); crown(p, rnd, Array.from({ length: 17 }, (_, i) => { const k = i / 16; return [j(0.7), -9 - k * h, (3 + Math.sin(Math.min(1, k * 1.25 + 0.25) * Math.PI) * 7.5) + 0.5] as const; }), GREEN.cypress, 0); if (snow) for (let i = 0; i < 7 * snow; i++) p.dot(j(4.5) - 1.5, -16 - rnd() * (h - 12), 1.5 + rnd() * 1.6, WHITE, 1.1); return; } // Snow slides off its steep sides.
  if (kind === 'olive') { p.line([[0, 1], [-3, -10], [2, -17]], '#6a5a48', 6.5); p.line([[-1, -8], [-10, -18]], '#6a5a48', 3.4); p.line([[-2, -1], [-4, -9]], '#988469', 2); crown(p, rnd, [[12 + j(2), -21, 11], [-12 + j(2), -20, 11], [1, -25, 13], [j(4), -34 - shape * 2, 10]], GREEN.olive, snow); return; }
  // Umbrella pine: a bare leaning trunk under a wide flat roof.
  const h = 46 + shape * 7, lean = j(6); p.line([[0, 1], [lean * 0.4, -h * 0.5], [lean, -h]], '#7d5238', 5); p.line([[-1.4, 0], [lean * 0.4 - 1.4, -h * 0.5], [lean - 1.2, -h]], '#b07a54', 1.8); for (const s of [-1, 1]) p.line([[lean * 0.8, -h * 0.78], [lean + s * 14, -h - 3]], '#7d5238', 2.6);
  crown(p, rnd, [-22, -11, 0, 11, 22].map((x, i) => [lean + x + j(1.5), -h - 5 - (2 - Math.abs(i - 2)) * 3.4 + j(1.5), i % 4 ? 11.5 : 8.5] as const), GREEN.pine, snow);
}
export const treeSprite = (kind: Tree, shape: number, leaf: number, snow: Snow): Sprite => { const l = kind === 'oak' || kind === 'beech' || kind === 'birch' ? leaf : 1; return sprite(`${kind}${shape}/${l}/${snow}`, 100, 136, 48, 122, p => paintTree(p, kind, shape, l, snow)); };

/** What a felled tree leaves behind. */
export const stumpSprite = (shape: number, snow: Snow): Sprite => sprite(`stump${shape}/${snow}`, 52, 34, 24, 22, p => {
  const rnd = seeded(shape + 5), r = 5.4 + shape * 0.7; p.dot(4, 2, 12, '#141c2a40', 5); p.poly([[-r - 2.5, 3], [-r, -6], [r, -6], [r + 3, 3], [2, 5.5]], BARK); p.poly([[-r - 2.5, 3], [-r, -6], [-r * 0.2, -5], [-r * 0.3, 5]], BARK_LIGHT); p.dot(0, -6.4, r, '#d9b684', r * 0.52); p.dot(0, -6.4, r * 0.62, '#b98f5c', r * 0.32); p.dot(-0.5, -6.6, r * 0.42, '#e6c99a', r * 0.2);
  for (let i = 0; i < 5; i++) { const x = (rnd() - 0.5) * 34, y = 1 + rnd() * 7; p.line([[x, y], [x + 3 + rnd() * 3, y - 1.4]], i % 2 ? '#e0c290' : '#a97f4e', 1.6); } if (shape === 1) { p.line([[9, 4], [22, 0]], BARK, 4); p.line([[9, 3.2], [22, -0.8]], BARK_LIGHT, 1.4); p.dot(22, -0.4, 2, '#d9b684'); }
  if (snow) { p.dot(-0.6, -7.4, r * 0.9, WHITE, r * (snow > 1 ? 0.5 : 0.34)); if (snow > 1) p.dot(-6, 4, 7, WHITE, 2.4); }
});
/** Logs beside a Lumber Camp, more of them the more wood its town has. */
export const logsSprite = (size: number, snow: Snow): Sprite => sprite(`logs${size}/${snow}`, 96, 64, 46, 44, p => {
  p.dot(4, 3, 30 + size * 3, '#141c2a40', 9); const rows = size + 1; for (let k = 0; k < rows; k++) for (let i = 0; i < rows + 1 - k; i++) { const x = -22 + (i + k / 2) * 11, y = 4 + (i + k / 2) * 3.2 - k * 8.4, u = x + 25, v = y - 12.5; p.line([[x, y], [u, v]], '#5f452f', 9.6); p.line([[x - 1, y - 2], [u - 1, v - 2]], '#93704b', 4.4); p.dot(x, y, 4.8, '#5f452f'); p.dot(x, y, 3.9, '#e2c08c'); p.dot(x, y, 2, '#bd9159'); if (snow && k === rows - 1) p.line([[x, y - 4.4], [u, v - 4.4]], WHITE, snow > 1 ? 4.4 : 2.4); }
});

/** One boulder with three faces, and gold in its cracks if it has any. */
function boulder(p: Pen, rnd: Rnd, x: number, y: number, w: number, h: number, [dark, mid, light]: Tones3, gold: boolean, snow: Snow): void {
  const q = (v: number, d: number): number => v + (rnd() - 0.5) * d, A: Pt = [x - w, q(y, 2)], B: Pt = [x - w * q(0.72, 0.2), y - h * q(0.62, 0.2)], C: Pt = [x - w * q(0.12, 0.3), y - h], D: Pt = [x + w * q(0.6, 0.2), y - h * q(0.72, 0.2)], E: Pt = [x + w, q(y - 1, 3)], F: Pt = [x + w * q(0.15, 0.2), y + h * 0.17], M: Pt = [x + w * q(0.08, 0.2), y - h * q(0.46, 0.12)];
  p.poly([A, B, M, F], mid); p.poly([B, C, D, M], light); p.poly([D, E, F, M], dark); p.line([A, B, C, D], '#ffffff38', 1.1); p.line([B, M, D], '#00000024', 1); p.line([M, F], '#0000002c', 1.1); const crack: Pt = [x - w * 0.45, y - h * 0.22]; p.line([[x - w * 0.7, y - h * 0.4], crack, [x - w * 0.36, y + h * 0.04]], '#0000003a', 1.1);
  if (gold && rnd() < 0.62) { const vein = (a: Pt, b: Pt, k: number): void => { const m: Pt = [(a[0] + b[0]) / 2 + (rnd() - 0.5) * 5, (a[1] + b[1]) / 2 + (rnd() - 0.5) * 4]; p.line([a, m, b], '#6d4c16', k + 1.3); p.line([a, m, b], '#e8ae2b', k); p.line([[a[0], a[1] - 0.4], m], '#ffe08a', k * 0.4); }; vein([x - w * 0.78, y - h * 0.3], [x - w * 0.02, y - h * 0.42], 1.9); vein([x - w * 0.36, y - h * 0.78], [x + w * 0.3, y - h * 0.62], 1.6); if (rnd() < 0.5) vein([x + w * 0.28, y - h * 0.36], [x + w * 0.72, y - h * 0.2], 1.6); for (let i = 0; i < 1; i++) { const u = x + (rnd() - 0.5) * w * 1.2, v = y - h * (0.15 + rnd() * 0.5); p.poly([[u - 2.6, v], [u, v - 3.6], [u + 3, v - 0.6], [u + 0.6, v + 2.4]], '#f4c23c'); p.poly([[u - 2.6, v], [u, v - 3.6], [u, v]], '#fff0b0'); } }
  if (snow) { p.poly([[B[0] + w * 0.08, B[1] - 0.5], C, D, [D[0] - w * 0.2, D[1] + h * 0.13], [C[0] + w * 0.1, C[1] + h * (snow > 1 ? 0.34 : 0.16)], [C[0] - w * 0.2, C[1] + h * (snow > 1 ? 0.42 : 0.22)]], WHITE); if (snow > 1) p.dot(x - w * 0.7, y + 1, w * 0.4, WHITE, 2.6); }
}
/** `stage` 3 is untouched, 0 nearly dug out. */
const mineSprite = (gold: boolean, shape: number, stage: number, snow: Snow): Sprite => sprite(`${gold ? 'gold' : 'stone'}${shape}/${stage}/${snow}`, 104, 84, 50, 60, p => {
  const rnd = seeded(shape * 13 + (gold ? 3 : 90)), k = [0.42, 0.66, 0.86, 1][stage]!, tones: Tones3 = gold ? ['#54483a', '#7d6d57', '#a5937a'] : shape % 2 ? ['#777c86', '#a3a8b0', '#ced2d8'] : ['#7f7a72', '#aaa498', '#d2ccbf']; p.dot(7, 3, 30 * k + 4, '#141c2a4a', 12 * k + 2);
  const place = [[-17, -7, 13, 17], [15, -9, 15, 23], [-3, -3, 17, 27], [-22, 4, 10, 11], [20, 5, 12, 14], [3, 7, 11, 10]] as const, n = [3, 4, 5, 6][stage]!; for (const [x, y, w, h] of place.slice(6 - n).sort((a, b) => a[1] - b[1])) boulder(p, rnd, x + (rnd() - 0.5) * 7, y + (rnd() - 0.5) * 3, w * k * (0.85 + rnd() * 0.35), h * k * (0.8 + rnd() * 0.45), tones, gold, snow);
  for (let i = 0; i < 9 + (3 - stage) * 5; i++) { const x = (rnd() - 0.5) * 80, y = 4 + (rnd() - 0.4) * 17; p.dot(x, y, 2.6, tones[0], 1.8); p.dot(x - 0.6, y - 0.9, 1.8, gold && i % 6 === 0 ? '#f0b92e' : tones[2], 1.2); }
});
const bushSprite = (shape: number, stage: number, bare: boolean, snow: Snow): Sprite => sprite(`bush${shape}/${stage}/${bare}/${snow}`, 72, 56, 34, 40, p => {
  const rnd = seeded(shape + 60), tones: Tones3 = bare ? ['#5f4c32', '#85703f', '#a99354'] : ['#2c5a33', '#437c3c', '#74a84f'], lobes = [[9, -8, 11], [-9, -8, 11.5], [0, -14, 11.5], [2, -4, 9]].map(([x, y, r]) => [x! + (rnd() - 0.5) * 5, y! + (rnd() - 0.5) * 3, r!] as const); p.dot(6, 1, 21, '#141c2a4a', 8); crown(p, rnd, lobes, tones, snow);
  for (let i = 0; i < [5, 10, 15, 20][stage]!; i++) { const [x, y, r] = lobes[i % 4]!, a = rnd() * 6.3, d = Math.sqrt(rnd()) * r * 0.85, u = x + Math.cos(a) * d, v = y + Math.sin(a) * d * 0.8; p.dot(u + 0.4, v + 0.6, 2.7, '#7d1634'); p.dot(u, v, 2.3, '#dc3558'); p.dot(u - 0.8, v - 0.8, 0.8, '#ffd0da'); }
});
/** Ripe grain, cut down row by row. In winter only stubble shows. */
const grainSprite = (shape: number, stage: number, bare: boolean, snow: Snow): Sprite => sprite(`grain${shape}/${stage}/${bare}/${snow}`, 84, 64, 42, 44, p => {
  const rnd = seeded(shape + 90), rows = 9, left = [0.25, 0.5, 0.78, 1][stage]!; p.poly([[-31, 0], [0, -16], [31, 0], [0, 16]], bare ? '#8a744c' : '#a08448'); if (snow) p.poly([[-31, 0], [0, -16], [31, 0], [0, 16]], snow > 1 ? '#ffffffb0' : '#ffffff58');
  for (let r = 0; r < rows; r++) { const v = r / (rows - 1); for (let i = 0; i < 13; i++) {
    const u = (i + 0.5 + (rnd() - 0.5) * 0.5) / 13, x = (u - v) * 28 + (rnd() - 0.5) * 2, y = (u + v - 1) * 14, cut = bare || (r * 13 + i) / (rows * 13) > left, h = cut ? 3 : 12 + rnd() * 4, lean = (rnd() - 0.35) * 4;
    p.line([[x, y], [x + lean, y - h]], cut ? '#b39a5e' : i % 3 ? '#c99b35' : '#a67c26', cut ? 1.4 : 1.7); if (!cut) { p.line([[x + lean, y - h], [x + lean * 1.5, y - h - 5]], i % 4 ? '#f0cf62' : '#e0b445', 2.8); p.dot(x + lean * 1.5, y - h - 5.4, 0.9, '#fff0ae'); }
  } }
});
/** Trees come from `treeSprite`, because they need to know the place and the season. Here one stands for all, as on a button. `left` is the part that is still there. */
export function nodeSprite(type: NodeType, shape = 0, left = 1, snow: Snow = 0, bare = false): Sprite {
  const stage = left > 0.75 ? 3 : left > 0.45 ? 2 : left > 0.18 ? 1 : 0; return type === 'tree' ? treeSprite('oak', shape % SHAPES, 1, snow) : type === 'berries' ? bushSprite(shape % 3, stage, bare, snow) : type === 'grain' ? grainSprite(shape % 3, stage, bare, snow) : mineSprite(type === 'goldVein', shape % 4, stage, snow);
}

/** Trodden earth around a building of `size` tiles, wider in front of it, where people come and go. */
export const yardSprite = (size: number, shape: number): Sprite => sprite(`yard${size}/${shape}`, size * 64 + 120, size * 32 + 70, size * 32 + 60, 26, p => {
  const rnd = seeded(size * 9 + shape), cx = 0, cy = size * 16, g = p.g; for (let i = 0; i < 26 + size * 16; i++) { const a = rnd() * 6.3, d = Math.sqrt(rnd()), x = cx + Math.cos(a) * d * (size * 32 + 20), y = cy + 5 + Math.sin(a) * d * (size * 16 + 11), r = 13 + rnd() * 13, f = g.createRadialGradient(x, y * 1, 1, x, y, r); f.addColorStop(0, 'rgba(158,131,90,0.42)'); f.addColorStop(1, 'rgba(158,131,90,0)'); g.fillStyle = f; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  for (let i = 0; i < size * 14; i++) { const a = rnd() * 6.3, d = 0.72 + rnd() * 0.3; p.dot(cx + Math.cos(a) * d * (size * 32 + 14), cy + 5 + Math.sin(a) * d * (size * 16 + 8), 1.5, i % 2 ? '#8d7549' : '#cbb488', 1); }
});
