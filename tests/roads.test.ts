import { describe, expect, it } from 'vitest';
import { findPath } from '../src/sim/pathfind';
import { DEFAULT_RULES, exportScenario, parseScenario } from '../src/sim/scenario';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { TOWN_SIZE as N, ONE, Terrain, type World } from '../src/sim/types';
import { addBuilding, addUnit, buildings, canPlace, lineTiles, pathGrid, removeEntity, setRoad } from '../src/sim/world';
import { field, mid, run } from './helpers';

const pave = (w: World, x0: number, y0: number, x1: number, y1: number, player: 0 | 1 = 0): void => { for (const [x, y] of lineTiles(x0, y0, x1, y1)) setRoad(w, y * N + x, player); };
/** Ticks a unit needs to get somewhere. */
function walk(s: ReturnType<typeof field>, x: number, y: number, tx: number, ty: number): number {
  const u = addUnit(s.world, 'militia', 0, mid(x), mid(y)); s.tick([{ player: 0, type: 'move', units: [u.id], x: tx, y: ty, aggressive: false }]);
  let n = 1; while (u.order && n < 5000) { s.tick(); n++; } expect(Math.floor(u.x / ONE)).toBe(tx); removeEntity(s.world, u); return n;
}

describe('roads', () => {
  it('villagers lay a dragged line, and every finished piece becomes open ground', () => {
    const s = field(2), w = s.world, u = addUnit(w, 'villager', 0, mid(24), mid(30)), tiles = lineTiles(25, 30, 32, 30);
    s.tick([{ player: 0, type: 'road', units: [u.id], tiles }]); expect(w.players[0].stock).toMatchObject({ wood: 992, stone: 992 });
    run(s, 900); expect(tiles.every(([x, y]) => w.roads[y * N + x] === 1)).toBe(true);
    expect([...buildings(w)].some(b => b.type === 'road')).toBe(false); expect(pathGrid(w, 1).blocked(30 * N + 28)).toBe(false);
  });
  it('needs the Kingdom era', () => { const s = field(1), u = addUnit(s.world, 'villager', 0, mid(24), mid(30)); s.tick([{ player: 0, type: 'road', units: [u.id], tiles: [[25, 30]] }]); expect(s.world.events).toContainEqual({ type: 'rejected', owner: 0, reason: 'Needs the Kingdom era' }); });
  it('makes both sides 40% faster, and 60% once the builder has paved', () => {
    const s = field(3), w = s.world, open = walk(s, 20, 20, 40, 20); pave(w, 20, 20, 40, 20); const gravel = walk(s, 20, 20, 40, 20);
    expect(open / gravel).toBeGreaterThan(1.33); expect(open / gravel).toBeLessThan(1.45);
    w.players[1].techs.push('pavedRoads'); expect(walk(s, 20, 20, 40, 20)).toBe(gravel); w.players[0].techs.push('pavedRoads'); expect(open / walk(s, 20, 20, 40, 20)).toBeGreaterThan(1.5);
  });
  it('people take a road when it saves time and ignore it when it does not', () => {
    const w = field().world, rides = (ry: number): number => { w.roads.forEach((r, t) => { if (r) setRoad(w, t, null); }); pave(w, 20, ry, 50, ry); return findPath(pathGrid(w, 0), 20 * N + 18, { x: 52, y: 20, size: 0 }).path.filter(t => w.roads[t]).length; };
    expect(rides(23)).toBeGreaterThan(20); expect(rides(35)).toBe(0);
  });
  it('always finds the quickest route, compared with checking every tile', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const w = field().world; let r = seed * 7919; const rnd = (n: number): number => { r = (r * 1103515245 + 12345) % 2147483648; return Math.floor(r / 65536) % n; };
      for (let i = 0; i < 900; i++) w.terrain[rnd(N) * N + rnd(N)] = Terrain.Water;
      for (let i = 0; i < 5; i++) pave(w, rnd(N), rnd(N), rnd(N), rnd(N), i % 2 ? 1 : 0); w.players[1].techs.push('pavedRoads');
      const start = 5 * N + 5, goal = 58 * N + 55; w.terrain[start] = w.terrain[goal] = 0; const g = pathGrid(w, 0), cost = (t: number): number => (g.cost ? g.cost(t) : 1000), step = (a: number, b: number): number => Math.floor(((cost(a) + cost(b)) * (a % N !== b % N && Math.floor(a / N) !== Math.floor(b / N) ? 1414 : 1000)) / 2000);
      const best = new Float64Array(N * N).fill(Infinity), open = new Set([start]); best[start] = 0;
      while (open.size) { let c = -1; for (const t of open) if (c < 0 || best[t]! < best[c]!) c = t; open.delete(c); const x = c % N, y = Math.floor(c / N), free = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < N && j < N && !g.blocked(j * N + i);
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if ((i || j) && free(x + i, y + j) && free(x + i, y) && free(x, y + j)) { const t = (y + j) * N + x + i, v = best[c]! + step(c, t); if (v < best[t]!) { best[t] = v; open.add(t); } } }
      const p = findPath(g, start, { x: 55, y: 58, size: 0 }); if (!Number.isFinite(best[goal]!)) { expect(p.reached).toBe(false); continue; }
      let total = 0; [start, ...p.path].reduce((a, b) => { total += step(a, b); return b; });
      expect(total - best[goal]!).toBeLessThanOrEqual(p.path.length); // rounding, at most a thousandth of a tile per step
    }
  });
  it('cannot be attacked, not even while it is being built', () => {
    const s = field(2), w = s.world, site = addBuilding(w, 'road', 1, 30, 30, false), u = addUnit(w, 'militia', 0, mid(29), mid(30));
    s.tick([{ player: 0, type: 'attack', units: [u.id], target: site.id }]); expect(u.order).toBeNull();
    s.tick([{ player: 0, type: 'move', units: [u.id], x: 34, y: 30, aggressive: true }]); const hp = site.hp; run(s, 200); expect(site.hp).toBe(hp); expect(Math.floor(u.x / ONE)).toBe(34);
  });
  it('gates and walls stand across a road, other buildings replace it', () => {
    const w = field(2).world; pave(w, 30, 30, 36, 30); addBuilding(w, 'wall', 0, 30, 30, true); addBuilding(w, 'house', 0, 34, 30, true);
    expect([30, 31, 34, 35, 36].map(x => w.roads[30 * N + x])).toEqual([1, 1, 0, 0, 1]);
    addBuilding(w, 'gate', 0, 40, 40, true); expect(canPlace(w, 'road', 40, 40, 0)).toBe(true); expect(canPlace(w, 'road', 40, 40, 1)).toBe(false); expect(canPlace(w, 'road', 30, 30, 0)).toBe(false);
  });
  it('may cross a ford but not water', () => { const w = field(2).world; w.terrain[30 * N + 30] = Terrain.Ford; w.terrain[30 * N + 31] = Terrain.Water; expect([30, 31].map(x => canPlace(w, 'road', x, 30, 0))).toEqual([true, false]); });
  it('is hashed and survives a save and a scenario', () => {
    const s = field(2), w = s.world, h = s.hash(); pave(w, 20, 20, 30, 24); const mine = s.hash(); expect(mine).not.toBe(h); pave(w, 20, 20, 30, 24, 1); expect(s.hash()).not.toBe(mine); pave(w, 20, 20, 24, 20);
    addBuilding(w, 'road', 0, 40, 40, false); // a site in progress
    const back = readSnapshot(takeSnapshot(w, s.config, []))!; expect(back.world.roads).toEqual(w.roads); expect(back.world.fields).toEqual(w.fields); expect(new Sim(back.config, back).hash()).toBe(s.hash());
    const code = parseScenario(JSON.parse(JSON.stringify(exportScenario(w, DEFAULT_RULES))))!; expect(new Sim({ seed: 1, ai: [false, false], scenario: code }).world.roads).toEqual(w.roads); expect(code.buildings.some(b => b[0] === 'road')).toBe(false);
  });
  it('a scenario from a stranger cannot put roads in water, off the map or into the building list', () => {
    const w = field(2).world; w.terrain[30 * N + 30] = Terrain.Water; const good = exportScenario(w, DEFAULT_RULES);
    const bad = parseScenario({ ...good, roads: [`${(30 * N + 30).toString(36)}.1.zzz.zzz`, 7], buildings: [...good.buildings, ['road', 0, 40, 40]] })!, made = new Sim({ seed: 1, ai: [false, false], scenario: bad }).world;
    expect([...made.roads.keys()].filter(i => made.roads[i])).toEqual([30 * N + 31]); expect([...buildings(made)].length).toBe(2); expect(parseScenario({ ...good, roads: undefined })!.roads).toEqual(['', '']);
  });
});
