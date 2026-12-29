import { ABOARD, BATTLE } from '../data';
import { headingOf, len } from '../math';
import { closePairs } from '../near';
import { goalDistance } from '../pathfind';
import { inLegs, route } from '../routes';
import { ONE, type PathGoal, type Unit, type World } from '../types';
import { unitSpeed } from '../upgrades';
import { afloat, barred, barredAt, tileOf, units } from '../world';

/** Room a walker needs to each side when cutting a corner. */
const HALF = ONE / 2, BODY = 300;
const same = (a: PathGoal | null, b: PathGoal): boolean => a !== null && a.x === b.x && a.y === b.y && a.size === b.size;

/** Whether `u` can walk straight to the middle of tile (x, y), with room to both sides. */
export function sight(w: World, u: Unit, x: number, y: number): boolean {
  const dx = x * ONE + HALF - u.x, dy = y * ONE + HALF - u.y, steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / HALF)), free = (px: number, py: number): boolean => !barredAt(w, u, tileOf(px), tileOf(py));
  for (let i = 0; i <= steps; i++) { const px = u.x + Math.trunc((dx * i) / steps), py = u.y + Math.trunc((dy * i) / steps); if (!free(px - BODY, py - BODY) || !free(px + BODY, py - BODY) || !free(px - BODY, py + BODY) || !free(px + BODY, py + BODY)) return false; }
  return true;
}
/** Drops the corners of a path that can be cut in a straight line. A stretch of road is only left where the path leaves it. */
function shorten(w: World, u: Unit): void {
  if (w.battle) return; const N = w.size;
  for (const k of [24, 12, 6, 3]) {
    if (u.path.length <= k) continue; const to = u.path[k]!, tx = to % N, ty = Math.floor(to / N);
    if (u.path.some((t, i) => i <= k && w.roads[t] !== 0)) continue;
    if (sight(w, u, tx, ty)) { u.path.splice(0, k); return; }
  }
}
/** Advance one tick toward the goal, planning or replanning as needed. True once the path is used up. */
export function travel(w: World, u: Unit, goal: PathGoal): boolean {
  const plan = (): void => { u.goal = goal; u.path = route(w, u.owner, tileOf(u.y) * w.size + tileOf(u.x), goal, afloat(u)); shorten(w, u); };
  if (!same(u.goal, goal)) plan();
  // On a big map the path may have been only the first leg of the way.
  else if (!u.path.length && inLegs(w) && goalDistance(tileOf(u.x), tileOf(u.y), goal) > 0) plan();
  const next = u.path[0];
  if (next === undefined) return true;
  if (barred(w, u, next)) { u.goal = null; return false; }
  const tx = (next % w.size) * ONE + HALF, ty = Math.floor(next / w.size) * ONE + HALF, dx = tx - u.x, dy = ty - u.y, d = len(dx, dy), v = unitSpeed(w, u);
  if (d <= v) { u.x = tx; u.y = ty; u.path.shift(); shorten(w, u); }
  else {
    const nx = u.x + Math.trunc((dx * v) / d), ny = u.y + Math.trunc((dy * v) / d);
    // Something was built across a long straight stretch.
    if (d > 2 * ONE && barredAt(w, u, tileOf(nx), tileOf(ny)) && !barredAt(w, u, tileOf(u.x), tileOf(u.y))) { u.goal = null; return false; }
    u.x = nx; u.y = ny;
  }
  turn(u, dx, dy);
  return false;
}
export function turn(u: Unit, dx: number, dy: number): void { if (dx !== dy) u.facing = dx > dy ? 1 : -1; if (dx || dy) u.heading = headingOf(dx, dy); }
export const face = (u: Unit, x: number, y: number): void => turn(u, x - u.x, y - u.y);

/** Soft crowding: overlapping units nudge apart, in a battle enemies more than friends. Workers pass through each other so camps never jam. */
export function separate(w: World): void {
  const R = 480, foes = w.battle ? BATTLE.enemies : R, list: Unit[] = [], fleet: Unit[] = [];
  for (const u of units(w)) if (afloat(u)) fleet.push(u); else if (u.state !== 'gathering' && u.state !== 'returning' && u.state !== 'building') list.push(u);
  const shift = (u: Unit, dx: number, dy: number): void => { const x = u.x + dx, y = u.y + dy; if (!barredAt(w, u, tileOf(x), tileOf(y))) { u.x = x; u.y = y; } };
  closePairs(w.size, list, foes, (a, b) => {
    const dx = a.x - b.x, dy = a.y - b.y, d = len(dx, dy), room = a.owner === b.owner ? R : foes; if (d >= room) return false;
    const push = Math.trunc((room - d) / 8), px = d ? Math.trunc((dx * push) / d) : push, py = d ? Math.trunc((dy * push) / d) : a.id % 2 ? push : -push;
    shift(a, px, py); shift(b, -px, -py); return true;
  });
  // Ships give way to each other wherever they are, and nobody on land minds them.
  if (fleet.length > 1) closePairs(w.size, fleet, ABOARD.room, (a, b) => {
    const dx = a.x - b.x, dy = a.y - b.y, d = len(dx, dy); if (d >= ABOARD.room) return false;
    const push = Math.trunc((ABOARD.room - d) / 24), px = d ? Math.trunc((dx * push) / d) : push, py = d ? Math.trunc((dy * push) / d) : a.id % 2 ? push : -push;
    if (!px && !py) return false; shift(a, px, py); shift(b, -px, -py); return true;
  });
}
