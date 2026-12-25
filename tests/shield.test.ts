import { describe, expect, it } from 'vitest';
import { think } from '../src/sim/ai';
import { SHIELD_WALL, UNITS } from '../src/sim/data';
import { HEADINGS, headingOf } from '../src/sim/math';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { missileDamage, unitReload, unitSpeed } from '../src/sim/upgrades';
import type { Unit } from '../src/sim/types';
import { addBuilding, addUnit } from '../src/sim/world';
import { field, mid, run } from './helpers';

/** A man at (30, 30) facing east, with his shield up or down, and what one slinger does to him from (x, y) in 10 seconds. */
function hurt(shield: boolean, x: number, y: number): number {
  const s = field(3), w = s.world, u = addUnit(w, 'princeps', 0, mid(30), mid(30)), foe = addUnit(w, 'slinger', 1, mid(x), mid(y)), pin = (v: Unit, h: number): void => { v.order = null; v.state = 'idle'; v.think = 9; v.heading = h; };
  s.tick([{ player: 0, type: 'stance', units: [u.id], shield }, { player: 1, type: 'attack', units: [foe.id], target: u.id }]); let hits = 0; const hp = u.hp;
  for (let i = 0; i < 200; i++) { pin(u, 0); s.tick(); hits += w.events.filter(e => e.type === 'hit').length; } expect(hits).toBeGreaterThan(3); return (hp - u.hp) / hits;
}

describe('shield wall', () => {
  it('stops most missile damage from the front and suffers more from behind', () => {
    const open = hurt(false, 34, 30), front = hurt(true, 34, 30), slant = hurt(true, 33, 32), behind = hurt(true, 26, 30);
    expect(open).toBe(hurt(false, 26, 30)); expect(front).toBeLessThan(open / 2); expect(slant).toBe(front); expect(behind).toBeGreaterThan(open * 1.3);
  });
  it('the side a missile comes from is judged by where it was thrown', () => {
    const w = field(3).world, u = addUnit(w, 'hastatus', 0, mid(30), mid(30)); u.shield = true;
    HEADINGS.forEach(([hx, hy], h) => { u.heading = h; expect([1, -1].map(k => missileDamage(w, u, 100, u.x + hx * k * 2000, u.y + hy * k * 2000))).toEqual([SHIELD_WALL.front, SHIELD_WALL.behind]); expect(missileDamage(w, u, 100, u.x - hy * 2000, u.y + hx * 2000)).toBe(100); });
    u.shield = false; expect(missileDamage(w, u, 100, 0, 0)).toBe(100); expect(missileDamage(w, addBuilding(w, 'house', 0, 40, 40, true), 100, 0, 0)).toBe(100);
  });
  it('halves speed and slows blows', () => {
    const s = field(3), w = s.world, u = addUnit(w, 'triarius', 0, mid(20), mid(30)), before = [unitSpeed(w, u), unitReload(w, u)]; s.tick([{ player: 0, type: 'stance', units: [u.id], shield: true }]);
    expect([unitSpeed(w, u), unitReload(w, u)]).toEqual([before[0]! / 2, before[1]! * 1.5]); s.tick([{ player: 0, type: 'move', units: [u.id], x: 40, y: 30, aggressive: false }]); const x = u.x; run(s, 40); expect(u.x - x).toBeLessThanOrEqual((UNITS.triarius.speed / 2) * 40); expect(u.shield).toBe(true);
  });
  it('only heavy infantry can form it, and only on their own side\u2019s order', () => {
    const s = field(3), w = s.world, mine = (['hastatus', 'princeps', 'triarius', 'militia', 'rider', 'villager', 'ram', 'slinger'] as const).map((t, i) => addUnit(w, t, 0, mid(30 + i), mid(30))), foe = addUnit(w, 'princeps', 1, mid(50), mid(50));
    s.tick([{ player: 0, type: 'stance', units: [...mine.map(u => u.id), foe.id], shield: true }]); expect(mine.map(u => u.shield)).toEqual([true, true, true, false, false, false, false, false]); expect(foe.shield).toBe(false);
  });
  it('faces the way it marches', () => {
    const s = field(3), w = s.world, u = addUnit(w, 'princeps', 0, mid(30), mid(30)); for (const [x, y, h] of [[36, 30, 0], [36, 36, 2], [30, 30, 5]] as const) { s.tick([{ player: 0, type: 'move', units: [u.id], x, y, aggressive: false }]); run(s, 30); expect(u.heading).toBe(h); run(s, 170); }
    expect([headingOf(10, 3), headingOf(10, 5), headingOf(-1, -9), headingOf(-7, 7)]).toEqual([0, 1, 6, 3]);
  });
  it('is hashed and saved, with the origin of missiles in flight', () => {
    const s = field(3), w = s.world, u = addUnit(w, 'princeps', 0, mid(30), mid(30)), seen = new Set([s.hash()]); u.shield = true; seen.add(s.hash()); u.heading = 2; seen.add(s.hash());
    w.projectiles.push({ x: 5, y: 5, tx: u.x, ty: u.y, target: u.id, source: 0, damage: 9, look: 'stone', age: 0, life: 9 }); seen.add(s.hash()); w.projectiles[0]!.x = 9; seen.add(s.hash()); w.projectiles[0]!.y = 9; seen.add(s.hash()); expect(seen.size).toBe(6);
    const back = readSnapshot(JSON.parse(JSON.stringify(takeSnapshot(w, s.config, []))))!, twin = new Sim(back.config, back); run(s, 60); run(twin, 60); expect(twin.hash()).toBe(s.hash()); expect(u.shield).toBe(true);
  });
  it('the computer raises shields under missiles and lowers them for a melee', () => {
    const s = new Sim({ seed: 7, ai: [true, false], startEra: 3 }), w = s.world, u = addUnit(w, 'princeps', 0, mid(30), mid(40)), orders = (): boolean[] => think(w, 0).flatMap(c => (c.type === 'stance' ? [c.shield] : []));
    expect(orders()).toEqual([]); addUnit(w, 'slinger', 1, mid(35), mid(40)); expect(orders()).toEqual([true]); u.shield = true; expect(orders()).toEqual([]); addUnit(w, 'militia', 1, mid(31), mid(40)); expect(orders()).toEqual([false]);
  });
});
