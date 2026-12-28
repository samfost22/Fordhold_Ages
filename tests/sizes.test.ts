import { describe, expect, it } from 'vitest';
import { emptyWorld } from '../src/sim/mapgen';
import { len, randInt } from '../src/sim/math';
import { nearestFoe, sortUnits } from '../src/sim/near';
import { findPath } from '../src/sim/pathfind';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { ONE, Terrain, type NodeType } from '../src/sim/types';
import { addBuilding, addNode, addUnit, blockedAt, defeat, isBlocked, pathGrid, setRoad, units } from '../src/sim/world';
import { mid, run, townCenter } from './helpers';

/** A map of any size with one computer town for each entry of `at`. */
function land(size: number, at: readonly (readonly [number, number])[], seed = 5): Sim {
  const o = { seed, ai: at.map(() => true), difficulty: 2 as const, prepSeconds: 0, startEra: 2 as const, maxEra: 3 as const }, w = emptyWorld(o, seed * 977, size);
  at.forEach(([x, y], p) => {
    addBuilding(w, 'townCenter', p, x, y, true); for (let i = 0; i < 6; i++) addUnit(w, 'villager', p, mid(x + i), mid(y + 5));
    const heap = (t: NodeType, dx: number, dy: number, n: number): void => { for (let i = 0; i < n; i++) if (!blockedAt(w, x + dx + (i % 6), y + dy + Math.floor(i / 6))) addNode(w, t, x + dx + (i % 6), y + dy + Math.floor(i / 6)); };
    heap('tree', 9, -4, 48); heap('berries', -7, 0, 6); heap('goldVein', 0, -7, 6); heap('stoneOutcrop', 0, 11, 6);
  });
  return new Sim({ seed, ai: o.ai, difficulty: 2, startEra: 2 }, { world: w, log: [] });
}

describe('maps of any size with any number of sides', { timeout: 60000 }, () => {
  it('people walk across a big map, and its edge is closed', () => {
    const w = land(160, [[20, 20], [130, 130]]).world; expect(findPath(pathGrid(w, 0), 30 * 160 + 40, { x: 150, y: 140, size: 0 }).reached).toBe(true);
    for (const t of [159, 160, 159 * 160 + 80, 80 * 160 + 159]) expect(isBlocked(w, t)).toBe(true); expect(isBlocked(w, 80 * 160 + 63)).toBe(false); expect(blockedAt(w, 160, 5)).toBe(true);
  });
  it('four computer towns grow and fight each other, not only the first', () => {
    const s = land(120, [[15, 15], [100, 15], [15, 100], [100, 100]]), w = s.world; run(s, 14000);
    for (const p of w.players) expect(p.stats.trained).toBeGreaterThan(12); expect(w.players.filter(p => p.stats.lost > 0).length).toBeGreaterThan(2);
    expect(w.players.reduce((n, p) => n + p.stats.killed, 0)).toBeLessThanOrEqual(w.players.reduce((n, p) => n + p.stats.lost, 0));
  });
  it('the same match on a big map ends the same way, also from a save', () => {
    const a = land(120, [[15, 15], [100, 15], [60, 100]]), b = land(120, [[15, 15], [100, 15], [60, 100]]); run(a, 6000); run(b, 6000); expect(b.hash()).toBe(a.hash());
    const r = readSnapshot(JSON.parse(JSON.stringify(takeSnapshot(a.world, a.config, a.log))))!, c = new Sim(r.config, r); expect(c.world.size).toBe(120); expect(c.hash()).toBe(a.hash());
    run(a, 2000); run(c, 2000); expect(c.hash()).toBe(a.hash());
  });
  it('a side that is beaten is out, and the last one standing wins', () => {
    const w = land(120, [[15, 15], [100, 15], [60, 100]]).world; defeat(w, 1); expect(w.winner).toBeNull(); expect(w.players[1]!.out).toBe(true); defeat(w, 0); expect(w.winner).toBe(2); defeat(w, 2); expect(w.winner).toBe(2);
  });
  it('razing the last Forum of one side does not end a match of three', () => {
    const s = land(120, [[15, 15], [100, 15], [60, 100]]), w = s.world, tc = townCenter(w, 1); tc.hp = 1; const u = addUnit(w, 'militia', 0, tc.tx * ONE - 200, mid(tc.ty + 1)); s.tick([{ player: 0, type: 'attack', units: [u.id], target: tc.id }]); run(s, 60);
    expect(w.entities.has(tc.id)).toBe(false); expect(w.players[1]!.out).toBe(true); expect(w.winner).toBeNull();
  });
  it('the nearest enemy is found among many sides', () => {
    const w = land(120, Array.from({ length: 6 }, (_, i): [number, number] => [10 + i * 17, 50])).world;
    for (let i = 0; i < 500; i++) addUnit(w, 'militia', randInt(w, 6), 2 * ONE + randInt(w, 116 * ONE), 2 * ONE + randInt(w, 40 * ONE)); sortUnits(w);
    for (const u of [...units(w)].filter(u => u.id % 5 === 0)) { let best = null, bd = 9 * ONE; for (const e of units(w)) if (e.owner !== u.owner) { const d = len(e.x - u.x, e.y - u.y); if (d < bd) { bd = d; best = e; } } expect(nearestFoe(w, u, 9)?.id).toBe(best?.id); }
  });
  it('roads of the sixteenth side and their speed survive a save', () => {
    const s = land(200, Array.from({ length: 16 }, (_, i): [number, number] => [8 + (i % 4) * 48, 12 + (i >> 2) * 46])), w = s.world; for (let x = 60; x < 90; x++) setRoad(w, 40 * 200 + x, 15); setRoad(w, 40 * 200 + 60, null); setRoad(w, 40 * 200 + 61, 3); w.terrain[7] = Terrain.Ford;
    const r = readSnapshot(JSON.parse(JSON.stringify(takeSnapshot(w, s.config, s.log))))!.world; expect(r.roads[40 * 200 + 70]).toBe(16); expect(r.paved).toEqual(w.paved); expect(r.paved[15]).toBe(28); expect(r.paved[3]).toBe(1); expect(r.terrain[7]).toBe(Terrain.Ford);
    expect(pathGrid(r).cost!(40 * 200 + 70)).toBeLessThan(1000);
  });
});
