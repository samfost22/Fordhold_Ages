import { Sim } from '../src/sim/sim';
import { ONE, type Building, type PlayerId, type World } from '../src/sim/types';
import { buildings, removeEntity } from '../src/sim/world';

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
