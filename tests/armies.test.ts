import { describe, expect, it } from 'vitest';
import { UNITS } from '../src/sim/data';
import { emptyWorld } from '../src/sim/mapgen';
import { randInt } from '../src/sim/math';
import { findPath, type PathGrid } from '../src/sim/pathfind';
import { route } from '../src/sim/routes';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { ONE, TOWN_SIZE as N, Terrain, type PathGoal, type Unit, type World } from '../src/sim/types';
import { addBuilding, addNode, addUnit, blockedAt, isBlocked, pathGrid, population, setRoad, tileOf, units } from '../src/sim/world';
import { field, mid, run, townCenter } from './helpers';

const cost = (g: PathGrid, start: number, path: number[]): number => { let sum = 0, at = start; for (const t of path) { const slant = at % g.size !== t % g.size && Math.floor(at / g.size) !== Math.floor(t / g.size); sum += Math.floor((((g.cost?.(at) ?? 1000) + (g.cost?.(t) ?? 1000)) * (slant ? 1414 : 1000)) / 2000); at = t; } return sum; };
/** Trees and ponds all over, but nothing on the outer rows. */
function clutter(w: World, share: number): void { for (let i = 0; i < Math.floor(w.size * w.size * share); i++) { const x = 2 + randInt(w, w.size - 4), y = 2 + randInt(w, w.size - 4); if (blockedAt(w, x, y)) continue; if (i % 3) addNode(w, 'tree', x, y); else w.terrain[y * w.size + x] = Terrain.Water; } }
const free = (w: World): number => { for (;;) { const t = randInt(w, w.size * w.size); if (!isBlocked(w, t)) return t; } };
const people = (w: World, n: number, x: number, y: number, wide: number, types: Unit['type'][] = ['militia']): Unit[] => Array.from({ length: n }, (_, i) => addUnit(w, types[i % types.length]!, 0, mid(x + (i % wide)), mid(y + Math.floor(i / wide))));

describe('ways for many', { timeout: 60000 }, () => {
  it('a shared search finds ways as quick as a search of one\'s own, roads included', () => {
    const w = field(2).world; clutter(w, 0.18); for (let x = 5; x < 60; x++) if (!isBlocked(w, 33 * N + x)) setRoad(w, 33 * N + x, 0); const g = pathGrid(w, 0); let shared = 0;
    for (const goal of [{ x: 50, y: 40, size: 4 }, { x: free(w) % N, y: 30, size: 0 }, { x: 10, y: 10, size: 1 }] as PathGoal[]) for (let i = 0; i < 60; i++) {
      const start = free(w), own = findPath(g, start, goal), way = route(w, 0, start, goal); if (!own.reached) continue;
      expect(cost(g, start, way)).toBe(cost(g, start, own.path)); shared++; let at = start; for (const t of way) { expect(g.blocked(t)).toBe(false); expect(Math.abs((t % N) - (at % N))).toBeLessThan(2); at = t; }
    }
    expect(shared).toBeGreaterThan(100);
  });
  it('everyone walks up to the closest point if the goal is walled in', () => {
    const s = field(), w = s.world; for (let i = 0; i < 9; i++) for (const [x, y] of [[36 + i, 26], [36 + i, 34], [36, 26 + i], [44, 26 + i]]) if (!w.occupancy[y! * N + x!]) addNode(w, 'stoneOutcrop', x!, y!);
    const us = people(w, 30, 20, 28, 6); s.tick([{ player: 0, type: 'move', units: us.map(u => u.id), x: 40, y: 30, aggressive: false }]); run(s, 900);
    for (const u of us) { expect(u.order).toBeNull(); expect(Math.abs(tileOf(u.x) - 36)).toBeLessThan(10); expect(tileOf(u.x)).toBeLessThan(36); }
  });
  it('nobody ever stands in water or a tree on the way, not even when cutting a corner', () => {
    const s = field(), w = s.world; clutter(w, 0.12); const us: Unit[] = []; for (let i = 0; i < 80; i++) { const t = free(w); us.push(addUnit(w, 'rider', 0, mid(t % N), mid(Math.floor(t / N)))); }
    for (let k = 0; k < 4; k++) { const t = free(w); s.tick([{ player: 0, type: 'move', units: us.map(u => u.id), x: t % N, y: Math.floor(t / N), aggressive: false }]); for (let i = 0; i < 300; i++) { s.tick(); for (const u of us) expect(isBlocked(w, tileOf(u.y) * N + tileOf(u.x))).toBe(false); } }
  });
  it('whoever starts from the very edge of a tile beside a pond still gets away', () => {
    const s = field(), w = s.world; clutter(w, 0.2); const us: Unit[] = []; for (let i = 0; i < 300; i++) { const t = free(w); us.push(addUnit(w, 'rider', 0, (t % N) * ONE + [1, 900, 1023][i % 3]!, Math.floor(t / N) * ONE + [1023, 5, 500][(i >> 2) % 3]!)); }
    s.tick([{ player: 0, type: 'move', units: us.map(u => u.id), x: 32, y: 32, aggressive: false }]); run(s, 1500); expect(us.filter(u => u.order).length).toBe(0);
  });
  it('a wall built across a straight way is walked around, not through', () => {
    const s = field(), w = s.world, u = addUnit(w, 'militia', 0, mid(10), mid(30)); s.tick([{ player: 0, type: 'move', units: [u.id], x: 40, y: 30, aggressive: false }]); expect(u.path.length).toBeLessThan(28); // One straight line.
    for (let y = 26; y < 35; y++) addBuilding(w, 'wall', 1, 24, y, true); for (let i = 0; i < 1200 && u.order; i++) { s.tick(); expect(w.occupancy[tileOf(u.y) * N + tileOf(u.x)]).toBe(0); } expect(tileOf(u.x)).toBe(40);
  });
});
describe('big armies', { timeout: 60000 }, () => {
  it('a mixed group arrives in rows, sturdy soldiers in front, everyone on a place of their own', () => {
    for (const [x, y, fx, fy] of [[50, 32, 1, 0], [30, 52, 0, 1], [48, 50, 1, 1]] as const) {
      const s = field(3), w = s.world, us = people(w, 48, 22, 26, 8, ['slinger', 'hastatus', 'princeps', 'slinger']); s.tick([{ player: 0, type: 'move', units: us.map(u => u.id), x, y, aggressive: false }]); run(s, 1500);
      expect(us.every(u => u.order === null)).toBe(true); expect(new Set(us.map(u => tileOf(u.y) * N + tileOf(u.x))).size).toBeGreaterThan(44);
      const ahead = (t: Unit['type']): number => { const all = us.filter(u => u.type === t); return all.reduce((n, u) => n + (u.x * fx + u.y * fy) / ONE, 0) / all.length; }; expect(UNITS.hastatus.heavy).toBe(true);
      expect(ahead('hastatus')).toBeGreaterThan(ahead('slinger') + 2); expect(ahead('princeps')).toBeGreaterThan(ahead('slinger') + 2);
    }
  });
  it('200 soldiers cross a big map around a lake with one ford, also after a save on the way', () => {
    const w = emptyWorld({ seed: 3, ai: [false, false], difficulty: 1, prepSeconds: 0, startEra: 1, maxEra: 3 }, 77, 240); addBuilding(w, 'townCenter', 0, 4, 4, true); addBuilding(w, 'townCenter', 1, 230, 230, true);
    for (let y = 0; y < 240; y++) for (let x = 118; x < 124; x++) if (y < 200 || y > 203) w.terrain[y * 240 + x] = Terrain.Water; clutter(w, 0.04); for (let y = 200; y < 204; y++) for (let x = 112; x < 130; x++) if (w.terrain[y * 240 + x]) w.terrain[y * 240 + x] = Terrain.Ford;
    const us: Unit[] = []; for (let i = 0; us.length < 200; i++) if (!blockedAt(w, 20 + (i % 20), 20 + Math.floor(i / 20))) us.push(addUnit(w, 'rider', 0, mid(20 + (i % 20)), mid(20 + Math.floor(i / 20))));
    const s = new Sim({ seed: 3, ai: [false, false] }, { world: w, log: [] }); s.tick([{ player: 0, type: 'move', units: us.map(u => u.id), x: 200, y: 40, aggressive: false }]); run(s, 900);
    const r = readSnapshot(JSON.parse(JSON.stringify(takeSnapshot(s.world, s.config, s.log))))!, c = new Sim(r.config, r); run(s, 3600); run(c, 3600); expect(c.hash()).toBe(s.hash());
    const there = us.filter(u => Math.abs(tileOf(u.x) - 200) < 20 && Math.abs(tileOf(u.y) - 40) < 20).length; expect(there).toBeGreaterThan(195);
  });
  it('a town may have more than 80 people, as many as its houses hold', () => {
    const s = field(3), w = s.world; for (let i = 0; i < 10; i++) addBuilding(w, 'house', 0, 20 + (i % 5) * 3, 6 + 3 * Math.floor(i / 5), true); people(w, 100, 20, 30, 10); w.players[0]!.stock = { food: 9999, wood: 9999, gold: 9999, stone: 9999 };
    const tc = townCenter(w, 0); expect(population(w, 0)).toEqual({ used: 100, queued: 0, cap: 160 }); s.tick([{ player: 0, type: 'train', building: tc.id, unit: 'villager', count: 10 }]); expect(tc.queue.length).toBe(10); run(s, 6000); expect(population(w, 0).used).toBe(110);
  });
  it('trains several at once, but never more than there are goods and room for', () => {
    const s = field(), w = s.world, tc = townCenter(w, 0), food = UNITS.villager.cost.food!, order = (count: number): void => s.tick([{ player: 0, type: 'train', building: tc.id, unit: 'villager', count }]);
    w.players[0]!.stock.food = 3 * food + 1; order(5); expect(tc.queue.length).toBe(3); expect(w.players[0]!.stock.food).toBe(1); expect(w.events).toContainEqual({ type: 'rejected', owner: 0, reason: 'Only 3 of 5: not enough food' });
    w.players[0]!.stock.food = 99999; order(1000); expect(population(w, 0).queued).toBe(10); order(NaN); order(-4); expect(tc.queue.length).toBe(10);
  });
  it('recruits line up at the flag instead of piling up on it', () => {
    const s = field(), w = s.world, tc = townCenter(w, 0); s.tick([{ player: 0, type: 'rally', building: tc.id, x: 30, y: 40, target: null }, { player: 0, type: 'train', building: tc.id, unit: 'villager', count: 9 }]); run(s, 7000);
    const at = [...units(w, 0)].map(u => tileOf(u.y) * N + tileOf(u.x)); expect(at.length).toBe(9); expect(new Set(at).size).toBeGreaterThan(6); for (const t of at) expect(Math.abs((t % N) - 30)).toBeLessThan(3);
  });
});
