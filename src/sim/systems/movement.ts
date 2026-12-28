import { BATTLE } from '../data';
import { headingOf, len } from '../math';
import { closePairs } from '../near';
import { findPath } from '../pathfind';
import { ONE, type PathGoal, type Unit, type World } from '../types';
import { unitSpeed } from '../upgrades';
import { blockedAt, isBlocked, pathGrid, tileOf, units } from '../world';

const HALF = ONE / 2;
const same = (a: PathGoal | null, b: PathGoal): boolean => a !== null && a.x === b.x && a.y === b.y && a.size === b.size;

/** Advance one tick toward the goal, planning or replanning as needed. True once the path is used up. */
export function travel(w: World, u: Unit, goal: PathGoal): boolean {
  if (!same(u.goal, goal)) { u.goal = goal; u.path = findPath(pathGrid(w, u.owner), tileOf(u.y) * w.size + tileOf(u.x), goal).path; }
  const next = u.path[0];
  if (next === undefined) return true;
  if (isBlocked(w, next, u.owner)) { u.goal = null; return false; }
  const tx = (next % w.size) * ONE + HALF, ty = Math.floor(next / w.size) * ONE + HALF, dx = tx - u.x, dy = ty - u.y, d = len(dx, dy), v = unitSpeed(w, u);
  if (d <= v) { u.x = tx; u.y = ty; u.path.shift(); }
  else { u.x += Math.trunc((dx * v) / d); u.y += Math.trunc((dy * v) / d); }
  turn(u, dx, dy);
  return false;
}
export function turn(u: Unit, dx: number, dy: number): void { if (dx !== dy) u.facing = dx > dy ? 1 : -1; if (dx || dy) u.heading = headingOf(dx, dy); }
export const face = (u: Unit, x: number, y: number): void => turn(u, x - u.x, y - u.y);

/** Soft crowding: overlapping units nudge apart, in a battle enemies more than friends. Workers pass through each other so camps never jam. */
export function separate(w: World): void {
  const R = 480, foes = w.battle ? BATTLE.enemies : R, list = [...units(w)].filter(u => u.state !== 'gathering' && u.state !== 'returning' && u.state !== 'building');
  const shift = (u: Unit, dx: number, dy: number): void => { const x = u.x + dx, y = u.y + dy; if (!blockedAt(w, tileOf(x), tileOf(y), u.owner)) { u.x = x; u.y = y; } };
  closePairs(w.size, list, foes, (a, b) => {
    const dx = a.x - b.x, dy = a.y - b.y, d = len(dx, dy), room = a.owner === b.owner ? R : foes; if (d >= room) return false;
    const push = Math.trunc((room - d) / 8), px = d ? Math.trunc((dx * push) / d) : push, py = d ? Math.trunc((dy * push) / d) : a.id % 2 ? push : -push;
    shift(a, px, py); shift(b, -px, -py); return true;
  });
}
