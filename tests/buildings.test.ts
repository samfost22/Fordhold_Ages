import { describe, expect, it } from 'vitest';
import { BUILDINGS, HEALING, TOWNSPEOPLE, UNITS } from '../src/sim/data';
import { hashWorld } from '../src/sim/math';
import { Flows, reports } from '../src/client/realm';
import { census } from '../src/sim/towns';
import { exportScenario, parseScenario } from '../src/sim/scenario';
import { Sim } from '../src/sim/sim';
import { acquire } from '../src/sim/systems/combat';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { buildTicks, knows, maxHp, maxUnitHp, trainsAt } from '../src/sim/upgrades';
import { ONE, type Building, type BuildingType, type Order, type Unit, type UnitType, type World } from '../src/sim/types';
import { addBuilding, addUnit, buildings, canPlace, fights, removeEntity, tileOf, units } from '../src/sim/world';
import { europe, field, forum, goods, mid, run, second, store } from './helpers';

/** Any free place for a building near the Forum of a side. */
function put(w: World, type: BuildingType, p = 0, near: Building = forum(w, p), done = true): Building {
  for (let r = 5; r < 30; r++) for (let y = near.ty - r; y <= near.ty + r; y++) for (let x = near.tx - r; x <= near.tx + r; x++) if (Math.max(Math.abs(x - near.tx), Math.abs(y - near.ty)) === r && canPlace(w, type, x, y, p, 1)) return addBuilding(w, type, p, x, y, done);
  throw new Error('no room');
}
const kinds = (w: World, p: number, t: UnitType): Unit[] => [...units(w, p)].filter(u => u.type === t);
const at = (w: World, type: UnitType, x: number, y: number, p = 0): Unit => addUnit(w, type, p, mid(x), mid(y));
/** Open ground far from any town. */
function meadow(w: World, p = 0): [number, number] {
  const f = forum(w, p); for (let r = 16; r < 120; r++) for (let y = f.ty - r; y <= f.ty + r; y++) for (let x = f.tx - r; x <= f.tx + r; x += Math.abs(y - f.ty) === r ? 1 : 2 * r) { let ok = x > 20 && y > 20 && x < w.size - 20 && y < w.size - 20 && [...buildings(w)].every(b => Math.max(Math.abs(b.tx - x), Math.abs(b.ty - y)) > 22 || b.owner === p && Math.max(Math.abs(b.tx - x), Math.abs(b.ty - y)) > 14); for (let j = -8; ok && j <= 8; j++) for (let i = -14; ok && i <= 14; i++) ok = w.terrain[(y + j) * w.size + x + i] === 0 ; if (ok) { for (const e of [...w.entities.values()]) if (e.kind === 'node' && Math.abs(e.tx - x) < 16 && Math.abs(e.ty - y) < 10) removeEntity(w, e); return [x, y]; } } throw new Error('no meadow');
}

describe('who trains whom', () => {
  it('changes nothing outside the living Europe', () => {
    const w = field(3).world; expect(trainsAt(w, 'barracks')).toEqual(BUILDINGS.barracks.trains); expect(trainsAt(w, 'barracks')).toEqual(expect.arrayContaining(['rider', 'ram']));
    for (const t of ['stable', 'workshop', 'temple'] as const) expect(canPlace(w, t, 30, 30, 0)).toBe(false); expect(knows(w, 0, 'healer')).toBe(false); expect(TOWNSPEOPLE).not.toContain('healer');
  });
  it('gives everyone exactly one place in the living Europe', () => {
    const w = europe().world, all = (['barracks', 'stable', 'workshop', 'temple'] as const).flatMap(b => trainsAt(w, b)); expect(new Set(all).size).toBe(all.length); expect(new Set(all)).toEqual(new Set([...BUILDINGS.barracks.trains, 'healer']));
    for (const t of trainsAt(w, 'barracks')) expect(['rider', 'chariot', 'numidian', 'elephant', 'ram', 'healer']).not.toContain(t);
  });
  it('lets every people ride, build rams and heal', () => { const w = europe().world; for (let p = 0; p < 12; p++) for (const b of ['stable', 'workshop', 'temple'] as const) expect(trainsAt(w, b).some(t => knows(w, p, t)), `${b} of ${w.players[p]!.side}`).toBe(true); });
  it('refuses riders at a Castra and trains them at a Stable', () => {
    const s = europe(), w = s.world; w.players[0]!.level = 3; store(forum(w, 0)).food = store(forum(w, 0)).gold = store(forum(w, 0)).wood = 5000; put(w, 'house'); const castra = put(w, 'barracks'), stable = put(w, 'stable'), shop = put(w, 'workshop'), temple = put(w, 'temple');
    s.tick([{ player: 0, type: 'train', building: castra.id, unit: 'rider' }, { player: 0, type: 'train', building: castra.id, unit: 'ram' }, { player: 0, type: 'train', building: castra.id, unit: 'healer' }]); expect(castra.queue).toHaveLength(0);
    s.tick([{ player: 0, type: 'train', building: stable.id, unit: 'rider' }, { player: 0, type: 'train', building: shop.id, unit: 'ram' }, { player: 0, type: 'train', building: temple.id, unit: 'healer' }]); expect([stable, shop, temple].map(b => b.queue.length)).toEqual([1, 1, 1]);
    run(s, 900); for (const t of ['rider', 'ram', 'healer'] as const) expect(kinds(w, 0, t), t).toHaveLength(1);
  });
  it('keeps the new buildings out of scenarios', () => {
    const sc = exportScenario(field().world, { name: 'x', difficulty: 1, prepSeconds: 0, era: 3, maxEra: 3, stock: goods(1) }) as unknown as { buildings: unknown[]; units: unknown[] }; sc.buildings.push(['stable', 0, 30, 30], ['workshop', 0, 30, 34], ['temple', 0, 30, 38], ['house', 0, 34, 30]); sc.units.push(['healer', 0, 31, 44], ['militia', 0, 32, 44]);
    const back = parseScenario(JSON.parse(JSON.stringify(sc)))!; for (const b of back.buildings) expect(BUILDINGS[b[0] as BuildingType].europe).toBeUndefined(); expect(back.buildings.map(b => b[0])).toContain('house'); expect(back.units.map(u => u[0])).toEqual(['militia']);
  });
  it('trains by itself in all of them, but no more healers than the army needs', () => {
    const s = europe(), w = s.world, f = forum(w, 0); w.players[0]!.level = 3; Object.assign(store(f), { food: 9000, wood: 9000, gold: 9000, stone: 9000 }); for (let i = 0; i < 3; i++) put(w, 'house'); put(w, 'stable'); put(w, 'temple'); const [x, y] = meadow(w); for (let i = 0; i < 2 * HEALING.per; i++) at(w, 'militia', x + (i % 6), y + Math.floor(i / 6));
    s.tick([{ player: 0, type: 'auto', unit: 'healer', on: true }]); run(s, 1600); expect(kinds(w, 0, 'healer')).toHaveLength(2); s.tick([{ player: 0, type: 'auto', unit: 'rider', on: true }]); run(s, 800); expect(kinds(w, 0, 'rider').length).toBeGreaterThan(0);
  });
});

describe('Workshop', () => {
  /** Ticks that a villager needs for a Granary. */
  const time = (shop: 'none' | 'here' | 'there'): number => {
    const s = europe(), w = s.world, f = forum(w, 0); w.players[0]!.level = 3; if (shop === 'here') put(w, 'workshop'); if (shop === 'there') put(w, 'workshop', 0, second(w)); const site = put(w, 'mill', 0, f, false); const v = at(w, 'villager', site.tx - 1, site.ty);
    s.tick([{ player: 0, type: 'assist', units: [v.id], target: site.id }]); while (!site.built) s.tick(); const t0 = w.tick; while (!site.complete && w.tick < 5000) s.tick(); expect(site.hp).toBe(maxHp(w, site)); return w.tick - t0;
  };
  it('makes new buildings of its own town go up a quarter faster, and no others', () => { const slow = time('none'), fast = time('here'); expect(slow / fast).toBeGreaterThan(1.2); expect(slow / fast).toBeLessThan(1.3); expect(time('there')).toBe(slow); });
  it('changes no promised time of work', () => { const w = europe().world, n = buildTicks(w, 0, 'mill'); put(w, 'workshop'); expect(buildTicks(w, 0, 'mill')).toBe(n); });
});

describe('Healers and Temples', () => {
  function camp(): { s: Sim; w: World; x: number; y: number } { const s = europe(), w = s.world, [x, y] = meadow(w); w.players[0]!.level = 3; put(w, 'mill', 0, { ...forum(w, 0), tx: x, ty: y + 5 } as Building); return { s, w, x, y }; }
  it('heal the wounded one after the other, up to full health', () => {
    const { s, w, x, y } = camp(), h = at(w, 'healer', x, y), a = at(w, 'hastatus', x + 4, y), b = at(w, 'princeps', x - 3, y); a.hp = 20; b.hp = 30; run(s, 1400); expect([a.hp, b.hp]).toEqual([maxUnitHp(w, a), maxUnitHp(w, b)]);
    run(s, 200); expect(h.order).toBe(null); expect(Math.abs(tileOf(h.x) - x) + Math.abs(tileOf(h.y) - y)).toBeLessThanOrEqual(2);
  });
  it('heal at the promised pace', () => { const { s, w, x, y } = camp(); at(w, 'healer', x, y); const a = at(w, 'hastatus', x + 1, y); a.hp = 5; run(s, 40); const hp = a.hp, n = 10; run(s, n * HEALING.every); expect(a.hp - hp).toBe(n * HEALING.hp); });
  it('never work on the same one together', () => { const { s, w, x, y } = camp(); for (let i = 0; i < 4; i++) at(w, 'healer', x + i, y + 2); const a = at(w, 'hastatus', x + 1, y); a.hp = 5; run(s, 60); const hp = a.hp; run(s, 200); expect(a.hp - hp).toBeLessThanOrEqual(HEALING.hp * (200 / HEALING.every)); expect(kinds(w, 0, 'healer').filter(u => u.order?.kind === 'heal')).toHaveLength(1); });
  it('leave enemies, rams, carts and themselves alone', () => {
    const { s, w, x, y } = camp(), h = at(w, 'healer', x, y), ram = at(w, 'ram', x + 2, y), foe = at(w, 'villager', x - 3, y, 1); w.truceUntil = 1e9; ram.hp = 10; foe.hp = 5; h.hp = 10; run(s, 400); expect([h.hp, ram.hp, foe.hp]).toEqual([10, 10, 5]); expect(h.order).toBe(null);
  });
  it('never strike, and are no reason to run', () => { const { s, w, x, y } = camp(), h = at(w, 'healer', x, y), foe = at(w, 'villager', x + 1, y, 1); s.tick([{ player: 0, type: 'attack', units: [h.id], target: foe.id }]); run(s, 200); expect(foe.hp).toBe(UNITS.villager.hp); expect(fights(h)).toBe(false); at(w, 'militia', x + 3, y, 1); expect(acquire(w, h, 8, false)).toBe(null); });
  it('do what they are told, and say why not', () => {
    const { s, w, x, y } = camp(), h = at(w, 'healer', x, y), a = at(w, 'hastatus', x + 12, y); a.hp = 40; run(s, 40); expect(h.order).toBe(null); s.tick([{ player: 0, type: 'heal', units: [h.id], target: a.id }]); expect(h.order).toMatchObject({ kind: 'heal', target: a.id }); run(s, 900); expect(a.hp).toBe(maxUnitHp(w, a));
    s.tick([{ player: 0, type: 'heal', units: [h.id], target: a.id }]); expect(w.events).toContainEqual(expect.objectContaining({ type: 'rejected', owner: 0 })); a.hp = 9; h.order = null; s.tick([{ player: 1, type: 'heal', units: [h.id], target: a.id }]); expect(h.order).toBe(null);
    const foe = at(w, 'hastatus', x + 12, y + 3, 1); foe.hp = 9; h.think = 99; s.tick([{ player: 0, type: 'heal', units: [h.id], target: foe.id }]); expect(h.order).toBe(null); expect(h.path).toEqual([]);
  });
  it('march with an army and stay out of its fight', () => {
    const { s, w, x, y } = camp(), army = [0, 1, 2, 3, 4, 5].map(i => at(w, 'princeps', x - 10 + (i % 2), y - 1 + Math.floor(i / 2))), h = at(w, 'healer', x - 13, y); for (let i = 0; i < 4; i++) at(w, 'militia', x + 8, y - 2 + i, 1);
    s.tick([{ player: 0, type: 'move', units: [...army, h].map(u => u.id), x: x + 11, y, aggressive: true }]); let least = Infinity; for (let i = 0; i < 1500; i++) { s.tick(); for (const f of units(w, 1)) if (f.type === 'militia') least = Math.min(least, Math.hypot(f.x - h.x, f.y - h.y) / ONE); }
    expect(least).toBeGreaterThan(2); expect(h.hp).toBe(maxUnitHp(w, h)); expect(kinds(w, 1, 'militia')).toHaveLength(0); expect(tileOf(h.x)).toBeGreaterThan(x + 4); expect([...army].filter(u => w.entities.has(u.id)).every(u => u.hp === maxUnitHp(w, u))).toBe(true);
  });
  it('stop on an aggressive march before they reach an enemy', () => {
    const { s, w, x, y } = camp(), h = at(w, 'healer', x - 10, y), foe = at(w, 'villager', x + 2, y, 1); s.tick([{ player: 0, type: 'move', units: [h.id], x: x + 11, y, aggressive: true }]);
    run(s, 300); expect(h.x).toBeGreaterThan(mid(x - 8)); expect(foe.x - h.x).toBeGreaterThan((HEALING.back - 2) * ONE);
  });
  it('go back to their place when everyone is well', () => {
    const { s, w, x, y } = camp(), h = at(w, 'healer', x - 4, y), a = at(w, 'hastatus', x + 2, y); a.hp = maxUnitHp(w, a) - 9; run(s, 60); expect(h.x).toBeGreaterThan(mid(x - 3)); run(s, 400); expect(a.hp).toBe(maxUnitHp(w, a)); expect(h.order).toBe(null); expect(Math.abs(tileOf(h.x) - (x - 4)) + Math.abs(tileOf(h.y) - y)).toBeLessThanOrEqual(1);
  });
  it('do not wait for good when their army is gone', () => { const { s, w, x, y } = camp(), h = at(w, 'healer', x - 6, y); at(w, 'militia', x, y, 1).shield = false; w.truceUntil = 1e9; s.tick([{ player: 0, type: 'move', units: [h.id], x: x + 10, y, aggressive: true }]); run(s, HEALING.alone * 10 + 600); expect(h.order === null || tileOf(h.x) > x + 5).toBe(true); });
  it('eat like soldiers, and go hungry like them', () => { const { s, w, x, y } = camp(); for (const b of [...buildings(w, 0)]) if (b.type === 'mill') removeEntity(w, b); const h = at(w, 'healer', x, y); store(forum(w, 0)).food = 1000; run(s, 700); expect(h.hungry).toBe(false); expect(store(forum(w, 0)).food).toBeLessThan(1000); store(forum(w, 0)).food = 0; run(s, 400); expect(h.hungry).toBe(true); });
  it('a Temple heals everyone around it, but only its own people and only once a second', () => {
    const s = europe(), w = s.world, a = put(w, 'temple'), b = put(w, 'temple', 0, a), v = at(w, 'villager', a.tx - 1, a.ty - 1), foe = at(w, 'villager', a.tx - 1, a.ty + 1, 1); w.truceUntil = 1e9; v.hp = foe.hp = 5; expect(b.complete).toBe(true); run(s, 200); expect(v.hp).toBe(5 + 10 * HEALING.temple); expect(foe.hp).toBe(5); run(s, 1000); expect(v.hp).toBe(maxUnitHp(w, v));
    a.complete = b.complete = false; v.hp = 5; run(s, 100); expect(v.hp).toBe(5);
  });
  it('are no guards for a town, but belong to the one they are sent to', () => {
    const s = europe(), w = s.world, a = forum(w, 0), b = second(w); w.players[0]!.level = 3; store(a).food = store(b).food = 5000; const by = (t: Building, type: UnitType, i: number): Unit => at(w, type, t.tx + 1 + (i % 6), t.ty + 5 + Math.floor(i / 6)); for (let i = 0; i < 4; i++) by(a, 'militia', i); const h = by(a, 'healer', 4); for (let i = 0; i < 12; i++) by(b, 'militia', i);
    expect(reports(w, 0, new Flows(), []).towns.find(r => r.town.id === a.id)!.soldiers).toBe(4);
    s.tick([{ player: 0, type: 'keep', town: a.id, soldiers: 5, goods: {} }]); run(s, 120); expect([...units(w, 0)].filter(u => u.order?.kind === 'move' && u.order.to === a.id)).toHaveLength(1);
    s.tick([{ player: 0, type: 'send', from: a.id, to: b.id, goods: {}, people: { healer: 1 } }]); expect(h.order).toMatchObject({ to: b.id }); h.order = { kind: 'heal', target: 1, resume: h.order }; expect(census(w, 0).towns.get(b.id)!.coming).toContain(h);
  });
  it('all of it is part of the hash and of a save', () => {
    const { s, w, x, y } = camp(), h = at(w, 'healer', x, y), a = at(w, 'hastatus', x + 6, y), b = at(w, 'hastatus', x - 7, y); a.hp = 9; b.hp = 9; s.tick([{ player: 0, type: 'move', units: [h.id], x: x + 9, y, aggressive: true }]); run(s, 30); const o = h.order as Extract<Order, { kind: 'heal' }>; expect(o.kind).toBe('heal'); const n = hashWorld(w); o.target = b.id; expect(hashWorld(w)).not.toBe(n); o.target = a.id; expect(hashWorld(w)).toBe(n); const r0 = o.resume; o.resume = null; expect(hashWorld(w)).not.toBe(n); o.resume = r0;
    const r = readSnapshot(JSON.parse(JSON.stringify(takeSnapshot(w, s.config, []))))!, t = new Sim(r.config, r); run(s, 300); run(t, 300); expect(t.hash()).toBe(s.hash()); expect(a.hp).toBeGreaterThan(9);
  });
});

describe('the computer', () => {
  it('builds and uses them, even where only a few spots are free', () => {
    const s = new Sim({ seed: 3, ai: Array(12).fill(true), europe: true, difficulty: 1 }), w = s.world; for (let p = 1; p < 12; p++) { w.players[p]!.level = 3; Object.assign(store(forum(w, p)), { food: 6000, wood: 6000, gold: 6000, stone: 6000 }); } w.truceUntil = 1e9;
    const made = new Set<string>(); for (let i = 0; i < 5000; i++) { s.tick(); if (i % 100 === 0) for (const e of w.actors.values()) made.add(`${e.owner}${e.type}`); if (i === 2500) for (let p = 1; p < 12; p++) for (const t of ['stable', 'temple', 'workshop'] as const) expect(made, `${p} ${t}`).toContain(`${p}${t}`); }
    for (let p = 1; p < 12; p++) expect(trainsAt(w, 'stable').some(t => made.has(`${p}${t}`)), `riders of ${p}`).toBe(true);
  }, 60000);
});
