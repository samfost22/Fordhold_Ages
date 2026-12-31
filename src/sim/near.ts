import { len } from './math';
import { ONE, type Order, type Unit, type World } from './types';
import { afloat, hostile, minding, spares, units } from './world';
import { UNITS } from './data';

/**
 * Everyone sorted into squares of 2 tiles, so that a search looks at neighbors instead of at whole armies. Derived from
 * positions and rebuilt every tick, so it is not part of World and never hashed or saved.
 * It must give the same answer as looking at everyone in id order.
 */
interface Squares { tick: number; nextId: number; side: number; cells: (Unit[] | undefined)[]; used: Unit[][]; /** Who gathered where when this was sorted, by id of the place. Good as long as `turn` is the last one. */ work: Map<number, Unit[]>; turn: number }
const CELL = 2 * ONE, squares = new WeakMap<World, Squares>();
const cellOf = (v: number, side: number): number => Math.max(0, Math.min(side - 1, Math.floor(v / CELL)));

/** Call once a tick, before anyone moves. */
export function sortUnits(w: World): Squares {
  let s = squares.get(w);
  if (s) { for (const c of s.used) c.length = 0; s.used.length = 0; } else { const side = Math.ceil(w.size / 2); s = { tick: 0, nextId: 0, side, cells: new Array<Unit[] | undefined>(side * side).fill(undefined), used: [], work: new Map(), turn: 0 }; squares.set(w, s); }
  s.tick = w.tick; s.nextId = w.nextId; s.work.clear(); s.turn = ++turn; hired.length = 0;
  for (const u of units(w)) { const at = place(u.order); if (at !== null) { const all = s.work.get(at); if (all) all.push(u); else s.work.set(at, [u]); } const c = (s.cells[cellOf(u.y, s.side) * s.side + cellOf(u.x, s.side)] ??= []); if (!c.length) s.used.push(c); c.push(u); }
  return s;
}
/** Where someone gathers, or will go on gathering after bringing the load home, or whom he heals. */
const place = (o: Order | null): number | null => (o?.kind === 'gather' || o?.kind === 'heal' ? o.target : o?.kind === 'return' ? o.resume : null);
/** Everyone sent to gather or heal since the last sorting, in whichever world that was. */
let turn = 0; const hired: Unit[] = [];
/** Has to hear of every new order, so that `workersAt` stays right within a tick. */
export function noteOrder(u: Unit, o: Order | null): void { if (place(o) !== null) hired.push(u); }
/** How many of this side besides `u` gather at the place with this id, or heal the person with it. */
export function workersAt(w: World, u: Unit, id: number): number {
  const s = squares.get(w), counts = (v: Unit): boolean => v.id !== u.id && v.owner === u.owner && place(v.order) === id && w.actors.get(v.id) === v; let n = 0;
  if (!s || s.tick !== w.tick || s.turn !== turn) { for (const v of units(w, u.owner)) if (counts(v)) n++; return n; }
  const sorted = s.work.get(id) ?? []; for (const v of sorted) if (counts(v)) n++;
  hired.forEach((v, i) => { if (counts(v) && !sorted.includes(v) && hired.indexOf(v) === i) n++; }); return n;
}
/** The closest enemy less than this many tiles away. Of two equally close ones, the older. */
export function nearestFoe(w: World, u: Unit, tiles: number, guard = false): Unit | null {
  let s = squares.get(w); if (!s || s.tick !== w.tick) s = sortUnits(w);
  const { cells, side } = s, me = u.owner, cx = cellOf(u.x, side), cy = cellOf(u.y, side), wet = afloat(u), range = UNITS[u.type].range; let best: Unit | null = null, bd = tiles * ONE;
  // From land one can only shoot at a ship that is in range, and the other way round.
  const look = (e: Unit): void => { if (!hostile(w, me, e.owner) || spares(w, me, e)) return; const d = len(e.x - u.x, e.y - u.y); if ((d < bd || (d === bd && best && e.id < best.id)) && w.entities.get(e.id) === e && !(d > range && afloat(e) !== wet) && !(guard && minding(w, me, e))) { bd = d; best = e; } };
  // Rings of squares outward. Everyone in ring r stood at least r - 1 squares away when sorted, and nobody has moved a full tile since.
  for (let r = 0; r < side && (r - 1) * CELL - ONE <= bd; r++) for (let y = cy - r; y <= cy + r; y++) {
    if (y < 0 || y >= side) continue;
    const step = y === cy - r || y === cy + r ? 1 : 2 * r || 1;
    for (let x = cx - r; x <= cx + r; x += step) if (x >= 0 && x < side) { const c = cells[y * side + x]; if (c) for (const e of c) look(e); }
  }
  for (let id = s.nextId; id < w.nextId; id++) { const e = w.entities.get(id); if (e?.kind === 'unit') look(e); } // Trained since.
  return best;
}

/** Visits everyone who may be within `tiles` of a point. Whoever is called has to look at the exact distance himself. */
export function around(w: World, x: number, y: number, tiles: number, visit: (u: Unit) => void): void {
  let s = squares.get(w); if (!s || s.tick !== w.tick) s = sortUnits(w);
  const { cells, side } = s, R = (tiles + 1) * ONE, x1 = cellOf(x + R, side), y1 = cellOf(y + R, side);
  for (let j = cellOf(y - R, side); j <= y1; j++) for (let i = cellOf(x - R, side); i <= x1; i++) { const c = cells[j * side + i]; if (c) for (const u of c) if (w.entities.get(u.id) === u) visit(u); }
}
/** The closest enemy whose center is nearer than `reach` units, for less than a tile. Reads where people are now, not where they stood when sorted. */
export function foeWithin(w: World, u: Unit, reach: number): Unit | null {
  let s = squares.get(w); if (!s || s.tick !== w.tick) s = sortUnits(w);
  const { cells, side } = s, R = reach + ONE / 4, x1 = cellOf(u.x + R, side), y1 = cellOf(u.y + R, side); let best: Unit | null = null, bd = reach;
  for (let y = cellOf(u.y - R, side); y <= y1; y++) for (let x = cellOf(u.x - R, side); x <= x1; x++) { const c = cells[y * side + x]; if (c) for (const e of c) { if (!hostile(w, u.owner, e.owner)) continue; const d = len(e.x - u.x, e.y - u.y); if ((d < bd || (d === bd && best && e.id < best.id)) && w.entities.get(e.id) === e) { bd = d; best = e; } } }
  return best;
}

let head = new Int32Array(0); const next: number[] = [], at: number[] = [];
/**
 * Visits all pairs in which both coordinates are less than `reach` apart, in the order of two nested loops over `list`.
 * `visit` may move both and must return true if it did.
 */
export function closePairs(N: number, list: readonly Unit[], reach: number, visit: (a: Unit, b: Unit) => boolean): void {
  const tile = (u: Unit): number => Math.max(0, Math.min(N - 1, Math.floor(u.y / ONE))) * N + Math.max(0, Math.min(N - 1, Math.floor(u.x / ONE)));
  const put = (i: number, t: number): void => { at[i] = t; next[i] = head[t]!; head[t] = i; };
  if (head.length !== N * N) head = new Int32Array(N * N).fill(-1);
  list.forEach((u, i) => put(i, tile(u)));
  const drop = (i: number): void => { const t = at[i]!; let k = head[t]!; if (k === i) head[t] = next[i]!; else { while (next[k] !== i) k = next[k]!; next[k] = next[i]!; } };
  const moved = (i: number): void => { const t = tile(list[i]!); if (t !== at[i]) { drop(i); put(i, t); } };
  const near: number[] = [], SLACK = ONE / 4;
  for (let i = 0; i < list.length; i++) {
    const a = list[i]!; let last = i;
    // Being pushed can bring someone new into reach, so look around again after moving a little.
    for (let again = true; again;) {
      again = false; near.length = 0; const x0 = a.x, y0 = a.y, W = reach + SLACK;
      for (let y = Math.max(0, Math.floor((y0 - W) / ONE)); y <= Math.min(N - 1, Math.floor((y0 + W) / ONE)); y++) for (let x = Math.max(0, Math.floor((x0 - W) / ONE)); x <= Math.min(N - 1, Math.floor((x0 + W) / ONE)); x++) for (let j = head[y * N + x]!; j >= 0; j = next[j]!) if (j > last) near.push(j);
      near.sort((p, q) => p - q);
      for (const j of near) {
        const b = list[j]!; last = j; if (Math.abs(a.x - b.x) >= reach || Math.abs(a.y - b.y) >= reach || !visit(a, b)) continue;
        moved(i); moved(j); if (Math.abs(a.x - x0) > SLACK || Math.abs(a.y - y0) > SLACK) { again = true; break; }
      }
    }
  }
  // Only the tiles in use are cleaned up, because a big map has a quarter of a million.
  for (let i = 0; i < list.length; i++) head[at[i]!] = -1;
}
