import { describe, expect, it } from 'vitest';
import { think } from '../src/sim/ai';
import { Sim } from '../src/sim/sim';
import { nearestNode } from '../src/sim/systems/gathering';
import { ONE, type Unit, type World } from '../src/sim/types';
import { addBuilding, addNode, addUnit, buildings, inForest, removeEntity, tileOf, units } from '../src/sim/world';
import { mid } from './helpers';

describe('computer opponent', { timeout: 60000 }, () => {
  it('a long truce holds the first raid back', () => {
    const s = new Sim({ seed: 3, ai: [false, true], prepSeconds: 600 }); let first = 0;
    for (let i = 0; i < 20 * 60 * 14 && !first; i++) { s.tick(); if (s.world.events.some(e => e.type === 'hit')) first = i; }
    expect(first).toBeGreaterThan(600 * 20);
  });
  it('the AI builds an army and attacks', () => {
    const s = new Sim({ seed: 3, ai: [false, true] }); let hit = false;
    for (let i = 0; i < 20 * 60 * 14 && !hit; i++) { s.tick(); hit = s.world.events.some(e => e.type === 'hit' && e.owner === 0); }
    expect([...buildings(s.world, 1)].some(b => b.type === 'barracks')).toBe(true); expect(hit).toBe(true);
  });
  const armed = (seed: number, me: 0 | 1): { s: Sim; w: World } => {
    const s = new Sim({ seed, ai: [me === 0, me === 1] }), w = s.world, tc = [...buildings(w, me)][0]!; w.truceUntil = 0; w.players[me].stock.food = 1000; w.players[me].ai!.nextWave = 0;
    for (let i = 0; i < 20; i++) addUnit(w, 'militia', me, (tc.tx + (me ? -3 : 6)) * ONE, (tc.ty + (me ? 6 : -3)) * ONE); return { s, w };
  };
  it('raids go for something that can be broken, not for an unfinished road', () => {
    const { w } = armed(7, 0), foe = [...buildings(w, 1)][0]!; addBuilding(w, 'road', 1, 34, 28, false);
    expect(think(w, 0)).toContainEqual(expect.objectContaining({ type: 'move', x: foe.tx, y: foe.ty, aggressive: true }));
  });
  it('the peoples of Italy gather in a wood on their side, then strike together', () => {
    const { s, w } = armed(7, 1), foe = [...buildings(w, 0)][0]!, near = (u: Unit): boolean => (tileOf(u.x) - 26) ** 2 + (tileOf(u.y) - 38) ** 2 < 64; w.terrain.fill(0); for (const e of [...w.entities.values()]) if (e.kind === 'node') removeEntity(w, e);
    for (const [x, y] of [[25, 37], [27, 37], [25, 39], [27, 39]] as const) addNode(w, 'tree', x, y);
    s.tick(); while (!w.players[1].ai!.staging && w.tick < 40) s.tick(); const at = w.players[1].ai!.staging!; expect(inForest(w, at.x, at.y)).toBe(true); while (w.players[1].ai!.staging) s.tick();
    const raid = [...units(w, 1)].filter(u => u.type === 'militia'); expect(raid.filter(near).length).toBeGreaterThanOrEqual(16); s.tick(); expect(raid.filter(u => u.order?.kind === 'move' && Math.abs(u.order.x - foe.tx) < 6).length).toBeGreaterThanOrEqual(16);
  });
  it('a raid breaks an undefended town on any map', () => {
    for (const seed of [2, 7, 21]) { const { s, w } = armed(seed, 1); for (const u of [...units(w, 0)]) removeEntity(w, u); while (w.winner === null && w.tick < 20 * 60 * 6) s.tick(); expect(w.winner, `seed ${seed}`).toBe(1); }
  }, 60000);
  it('the peoples of Italy fall back to the trees when outnumbered in the open', () => {
    const s = new Sim({ seed: 7, ai: [false, true] }), w = s.world; w.truceUntil = 0; for (const e of [...w.entities.values()]) if (e.kind === 'node' && Math.abs(e.tx - 24) < 12 && Math.abs(e.ty - 40) < 12) removeEntity(w, e);
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) addNode(w, 'tree', 29 + dx, 36 + dy);
    const few = [0, 1].map(i => addUnit(w, 'hillman', 1, mid(24 + i), mid(40))), foes = [0, 1, 2, 3, 4].map(i => addUnit(w, 'militia', 0, mid(20), mid(38 + i))); few.forEach(u => (u.order = { kind: 'attack', target: foes[0]!.id, resume: null }));
    const back = think(w, 1).find(c => c.type === 'move' && !c.aggressive)!; expect(back).toMatchObject({ units: few.map(u => u.id) }); expect(back.type === 'move' && inForest(w, back.x, back.y)).toBe(true);
    for (let i = 0; i < 6; i++) addUnit(w, 'hillman', 1, mid(24), mid(41)); expect(think(w, 1).some(c => c.type === 'move' && !c.aggressive)).toBe(false);
  });
  it('never tears up a finished road to build something else', () => {
    const s = new Sim({ seed: 11, ai: [true, true], startEra: 2 }), w = s.world, laid = new Set<number>(); let roads = 0;
    for (let i = 0; i < 14000 && w.winner === null; i++) { s.tick(); if (i % 20) continue; for (const t of laid) expect(w.roads[t]).not.toBe(0); w.roads.forEach((r, t) => { if (r) laid.add(t); }); roads = laid.size; }
    expect(roads).toBeGreaterThan(15);
  });
  it('a town down to its last villager gathers food until it can train again', () => {
    const s = new Sim({ seed: 11, ai: [false, true], startEra: 2 }), w = s.world, v = [...units(w, 1)]; for (const u of v.slice(1)) removeEntity(w, u);
    w.players[1].stock = { food: 28, wood: 900, gold: 30, stone: 81 }; const tree = nearestNode(w, v[0]!, 'wood', 60)!; v[0]!.order = { kind: 'gather', target: tree.id, resource: 'wood' };
    for (let i = 0; i < 4000; i++) s.tick(); expect([...units(w, 1)].length).toBeGreaterThan(3);
  });
  it('the last soldiers of a town without villagers attack, however few they are', () => {
    for (const p of [0, 1] as const) {
      const s = new Sim({ seed: 11, ai: [p === 0, p === 1], startEra: 3 }), w = s.world, foe = [...buildings(w, p === 0 ? 1 : 0)][0]!, home = [...buildings(w, p)][0]!; for (const u of [...units(w)]) removeEntity(w, u);
      for (let i = 0; i < 2; i++) addUnit(w, 'ram', p, mid(home.tx + i), mid(home.ty + 5)); addUnit(w, 'villager', p === 0 ? 1 : 0, mid(foe.tx), mid(foe.ty + 5));
      const goes = expect.objectContaining({ type: 'move', x: foe.tx, y: foe.ty, aggressive: true });
      w.players[p].stock = { food: 60, wood: 0, gold: 0, stone: 0 }; expect(think(w, p)).not.toContainEqual(goes); // Enough for a villager, so not lost yet.
      w.players[p].stock.food = 9; expect(think(w, p)).toContainEqual(goes);
    }
  });
});
