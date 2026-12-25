import { UNITS } from '../data';
import { len } from '../math';
import { findPath } from '../pathfind';
import { MAP_SIZE as N, ONE, type PathGoal, type Unit, type World } from '../types';
import { blockedAt, isBlocked, pathGrid, tileOf, units } from '../world';

const HALF = ONE / 2, OPEN_SKY = { size: N, blocked: () => false };
const same = (a: PathGoal | null, b: PathGoal): boolean => a !== null && a.x === b.x && a.y === b.y && a.size === b.size;

/** Advance one tick toward the goal, planning or replanning as needed. True once the path is used up. */
export function travel(w: World, u: Unit, goal: PathGoal): boolean {
  if (!same(u.goal, goal)) { u.goal = goal; u.path = findPath(UNITS[u.type].flies ? OPEN_SKY : pathGrid(w, u.owner), tileOf(u.y) * N + tileOf(u.x), goal).path; }
  const next = u.path[0];
  if (next === undefined) return true;
  if (!UNITS[u.type].flies && isBlocked(w, next, u.owner)) { u.goal = null; return false; }
  const tx = (next % N) * ONE + HALF, ty = Math.floor(next / N) * ONE + HALF, dx = tx - u.x, dy = ty - u.y, d = len(dx, dy), v = UNITS[u.type].speed;
  if (d <= v) { u.x = tx; u.y = ty; u.path.shift(); }
  else { u.x += Math.trunc((dx * v) / d); u.y += Math.trunc((dy * v) / d); }
  if (dx - dy !== 0) u.facing = dx > dy ? 1 : -1;
  return false;
}
export const face = (u: Unit, x: number, y: number): void => { const s = x - u.x - (y - u.y); if (s !== 0) u.facing = s > 0 ? 1 : -1; };

/** Soft crowding: overlapping units nudge apart. Workers pass through each other so camps never jam. */
export function separate(w: World): void {
  const R = 480, list = [...units(w)].filter(u => u.state !== 'gathering' && u.state !== 'returning' && u.state !== 'building');
  const shift = (u: Unit, dx: number, dy: number): void => { const x = u.x + dx, y = u.y + dy; if (!blockedAt(w, tileOf(x), tileOf(y), u.owner)) { u.x = x; u.y = y; } };
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i]!, b = list[j]!, dx = a.x - b.x, dy = a.y - b.y;
    if (Math.abs(dx) >= R || Math.abs(dy) >= R) continue;
    const d = len(dx, dy); if (d >= R) continue;
    const push = Math.trunc((R - d) / 8), px = d ? Math.trunc((dx * push) / d) : push, py = d ? Math.trunc((dy * push) / d) : a.id % 2 ? push : -push;
    shift(a, px, py); shift(b, -px, -py);
  }
}
