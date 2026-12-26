import { len } from './math';
import { MAP_SIZE as N, ONE, type Unit, type World } from './types';
import { units } from './world';

/**
 * Everyone sorted into squares of 2 tiles, one set per player, so that a search looks at neighbors instead of at whole
 * armies. Derived from positions and rebuilt every tick, so it is not part of World and never hashed or saved.
 * It must give the same answer as looking at everyone in id order.
 */
interface Squares { tick: number; nextId: number; cells: [Unit[][], Unit[][]] }
const CELL = 2 * ONE, SIDE = N / 2, squares = new WeakMap<World, Squares>();
const cellOf = (v: number): number => Math.max(0, Math.min(SIDE - 1, Math.floor(v / CELL)));

/** Call once a tick, before anyone moves. */
export function sortUnits(w: World): Squares {
  let s = squares.get(w);
  if (s) { for (const side of s.cells) for (const c of side) if (c.length) c.length = 0; } else { s = { tick: 0, nextId: 0, cells: [Array.from({ length: SIDE * SIDE }, () => []), Array.from({ length: SIDE * SIDE }, () => [])] }; squares.set(w, s); }
  s.tick = w.tick; s.nextId = w.nextId;
  for (const u of units(w)) s.cells[u.owner][cellOf(u.y) * SIDE + cellOf(u.x)]!.push(u);
  return s;
}
/** The closest enemy less than this many tiles away. Of two equally close ones, the older. */
export function nearestFoe(w: World, u: Unit, tiles: number): Unit | null {
  let s = squares.get(w); if (!s || s.tick !== w.tick) s = sortUnits(w);
  const foe = u.owner === 0 ? 1 : 0, cells = s.cells[foe], cx = cellOf(u.x), cy = cellOf(u.y); let best: Unit | null = null, bd = tiles * ONE;
  const look = (e: Unit): void => { const d = len(e.x - u.x, e.y - u.y); if ((d < bd || (d === bd && best && e.id < best.id)) && w.entities.get(e.id) === e) { bd = d; best = e; } };
  // Rings of squares outward. Everyone in ring r stood at least r - 1 squares away when sorted, and nobody has moved a full tile since.
  for (let r = 0; r < SIDE && (r - 1) * CELL - ONE <= bd; r++) for (let y = cy - r; y <= cy + r; y++) {
    if (y < 0 || y >= SIDE) continue;
    const step = y === cy - r || y === cy + r ? 1 : 2 * r || 1;
    for (let x = cx - r; x <= cx + r; x += step) if (x >= 0 && x < SIDE) for (const e of cells[y * SIDE + x]!) look(e);
  }
  for (let id = s.nextId; id < w.nextId; id++) { const e = w.entities.get(id); if (e?.kind === 'unit' && e.owner === foe) look(e); } // Trained since.
  return best;
}

/** The closest enemy whose center is nearer than `reach` units, for less than a tile. Reads where people are now, not where they stood when sorted. */
export function foeWithin(w: World, u: Unit, reach: number): Unit | null {
  let s = squares.get(w); if (!s || s.tick !== w.tick) s = sortUnits(w);
  const cells = s.cells[u.owner === 0 ? 1 : 0], R = reach + ONE / 4, x1 = cellOf(u.x + R), y1 = cellOf(u.y + R); let best: Unit | null = null, bd = reach;
  for (let y = cellOf(u.y - R); y <= y1; y++) for (let x = cellOf(u.x - R); x <= x1; x++) for (const e of cells[y * SIDE + x]!) { const d = len(e.x - u.x, e.y - u.y); if ((d < bd || (d === bd && best && e.id < best.id)) && w.entities.get(e.id) === e) { bd = d; best = e; } }
  return best;
}

const head = new Int32Array(N * N), next: number[] = [], at: number[] = [];
/**
 * Visits all pairs in which both coordinates are less than `reach` apart, in the order of two nested loops over `list`.
 * `visit` may move both and must return true if it did.
 */
export function closePairs(list: readonly Unit[], reach: number, visit: (a: Unit, b: Unit) => boolean): void {
  const tile = (u: Unit): number => Math.max(0, Math.min(N - 1, Math.floor(u.y / ONE))) * N + Math.max(0, Math.min(N - 1, Math.floor(u.x / ONE)));
  const put = (i: number, t: number): void => { at[i] = t; next[i] = head[t]!; head[t] = i; };
  head.fill(-1); list.forEach((u, i) => put(i, tile(u)));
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
}
