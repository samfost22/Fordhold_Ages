import { describe, expect, it } from 'vitest';
import { UNITS } from '../src/sim/data';
import type { Command } from '../src/sim/commands';
import { AI_LEVELS, TECHS } from '../src/sim/data';
import { findPath } from '../src/sim/pathfind';
import { hashWorld } from '../src/sim/math';
import { Sim } from '../src/sim/sim';
import { damage } from '../src/sim/systems/combat';
import { techsAt } from '../src/sim/upgrades';
import { TOWN_SIZE, ONE, Vis } from '../src/sim/types';
import { addBuilding, addUnit, buildings, canPlace, isBlocked, nodes, pathGrid, removeEntity, units } from '../src/sim/world';
import { field, run, townCenter } from './helpers';

const w = (s: Sim, id: number): boolean => s.world.entities.has(id);
const human = (seed = 7): Sim => new Sim({ seed, ai: [false, false] });

describe('rules', () => {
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
    const f = [...buildings(s.world, 0)].find(b => b.type === 'farm')!; expect(f.complete).toBe(true); expect(s.world.occupancy[f.ty * TOWN_SIZE + f.tx]).toBe(0);
    s.tick([{ player: 0, type: 'gather', units: v, target: f.id }]);
    const on = () => [...units(s.world, 0)].filter(u => (u.order?.kind === 'gather' && u.order.target === f.id) || (u.order?.kind === 'return' && u.order.resume === f.id)).length;
    expect(on()).toBe(2);
    for (const u of units(s.world, 0)) if (u.order?.kind === 'gather' && u.order.target !== f.id) u.order = null;
    const food = s.world.players[0].stock.food; run(s, 4000); expect(on()).toBe(2); expect(s.world.players[0].stock.food).toBeGreaterThan(food + 200); expect(w(s, f.id)).toBe(true);
  });
  it('town levels unlock towers, research and stone walls', () => {
    const s = new Sim({ seed: 7, ai: [false, false], startEra: 1 }), me = s.world.players[0], tc = [...buildings(s.world, 0)][0]!, v = [...units(s.world, 0)].map(u => u.id); me.stock = { food: 2000, wood: 2000, gold: 2000, stone: 2000 };
    let at: [number, number] | null = null; for (let y = 44; y < 58 && !at; y++) for (let x = 6; x < 22 && !at; x++) if (canPlace(s.world, 'tower', x, y, 0, 1)) at = [x, y];
    const tower: Command = { player: 0, type: 'build', units: v, building: 'tower', tx: at![0], ty: at![1] };
    s.tick([tower]); expect(s.world.events).toContainEqual({ type: 'rejected', owner: 0, reason: 'Needs the Kingdom era' });
    s.tick([{ player: 0, type: 'research', building: tc.id, tech: 'era2' }]); run(s, TECHS.era2.ticks + 20); expect(me.level).toBe(2); expect(tc.hp).toBe(1550);
    s.tick([tower]); run(s, 600); expect([...buildings(s.world, 0)].some(b => b.type === 'tower' && b.complete)).toBe(true);
    s.tick([{ player: 0, type: 'wall', units: v, tiles: [[at![0], at![1] + 3]] }]); const wall = [...buildings(s.world, 0)].find(b => b.type === 'wall')!; run(s, 200); expect(wall.hp).toBe(180);
    s.tick([{ player: 0, type: 'research', building: tc.id, tech: 'stoneWalls' }]); run(s, 620); expect(wall.hp).toBe(540);
  });
  it('a gate lets its owner through and stops the enemy, who breaks the wall instead', () => {
    const s = human(), W = s.world, cx = 32, cy = 44; for (const e of [...W.entities.values()]) if (e.kind === 'node' && Math.abs(e.tx - cx) < 9 && Math.abs(e.ty - cy) < 9) removeEntity(W, e);
    W.terrain.fill(0); // closed ring with one gate
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) if (Math.max(Math.abs(i), Math.abs(j)) === 3) addBuilding(W, i === 3 && j === 0 ? 'gate' : 'wall', 0, cx + i, cy + j, true);
    const goal = { x: cx, y: cy, size: 0 }, start = cy * TOWN_SIZE + cx + 7;
    expect(findPath(pathGrid(W, 0), start, goal).reached).toBe(true); expect(findPath(pathGrid(W, 1), start, goal).reached).toBe(false);
    const inside = addUnit(W, 'villager', 0, cx * ONE + 512, cy * ONE + 512), foe = addUnit(W, 'militia', 1, (cx + 7) * ONE, cy * ONE + 512);
    s.tick([{ player: 1, type: 'attack', units: [foe.id], target: inside.id }]); run(s, 1800);
    expect(W.entities.has(inside.id)).toBe(false);
  });
  it('a wall up to the last buildable tile leaves no way round, because nobody walks on the edge', () => {
    const s = field(), W = s.world, top = addUnit(W, 'militia', 0, 32 * ONE + 512, 8 * ONE + 512), go = (): boolean => findPath(pathGrid(W, 0), 8 * TOWN_SIZE + 32, { x: 32, y: 50, size: 0 }).reached;
    for (let i = 0; i < TOWN_SIZE; i++) for (const t of [i, i * TOWN_SIZE, (TOWN_SIZE - 1) * TOWN_SIZE + i, i * TOWN_SIZE + TOWN_SIZE - 1]) expect(isBlocked(W, t)).toBe(true);
    for (let x = 1; x < TOWN_SIZE - 1; x++) { expect(go()).toBe(true); expect(canPlace(W, 'wall', x, 30, 0)).toBe(true); addBuilding(W, 'wall', 1, x, 30, true); }
    expect(go()).toBe(false); s.tick([{ player: 0, type: 'move', units: [top.id], x: 0, y: 63, aggressive: false }]); run(s, 1500); expect(top.y).toBeLessThan(30 * ONE); expect(top.x).toBeGreaterThanOrEqual(ONE);
  });
  it('nobody is pushed onto the edge or sent there', () => {
    const s = field(), W = s.world, us = Array.from({ length: 24 }, (_, i) => addUnit(W, 'militia', 0, 3 * ONE + i * 20, 30 * ONE));
    s.tick([{ player: 0, type: 'move', units: us.map(u => u.id), x: 0, y: 30, aggressive: false }]); run(s, 400); for (const u of us) { expect(u.x).toBeGreaterThanOrEqual(ONE); expect(u.x).toBeLessThan(6 * ONE); }
  });
  it('nobody is hurt during prep time, and it can end early', () => {
    const s = new Sim({ seed: 7, ai: [false, true], prepSeconds: 60 }), tc = [...buildings(s.world, 1)][0]!, f = addUnit(s.world, 'militia', 0, (tc.tx + 1) * ONE, (tc.ty + 5) * ONE);
    s.tick([{ player: 0, type: 'attack', units: [f.id], target: tc.id }]); expect(s.world.events).toContainEqual({ type: 'rejected', owner: 0, reason: 'No fighting during prep time' });
    run(s, 400); expect(tc.hp).toBe(1200); expect(f.hp).toBe(UNITS.militia.hp);
    s.tick([{ player: 0, type: 'endTruce' }]); s.tick([{ player: 0, type: 'attack', units: [f.id], target: tc.id }]); run(s, 200); expect(tc.hp < 1200 || f.hp < UNITS.militia.hp).toBe(true);
  });
  it('skipping prep does not bring the first raid forward', () => {
    const s = new Sim({ seed: 3, ai: [false, true], prepSeconds: 600 }); s.tick([{ player: 0, type: 'endTruce' }]); expect(s.world.players[1].ai!.nextWave).toBe(AI_LEVELS[1].firstWave);
  });
  it('a match cannot pass its last era', () => {
    const s = new Sim({ seed: 7, ai: [false, false], startEra: 2, maxEra: 2 }); expect(techsAt(s.world, 0, 'townCenter')).not.toContain('era3');
    expect(techsAt(new Sim({ seed: 7, ai: [false, false], startEra: 3 }).world, 0, 'townCenter')).toEqual(['stoneWalls', 'aqueduct', 'pavedRoads']);
  });
  it('auto-train fills every building, stops at the villager goal and gives new hands work', () => {
    const s = human(); s.world.players[0].stock.food = 2000; s.tick([{ player: 0, type: 'auto', unit: 'villager', on: true }, { player: 0, type: 'autoRules', villagers: 7, saving: true }]); run(s, 1500);
    const v = [...units(s.world, 0)]; expect(v.length).toBe(7); expect(v.slice(4).every(u => u.order !== null)).toBe(true);
  });
  it('auto-train keeps an even army and holds back what the next era costs', () => {
    const s = new Sim({ seed: 7, ai: [false, false], startEra: 2 }), me = s.world.players[0]; me.auto.saving = true; for (const [x, y] of [[16, 46], [16, 52], [8, 45]] as const) { for (const e of [...s.world.entities.values()]) if (e.kind === 'node' && e.tx >= x && e.tx < x + 3 && e.ty >= y && e.ty < y + 3) removeEntity(s.world, e); addBuilding(s.world, x === 8 ? 'house' : 'barracks', 0, x, y, true); }
    me.stock = { food: 2000, wood: 2000, gold: 2000, stone: 0 }; s.tick((['militia', 'slinger'] as const).map(unit => ({ player: 0 as const, type: 'auto' as const, unit, on: true }))); run(s, 1300);
    const n = (t: string) => [...units(s.world, 0)].filter(u => u.type === t).length; expect(n('militia') + n('slinger')).toBeGreaterThanOrEqual(6); expect(Math.abs(n('militia') - n('slinger'))).toBeLessThanOrEqual(1);
    me.stock = { food: 420, wood: 150, gold: 170, stone: 0 }; for (const b of buildings(s.world, 0)) b.queue = []; run(s, 60); expect(me.stock.food).toBe(420); expect(me.stock.wood).toBe(150);
    s.tick([{ player: 0, type: 'autoRules', villagers: 20, saving: false }]); run(s, 5); expect(me.stock.food).toBeLessThan(420);
  });
  it('soldiers fight and razing a Town Center wins', () => {
    const s = human(), tc = [...buildings(s.world, 1)][0]!; tc.hp = 60;
    const f = Array.from({ length: 6 }, (_, i) => addUnit(s.world, 'militia', 0, (tc.tx + i) * ONE, (tc.ty + 6) * ONE).id);
    s.tick([{ player: 0, type: 'attack', units: f, target: tc.id }]); run(s, 400); expect(s.world.winner).toBe(0);
  });
  it('fog starts closed over the enemy base', () => expect(human().world.players[0].vis[12 * TOWN_SIZE + 50]).toBe(Vis.Hidden));
  it('a side that lost everyone and cannot train anyone is defeated', () => {
    const lone = (food: number): Sim => { const s = field(), w = s.world; w.players[0].stock = { food, wood: 500, gold: 0, stone: 0 }; damage(w, addUnit(w, 'villager', 0, 30 * ONE, 30 * ONE), 999, 0); return s; }, cost = UNITS.villager.cost.food!;
    const poor = lone(cost - 1); run(poor, 25); expect(poor.world.winner).toBe(1);
    const saved = lone(cost); run(saved, 200); expect(saved.world.winner).toBeNull();
    const alive = lone(0); addUnit(alive.world, 'militia', 0, 32 * ONE, 32 * ONE); run(alive, 200); expect(alive.world.winner).toBeNull();
    const training = lone(cost); training.tick([{ player: 0, type: 'train', building: townCenter(training.world, 0).id, unit: 'villager' }]); expect(training.world.players[0].stock.food).toBe(0); run(training, 100); expect(training.world.winner).toBeNull();
  });
  it('an empty town that never lost anybody still has to be razed', () => { const s = field(); s.world.players[1].stock = { food: 0, wood: 0, gold: 0, stone: 0 }; run(s, 200); expect(s.world.winner).toBeNull(); });
  it('losses are part of the hash, because they decide who is defeated', () => { const w = field().world, before = hashWorld(w); w.players[0].stats.lost++; expect(hashWorld(w)).not.toBe(before); });
});
