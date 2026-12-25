import { describe, expect, it } from 'vitest';
import { think } from '../src/sim/ai';
import { MEAL_TICKS, SUPPLY } from '../src/sim/data';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { inSupply, updateSupply } from '../src/sim/systems/supply';
import { unitDamage, unitSpeed } from '../src/sim/upgrades';
import { MAP_SIZE as N, type World } from '../src/sim/types';
import { addBuilding, addUnit, lineTiles } from '../src/sim/world';
import { field, mid, run, townCenter } from './helpers';

const pave = (w: World, x0: number, y0: number, x1: number, y1: number): void => { for (const [x, y] of lineTiles(x0, y0, x1, y1)) w.roads[y * N + x] = 1; };
const fedAt = (w: World, x: number, y: number, p: 0 | 1 = 0): boolean => { updateSupply(w); return w.players[p].supply[y * N + x] === 1; };

describe('supply', () => {
  it('soldiers near home cost nothing, those beyond eat from the stores, villagers never do', () => {
    const s = field(), w = s.world; addUnit(w, 'militia', 0, mid(20), mid(52)); addUnit(w, 'villager', 0, mid(35), mid(35)); run(s, MEAL_TICKS * 4); expect(w.players[0].stock.food).toBe(1000);
    addUnit(w, 'militia', 0, mid(35), mid(38)); addUnit(w, 'slinger', 0, mid(36), mid(38)); run(s, MEAL_TICKS * 4); expect(w.players[0].stock.food).toBe(1000 - 8);
  });
  it('reaches as far as promised from a finished Forum, Granary or Castra', () => {
    const w = field().world, tc = townCenter(w, 0), y = tc.ty + 1, edge = tc.tx + tc.size - 1 + SUPPLY.depot; expect([fedAt(w, edge, y), fedAt(w, edge + 1, y), fedAt(w, edge, y, 1)]).toEqual([true, false, false]);
    for (const [i, t] of (['mill', 'barracks', 'house'] as const).entries()) { const b = addBuilding(w, t, 0, 40, 30 + i * 0, false); expect(fedAt(w, 45, 30)).toBe(false); b.complete = true; expect(fedAt(w, 45, 30)).toBe(t !== 'house'); w.entities.delete(b.id); }
  });
  it('without food they weaken but never die, and recover as soon as food or home is in reach', () => {
    const s = field(), w = s.world, u = addUnit(w, 'militia', 0, mid(38), mid(35)), hp = u.hp, full = [unitDamage(w, u, false), unitSpeed(w, u)]; w.players[0].stock.food = 0;
    run(s, MEAL_TICKS + 20); expect(u.hungry).toBe(true); expect([unitDamage(w, u, false), unitSpeed(w, u)]).toEqual(full.map(n => Math.floor(n * 0.8))); run(s, MEAL_TICKS * 20); expect(u.hp).toBe(hp);
    w.players[0].stock.food = 5; run(s, 20); expect(u.hungry).toBe(false); expect(w.players[0].stock.food).toBe(4);
    w.players[0].stock.food = 0; run(s, MEAL_TICKS + 20); expect(u.hungry).toBe(true); u.x = mid(20); u.y = mid(52); run(s, 21); expect(u.hungry).toBe(false);
  });
  it('a road from home carries supply, a loose piece of road does not', () => {
    const w = field().world; pave(w, 34, 40, 45, 40); expect(fedAt(w, 45, 40)).toBe(false); pave(w, 20, 48, 34, 40);
    expect([fedAt(w, 45, 40), fedAt(w, 45, 40 + SUPPLY.road), fedAt(w, 45, 41 + SUPPLY.road), fedAt(w, 45, 40, 1)]).toEqual([true, true, false, false]);
  });
  it('either side can use a road, and a wall across it cuts the other side off', () => {
    const w = field().world, foe = townCenter(w, 1); pave(w, 16, 47, foe.tx, foe.ty + 6); expect([fedAt(w, 32, 32), fedAt(w, 32, 32, 1)]).toEqual([true, true]);
    for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) if (w.roads[(36 + i) * N + 22 + i + j]) addBuilding(w, 'wall', 1, 22 + i + j, 36 + i, true); // across the line
    const cut = [...w.roads.keys()].filter(t => w.roads[t] && t % N < 32); addBuilding(w, 'gate', 1, cut[8]! % N, Math.floor(cut[8]! / N), true); expect(fedAt(w, 36, 28)).toBe(false); expect(fedAt(w, 36, 28, 1)).toBe(true);
  });
  it('is hashed and saved', () => {
    const s = field(), w = s.world, u = addUnit(w, 'militia', 0, mid(38), mid(35)), h = s.hash(); u.hungry = true; const hungry = s.hash(); expect(hungry).not.toBe(h); w.players[1].supply[5] = 1; expect(s.hash()).not.toBe(hungry);
    const back = readSnapshot(JSON.parse(JSON.stringify(takeSnapshot(w, s.config, []))))!, twin = new Sim(back.config, back); w.players[0].stock.food = twin.world.players[0].stock.food = 3; run(s, 1500); run(twin, 1500); expect(twin.hash()).toBe(s.hash()); expect(inSupply(w, u)).toBe(false);
  });
});
describe('the computer and supply', () => {
  const ready = (food: number): { s: Sim; raids: () => boolean } => {
    const s = new Sim({ seed: 7, ai: [false, true] }), w = s.world, tc = townCenter(w, 1), ai = w.players[1].ai!; for (let i = 0; i < 20; i++) addUnit(w, 'militia', 1, mid(tc.tx - 3), mid(tc.ty + 6)); w.players[1].stock.food = food; ai.nextWave = 0;
    return { s, raids: () => think(w, 1).some(c => c.type === 'move' && c.units.length === 20) };
  };
  it('waits for food before a raid, but not forever', () => { expect(ready(400).raids()).toBe(true); const { s, raids } = ready(10); expect(raids()).toBe(false); s.world.tick = 61 * 20; expect(raids()).toBe(true); });
  it('as Rome, lays a road toward the enemy that keeps its soldiers fed further out', () => {
    const s = new Sim({ seed: 3, ai: [true, true], startEra: 2 }), w = s.world; let laid = false; for (let i = 0; i < 20 * 60 * 9 && !laid; i++) { s.tick(); laid = w.roads.filter(r => r === 1).length > 12; }
    expect(laid).toBe(true); updateSupply(w); const land = (): number => w.players[0].supply.reduce((a, b) => a + b, 0), wide = land(); expect(w.roads.includes(2)).toBe(false); w.roads.fill(0); updateSupply(w); expect(wide).toBeGreaterThan(land());
  }, 60000);
});
