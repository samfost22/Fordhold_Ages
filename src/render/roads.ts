import { MAP_SIZE as N } from '../sim/types';
import { iso, type Pt } from './camera';
import type { Pen } from './pen';

const HALVES = [[1, 0], [0, 1], [1, 1], [-1, 1]] as const;
/** Finished roads as one connected surface: gravel, or stone slabs where the builder has paved. */
export function drawRoads(p: Pen, roads: Uint8Array, paved: readonly [boolean, boolean], vis: Uint8Array | null, on: (q: Pt) => boolean): void {
  const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= N || y >= N || (vis && !vis[y * N + x]) ? 0 : roads[y * N + x]!), runs: [Pt, Pt, boolean][] = [], ends: [Pt, boolean, number][] = [];
  for (let t = 0; t < N * N; t++) {
    const x = t % N, y = Math.floor(t / N), r = at(x, y); if (!r) continue; const c = iso(x + 0.5, y + 0.5); if (!on(c)) continue;
    ends.push([c, paved[r - 1]!, t]);
    // A diagonal is only drawn where no square neighbor already joins the two tiles.
    for (const [dx, dy] of HALVES) { const q = at(x + dx, y + dy); if (q && !(dx && dy && (at(x + dx, y) || at(x, y + dy)))) runs.push([c, iso(x + dx + 0.5, y + dy + 0.5), paved[r - 1]! && paved[q - 1]!]); }
  }
  for (const [edge, stone, w] of [['#8f7650', '#807868', 25], ['#c4a97c', '#c3bbaa', 20]] as const) { for (const [a, b, s] of runs) p.line([a, b], s ? stone : edge, w); for (const [c, s] of ends) p.dot(c[0], c[1], w / 2, s ? stone : edge, w / 2.3); }
  for (const [a, b, s] of runs) if (!s) { const l = Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1])), ox = (-(b[1] - a[1]) / l) * 4.5, oy = ((b[0] - a[0]) / l) * 4.5; for (const k of [-1, 1]) p.line([[a[0] + ox * k, a[1] + oy * k], [b[0] + ox * k, b[1] + oy * k]], '#a98d60', 1.6); }
  for (const [[x, y], s, t] of ends) if (s) for (let i = 0; i < 5; i++) { const a = i * 1.26 + t, r = i ? 7.5 : 0; p.dot(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.6, 3.7, (t + i) % 3 ? '#a9a08f' : '#d6cfbf', 2.5); }
}
/** Outline of the land where soldiers are fed. */
export function drawSupply(p: Pen, land: Uint8Array, on: (q: Pt) => boolean): void {
  const fed = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < N && y < N && land[y * N + x] === 1, edges: [Pt, Pt][] = [];
  for (let t = 0; t < N * N; t++) if (land[t]) {
    const x = t % N, y = Math.floor(t / N); if (!on(iso(x + 0.5, y + 0.5))) continue;
    if (!fed(x, y - 1)) edges.push([iso(x, y), iso(x + 1, y)]); if (!fed(x, y + 1)) edges.push([iso(x, y + 1), iso(x + 1, y + 1)]);
    if (!fed(x - 1, y)) edges.push([iso(x, y), iso(x, y + 1)]); if (!fed(x + 1, y)) edges.push([iso(x + 1, y), iso(x + 1, y + 1)]);
  }
  for (const [color, w] of [['#5a4310a0', 5], ['#ffd98a', 2.2]] as const) for (const e of edges) p.line(e, color, w);
}
