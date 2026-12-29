import { describe, expect, it } from 'vitest';
import { WOODS } from '../src/sim/data';
import { PEOPLES } from '../src/sim/europe';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { regrow } from '../src/sim/systems/woods';
import { ONE, Terrain, type World } from '../src/sim/types';
import { addBuilding, addNode, addUnit, nodes, removeEntity, setRoad } from '../src/sim/world';
import { field } from './helpers';

const N = 64, at = (x: number, y: number): number => y * N + x;
/** Open ground without anybody, on which a tree was felled at (30, 30) just long enough ago. */
function clearing(): World { const w = field().world; for (const e of [...w.entities.values()]) removeEntity(w, e); w.terrain.fill(Terrain.Grass); w.tick = WOODS.regrow; w.stumps = [at(30, 30)]; w.felled = [0]; return w; }
const grown = (w: World): number => [...nodes(w)].filter(n => n.type === 'tree' && n.tx === 30 && n.ty === 30).length;

describe('woods that grow back', { timeout: 60000 }, () => {
  it('stand again after their time, not a tick sooner', () => {
    const w = clearing(); w.tick--; regrow(w); expect(grown(w)).toBe(0); expect(w.stumps).toHaveLength(1); w.tick++; regrow(w); expect(grown(w)).toBe(1); expect(w.stumps).toEqual([]); expect(w.felled).toEqual([]);
  });
  it('leave room for people and what they built, and try again later', () => {
    const cases: ((w: World) => void)[] = [w => { addUnit(w, 'militia', 0, 33 * ONE, 30 * ONE); }, w => { addBuilding(w, 'house', 0, 26, 30, true); }, w => { addBuilding(w, 'farm', 0, 32, 32, true); }, w => { setRoad(w, at(30, 32), 0); }];
    for (const put of cases) { const w = clearing(); put(w); regrow(w); expect(grown(w)).toBe(0); expect(w.stumps).toEqual([at(30, 30)]); expect(w.felled).toEqual([w.tick]); }
    const far = clearing(); addUnit(far, 'militia', 0, 34 * ONE + 5, 30 * ONE); regrow(far); expect(grown(far)).toBe(1);
    const built = clearing(); addBuilding(built, 'house', 0, 30, 30, true); regrow(built); expect(built.stumps).toEqual([]);
  });
  it('never close a way', () => {
    const wood = (...open: [number, number][]): World => { const w = clearing(); for (let y = 27; y < 34; y++) for (let x = 27; x < 34; x++) if ((x !== 30 || y !== 30) && !open.some(([i, j]) => i === x && j === y)) addNode(w, 'tree', x, y); regrow(w); return w; };
    expect(grown(wood())).toBe(1); expect(grown(wood([30, 29]))).toBe(1); expect(grown(wood([30, 29], [31, 29], [31, 30]))).toBe(1); expect(grown(wood([30, 29], [31, 29], [31, 30], [31, 31], [30, 31]))).toBe(1);
    expect(grown(wood([30, 29], [30, 31]))).toBe(0); expect(grown(wood([30, 29], [31, 30]))).toBe(0); expect(grown(wood([29, 30], [29, 29], [30, 29], [30, 31]))).toBe(0);
    // Water and rock close a way as well as trees do.
    const w = clearing(); w.terrain[at(29, 30)] = Terrain.Water; w.terrain[at(31, 30)] = Terrain.Rock; regrow(w); expect(grown(w)).toBe(0);
  });
  it('are part of the living world only, and of its saves and hashes', () => {
    const s = new Sim({ seed: 1, ai: [false, ...PEOPLES.map(() => true)], europe: true }), w = s.world, tree = [...nodes(w)].find(n => n.type === 'tree' && n.tx < 100)!, t = tree.ty * w.size + tree.tx; removeEntity(w, tree); const bare = s.hash(); w.stumps = [t]; w.felled = [0]; const h = s.hash(); expect(h).not.toBe(bare); w.felled = [1]; expect(s.hash()).not.toBe(h); w.felled = [0];
    w.tick = WOODS.regrow - 5; const b = new Sim(s.config, readSnapshot(takeSnapshot(w, s.config, []))!); expect(b.hash()).toBe(s.hash()); for (let i = 0; i < 10; i++) { s.tick(); b.tick(); } expect(w.entities.get(w.occupancy[t]!)?.type).toBe('tree'); expect(b.hash()).toBe(s.hash());
    const old = JSON.parse(JSON.stringify(takeSnapshot(w, s.config, []))); old.world.stumps = [5, 6]; delete old.world.felled; expect(readSnapshot(old)!.world.felled).toEqual([w.tick, w.tick]); for (const bad of [[1], [1, 'x'], [1, w.tick + 1]]) { old.world.felled = bad; expect(readSnapshot(old)).toBeNull(); }
    const town = new Sim({ seed: 1, ai: [false, false] }), first = [...nodes(town.world)].find(n => n.type === 'tree')!; removeEntity(town.world, first); town.world.stumps = [first.ty * N + first.tx]; town.world.felled = [0]; town.world.tick = WOODS.regrow; for (let i = 0; i < 5; i++) town.tick(); expect(town.world.stumps).toHaveLength(1);
  });
});
