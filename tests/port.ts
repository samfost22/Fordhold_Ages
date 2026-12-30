import { expect } from 'vitest';
import { ABOARD, UNITS } from '../src/sim/data';
import { ashore, landOf } from '../src/sim/routes';
import type { Command } from '../src/sim/commands';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { sum, wealth } from '../src/sim/towns';
import { Terrain, type Building, type Unit, type UnitType, type World } from '../src/sim/types';
import { addBuilding, addUnit, afloat, buildings, canPlace, isBlocked, isSea, tileOf, units } from '../src/sim/world';
import { europe, forum, goods, mid, run, store } from './helpers';

export const SICILY = [393, 350] as const, at = (w: World, u: Unit): number => tileOf(u.y) * w.size + tileOf(u.x), HOLD = UNITS.transport.hold!, FULL = HOLD / ABOARD.each;
/** The place closest to (x, y) where something fits that is not blocked by trees or water. */
export function room(w: World, type: 'harbor' | 'townCenter' | 'tower', x0: number, y0: number, r = 34): [number, number] {
  let best: [number, number] | null = null, bd = Infinity; for (let y = y0 - r; y <= y0 + r; y++) for (let x = x0 - r; x <= x0 + r; x++) { const d = (x - x0) ** 2 + (y - y0) ** 2; if (d < bd && canPlace(w, type, x, y, 0) && landOf(w, y * w.size + x) === landOf(w, y0 * w.size + x0)) { bd = d; best = [x, y]; } } return best!;
}
export interface Scene { s: Sim; w: World; rome: Building; harbor: Building; ships: Unit[] }
const ready: string[] = [];
/** Rome in the Kingdom era with a harbor and `n` transports beside it. */
export function port(n = 1): Scene {
  ready[n] ??= JSON.stringify(anchored(n)); const d = readSnapshot(JSON.parse(ready[n]!))!, s = new Sim(d.config, d), w = s.world; return { s, w, rome: forum(w, 0), harbor: [...buildings(w, 0)].find(b => b.type === 'harbor')!, ships: ships(w) };
}
export const ships = (w: World): Unit[] => [...units(w, 0)].filter(afloat);
function anchored(n: number): unknown {
  const s = europe(1), w = s.world, rome = forum(w, 0); w.players[0]!.level = 2; const harbor = addBuilding(w, 'harbor', 0, ...room(w, 'harbor', rome.tx, rome.ty + 5), true); store(rome).wood = store(rome).gold = 5000;
  for (let i = 0; i < n; i++) s.tick([{ player: 0, type: 'train', building: harbor.id, unit: 'transport' }]); run(s, UNITS.transport.trainTicks * Math.max(1, n) + 60); rome.town!.store = goods(9000, 9000, 9000, 9000); if (ships(w).length !== n) throw new Error('ships are missing'); return takeSnapshot(s.world, s.config, s.log);
}
/** `n` people on the open ground around the gate of a Forum, one on each tile. */
export function people(w: World, f: Building, n: number, type: UnitType = 'militia'): Unit[] {
  const N = w.size, seen = new Set([(f.ty + 5) * N + f.tx + 2]); for (const t of seen) if (seen.size < n + 8) for (const to of [t + 1, t - 1, t + N, t - N]) if (!isBlocked(w, to)) seen.add(to);
  return [...seen].slice(0, n).map(t => addUnit(w, type, 0, mid(t % N), mid(Math.floor(t / N))));
}
export const folk = (w: World): Unit[] => [...units(w, 0)].flatMap(u => (afloat(u) ? u.aboard ?? [] : [u]));
export const ashoreOn = (w: World, [x, y]: readonly [number, number]): Unit[] => { const land = landOf(w, ashore(w, null, x, y, 12)!); return [...units(w, 0)].filter(u => !afloat(u) && landOf(w, at(w, u)) === land); };
export const reasons = (w: World): string[] => w.events.flatMap(e => (e.type === 'rejected' && e.owner === 0 ? [e.reason] : []));
/** Runs until `done`. In no tick may anybody be lost, stand in water or sail on land. Collects what the player was told. */
export function until(s: Sim, done: () => boolean, most = 9000, losses = false): string[] {
  const w = s.world, n = folk(w).length, told: string[] = []; for (let i = 0; i < most && !done(); i++) {
    s.tick(); told.push(...reasons(w)); if (!losses && folk(w).length !== n) throw new Error(`people are missing in tick ${w.tick}`);
    if (i % 7 === 0) for (const u of units(w, 0)) if (afloat(u) !== isSea(w, at(w, u)) && (afloat(u) || w.terrain[at(w, u)] === Terrain.Water)) throw new Error(`${u.type} on the wrong ground in tick ${w.tick}`);
  } expect(done()).toBe(true); return told;
}
export const idle = (w: World) => (): boolean => [...units(w, 0)].every(u => !u.order && !u.aboard && !u.load);
export const go = (us: Unit[], [x, y]: readonly [number, number] = SICILY, aggressive = false): Command => ({ player: 0, type: 'move', units: us.map(u => u.id), x, y, aggressive });
/** All goods of Rome, wherever they are. */
export const riches = (w: World): number => sum(wealth(w, 0)) + [...units(w, 0)].reduce((n, u) => n + sum(u.load ?? {}), 0) + [...buildings(w, 0)].reduce((n, b) => n + (b.town?.quay ?? []).reduce((m, c) => m + sum(c.goods), 0), 0);
/** A finished town of Rome on Sicily, with a harbor if asked for. */
export function island(w: World, dock: boolean): Building { const f = addBuilding(w, 'townCenter', 0, ...room(w, 'townCenter', ...SICILY), true); if (dock) addBuilding(w, 'harbor', 0, ...room(w, 'harbor', f.tx + 2, f.ty + 5), true); return f; }
