import { describe, expect, it } from 'vitest';
import { BUILDINGS, COUNTERPART, FOREST, SIDE_OF, SIDES, UNITS, unitFor } from '../src/sim/data';
import { exportScenario, DEFAULT_RULES, parseScenario } from '../src/sim/scenario';
import { Sim } from '../src/sim/sim';
import { inSupply } from '../src/sim/systems/supply';
import { canTrain, unitArmor, unitDamage } from '../src/sim/upgrades';
import type { UnitType, World } from '../src/sim/types';
import { addBuilding, addNode, addUnit, buildings, inForest, removeEntity, units } from '../src/sim/world';
import { field, mid, run } from './helpers';

const grove = (w: World, x: number, y: number, n = FOREST): void => { for (let i = 0; i < n; i++) addNode(w, 'tree', x + (i % 2 ? 1 : -1), y + (i < 2 ? 1 : -1)); };

describe('sides', () => {
  it('Rome and the peoples of Italy share some soldiers and keep the rest to themselves', () => {
    const w = field(3).world, can = (p: 0 | 1): UnitType[] => BUILDINGS.barracks.trains.filter(t => canTrain(w, p, t));
    expect(can(0)).toEqual(['militia', 'slinger', 'rider', 'hastatus', 'princeps', 'triarius', 'ram']); expect(can(1)).toEqual(['militia', 'slinger', 'rider', 'hillman', 'javelineer', 'ram']);
    for (const p of [0, 1] as const) for (const t of Object.keys(SIDES[SIDE_OF[p]].army) as UnitType[]) if (!UNITS[t].battle) expect(can(p)).toContain(t);
  });
  it('orders to train the other side\u2019s soldiers are ignored, by hand and by auto-train', () => {
    for (const [p, wrong, right] of [[0, 'hillman', 'princeps'], [1, 'princeps', 'hillman']] as const) {
      const s = field(3), w = s.world, b = addBuilding(w, 'barracks', p, 30, 30, true); w.players[p].stock = { food: 5000, wood: 5000, gold: 5000, stone: 5000 }; addBuilding(w, 'house', p, 36, 36, true);
      s.tick([{ player: p, type: 'train', building: b.id, unit: wrong }, { player: p, type: 'auto', unit: wrong, on: true }]); expect(b.queue).toEqual([]); expect(w.players[p].auto.units).toEqual([]);
      s.tick([{ player: p, type: 'train', building: b.id, unit: right }]); expect(b.queue.map(q => q.type)).toEqual([right]);
    }
  });
  it('a map that gives a side the wrong soldiers loads with their counterparts', () => {
    const sc = exportScenario(new Sim({ seed: 5, ai: [false, false] }).world, DEFAULT_RULES), code = parseScenario({ ...sc, units: [['hillman', 0, 30, 30], ['princeps', 1, 33, 30], ['triarius', 0, 31, 30], ['javelineer', 1, 34, 30]] });
    const w = new Sim({ seed: 1, ai: [false, false], scenario: code as never }).world; expect([...units(w)].map(u => [u.type, u.owner])).toEqual([['princeps', 0], ['hillman', 1], ['triarius', 0], ['javelineer', 1]]);
    for (const t of Object.keys(COUNTERPART) as UnitType[]) for (const s of ['rome', 'italic'] as const) { const to = unitFor(t, s); expect(UNITS[to].side === undefined || UNITS[to].side === s).toBe(true); }
  });
  it('the side is hashed', () => { const s = field(3), h = s.hash(); s.world.players[1].side = 'rome'; expect(s.hash()).not.toBe(h); });
});

describe('forest', () => {
  it('needs three trees within two tiles, and goes when they are felled', () => {
    const w = field(3).world; grove(w, 30, 30, FOREST - 1); expect(inForest(w, 30, 30)).toBe(false); const last = addNode(w, 'tree', 32, 32); expect(inForest(w, 30, 30)).toBe(true); expect(inForest(w, 28, 28)).toBe(false);
    removeEntity(w, last); expect(inForest(w, 30, 30)).toBe(false); addNode(w, 'goldVein', 32, 32); addNode(w, 'berries', 31, 32); expect(inForest(w, 30, 30)).toBe(false);
  });
  it('makes hill fighters and javelin throwers stronger, and nobody else', () => {
    const w = field(3).world; grove(w, 30, 30); const at = (t: UnitType, x: number): number[] => { const u = addUnit(w, t, UNITS[t].side === 'rome' ? 0 : 1, mid(x), mid(30)); return [unitDamage(w, u, false), unitArmor(w, u)]; };
    for (const t of ['hillman', 'javelineer'] as const) { const [d, a] = at(t, 40), [fd, fa] = at(t, 30); expect(fd).toBe(Math.floor(d! * 1.25)); expect(fa).toBe(a! + UNITS[t].forest!.armor); }
    for (const t of ['militia', 'slinger', 'rider', 'hastatus', 'princeps', 'triarius'] as const) expect(at(t, 30)).toEqual(at(t, 40));
  });
  it('feeds hill fighters, but not Romans', () => {
    const s = field(3), w = s.world; grove(w, 32, 32); const hill = addUnit(w, 'hillman', 1, mid(32), mid(32)), rome = addUnit(w, 'princeps', 0, mid(32), mid(32)); expect([inSupply(w, hill), inSupply(w, rome)]).toEqual([true, false]);
    removeEntity(w, rome); const food = w.players[1].stock.food; run(s, 700); expect(w.players[1].stock.food).toBe(food); expect([...buildings(w, 1)].length).toBe(1);
  });
});
