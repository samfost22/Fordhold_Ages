import { MAX_VETERANS } from './data';
import { isBlocked, addUnit, buildings, tileOf, units } from './world';
import { storeOf } from './towns';
import { ONE, type BoonId, type TechId, type UnitType, type World } from './types';

/** Carried from province to province. Part of the match config, so replays and saves hold it. */
export interface Campaign { province: string; boons: BoonId[]; known: TechId[]; lessons: TechId[]; veterans: UnitType[] }

/** Food from the reward, and the veterans standing around the Forum on ground they can walk out of. */
export function arrive(w: World, c: Campaign): void {
  const me = w.players[0], tc = [...buildings(w, 0)].find(b => b.type === 'townCenter'); if (me.boons.includes('stores')) (tc ? storeOf(w, tc) : me.stock).food += 200;
  if (!tc) return;
  const taken = new Set([...units(w)].map(u => tileOf(u.y) * w.size + tileOf(u.x))), start = (tc.ty + tc.size) * w.size + tc.tx + 1, seen = new Set([start]), line = [start], waiting = c.veterans.slice(0, MAX_VETERANS);
  for (let i = 0; i < line.length && waiting.length; i++) {
    const t = line[i]!, x = t % w.size, y = Math.floor(t / w.size);
    if (!isBlocked(w, t) && !taken.has(t)) addUnit(w, waiting.shift()!, 0, x * ONE + ONE / 2, y * ONE + ONE / 2);
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) { const n = (y + dy) * w.size + x + dx; if (x + dx > 0 && y + dy > 0 && x + dx < w.size - 1 && y + dy < w.size - 1 && !seen.has(n) && !isBlocked(w, n)) { seen.add(n); line.push(n); } }
  }
}
