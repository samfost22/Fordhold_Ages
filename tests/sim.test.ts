import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { Command } from '../src/sim/commands';
import { AI_LEVELS, TECHS } from '../src/sim/data';
import { findPath } from '../src/sim/pathfind';
import { DEFAULT_RULES, exportScenario, parseScenario, problems } from '../src/sim/scenario';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { canTrain, techsAt } from '../src/sim/upgrades';
import { MAP_SIZE, ONE, Vis } from '../src/sim/types';
import { addBuilding, addUnit, buildings, canPlace, nodes, pathGrid, removeEntity, units } from '../src/sim/world';

const run = (s: Sim, n: number): void => { for (let i = 0; i < n; i++) s.tick(); };
const w = (s: Sim, id: number): boolean => s.world.entities.has(id);
const human = (seed = 7): Sim => new Sim({ seed, ai: [false, false] });

describe('determinism', { timeout: 60000 }, () => {
  it('two AI-driven games with one seed stay identical', () => {
    const a = new Sim({ seed: 42, ai: [true, true] }), b = new Sim({ seed: 42, ai: [true, true] });
    for (let i = 0; i < 8000; i++) { a.tick(); b.tick(); if (i % 250 === 0) expect(a.hash()).toBe(b.hash()); }
    expect(a.hash()).toBe(b.hash());
  });
  it('a JSON round-tripped replay reproduces the game', () => {
    const s = new Sim({ seed: 9, ai: [false, true] }), v = [...units(s.world, 0)], tc = [...buildings(s.world, 0)][0]!, tree = [...nodes(s.world)].find(n => n.type === 'tree')!;
    const script: Record<number, Command> = {
      5: { player: 0, type: 'gather', units: v.map(u => u.id), target: tree.id }, 30: { player: 0, type: 'train', building: tc.id, unit: 'villager' },
      400: { player: 0, type: 'move', units: [v[0]!.id], x: 32, y: 32, aggressive: true } };
    for (let i = 0; i < 7000; i++) s.tick(script[i] ? [script[i]!] : []);
    expect(Sim.fromReplay(JSON.parse(JSON.stringify(s.replay()))).hash()).toBe(s.hash());
  });
  it('runs a full AI game while random, clock and trig calls throw', () => {
    const names = ['random', 'sin', 'cos', 'atan2', 'hypot', 'pow'] as const, spies = [...names.map(n => vi.spyOn(Math, n)), vi.spyOn(Date, 'now'), vi.spyOn(performance, 'now')];
    const s = new Sim({ seed: 11, ai: [true, true], startEra: 6 }); let failure: unknown = null;
    for (const x of spies) x.mockImplementation(() => { throw new Error('nondeterministic call inside a tick'); });
    try { run(s, 6000); } catch (e) { failure = e; } finally { vi.restoreAllMocks(); }
    expect(failure).toBeNull(); expect(s.world.tick).toBeGreaterThan(5000);
  });
  it('the hash notices state that only matters later', () => {
    const s = human(), h = s.hash(), tc = [...buildings(s.world, 0)][0]!; tc.rally = { x: 1, y: 2, target: null }; expect(s.hash()).not.toBe(h);
  });
  it('different seeds diverge', () => expect(human(1).hash()).not.toBe(human(2).hash()));
  it('sim source avoids nondeterministic APIs and outer layers', () => {
    for (const f of readdirSync('src/sim', { recursive: true }) as string[]) if (f.endsWith('.ts')) {
      const code = readFileSync(`src/sim/${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
      expect(code, f).not.toMatch(/Math\.(random|sin|cos|tan|atan2?|hypot|pow|exp|log)\b|\bDate\b|performance|document|window|from '\.\.?\/.*(render|client)/);
    }
  });
});
describe('scenarios', { timeout: 60000 }, () => {
  const rules = { ...DEFAULT_RULES, name: 'Test', era: 3 as const, prepSeconds: 30 };
  it('a map survives export, JSON and rebuild, and plays deterministically', () => {
    const src = human(5).world, sc = parseScenario(JSON.parse(JSON.stringify(exportScenario(src, rules))))!, a = new Sim({ seed: 1, ai: [false, true], scenario: sc }), b = new Sim({ seed: 1, ai: [false, true], scenario: sc });
    expect([...a.world.terrain]).toEqual([...src.terrain]); expect([...nodes(a.world)].length).toBe([...nodes(src)].length); expect([...units(a.world)].length).toBe(8);
    expect(a.world.players[1].level).toBe(3); expect([...buildings(a.world, 0)][0]!.hp).toBe(1900); expect(problems(a.world)).toEqual([]);
    run(a, 3000); run(b, 3000); expect(a.hash()).toBe(b.hash()); expect(Sim.fromReplay(JSON.parse(JSON.stringify(a.replay()))).hash()).toBe(a.hash());
  });
  it('rejects junk and drops bad entries', () => {
    expect(parseScenario(null)).toBeNull(); expect(parseScenario({ version: 9 })).toBeNull();
    const s = parseScenario({ version: 1, terrain: 'zzzzG', nodes: { tree: '<b>' }, buildings: [['townCenter', 0, 5, 5], ['castle', 0, 1, 1], ['constructor', 0, 3, 3], ['house', 7, 1, 1], ['house', 0, 1e9, 1]], units: [['villager', 0, 1.5, 2]], prepSeconds: 1e12 })!;
    expect(s.buildings).toEqual([['townCenter', 0, 5, 5]]); expect(s.units).toEqual([]); expect(s.nodes.tree).toBe(''); expect(s.prepSeconds).toBe(1800); expect(() => new Sim({ seed: 1, ai: [false, true], scenario: s })).not.toThrow();
  });
  it('explains what is missing', () => {
    const w = human(5).world; for (const e of [...w.entities.values()]) removeEntity(w, e); expect(problems(w)).toContain('Place your Town Center');
    addBuilding(w, 'townCenter', 0, 11, 49, true); addBuilding(w, 'townCenter', 1, 49, 11, true); w.terrain.fill(0); for (let i = 0; i < MAP_SIZE; i++) for (let k = 0; k < 2; k++) w.terrain[i * MAP_SIZE + Math.min(63, i + k)] = 1;
    expect(problems(w)).toContain('Water cuts the two towns apart. Add a ford');
  });
});
describe('pathfinding', () => {
  const grid = (rows: string[]) => ({ size: rows.length, blocked: (t: number) => rows[Math.floor(t / rows.length)]![t % rows.length] === '#' });
  it('walks around a wall without cutting corners', () => {
    const r = findPath(grid(['.....', '.###.', '.#...', '.#.#.', '...#.']), 0, { x: 2, y: 2, size: 0 });
    expect(r.reached).toBe(true); expect(r.path.at(-1)).toBe(12); expect(r.path).not.toContain(6);
  });
  it('stops at the closest tile when the goal is sealed off', () => {
    const r = findPath(grid(['..#..', '..#..', '..#..', '..#..', '..#..']), 0, { x: 4, y: 0, size: 0 });
    expect(r.reached).toBe(false); expect(r.path.at(-1)).toBe(1);
  });
});
describe('rules', { timeout: 60000 }, () => {
  it('villagers gather all four resources and bring them home', () => {
    const s = human(), v = [...units(s.world, 0)], start = { ...s.world.players[0].stock };
    (['berries', 'tree', 'goldVein', 'stoneOutcrop'] as const).forEach((t, i) => {
      const n = [...nodes(s.world)].filter(n => n.type === t).sort((a, b) => Math.abs(a.tx - 13) + Math.abs(a.ty - 51) - Math.abs(b.tx - 13) - Math.abs(b.ty - 51))[0]!;
      s.tick([{ player: 0, type: 'gather', units: [v[i]!.id], target: n.id }]);
    });
    run(s, 1500);
    for (const r of ['food', 'wood', 'gold', 'stone'] as const) expect(s.world.players[0].stock[r], r).toBeGreaterThan(start[r]);
  });
  it('villagers construct a house that raises the cap; orders on enemy units are ignored', () => {
    const s = human(), v = [...units(s.world, 0)].map(u => u.id); let at: [number, number] | null = null;
    for (let y = 44; y < 58 && !at; y++) for (let x = 6; x < 22 && !at; x++) if (canPlace(s.world, 'house', x, y, 0)) at = [x, y];
    s.tick([{ player: 0, type: 'build', units: v, building: 'house', tx: at![0], ty: at![1] }]); run(s, 700);
    expect([...buildings(s.world, 0)].find(b => b.type === 'house')?.complete).toBe(true); expect(s.world.players[0].stock.wood).toBe(160);
    const foe = [...units(s.world, 1)][0]!, h = foe.x; s.tick([{ player: 0, type: 'move', units: [foe.id], x: 32, y: 32, aggressive: false }]); run(s, 40); expect(foe.x).toBe(h);
  });
  it('fields are walkable, feed at most 2 villagers and never run out', () => {
    const s = human(), v = [...units(s.world, 0)].map(u => u.id); let at: [number, number] | null = null;
    for (let y = 44; y < 58 && !at; y++) for (let x = 6; x < 22 && !at; x++) if (canPlace(s.world, 'farm', x, y, 0)) at = [x, y];
    s.tick([{ player: 0, type: 'build', units: v, building: 'farm', tx: at![0], ty: at![1] }]); run(s, 500);
    const f = [...buildings(s.world, 0)].find(b => b.type === 'farm')!; expect(f.complete).toBe(true); expect(s.world.occupancy[f.ty * MAP_SIZE + f.tx]).toBe(0);
    s.tick([{ player: 0, type: 'gather', units: v, target: f.id }]);
    const on = () => [...units(s.world, 0)].filter(u => (u.order?.kind === 'gather' && u.order.target === f.id) || (u.order?.kind === 'return' && u.order.resume === f.id)).length;
    expect(on()).toBe(2);
    for (const u of units(s.world, 0)) if (u.order?.kind === 'gather' && u.order.target !== f.id) u.order = null;
    const food = s.world.players[0].stock.food; run(s, 4000); expect(on()).toBe(2); expect(s.world.players[0].stock.food).toBeGreaterThan(food + 200); expect(w(s, f.id)).toBe(true);
  });
  it('town levels unlock towers, research and stone walls', () => {
    const s = new Sim({ seed: 7, ai: [false, false], startEra: 2 }), me = s.world.players[0], tc = [...buildings(s.world, 0)][0]!, v = [...units(s.world, 0)].map(u => u.id); me.stock = { food: 2000, wood: 2000, gold: 2000, stone: 2000 };
    let at: [number, number] | null = null; for (let y = 44; y < 58 && !at; y++) for (let x = 6; x < 22 && !at; x++) if (canPlace(s.world, 'tower', x, y, 0, 1)) at = [x, y];
    const tower: Command = { player: 0, type: 'build', units: v, building: 'tower', tx: at![0], ty: at![1] };
    s.tick([tower]); expect(s.world.events).toContainEqual({ type: 'rejected', owner: 0, reason: 'Needs the Stone era' });
    s.tick([{ player: 0, type: 'research', building: tc.id, tech: 'era3' }]); run(s, TECHS.era3.ticks + 20); expect(me.level).toBe(3); expect(tc.hp).toBe(1900);
    s.tick([tower]); run(s, 600); expect([...buildings(s.world, 0)].some(b => b.type === 'tower' && b.complete)).toBe(true);
    s.tick([{ player: 0, type: 'wall', units: v, tiles: [[at![0], at![1] + 3]] }]); const wall = [...buildings(s.world, 0)].find(b => b.type === 'wall')!; run(s, 200); expect(wall.hp).toBe(180);
    s.tick([{ player: 0, type: 'research', building: tc.id, tech: 'stoneWalls' }]); run(s, 620); expect(wall.hp).toBe(540);
  });
  it('a gate lets its owner through and stops the enemy, who breaks the wall instead', () => {
    const s = human(), W = s.world, cx = 32, cy = 44; for (const e of [...W.entities.values()]) if (e.kind === 'node' && Math.abs(e.tx - cx) < 9 && Math.abs(e.ty - cy) < 9) removeEntity(W, e);
    W.terrain.fill(0); // closed ring with one gate
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) if (Math.max(Math.abs(i), Math.abs(j)) === 3) addBuilding(W, i === 3 && j === 0 ? 'gate' : 'wall', 0, cx + i, cy + j, true);
    const goal = { x: cx, y: cy, size: 0 }, start = cy * MAP_SIZE + cx + 7;
    expect(findPath(pathGrid(W, 0), start, goal).reached).toBe(true); expect(findPath(pathGrid(W, 1), start, goal).reached).toBe(false);
    const inside = addUnit(W, 'villager', 0, cx * ONE + 512, cy * ONE + 512), foe = addUnit(W, 'footman', 1, (cx + 7) * ONE, cy * ONE + 512);
    s.tick([{ player: 1, type: 'attack', units: [foe.id], target: inside.id }]); run(s, 1800);
    expect(W.entities.has(inside.id)).toBe(false);
  });
  it('nobody is hurt during prep time, and it can end early', () => {
    const s = new Sim({ seed: 7, ai: [false, true], prepSeconds: 60 }), tc = [...buildings(s.world, 1)][0]!, f = addUnit(s.world, 'footman', 0, (tc.tx + 1) * ONE, (tc.ty + 5) * ONE);
    s.tick([{ player: 0, type: 'attack', units: [f.id], target: tc.id }]); expect(s.world.events).toContainEqual({ type: 'rejected', owner: 0, reason: 'No fighting during prep time' });
    run(s, 400); expect(tc.hp).toBe(1200); expect(f.hp).toBe(65);
    s.tick([{ player: 0, type: 'endTruce' }]); s.tick([{ player: 0, type: 'attack', units: [f.id], target: tc.id }]); run(s, 200); expect(tc.hp < 1200 || f.hp < 65).toBe(true);
  });
  it('skipping prep does not bring the first raid forward', () => {
    const s = new Sim({ seed: 3, ai: [false, true], prepSeconds: 600 }); s.tick([{ player: 0, type: 'endTruce' }]); expect(s.world.players[1].ai!.nextWave).toBe(AI_LEVELS[1].firstWave);
  });
  it('a long truce holds the first raid back', () => {
    const s = new Sim({ seed: 3, ai: [false, true], prepSeconds: 600 }); let first = 0;
    for (let i = 0; i < 20 * 60 * 14 && !first; i++) { s.tick(); if (s.world.events.some(e => e.type === 'hit')) first = i; }
    expect(first).toBeGreaterThan(600 * 20);
  });
  it('a saved match resumes exactly where it stopped', () => {
    const a = new Sim({ seed: 4, ai: [true, true], startEra: 5 }); run(a, 5000);
    const r = readSnapshot(JSON.parse(JSON.stringify(takeSnapshot(a.world, a.config, a.log))))!, b = new Sim(r.config, r); expect(b.hash()).toBe(a.hash());
    run(a, 3000); run(b, 3000); expect(b.hash()).toBe(a.hash()); expect(readSnapshot({ version: 9 })).toBeNull(); expect(readSnapshot('x')).toBeNull();
  });
  it('a match cannot pass its last era, and old units go out of date', () => {
    const s = new Sim({ seed: 7, ai: [false, false], startEra: 4, maxEra: 4 }); expect(techsAt(s.world, 0, 'townCenter')).not.toContain('era5'); expect(canTrain(s.world, 0, 'ram')).toBe(true); expect(canTrain(s.world, 0, 'cannon')).toBe(false);
    const late = human(7); late.world.players[0].level = 5; expect(canTrain(late.world, 0, 'ram')).toBe(false); expect(canTrain(late.world, 0, 'cannon')).toBe(true);
  });
  it('gliders cross water and walls', () => {
    const s = human(), g = addUnit(s.world, 'glider', 0, 14 * ONE, 47 * ONE); s.tick([{ player: 0, type: 'move', units: [g.id], x: 40, y: 22, aggressive: false }]); expect(g.path.some(t => s.world.terrain[t] === 1 || s.world.occupancy[t])).toBe(true); run(s, 300); expect(Math.floor(g.x / ONE)).toBe(40);
  });
  it('auto-train fills every building, stops at the villager goal and gives new hands work', () => {
    const s = human(); s.world.players[0].stock.food = 2000; s.tick([{ player: 0, type: 'auto', unit: 'villager', on: true }, { player: 0, type: 'autoRules', villagers: 7, saving: true }]); run(s, 1500);
    const v = [...units(s.world, 0)]; expect(v.length).toBe(7); expect(v.slice(4).every(u => u.order !== null)).toBe(true);
  });
  it('auto-train keeps an even army and holds back what the next era costs', () => {
    const s = new Sim({ seed: 7, ai: [false, false], startEra: 2 }), me = s.world.players[0]; for (const [x, y] of [[16, 46], [16, 52], [8, 45]] as const) { for (const e of [...s.world.entities.values()]) if (e.kind === 'node' && e.tx >= x && e.tx < x + 3 && e.ty >= y && e.ty < y + 3) removeEntity(s.world, e); addBuilding(s.world, x === 8 ? 'house' : 'barracks', 0, x, y, true); }
    me.stock = { food: 2000, wood: 2000, gold: 2000, stone: 0 }; s.tick((['footman', 'bowman'] as const).map(unit => ({ player: 0 as const, type: 'auto' as const, unit, on: true }))); run(s, 1300);
    const n = (t: string) => [...units(s.world, 0)].filter(u => u.type === t).length; expect(n('footman') + n('bowman')).toBeGreaterThanOrEqual(6); expect(Math.abs(n('footman') - n('bowman'))).toBeLessThanOrEqual(1);
    me.stock = { food: 320, wood: 150, gold: 500, stone: 0 }; for (const b of buildings(s.world, 0)) b.queue = []; run(s, 60); expect(me.stock.food).toBe(320); expect(me.stock.wood).toBe(150);
    s.tick([{ player: 0, type: 'autoRules', villagers: 20, saving: false }]); run(s, 5); expect(me.stock.food).toBeLessThan(320);
  });
  it('soldiers fight and razing a Town Center wins', () => {
    const s = human(), tc = [...buildings(s.world, 1)][0]!; tc.hp = 60;
    const f = Array.from({ length: 6 }, (_, i) => addUnit(s.world, 'footman', 0, (tc.tx + i) * ONE, (tc.ty + 6) * ONE).id);
    s.tick([{ player: 0, type: 'attack', units: f, target: tc.id }]); run(s, 400); expect(s.world.winner).toBe(0);
  });
  it('fog starts closed over the enemy base', () => expect(human().world.players[0].vis[12 * MAP_SIZE + 50]).toBe(Vis.Hidden));
  it('the AI builds an army and attacks', () => {
    const s = new Sim({ seed: 3, ai: [false, true] }); let hit = false;
    for (let i = 0; i < 20 * 60 * 14 && !hit; i++) { s.tick(); hit = s.world.events.some(e => e.type === 'hit' && e.owner === 0); }
    expect([...buildings(s.world, 1)].some(b => b.type === 'barracks')).toBe(true); expect(hit).toBe(true);
  });
});
