import { EARN, FOUNDING } from '../src/sim/data';
import { PEOPLES } from '../src/sim/europe';
import { footway } from '../src/sim/routes';
import { Sim } from '../src/sim/sim';
import { forums, sum, wealth } from '../src/sim/towns';
import { ONE, type Building, type BuildingType, type PlayerId, type Stock, type Unit, type World } from '../src/sim/types';
import { addBuilding, addUnit, buildings, canPlace, population, removeEntity, units } from '../src/sim/world';

export const run = (s: Sim, n: number): void => { for (let i = 0; i < n; i++) s.tick(); };
export const townCenter = (w: World, p: PlayerId): Building => [...buildings(w, p)].find(b => b.type === 'townCenter')!;
/** Middle of a tile. */
export const mid = (t: number): number => t * ONE + ONE / 2;
/** All grass, two Forums, nothing else, and the whole map explored. */
export function field(startEra: 1 | 2 | 3 = 1): Sim {
  const s = new Sim({ seed: 7, ai: [false, false], startEra }), w = s.world;
  for (const e of [...w.entities.values()]) if (e.kind !== 'building') removeEntity(w, e);
  w.terrain.fill(0);
  for (const p of w.players) { p.vis.fill(1); p.stock = { food: 1000, wood: 1000, gold: 1000, stone: 1000 }; }
  return s;
}

/** The living Europe with nobody in it but the towns, so that every single thing can be counted. */
export function europe(seed = 1): Sim {
  const s = new Sim({ seed, ai: [false, ...PEOPLES.map(() => true)], europe: true }), w = s.world; for (const u of [...units(w)]) removeEntity(w, u); for (const p of w.players) { p.ai = null; p.vis.fill(1); } w.europe!.warband.next = 1e9; return s;
}
export const goods = (food: number, wood = 0, gold = 0, stone = 0): Stock => ({ food, wood, gold, stone });
export const forum = (w: World, p: PlayerId): Building => forums(w, p).next().value!;
export const store = (b: Building): Stock => b.town!.store;
/** A spot for a further Forum on the land around `a`, at least `far` tiles away on foot. */
export function spot(w: World, a: Building, far: number, p = 0): [number, number] {
  for (let r = FOUNDING.apart; r < 120; r++) for (let y = a.ty - r; y <= a.ty + r; y++) for (let x = a.tx - r; x <= a.tx + r; x += Math.abs(y - a.ty) === r ? 1 : 2 * r) {
    const way = canPlace(w, 'townCenter', x, y, p) ? footway(w, (a.ty + 4) * w.size + a.tx + 1, (y + 4) * w.size + x + 1) : null; if (way !== null && way >= far * 1000 && way < (far + 60) * 1000) return [x, y];
  }
  throw new Error('no room');
}
export const second = (w: World, far = 30): Building => addBuilding(w, 'townCenter', 0, ...spot(w, forum(w, 0), far), true);
/** Everything there is: in all stores, and on all carts. */
export const all = (w: World): number => w.players.reduce((n, _, p) => n + sum(wealth(w, p)), 0) + [...units(w)].reduce((n, u) => n + (u.load ? sum(u.load) : 0), 0);
export const carts = (w: World): Unit[] => [...units(w)].filter(u => u.type === 'cart');
/** Runs until nobody has a cart any more and says whether anything was ever gained or lost on the way. */
export function arrive(s: Sim, most = 6000): boolean { const n = all(s.world); let ok = true; for (let i = 0; i < most && carts(s.world).length; i++) { s.tick(); ok &&= all(s.world) === n; } return ok && !carts(s.world).length; }
/** Puts a finished building on the first free spot around the Forum. */
export function put(w: World, t: BuildingType, p: PlayerId = 0, done = true): Building {
  const f = forum(w, p); for (let r = 5; r < 28; r++) for (let y = f.ty - r; y <= f.ty + r; y++) for (let x = f.tx - r; x <= f.tx + r; x++) if (Math.max(Math.abs(x - f.tx), Math.abs(y - f.ty)) === r && canPlace(w, t, x, y, p)) return addBuilding(w, t, p, x, y, done); throw new Error('no room');
}
/** Fills a town with villagers up to a number of people. */
export const crowd = (w: World, n: number, p: PlayerId = 0): void => { const f = forum(w, p); while (population(w, p).used < n) addUnit(w, 'villager', p, mid(f.tx + (population(w, p).used % 4)), mid(f.ty + 5)); };
/** Everything a side has to show for an era. */
export function earn(w: World, era: number, p: PlayerId = 0): void { for (const t of EARN[era]!.buildings) put(w, t, p); if (EARN[era]!.great && p === 0) put(w, 'circus'); crowd(w, EARN[era]!.growth?.people ?? 0, p); }
