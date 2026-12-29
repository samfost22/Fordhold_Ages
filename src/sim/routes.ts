import { CROSSING } from './data';
import { Heap } from './heap';
import { findPath, goalDistance, type PathGrid } from './pathfind';
import { Terrain, type PathGoal, type PlayerId, type World } from './types';
import { closed, isBlocked, isEdge, isSea, pathGrid, seaOf } from './world';

/**
 * Ways for many people at once. Whoever is second to ask for the same goal in a tick starts a shared search, which spreads
 * out from the goal and only as far as somebody needs it. On big maps a long way is cut into legs along a rough plan first.
 *
 * Nothing here is part of World. Shared searches live for one tick, and the rough plan follows from the terrain alone,
 * so a loaded match finds the same ways as one that never stopped.
 */
const STRAIGHT = 1000, SQRT2 = 1414;
/** Goals shared at the same time, and tiles a search may look at on a big map. */
const FIELDS = 8, LIMIT = 40000;
/** Maps wider than this have rough plans. Ways longer than `FAR` are walked in legs of about `LEG`, turning to the next one `EARLY` tiles ahead. */
const BIG = 128, FAR = 72 * STRAIGHT, LEG = 32 * STRAIGHT, EARLY = 12, SHORE = 40 * STRAIGHT;

/** A search from the goal outward, going on where it stopped when somebody further away asks. */
class Field {
  private g = new Int32Array(0); private opened = new Int32Array(0); private closed = new Int32Array(0); private stamp = 0; private left = 0;
  private readonly heap = new Heap(); private grid!: PathGrid;
  begin(grid: PathGrid, goal: PathGoal): void {
    const n = grid.size; if (this.g.length !== n * n) { this.g = new Int32Array(n * n); this.opened = new Int32Array(n * n); this.closed = new Int32Array(n * n); this.stamp = 0; }
    this.grid = grid; this.stamp++; this.heap.clear(); this.left = LIMIT; const pad = goal.size > 0 ? 1 : 0;
    for (let y = goal.y - pad; y <= goal.y + goal.size; y++) for (let x = goal.x - pad; x <= goal.x + goal.size; x++) if (x >= 0 && y >= 0 && x < n && y < n && !grid.blocked(y * n + x)) this.open(y * n + x, 0);
  }
  private open(t: number, g: number): void { if (this.opened[t] !== this.stamp || g < this.g[t]!) { this.opened[t] = this.stamp; this.g[t] = g; this.heap.push(g, t); } }
  /** Calls `visit` for every tile one step from `t` with the cost of that step. Nobody cuts corners. */
  private around(t: number, visit: (to: number, cost: number) => void): void {
    const { grid } = this, n = grid.size, x = t % n, y = (t - x) / n, free = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < n && j < n && !grid.blocked(j * n + i), here = grid.cost ? grid.cost(t) : STRAIGHT;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dy) || !free(x + dx, y + dy) || (dx && dy && (!free(x + dx, y) || !free(x, y + dy)))) continue;
      const to = t + dy * n + dx; visit(to, Math.floor(((here + (grid.cost ? grid.cost(to) : STRAIGHT)) * (dx && dy ? SQRT2 : STRAIGHT)) / (2 * STRAIGHT)));
    }
  }
  /** The quickest way from `start`, or null if this search does not get there. Of equally quick ones, the straightest toward the goal. */
  path(start: number, goal: PathGoal): number[] | null {
    const { closed, stamp, heap, g } = this;
    while (closed[start] !== stamp) {
      if (!heap.size || this.left <= 0) return null;
      const t = heap.pop(); if (closed[t] === stamp) continue;
      closed[t] = stamp; this.left--; this.around(t, (to, cost) => { if (closed[to] !== stamp) this.open(to, g[t]! + cost); });
    }
    const n = this.grid.size, out: number[] = [], sx = start % n, sy = Math.floor(start / n), lx = 2 * goal.x + Math.max(0, goal.size - 1) - 2 * sx, ly = 2 * goal.y + Math.max(0, goal.size - 1) - 2 * sy;
    for (let t = start; g[t]! > 0;) {
      let best = -1, off = 0; this.around(t, (to, cost) => { if (closed[to] !== stamp || g[to]! + cost !== g[t]) return; const d = Math.abs(((to % n) - sx) * ly - (Math.floor(to / n) - sy) * lx); if (best < 0 || d < off) { best = to; off = d; } });
      if (best < 0) return null; // Cannot happen while the map stands still. If it changed this tick, a search of one's own decides.
      out.push(best); t = best;
    }
    return out;
  }
}
/** `field` once somebody shares it, or `instead` when the goal is out of reach: the closest tile the first one found. */
interface Shared { field: Field | null; instead: number | null }
interface Tick { tick: number; asked: Map<string, Shared>; fields: Field[]; used: number }
const ticks = new WeakMap<World, Tick>();

/** The way for one person, up to the closest tile that can be reached. Empty if there is none closer than `start`. */
export function route(w: World, owner: PlayerId, start: number, goal: PathGoal, sea = false): number[] {
  const leg = waypoint(w, start, goal, owner, sea), { path, reached } = shared(w, owner, start, leg ?? goal, sea);
  // The next leg begins before this one ends, so that an army does not squeeze through a single point.
  return leg && reached && path.length > 2 * EARLY ? path.slice(0, -EARLY) : path;
}
/** How many tiles a search may look at. A goal nearby that takes more than this has no way worth the name. */
export const effort = (w: World, start: number, goal: PathGoal): number => (w.size > BIG ? Math.min(LIMIT, 3000 + Math.floor(goalDistance(start % w.size, Math.floor(start / w.size), goal) / 7)) : Infinity);
function shared(w: World, owner: PlayerId, start: number, goal: PathGoal, sea: boolean): { path: number[]; reached: boolean } {
  let now = ticks.get(w); if (!now) { now = { tick: -1, asked: new Map(), fields: [], used: 0 }; ticks.set(w, now); }
  if (now.tick !== w.tick) { now.tick = w.tick; now.asked.clear(); now.used = 0; }
  const key = `${sea ? 'sea' : owner}/${goal.x}/${goal.y}/${goal.size}`, grid = pathGrid(w, owner, sea), s = now.asked.get(key);
  if (s && !grid.blocked(start)) {
    const to = s.instead === null ? goal : { x: s.instead % w.size, y: Math.floor(s.instead / w.size), size: 0 };
    if (!s.field && now.used < FIELDS) { s.field = now.fields[now.used] ??= new Field(); now.used++; s.field.begin(grid, to); }
    const path = s.field?.path(start, to); if (path) return { path, reached: s.instead === null };
  }
  const own = findPath(grid, start, goal, undefined, effort(w, start, goal));
  if (!s) now.asked.set(key, { field: null, instead: own.reached ? null : own.path.at(-1) ?? start });
  return own;
}

/** Pieces of connected land in squares of 8 tiles, and which of them touch. */
interface Rough { piece: Int32Array; /** A tile in the middle of each piece. */ mid: number[]; next: [to: number, cost: number][][]; /** Pieces that can be reached from each other on foot share a number. */ land: number[]; plans: Map<number, Int32Array>; /** Answers of `close` by pair of pieces. */ pairs: Map<number, boolean> }
const CELL = 8, roughs = new WeakMap<World, Rough>(), charts = new WeakMap<World, Rough>();
const apart = (N: number, a: number, b: number): number => { const dx = Math.abs((a % N) - (b % N)), dy = Math.abs(Math.floor(a / N) - Math.floor(b / N)); return dx > dy ? dx * STRAIGHT + dy * (SQRT2 - STRAIGHT) : dy * STRAIGHT + dx * (SQRT2 - STRAIGHT); };
/** Terrain never changes during a match, so this is worked out once, for people on land and for ships at sea. Trees and buildings are left to the search on the way. */
export function rough(w: World, sea = false): Rough {
  const kept = sea ? charts : roughs, known = kept.get(w); if (known) return known;
  const N = w.size, open = (t: number): boolean => (sea ? isSea(w, t) : !closed(w, t) && !isEdge(w, t)), piece = new Int32Array(N * N).fill(-1), mid: number[] = [], next: [number, number][][] = [];
  for (let t = 0; t < N * N; t++) if (open(t) && piece[t]! < 0) {
    const id = mid.length, all = [t], cx = Math.floor((t % N) / CELL), cy = Math.floor(Math.floor(t / N) / CELL); piece[t] = id; let sx = 0, sy = 0;
    for (let i = 0; i < all.length; i++) { const q = all[i]!, x = q % N, y = Math.floor(q / N); sx += x; sy += y; for (const [dx, dy] of SIDES) { const a = x + dx, b = y + dy, to = b * N + a; if (a >= cx * CELL && a < (cx + 1) * CELL && b >= cy * CELL && b < (cy + 1) * CELL && a < N && b < N && piece[to]! < 0 && open(to)) { piece[to] = id; all.push(to); } } }
    const c = Math.floor(sy / all.length) * N + Math.floor(sx / all.length); mid.push(all.reduce((a, b) => { const p = apart(N, a, c), q = apart(N, b, c); return q < p || (q === p && b < a) ? b : a; })); next.push([]);
  }
  for (let t = 0; t < N * N; t++) if (piece[t]! >= 0) for (const to of [(t + 1) % N ? t + 1 : -1, t + N < N * N ? t + N : -1]) {
    const a = piece[t]!, b = to < 0 ? -1 : piece[to]!; if (b < 0 || a === b || next[a]!.some(([p]) => p === b)) continue;
    const cost = apart(N, mid[a]!, mid[b]!); next[a]!.push([b, cost]); next[b]!.push([a, cost]);
  }
  const land = mid.map(() => -1); for (let i = 0; i < land.length; i++) if (land[i]! < 0) { land[i] = i; const all = [i]; for (const p of all) for (const [q] of next[p]!) if (land[q]! < 0) { land[q] = i; all.push(q); } }
  const r = { piece, mid, next, land, plans: new Map(), pairs: new Map() }; kept.set(w, r); return r;
}
const SIDES: readonly (readonly [number, number])[] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
/** How far every piece of land is from piece `goal`, on foot. */
function planTo(r: Rough, goal: number): Int32Array {
  let d = r.plans.get(goal); if (d) return d;
  d = new Int32Array(r.mid.length).fill(0x7fffffff); d[goal] = 0; const heap = new Heap(); heap.push(0, goal); const done = new Uint8Array(r.mid.length);
  while (heap.size) { const p = heap.pop(); if (done[p]) continue; done[p] = 1; for (const [q, cost] of r.next[p]!) if (d[p]! + cost < d[q]!) { d[q] = d[p]! + cost; heap.push(d[q]!, q); } }
  if (r.plans.size >= 64) r.plans.clear(); r.plans.set(goal, d); return d;
}
/** Whether the way on foot between two tiles is not much longer than the straight line, so that nobody walks round a lake for a tree on the other side. Always true on small maps. */
export function close(w: World, from: number, to: number): boolean {
  if (w.size <= BIG) return true; const r = rough(w), a = r.piece[from]!, b = r.piece[to]!; if (a < 0 || b < 0) return false; if (a === b) return true;
  const key = a * r.mid.length + b, known = r.pairs.get(key); if (known !== undefined) return known;
  const most = 2 * apart(w.size, r.mid[a]!, r.mid[b]!) + 2 * CELL * STRAIGHT, d = new Map([[a, 0]]), heap = new Heap(); heap.push(0, a); let ok = false;
  while (heap.size && !ok) { const p = heap.pop(); if (p === b) ok = true; for (const [q, cost] of r.next[p]!) { const c = d.get(p)! + cost; if (c <= most && c < (d.get(q) ?? Infinity)) { d.set(q, c); heap.push(c, q); } } }
  r.pairs.set(key, ok); return ok;
}
/** The closest tile to (x, y) on the same land as `start`, or with `sea` on the same sea, or on any land if there is no `start`. Null on land without a way, or beyond `reach` tiles. */
export function ashore(w: World, start: number | null, x: number, y: number, reach = w.size, sea = false): number | null {
  const r = rough(w, sea), N = w.size, home = start === null ? null : r.land[r.piece[start]!]; if (home === undefined) return null;
  for (let k = 0; k <= reach; k++) { let best = -1, bd = Infinity; for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i += Math.abs(j) === k ? 1 : 2 * k || 1) { const a = x + i, b = y + j; if (a < 0 || b < 0 || a >= N || b >= N) continue; const t = b * N + a, p = r.piece[t]!, d = i * i + j * j; if (p >= 0 && (home === null || r.land[p] === home) && d < bd) { bd = d; best = t; } } if (best >= 0) return best; }
  return null;
}
/** Length of the way on foot by the rough plan, or with `sea` by ship, in thousandths of a tile, or null if there is none. */
export function footway(w: World, from: number, to: number, sea = false): number | null { const r = rough(w, sea), a = r.piece[from]!, b = r.piece[to]!; return a < 0 || b < 0 || r.land[a] !== r.land[b] ? null : planTo(r, b)[a]!; }
/** Tiles along that way, one in each piece of land it crosses, or null if there is none. For drawing it and for judging what lies beside it. */
export function wayOf(w: World, from: number, to: number, sea = false): number[] | null {
  const r = rough(w, sea), a = r.piece[from]!, b = r.piece[to]!; if (footway(w, from, to, sea) === null) return null;
  const d = planTo(r, b), out = [from]; for (let p = a; p !== b;) { let best = -1; for (const [q, cost] of r.next[p]!) if (d[q]! + cost === d[p]! && (best < 0 || q < best)) best = q; p = best; if (p !== b) out.push(r.mid[p]!); }
  out.push(to); return sea ? straight(w, out) : out;
}
/** Open water has no landmarks: ships sail straight on wherever no land is in between. Gives a tile every 8 or so. */
function straight(w: World, way: readonly number[]): number[] {
  const N = w.size, sea = seaOf(w), out = [way[0]!]; const line = (a: number, b: number): number[] | null => { const ax = a % N, ay = Math.floor(a / N), dx = (b % N) - ax, dy = Math.floor(b / N) - ay, n = Math.max(Math.abs(dx), Math.abs(dy)), on: number[] = []; for (let i = 1; i < n; i++) { const t = (ay + Math.round((dy * i) / n)) * N + ax + Math.round((dx * i) / n); if (!sea[t]) return null; if (i % 8 === 0) on.push(t); } return on; };
  for (let i = 0; i < way.length - 1;) { let j = i + 1, best = line(way[i]!, way[j]!) ?? []; for (let k = j + 1; k < way.length; k++) { const on = line(way[i]!, way[k]!); if (!on) break; best = on; j = k; } out.push(...best, way[j]!); i = j; } return out;
}
/** Where to head for first when the goal is far off, or null if it is close enough to search for directly. */
function waypoint(w: World, start: number, goal: PathGoal, owner: PlayerId, sea: boolean): PathGoal | null {
  const N = w.size; if (N <= BIG || goalDistance(start % N, Math.floor(start / N), goal) < LEG) return null;
  const r = rough(w, sea), end = ashore(w, start, goal.x + (goal.size >> 1), goal.y + (goal.size >> 1), N, sea); if (end === null) return null;
  const d = planTo(r, r.piece[end]!); let p = r.piece[start]!; if (d[p]! <= FAR) return null;
  // The same few stops for everyone on the way there, so that they can share the search.
  const stop = Math.floor((d[p]! - LEG / 2) / LEG) * LEG;
  while (d[p]! > stop) { let best = -1; for (const [q, cost] of r.next[p]!) if (d[q]! + cost === d[p]! && (best < 0 || q < best)) best = q; p = best; }
  const m = r.mid[p]!, mx = m % N, my = Math.floor(m / N);
  for (let k = 0; k < CELL; k++) for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i += Math.abs(j) === k ? 1 : 2 * k || 1) { const x = mx + i, y = my + j, t = y * N + x; if (x >= 0 && y >= 0 && x < N && y < N && r.piece[t]! >= 0 && r.land[r.piece[t]!] === r.land[p] && (sea || !isBlocked(w, t, owner))) return { x, y, size: 0 }; }
  return { x: mx, y: my, size: 0 };
}
/** Where people and ships meet: flat ground with open sea beside it, as pairs of tiles in the order of the map. */
const shores = new WeakMap<World, (readonly [land: number, sea: number])[]>();
function beaches(w: World): (readonly [land: number, sea: number])[] {
  let all = shores.get(w); if (all) return all; all = []; const N = w.size, sea = seaOf(w);
  for (let t = 0; t < N * N; t++) if (w.terrain[t] === Terrain.Grass && !isEdge(w, t)) { const at = [t + 1, t + N, t - 1, t - N].find(q => sea[q]); if (at !== undefined) all.push([t, at]); }
  shores.set(w, all); return all;
}
/** The beach where someone at tile `land` and a ship at tile `ship` meet soonest. A ship is twice as fast as people on foot. It needs room for a few people to stand. Null if there is no such place. */
export function beach(w: World, owner: PlayerId, land: number, ship: number): { land: number; sea: number } | null {
  const N = w.size, L = rough(w), S = rough(w, true), a = L.piece[land]!, b = S.piece[ship]!; if (a < 0 || b < 0) return null;
  const walk = planTo(L, a), sail = planTo(S, b); let best: { land: number; sea: number } | null = null, bd = Infinity;
  for (const [l, s] of beaches(w)) {
    const p = L.piece[l]!, q = S.piece[s]!; if (L.land[p] !== L.land[a] || S.land[q] !== S.land[b]) continue;
    const d = 2 * Math.max(walk[p]!, apart(N, land, l)) + Math.max(sail[q]!, apart(N, ship, s)); if (d < bd && !isBlocked(w, l, owner) && roomy(w, l, owner)) { bd = d; best = { land: l, sea: s }; }
  }
  return best;
}
/** Up to `most` beaches along the shore around one, closest first and at least 3 tiles apart, so that many ships need not lie at the same spot. */
export function alongShore(w: World, owner: PlayerId, land: number, sea: number, most: number): { land: number; sea: number }[] {
  const N = w.size, L = rough(w), S = rough(w, true), a = L.piece[land]!, b = S.piece[sea]!; if (a < 0 || b < 0) return []; const walk = planTo(L, a), all: { land: number; sea: number; d: number }[] = [], out: { land: number; sea: number }[] = [];
  for (const [l, s] of beaches(w)) { const p = L.piece[l]!; if (L.land[p] !== L.land[a] || S.land[S.piece[s]!] !== S.land[b]) continue; const d = Math.max(walk[p]!, apart(N, land, l)); if (d <= SHORE) all.push({ land: l, sea: s, d }); }
  for (const q of all.sort((x, y) => x.d - y.d || x.land - y.land || x.sea - y.sea)) { if (out.length >= most) break; if (out.every(o => apart(N, o.sea, q.sea) >= 3000 && apart(N, o.land, q.land) >= 3000) && !isBlocked(w, q.land, owner) && roomy(w, q.land, owner)) out.push({ land: q.land, sea: q.sea }); } return out;
}
/** Whether a few people can stand around tile `t`. */
function roomy(w: World, t: number, owner: PlayerId): boolean {
  const N = w.size, all = [t]; for (let i = 0; i < all.length && all.length < 6; i++) for (const [dx, dy] of SIDES) { const to = all[i]! + dy * N + dx; if (!isBlocked(w, to, owner) && !all.includes(to)) all.push(to); } return all.length >= 6;
}
/** The number of the land that tile `t` lies on, or -1 for water and rock. Tiles with the same number can be reached from each other on foot, trees and buildings aside. */
export const landOf = (w: World, t: number): number => { const r = rough(w), p = r.piece[t]!; return p < 0 ? -1 : r.land[p]!; };
export interface Voyage { /** Beaches where people go aboard and ashore. */ from: { land: number; sea: number }; to: { land: number; sea: number }; /** Thousandths of a tile on foot before, at sea, and on foot after. */ walk: number; sail: number; onward: number }
const voyages = new WeakMap<World, { tick: number; asked: Map<string, Voyage | null> }>();
/** Call at the start of a tick, before anything has changed. The view may have asked since the last one, and what it was told must not reach the match. */
export const forgetVoyages = (w: World): void => { voyages.delete(w); };
/** How to get from tile `a` to tile `b` on another land, or null if no ship can help. The answer is the same whoever asks, and is kept for one tick. */
export function voyage(w: World, owner: PlayerId, a: number, b: number): Voyage | null {
  let now = voyages.get(w); if (!now || now.tick !== w.tick) { now = { tick: w.tick, asked: new Map() }; voyages.set(w, now); }
  const key = `${owner}/${a}/${b}`, known = now.asked.get(key); if (known !== undefined) return known;
  const N = w.size, off = ashore(w, null, b % N, Math.floor(b / N), N, true); let out: Voyage | null = null;
  // From the sea beside the goal back to here, then to the goal from there, and once more, because now it is known which way round the ship comes.
  const first = off === null ? null : beach(w, owner, a, off), to = first && beach(w, owner, b, first.sea), from = to && beach(w, owner, a, to.sea);
  if (from && to) out = { from, to, walk: footway(w, a, from.land) ?? 0, sail: footway(w, from.sea, to.sea, true) ?? 0, onward: footway(w, to.land, b) ?? 0 };
  now.asked.set(key, out); return out;
}
const gates = new WeakMap<World, Map<number, number | null>>();
/** The open sea closest on foot to the piece of land that `t` lies in. Follows from the terrain alone, for a rough idea of how far something is. */
function gate(w: World, t: number): number | null {
  let known = gates.get(w); if (!known) { known = new Map(); gates.set(w, known); } const r = rough(w), p = r.piece[t]!; if (p < 0) return null;
  let at = known.get(p); if (at !== undefined) return at; const walk = planTo(r, p); let bd = Infinity; at = null; for (const [l, s] of beaches(w)) { const q = r.piece[l]!; if (r.land[q] === r.land[p] && walk[q]! < bd) { bd = walk[q]!; at = s; } } known.set(p, at); return at;
}
/** About how far it is from `a` to `b` over the sea, in thousandths of a tile on foot, or null. Good for comparing, cheap enough to ask for many. */
export function overWater(w: World, a: number, b: number): number | null { const p = gate(w, a), q = gate(w, b), d = p === null || q === null ? null : footway(w, p, q, true); return d === null ? null : CROSSING.fuss + Math.floor(d / 2); }
/** Whether a map is so big that ways are walked in legs. */
export const inLegs = (w: World): boolean => w.size > BIG;
