import { WOODS } from '../data';
import type { World } from '../types';
import { addNode, closed, isEdge, tileOf } from '../world';

/** Going around a tile, starting at a corner. The odd ones lie straight beside it. */
const RING: readonly (readonly [number, number])[] = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];

/**
 * The woods of the living Europe grow back. A world without an end would run out of wood otherwise.
 * `World.stumps` begins with the oldest stump. One that has no room yet goes to the end and waits as long again.
 */
export function regrow(w: World): void {
  for (let n = 0; n < WOODS.atOnce && w.stumps.length && w.tick - w.felled[0]! >= WOODS.regrow; n++) {
    const t = w.stumps.shift()!; w.felled.shift(); if (w.occupancy[t]) continue; // Built over, or a tree already.
    if (hasRoom(w, t)) addNode(w, 'tree', t % w.size, Math.floor(t / w.size)); else { w.stumps.push(t); w.felled.push(w.tick); }
  }
}
/** Away from buildings, fields, roads and people, and only where it does not close a way: whoever could walk past this tile still can. */
function hasRoom(w: World, t: number): boolean {
  const N = w.size, x = t % N, y = Math.floor(t / N), R = WOODS.room;
  for (let j = Math.max(0, y - R); j <= Math.min(N - 1, y + R); j++) for (let i = Math.max(0, x - R); i <= Math.min(N - 1, x + R); i++) {
    const at = j * N + i, id = w.occupancy[at]!; if (w.fields[at] || w.roads[at] || (id && w.entities.get(id)?.kind === 'building')) return false;
  }
  const open = RING.map(([i, j]) => { const at = (y + j) * N + x + i; return x + i >= 0 && x + i < N && y + j >= 0 && y + j < N && !closed(w, at) && !isEdge(w, at) && !w.occupancy[at]; });
  // Nobody cuts corners, so the free tiles straight beside this one must all belong to one run of free tiles around it.
  let ways = 0; for (let k = 1; k < 8; k += 2) if (open[k] && !(open[(k + 1) % 8] && open[(k + 2) % 8])) ways++;
  if (ways > 1) return false;
  for (const u of w.actors.values()) if (u.kind === 'unit' && Math.abs(tileOf(u.x) - x) <= R && Math.abs(tileOf(u.y) - y) <= R) return false;
  return true;
}
