import type { PathGoal } from './types';

export interface PathGrid {
  size: number; blocked(tile: number): boolean;
  /** Cost of crossing a tile, 1000 on open ground, and the lowest cost on this map. Leave both out when all ground is alike. */
  cost?(tile: number): number; least?: number;
}
export interface PathResult { path: number[]; reached: boolean; expanded: number }

const SQRT2 = 1414, STRAIGHT = 1000;
let cap = 0, stamp = 0;
let gScore = new Int32Array(0), parent = new Int32Array(0), opened = new Int32Array(0), closed = new Int32Array(0);

/** Octile distance to the goal ring, in thousandths of a tile. 0 means arrived. */
export function goalDistance(x: number, y: number, g: PathGoal): number {
  const pad = g.size > 0 ? 1 : 0;
  const dx = Math.max(g.x - pad - x, 0, x - (g.x + g.size)), dy = Math.max(g.y - pad - y, 0, y - (g.y + g.size));
  return dx > dy ? dx * STRAIGHT + dy * (SQRT2 - STRAIGHT) : dy * STRAIGHT + dx * (SQRT2 - STRAIGHT);
}

/**
 * A* on an 8-connected grid without corner cutting. If the goal is unreachable the path leads to
 * the closest tile found. Pure: pass `trace` to collect expansion order for the debug overlay.
 */
export function findPath(grid: PathGrid, start: number, goal: PathGoal, trace?: number[]): PathResult {
  const n = grid.size, total = n * n;
  if (cap < total) { cap = total; gScore = new Int32Array(total); parent = new Int32Array(total); opened = new Int32Array(total); closed = new Int32Array(total); stamp = 0; }
  stamp++;
  const heapF: number[] = [], heapT: number[] = [];
  // Ties break on tile index, so expansion order never depends on heap internals.
  const less = (f1: number, t1: number, f2: number, t2: number): boolean => f1 < f2 || (f1 === f2 && t1 < t2);
  const push = (f: number, t: number): void => {
    let k = heapF.length; heapF.push(f); heapT.push(t);
    while (k > 0) { const q = (k - 1) >> 1; if (!less(f, t, heapF[q]!, heapT[q]!)) break; heapF[k] = heapF[q]!; heapT[k] = heapT[q]!; k = q; }
    heapF[k] = f; heapT[k] = t;
  };
  const pop = (): number => {
    const top = heapT[0]!, f = heapF.pop()!, t = heapT.pop()!, m = heapF.length;
    if (m > 0) {
      let k = 0;
      for (;;) { let c = 2 * k + 1; if (c >= m) break; if (c + 1 < m && less(heapF[c + 1]!, heapT[c + 1]!, heapF[c]!, heapT[c]!)) c++; if (!less(heapF[c]!, heapT[c]!, f, t)) break; heapF[k] = heapF[c]!; heapT[k] = heapT[c]!; k = c; }
      heapF[k] = f; heapT[k] = t;
    }
    return top;
  };
  // The estimate assumes the fastest ground all the way, so a road that saves time is always found.
  const least = grid.least ?? STRAIGHT, estimate = (x: number, y: number): number => { const h = goalDistance(x, y, goal); return least === STRAIGHT ? h : Math.floor((h * least) / STRAIGHT); };
  const free = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < n && y < n && !grid.blocked(y * n + x);
  gScore[start] = 0; parent[start] = -1; opened[start] = stamp;
  let best = start, bestH = goalDistance(start % n, Math.floor(start / n), goal), expanded = 0;
  push(estimate(start % n, Math.floor(start / n)), start);
  while (heapF.length > 0) {
    const cur = pop();
    if (closed[cur] === stamp) continue;
    closed[cur] = stamp; expanded++; trace?.push(cur);
    const x = cur % n, y = Math.floor(cur / n), h = goalDistance(x, y, goal);
    if (h < bestH) { bestH = h; best = cur; }
    if (h === 0) break;
    const here = grid.cost ? grid.cost(cur) : STRAIGHT;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx, ny = y + dy;
      if (!free(nx, ny) || (dx !== 0 && dy !== 0 && (!free(nx, y) || !free(x, ny)))) continue;
      const t = ny * n + nx, both = here + (grid.cost ? grid.cost(t) : STRAIGHT); // half of the step lies in each tile
      const g = gScore[cur]! + Math.floor((both * (dx !== 0 && dy !== 0 ? SQRT2 : STRAIGHT)) / (2 * STRAIGHT));
      if (opened[t] !== stamp || g < gScore[t]!) { opened[t] = stamp; gScore[t] = g; parent[t] = cur; push(g + estimate(nx, ny), t); }
    }
  }
  const path: number[] = [];
  for (let t = best; t !== start && t >= 0; t = parent[t]!) path.push(t);
  return { path: path.reverse(), reached: bestH === 0, expanded };
}
