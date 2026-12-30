import { describe, expect, it } from 'vitest';
import type { Command } from '../src/sim/commands';
import { BUILDINGS, KEEPING } from '../src/sim/data';
import { hashWorld } from '../src/sim/math';
import { wayOf } from '../src/sim/routes';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { damage } from '../src/sim/systems/combat';
import { census, forums, sum } from '../src/sim/towns';
import { RESOURCES, type Building, type Unit, type UnitType, type World } from '../src/sim/types';
import { addBuilding, addUnit, distanceTo, removeEntity, units } from '../src/sim/world';
import { all, arrive, carts, europe, field, forum, goods, mid, run, second, spot, store } from './helpers';

/** `n` people in front of a Forum. */
const people = (w: World, b: Building, type: UnitType, n: number, p = b.owner): Unit[] => Array.from({ length: n }, (_, i) => addUnit(w, type, p, mid(b.tx - 1 + (i % 6)), mid(b.ty + 5 + Math.floor(i / 6))));
const folk = (w: World, b: Building) => census(w, b.owner).towns.get(b.id)!;
const near = (u: Unit, b: Building): boolean => distanceTo(u.x, u.y, b) < 12 * 1024;
const says = (s: Sim, c: Command): string[] => { s.tick([c]); return s.world.events.flatMap(e => (e.type === 'rejected' ? [e.reason] : [])); };
const keep = (b: Building, soldiers: number, g = goods(0)): Command => ({ player: 0, type: 'keep', town: b.id, soldiers, goods: g });
const two = (far = 40): { s: Sim; w: World; rome: Building; b: Building } => { const s = europe(), w = s.world, rome = forum(w, 0), b = second(w, far); return { s, w, rome, b }; };

describe('people move between towns', { timeout: 60000 }, () => {
  it('as many of each kind as were asked for, those without work first, and villagers find work on arrival', () => {
    const { s, w, rome, b } = two(60), v = people(w, rome, 'villager', 6), m = people(w, rome, 'militia', 5); for (const u of v.slice(0, 3)) u.order = { kind: 'build', target: rome.id };
    s.tick([{ player: 0, type: 'send', from: rome.id, to: b.id, goods: {}, people: { villager: 3, militia: 2, slinger: 9 } }]);
    const f = folk(w, b); expect(f.coming.map(u => u.id).sort((x, y) => x - y)).toEqual([...v.slice(3), ...m.slice(0, 2)].map(u => u.id)); expect(folk(w, rome).guards.length).toBe(3); expect(carts(w).length).toBe(0);
    for (let i = 0; i < 2400 && folk(w, b).coming.length; i++) s.tick(); run(s, 60); expect(folk(w, b).coming.length).toBe(0); expect(folk(w, b).guards.length).toBe(2); expect(folk(w, b).villagers.length).toBe(3); expect(v.slice(3).every(u => near(u, b) || u.order?.kind === 'gather')).toBe(true); expect(v.slice(3).some(u => u.order?.kind === 'gather' || u.order?.kind === 'return')).toBe(true);
  });
  it('those whose goal is lost on the way go to the closest town that is left', () => {
    const { s, w, rome, b } = two(60), [u] = people(w, rome, 'villager', 1); s.tick([{ player: 0, type: 'send', from: rome.id, to: b.id, goods: {}, people: { villager: 1 } }]); run(s, 200); expect(near(u!, rome)).toBe(false); b.owner = 1; s.tick(); expect(u!.order).toMatchObject({ kind: 'move', to: rome.id }); run(s, 900); expect(near(u!, rome)).toBe(true);
  });
  it('soldiers fight whoever meets them and then go on', () => {
    const { s, w, rome, b } = two(60), us = people(w, rome, 'militia', 4); s.tick([{ player: 0, type: 'send', from: rome.id, to: b.id, goods: {}, people: { militia: 4 } }]); run(s, 200);
    const foe = addUnit(w, 'villager', 1, us[0]!.x + 2048, us[0]!.y); foe.hp = 30; run(s, 60); expect(w.entities.has(foe.id)).toBe(false); run(s, 2400); expect(folk(w, b).guards.length).toBe(4);
  });
  it('a town far from the way keeps its people, and a rough way leads from door to door', () => {
    const { w, rome, b } = two(60), N = w.size, at = (f: Building): number => (f.ty + 2) * N + f.tx + 2, way = wayOf(w, at(rome), at(b))!; expect(way[0]).toBe(at(rome)); expect(way.at(-1)).toBe(at(b)); expect(way.length).toBeGreaterThan(4);
    for (let i = 1; i < way.length; i++) expect(Math.max(Math.abs((way[i]! % N) - (way[i - 1]! % N)), Math.abs(Math.floor(way[i]! / N) - Math.floor(way[i - 1]! / N)))).toBeLessThan(18); expect(wayOf(w, at(rome), 0)).toBe(null);
  });
});

describe('settling', { timeout: 60000 }, () => {
  const start = (): { s: Sim; w: World; rome: Building; at: [number, number] } => { const s = europe(), w = s.world, rome = forum(w, 0); w.players[0]!.level = 2; store(rome).food = store(rome).wood = store(rome).gold = store(rome).stone = 2000; people(w, rome, 'villager', 6); people(w, rome, 'militia', 3); return { s, w, rome, at: spot(w, rome, 40) }; };
  const cost = BUILDINGS.townCenter.cost;
  it('the chosen town pays, carts wait at the site until the Forum stands, and nothing is lost', () => {
    const { s, w, rome, at } = start(), was = { ...store(rome) }; expect(says(s, { player: 0, type: 'settle', from: rome.id, tx: at[0], ty: at[1], goods: goods(300, 200), people: { villager: 4, militia: 2 } })).toEqual([]);
    const site = [...w.sites.values()].at(-1)!; expect(site.type).toBe('townCenter'); expect(site.complete).toBe(false); for (const r of RESOURCES) expect(store(rome)[r]).toBe(was[r] - (cost[r] ?? 0) - (goods(300, 200)[r])); expect(carts(w).length).toBe(2);
    const n = all(w); let waited = 0, flow = 0; for (let i = 0; i < 9000 && carts(w).length; i++) { s.tick(); for (const e of w.events) if (e.type === 'flow') flow += e.amount; if (!site.complete && carts(w).every(u => distanceTo(u.x, u.y, site) < 1600)) waited++; expect(sum(store(site)) === 0 || site.complete).toBe(true); }
    expect(waited).toBeGreaterThan(20); expect(site.complete).toBe(true); expect(carts(w).length).toBe(0); expect(store(site).food).toBeGreaterThanOrEqual(290); expect(flow).toBeLessThan(0); expect(all(w)).toBe(n + flow); expect(folk(w, site).villagers.length).toBe(4); expect(folk(w, site).guards.length).toBe(2);
  });
  it('carts come home if the site is given up', () => {
    const { s, w, rome, at } = start(); s.tick([{ player: 0, type: 'settle', from: rome.id, tx: at[0], ty: at[1], goods: goods(300), people: { villager: 1 } }]); run(s, 100); const site = [...w.sites.values()].at(-1)!, n = all(w); s.tick([{ player: 0, type: 'demolish', building: site.id }]); expect(all(w)).toBe(n + sum(cost)); arrive(s, 2000); expect(carts(w).length).toBe(0); expect(store(rome).food).toBeGreaterThanOrEqual(2000);
  });
  it('is refused with a reason, and then nothing is paid', () => {
    const { s, w, rome, at } = start(), was = { ...store(rome) }, go = (x: Partial<Extract<Command, { type: 'settle' }>>): string[] => says(s, { player: 0, type: 'settle', from: rome.id, tx: at[0], ty: at[1], goods: {}, people: { villager: 2 }, ...x });
    expect(go({ people: { militia: 2 } })).toEqual(['Nobody there can build a Forum']); expect(go({ goods: goods(0, 1990) })).toEqual(['Not enough wood']); expect(go({ tx: rome.tx + 9, ty: rome.ty })).toEqual(['Too close to another Forum']); expect(go({ goods: goods(-5) })).toEqual([]);
    w.players[0]!.level = 1; expect(go({})).toEqual(['Needs the Kingdom era']); expect([...forums(w, 0)].length).toBe(1); for (const r of RESOURCES) expect(store(rome)[r]).toBeGreaterThanOrEqual(was[r]); expect(carts(w).length).toBe(0);
  });
});

describe('standing orders', { timeout: 60000 }, () => {
  it('fill a town up to its target, and nobody ever falls below their own or below the reserve', () => {
    const { s, w, rome, b } = two(), c = addBuilding(w, 'townCenter', 0, ...spot(w, rome, 70), true); rome.town!.store = goods(900, 260, 1000, 0); c.town!.store = goods(700, 700, 0, 90); const n = all(w);
    s.tick([keep(b, 0, goods(1000, 500, 100, 100)), keep(rome, 0, goods(600, 0, 950))]); let low = [Infinity, Infinity, Infinity, Infinity], ok = true;
    for (let i = 0; i < 5000; i++) { s.tick(); low = [Math.min(low[0]!, store(rome).food), Math.min(low[1]!, store(rome).wood), Math.min(low[2]!, store(rome).gold), Math.min(low[3]!, store(c).food)]; ok &&= all(w) === n; }
    expect(ok).toBe(true); expect(low[0]).toBeGreaterThanOrEqual(600); expect(low[1]).toBeGreaterThanOrEqual(KEEPING.goods); expect(low[2]).toBeGreaterThanOrEqual(950); expect(low[3]).toBeGreaterThanOrEqual(KEEPING.goods); expect(carts(w).length).toBe(0);
    expect(store(b)).toEqual(goods(800, 500, 50, 0)); expect(store(c).stone).toBe(90);
  });
  it('what is on its way counts, and small gaps are left alone', () => {
    const { s, w, rome, b } = two(80); rome.town!.store = goods(5000); store(b).food = 420; s.tick([keep(b, 0, goods(500))]); run(s, 300); expect(carts(w).length).toBe(0); store(b).food = 390; let most = 0; for (let i = 0; i < 600; i++) { s.tick(); most = Math.max(most, carts(w).length); } expect(most).toBe(1); expect(arrive(s)).toBe(true); expect(store(b).food).toBe(500); expect(store(rome).food).toBe(4890);
  });
  it('send idle soldiers only, leave a guard behind and keep out of the army in the field', () => {
    const { s, w, rome, b } = two(), us = people(w, rome, 'militia', 12), army = Array.from({ length: 5 }, (_, i) => addUnit(w, 'militia', 0, mid(rome.tx + i), mid(rome.ty + 26))); us[0]!.order = { kind: 'build', target: rome.id };
    expect(census(w, 0).field.length).toBe(5); s.tick([keep(b, 40)]); run(s, KEEPING.every); expect(folk(w, b).coming.length).toBe(7); expect(folk(w, rome).guards.length).toBe(KEEPING.soldiers); expect(us[0]!.order === null || !('to' in us[0]!.order)).toBe(true); run(s, 1500); expect(folk(w, b).guards.length).toBe(7); expect(army.every(u => !u.order)).toBe(true);
    s.tick([keep(rome, 9), keep(b, 0)]); run(s, 1500); expect(folk(w, rome).guards.length).toBe(7); expect(folk(w, b).guards.length).toBe(KEEPING.soldiers);
  });
  it('soldiers still go to a town with enemies at the gate, but carts do not, and nobody there is sent away', () => {
    const { s, w, rome, b } = two(60); rome.town!.store = goods(5000); people(w, rome, 'militia', 9); people(w, b, 'militia', 9); const foe = addUnit(w, 'ram', 1, mid(b.tx + 9), mid(b.ty + 9)); foe.hp = 1e6; w.truceUntil = 1e9;
    run(s, 5); s.tick([keep(b, 12, goods(500))]); run(s, KEEPING.every); expect(carts(w).length).toBe(0); expect(folk(w, b).coming.length).toBe(3); s.tick([keep(b, 0, goods(500)), keep(rome, 9)]); run(s, KEEPING.every); expect(folk(w, rome).guards.length).toBe(6); expect(folk(w, rome).coming.length).toBe(0); removeEntity(w, foe); run(s, KEEPING.every); expect(carts(w).length).toBe(2);
  });
  it('a giver keeps as many soldiers as it is told to keep, and nobody is sent twice for the same gap', () => {
    const { s, w, rome, b } = two(80); people(w, rome, 'militia', 20); s.tick([keep(rome, 11), keep(b, 6)]); run(s, 3 * KEEPING.every); expect(folk(w, b).coming.length).toBe(6); expect(folk(w, rome).guards.length).toBe(14); s.tick([keep(b, 15)]); run(s, 2 * KEEPING.every); expect(folk(w, b).coming.length).toBe(9); expect(folk(w, rome).guards.length).toBe(11);
  });
  it('the closest town that can spare it gives first', () => {
    const { s, w, rome, b } = two(90), c = addBuilding(w, 'townCenter', 0, ...spot(w, b, 28), true); rome.town!.store = goods(5000); c.town!.store = goods(5000); people(w, rome, 'militia', 12); people(w, c, 'militia', 12); s.tick([keep(b, 5, goods(500))]); run(s, KEEPING.every); expect(store(rome).food).toBe(5000); expect(store(c).food).toBe(4500); expect(folk(w, rome).guards.length).toBe(12); expect(folk(w, c).guards.length).toBe(7);
  });
  it('after a robbery carts stay at home for a while', () => {
    const { s, w, rome, b } = two(80); rome.town!.store = goods(5000); s.tick([keep(b, 0, goods(250))]); run(s, 300); const [c] = carts(w), g = addUnit(w, 'gaul', 1, c!.x + 1024, c!.y); damage(w, c!, 999, g.id); removeEntity(w, g); expect(c!.owner).toBe(1); expect(b.town!.wary).toBe(w.tick + KEEPING.wary);
    const mine = (): number => carts(w).filter(u => u.owner === 0).length; run(s, KEEPING.wary - KEEPING.every); expect(mine()).toBe(0); run(s, 2 * KEEPING.every + 10); expect(mine()).toBe(1); s.tick([{ player: 0, type: 'send', from: rome.id, to: b.id, goods: { food: 10 } }]); expect(mine()).toBe(2);
  });
  it('belong to their owner, and end when the town changes hands', () => {
    const { s, w, b } = two(); s.tick([{ ...keep(b, 9), player: 1 }]); expect(b.town!.keep.soldiers).toBe(0); s.tick([keep(b, -1)]); s.tick([keep(b, 1.5)]); s.tick([keep(b, 3, goods(-1))]); expect(b.town!.keep.soldiers).toBe(0); s.tick([keep(b, 3, goods(50))]); expect(b.town!.keep).toEqual({ soldiers: 3, goods: goods(50) });
    const g = addUnit(w, 'gaul', 1, mid(b.tx - 1), mid(b.ty - 1)); damage(w, b, 1e7, g.id); expect(b.owner).toBe(1); expect(b.town!.keep).toEqual({ soldiers: 0, goods: goods(0) });
  });
});

describe('a call for help', { timeout: 60000 }, () => {
  it('brings the closest free soldiers, twice as many as the enemy, and leaves guards at home', () => {
    const { s, w, rome, b } = two(60), us = people(w, rome, 'militia', 20), at = spot(w, b, 30), army = Array.from({ length: 3 }, (_, i) => addUnit(w, 'militia', 0, mid(at[0] + i), mid(at[1]))), busy = us[0]!; busy.order = { kind: 'build', target: rome.id };
    for (let i = 0; i < 4; i++) addUnit(w, 'ram', 1, mid(b.tx + i), mid(b.ty + 8)); w.truceUntil = 1e9; run(s, 5); s.tick([{ player: 0, type: 'help', town: b.id }]); const go = folk(w, b).coming; expect(go.length).toBe(8); expect(army.every(u => go.includes(u))).toBe(true); expect(go.includes(busy)).toBe(false);
    s.tick([{ player: 0, type: 'help', town: b.id }]); s.tick([{ player: 0, type: 'help', town: b.id }]); s.tick([{ player: 0, type: 'help', town: b.id }]); expect(folk(w, rome).guards.length).toBe(KEEPING.soldiers); expect(says(s, { player: 0, type: 'help', town: b.id })).toEqual(['No free soldiers. Those left stand guard at their own towns']); run(s, 2500); expect(folk(w, b).guards.length).toBe(18);
  });
});

describe('what towns remember', { timeout: 60000 }, () => {
  it('counts in the fingerprint and survives a save, and older or damaged saves are dealt with', () => {
    const { s, w, rome, b } = two(60); rome.town!.store = goods(3000); people(w, rome, 'militia', 9); people(w, rome, 'villager', 2); const h = hashWorld(w); b.town!.keep.soldiers = 1; expect(hashWorld(w)).not.toBe(h); b.town!.keep.soldiers = 0; b.town!.keep.goods.gold = 1; expect(hashWorld(w)).not.toBe(h); b.town!.keep.goods.gold = 0; b.town!.wary = 1; expect(hashWorld(w)).not.toBe(h); b.town!.wary = 0; expect(hashWorld(w)).toBe(h);
    s.tick([keep(b, 4, goods(700)), { player: 0, type: 'send', from: rome.id, to: b.id, goods: {}, people: { villager: 1 } }]); const mover = [...units(w, 0)].find(u => u.order?.kind === 'move' && u.order.to === b.id)!, a = hashWorld(w); (mover.order as { to: number }).to = rome.id; expect(hashWorld(w)).not.toBe(a); (mover.order as { to: number }).to = b.id; run(s, 200);
    const raw = JSON.stringify(takeSnapshot(w, s.config, [])), read = readSnapshot(JSON.parse(raw))!, t = new Sim(read.config, read); run(s, 1500); run(t, 1500); expect(t.hash()).toBe(s.hash()); expect(folk(w, b).guards.length).toBe(4);
    const old = JSON.parse(raw) as { world: { entities: { town?: Record<string, unknown> }[] } }; for (const e of old.world.entities) if (e.town) { delete e.town['keep']; delete e.town['wary']; } const up = readSnapshot(old)!; expect([...up.world.sites.values()].every(o => !o.town || (o.town.wary === 0 && o.town.keep.soldiers === 0 && sum(o.town.keep.goods) === 0))).toBe(true);
    for (const [from, to] of [['"soldiers":4', '"soldiers":-4'], ['"soldiers":4', '"soldiers":"x"'], ['"keep":{"soldiers":4,"goods":{"food":700', '"keep":{"soldiers":4,"goods":{"food":0.5'], ['"wary":0', '"wary":null']] as const) { expect(raw).toContain(from); if (to !== '"wary":null') expect(readSnapshot(JSON.parse(raw.replace(from, to)))).toBe(null); }
  });
  it('nothing of this exists in other matches', () => { const s = field(2), w = s.world, h = [...forums(w, 0)][0]!; s.tick([{ player: 0, type: 'keep', town: h.id, soldiers: 3, goods: {} }, { player: 0, type: 'help', town: h.id }, { player: 0, type: 'settle', from: h.id, tx: 30, ty: 30, goods: {}, people: { villager: 1 } }]); expect(h.town).toBe(undefined); expect([...forums(w, 0)].length).toBe(1); });
});
