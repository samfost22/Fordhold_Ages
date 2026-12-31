import { UNITS } from './data';
import { clamp, HEADINGS, headingOf } from './math';
import { findPath } from './pathfind';
import { ashore, effort, footway, inLegs } from './routes';
import type { Unit, World } from './types';
import { blockedAt, drives, inMap, isSea, pathGrid, tileOf } from './world';

/** Who stands where when a group arrives: shields and spears in front, then everyone else on foot, missiles, engines, villagers. */
const row = (u: Unit): number => { const d = UNITS[u.type]; return u.type === 'villager' || drives(u) ? 4 : u.type === 'ram' || u.type === 'healer' ? 3 : d.range > 0 ? 2 : d.heavy ? 0 : 1; };
/** Gathering place of a group order, and how close to it (in tiles) everyone turns off toward their own spot. */
export interface Muster { x: number; y: number; near: number; spots: Map<number, [number, number]> }

/** The tile a group really heads for: the free one closest to (x, y) that its first member can reach. */
function meeting(w: World, us: readonly Unit[], x: number, y: number): number {
  const N = w.size, u = us[0]!, me = u.owner, start = tileOf(u.y) * N + tileOf(u.x), big = inLegs(w), shore = big ? ashore(w, start, x, y) : null, bx = shore === null ? x : shore % N, by = shore === null ? y : Math.floor(shore / N);
  let at = by * N + bx;
  for (let k = 0, bd = Infinity; k < 8 && bd === Infinity; k++) for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) { const d = i * i + j * j; if (Math.max(Math.abs(i), Math.abs(j)) === k && d < bd && !blockedAt(w, bx + i, by + j, me)) { bd = d; at = (by + j) * N + bx + i; } }
  // Far away, the lie of the land has to be enough. A closed wall is dealt with on arrival.
  if (big && (footway(w, start, at) ?? 0) > 90000) return at;
  const way = findPath(pathGrid(w, me), start, { x: at % N, y: Math.floor(at / N), size: 0 }, undefined, effort(w, start, { x: at % N, y: Math.floor(at / N), size: 0 })); return way.reached ? at : way.path.at(-1) ?? start;
}
/** Free tiles around `from`, closest first, that can be walked to without a detour. */
export function around(w: World, from: number, count: number, owner: number, sea = false): number[] {
  const N = w.size, all = [from], seen = new Set(all), free = (x: number, y: number): boolean => (sea ? inMap(w, x, y) && isSea(w, y * N + x) : !blockedAt(w, x, y, owner));
  for (let i = 0; i < all.length && all.length < count; i++) { const x = all[i]! % N, y = Math.floor(all[i]! / N); for (const [dx, dy] of HEADINGS) { const to = (y + dy) * N + x + dx; if (free(x + dx, y + dy) && !seen.has(to) && (!dx || !dy || (free(x + dx, y) && free(x, y + dy)))) { seen.add(to); all.push(to); } } }
  return all;
}
/** Places for a fleet: the open sea closest to (cx, cy), and room for two tiles between one ship and the next. */
export function moorings(w: World, ships: readonly Unit[], cx: number, cy: number): Map<number, [number, number]> {
  const N = w.size, u = ships[0]!, start = tileOf(u.y) * N + tileOf(u.x), at = ashore(w, start, clamp(Math.floor(cx), 0, N - 1), clamp(Math.floor(cy), 0, N - 1), N, true) ?? start, places: number[] = [];
  for (const t of around(w, at, 12 * ships.length + 12, u.owner, true)) { if (places.length >= ships.length) break; if (places.every(p => Math.max(Math.abs((p % N) - (t % N)), Math.abs(Math.floor(p / N) - Math.floor(t / N))) >= 2)) places.push(t); }
  return new Map(ships.map((s, i) => { const t = places[i] ?? at; return [s.id, [t % N, Math.floor(t / N)]]; }));
}
/** Gives everyone in a group a place of their own, in rows that face the way they came. */
export function muster(w: World, us: readonly Unit[], cx: number, cy: number): Muster {
  const N = w.size, at = meeting(w, us, clamp(Math.floor(cx), 0, N - 1), clamp(Math.floor(cy), 0, N - 1)), x = at % N, y = Math.floor(at / N), spots = new Map<number, [number, number]>(), n = us.length;
  if (n === 1) { spots.set(us[0]!.id, [x, y]); return { x, y, near: 0, spots }; }
  const mx = Math.floor(us.reduce((s, u) => s + tileOf(u.x), 0) / n), my = Math.floor(us.reduce((s, u) => s + tileOf(u.y), 0) / n);
  const [fx, fy] = HEADINGS[mx === x && my === y ? us[0]!.heading : headingOf(x - mx, y - my)]!, sx = -fy, sy = fx, slant = fx !== 0 && fy !== 0;
  const free = new Set(around(w, at, 5 * n + 60, us[0]!.owner)), files = Math.max(2, Math.ceil(Math.sqrt(slant ? 1.3 * n : 2.5 * n))), rows: [number, number][][] = []; let left = n;
  // On a slant every other row is shifted by half a place, otherwise half of the ground would stay empty.
  for (let r = 0; r < 4 * files && left > 0; r++) {
    const bx = x - (slant ? (r >> 1) * fx + (r & 1) * fx : r * fx), by = y - (slant ? (r >> 1) * fy : r * fy), line: [number, number][] = [];
    for (let k = 0; k < files && line.length < left; k++) { const s = k & 1 ? -((k + 1) >> 1) : k >> 1, px = bx + s * sx, py = by + s * sy; if (px >= 0 && py >= 0 && px < N && free.delete(py * N + px)) line.push([px, py]); }
    if (line.length) { rows.push(line); left -= line.length; }
  }
  const rest = [...free]; while (left > 0) { const t = rest.shift() ?? at; rows.push([[t % N, Math.floor(t / N)]]); left--; }
  const order = [...us].sort((a, b) => row(a) - row(b) || a.id - b.id), side = (px: number, py: number): number => px * sx + py * sy; let i = 0, near = 0;
  // Within a row everybody keeps to the side they came from, so nobody crosses over.
  for (const line of rows) {
    const who = order.slice(i, i + line.length).sort((a, b) => side(a.x, a.y) - side(b.x, b.y) || a.id - b.id); i += line.length; line.sort((a, b) => side(a[0], a[1]) - side(b[0], b[1]) || a[1] * N + a[0] - b[1] * N - b[0]);
    who.forEach((u, k) => { const [px, py] = line[k]!; spots.set(u.id, [px, py]); near = Math.max(near, Math.abs(px - x), Math.abs(py - y)); });
  }
  return { x, y, near: near + 4, spots };
}
