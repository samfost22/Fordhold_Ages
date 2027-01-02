import { describe, expect, it } from 'vitest';
import { ABOARD, BUILDINGS, MEAL_TICKS, TOWNSPEOPLE, UNITS } from '../src/sim/data';
import { beach, footway } from '../src/sim/routes';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { exportScenario, parseScenario } from '../src/sim/scenario';
import { nearestFoe } from '../src/sim/near';
import { stranded } from '../src/sim/systems/production';
import { census, sum, wealth } from '../src/sim/towns';
import { dockOf, roomOn } from '../src/sim/systems/ships';
import { ONE, Terrain, type Building, type Stock, type Unit, type UnitType, type World } from '../src/sim/types';
import { addBuilding, addUnit, afloat, buildings, canPlace, distanceTo, isBlocked, isSea, population, removeEntity, seaOf, tileOf, units } from '../src/sim/world';
import { europe, field, forum, goods, mid, run, store } from './helpers';

const SICILY = [393, 350] as const, at = (w: World, u: Unit): number => tileOf(u.y) * w.size + tileOf(u.x);
/** The place for a harbor closest to a Forum. */
function shore(w: World, f: Building): [number, number] {
  let best: [number, number] = [0, 0], bd = Infinity; for (let y = f.ty - 30; y < f.ty + 34; y++) for (let x = f.tx - 30; x < f.tx + 34; x++) { const d = (x - f.tx) ** 2 + (y - f.ty) ** 2; if (d < bd && canPlace(w, 'harbor', x, y, 1)) { bd = d; best = [x, y]; } } return best;
}
/** Rome in the Kingdom era with a harbor, and a transport beside it. */
let ready: string | null = null;
function port(): { s: Sim; w: World; rome: Building; harbor: Building; ship: Unit } {
  ready ??= JSON.stringify(anchored()); const d = readSnapshot(JSON.parse(ready))!, s = new Sim(d.config, d), w = s.world; return { s, w, rome: forum(w, 0), harbor: [...buildings(w, 0)].find(b => b.type === 'harbor')!, ship: [...units(w, 0)].find(u => u.type === 'transport')! };
}
function anchored(): unknown {
  const s = europe(1), w = s.world, rome = forum(w, 0); w.players[0]!.level = 2; const [x, y] = shore(w, rome), harbor = addBuilding(w, 'harbor', 0, x, y, true); rome.town!.store = goods(3000, 3000, 3000, 3000);
  s.tick([{ player: 0, type: 'train', building: harbor.id, unit: 'transport' }]); run(s, UNITS.transport.trainTicks + 5); return takeSnapshot(s.world, s.config, s.log);
}
const people = (w: World, f: Building, n: number, type: UnitType = 'militia'): Unit[] => Array.from({ length: n }, (_, i) => addUnit(w, type, 0, mid(f.tx - 1 + (i % 6)), mid(f.ty + 5 + Math.floor(i / 6))));
/** Runs until the ship has nothing to do. Nobody may stand in water or sail on land in any tick. */
function until(s: Sim, ship: Unit, most = 6000): void {
  const w = s.world; for (let i = 0; i < most && ship.order; i++) { s.tick(); for (const u of units(w, 0)) if (afloat(u) !== isSea(w, at(w, u)) && (afloat(u) || w.terrain[at(w, u)] === Terrain.Water)) throw new Error(`${u.type} on the wrong ground in tick ${w.tick}`); } expect(ship.order).toBeNull();
}
const heads = (w: World): number => [...units(w, 0)].reduce((n, u) => n + (afloat(u) ? u.aboard?.length ?? 0 : 1), 0);

describe('the sea', () => {
  it('is one body that joins the coasts of Europe, without rivers and lakes', () => {
    const w = europe(1).world, N = w.size, sea = seaOf(w), first = sea.indexOf(1), seen = new Set([first]); for (const t of seen) for (const to of [t + 1, t - 1, t + N, t - N]) if (sea[to]) seen.add(to);
    expect(seen.size).toBe(sea.reduce((n, v) => n + v, 0)); expect(seen.size).toBeGreaterThan(100000);
    for (let t = 0; t < N * N; t++) if (sea[t] && w.terrain[t] !== Terrain.Water) throw new Error('sea on land');
    let river = 0; for (let t = N; t < N * (N - 1); t++) if (w.terrain[t] === Terrain.Water && !sea[t]) river++; expect(river).toBeGreaterThan(300);
  });
  it('knows the way from Rome to Sicily, where nobody can walk', () => {
    const { w, rome, ship } = port(), t = SICILY[1] * w.size + SICILY[0], spot = beach(w, 0, t, at(w, ship))!; expect(footway(w, (rome.ty + 4) * w.size + rome.tx, t)).toBeNull();
    expect(isSea(w, spot.sea)).toBe(true); expect(isBlocked(w, spot.land)).toBe(false); expect(footway(w, at(w, ship), spot.sea, true)! / 1000).toBeGreaterThan(60); expect(footway(w, at(w, ship), spot.sea, true)! / 1000).toBeLessThan(130);
  });
});

describe('harbors', () => {
  it('stand on the shore, only in the living Europe and from the Kingdom on', () => {
    const s = europe(), w = s.world, f = forum(w, 0), [x, y] = shore(w, f), v = people(w, f, 2, 'villager').map(u => u.id), build = (tx: number, ty: number): string[] => { s.tick([{ player: 0, type: 'build', units: v, building: 'harbor', tx, ty }]); return w.events.flatMap(e => (e.type === 'rejected' ? [e.reason] : [])); }; f.town!.store = goods(1000, 1000, 1000, 1000);
    expect(build(x, y)[0]).toMatch(/Kingdom/); w.players[0]!.level = 2; expect(build(f.tx + 6, f.ty + 6).length).toBe(1); expect(build(x, y)).toEqual([]); expect([...buildings(w, 0)].some(b => b.type === 'harbor')).toBe(true); expect(f.town!.store.wood).toBe(1000 - BUILDINGS.harbor.cost.wood!);
    const town = field(3).world; for (let t = 0; t < town.size ** 2; t++) if (canPlace(town, 'harbor', t % town.size, Math.floor(t / town.size), 1)) throw new Error('a harbor in a town match');
  });
  it('trains ships for their price, and ships need no Domus', () => {
    const { s, w, rome, harbor, ship } = port(); expect(isSea(w, at(w, ship))).toBe(true); expect(rome.town!.store.wood).toBeLessThanOrEqual(3000 - UNITS.transport.cost.wood!); const before = population(w, 0); expect(before.used).toBe(0);
    people(w, rome, 20); const wood = rome.town!.store.wood; s.tick([{ player: 0, type: 'train', building: harbor.id, unit: 'transport' }]); expect(rome.town!.store.wood).toBe(wood - UNITS.transport.cost.wood!); expect(population(w, 0).queued).toBe(0); run(s, UNITS.transport.trainTicks + 5); expect([...units(w, 0)].filter(u => u.type === 'transport').length).toBe(2);
    expect(TOWNSPEOPLE).not.toContain('transport'); s.tick([{ player: 0, type: 'auto', unit: 'transport', on: true }]); expect(w.players[0]!.auto.units).not.toContain('transport');
  });
  it('and ships cannot be put into a scenario, not even by a doctored code', () => {
    const s = field(), sc = exportScenario(s.world, { name: 'Sea', difficulty: 1, prepSeconds: 0, era: 2, maxEra: 3, stock: goods(1) }) as unknown as { buildings: unknown[]; units: unknown[] }; sc.buildings.push(['harbor', 0, 30, 30], ['house', 0, 34, 30]); sc.units.push(['transport', 0, 31, 40], ['militia', 0, 32, 40]);
    const back = parseScenario(JSON.parse(JSON.stringify(sc)))!; expect(back.buildings.map(b => b[0])).toContain('house'); expect(back.buildings.map(b => b[0])).not.toContain('harbor'); expect(back.units.map(u => u[0])).toContain('militia'); expect(back.units.map(u => u[0])).not.toContain('transport');
  });
  it('mend ships that lie beside them, and no others', () => {
    const { s, w, ship, harbor } = port(), far = addUnit(w, 'transport', 0, mid(300), mid(340)); expect(isSea(w, at(w, far))).toBe(true); expect(distanceTo(ship.x, ship.y, harbor)).toBeLessThan(ABOARD.dock); ship.hp = 50; far.hp = 200; run(s, 200); expect(ship.hp).toBe(50 + 10 * ABOARD.mend); expect(far.hp).toBe(200); run(s, 1200); expect(ship.hp).toBeLessThanOrEqual(UNITS.transport.hp * 1.2);
  });
  it('take in goods from villagers', () => {
    const { s, w, harbor, rome } = port(), u = addUnit(w, 'villager', 0, mid(harbor.tx + 4), mid(harbor.ty + 1)); u.carry = { resource: 'gold', amount: 10 }; const had = rome.town!.store.gold; s.tick([{ player: 0, type: 'dropOff', units: [u.id] }]); run(s, 100); expect(rome.town!.store.gold).toBe(had + 10); expect(Math.hypot(u.x / ONE - harbor.tx, u.y / ONE - harbor.ty)).toBeLessThan(7);
  });
});

describe('a crossing by hand', () => {
  it('brings 30 people to Sicily, and the rest stay at home', () => {
    const { s, w, rome, ship } = port(), us = people(w, rome, 34), all = heads(w), pop = population(w, 0).used; s.tick([{ player: 0, type: 'board', units: us.map(u => u.id), ship: ship.id }]); expect(w.events.some(e => e.type === 'rejected' && e.reason === 'Room for 30 of 34')).toBe(true);
    until(s, ship); expect(ship.aboard!.length).toBe(30); expect(roomOn(w, ship)).toBe(0); expect(heads(w)).toBe(all); expect(population(w, 0).used).toBe(pop); for (const u of ship.aboard!) { expect(w.entities.has(u.id)).toBe(false); expect(w.actors.has(u.id)).toBe(false); }
    s.tick([{ player: 0, type: 'land', units: [ship.id], x: SICILY[0], y: SICILY[1], aggressive: true }]); until(s, ship); run(s, 900); expect(ship.aboard).toBeUndefined(); expect(heads(w)).toBe(all);
    const there = [...units(w, 0)].filter(u => !afloat(u) && Math.hypot(u.x / ONE - SICILY[0], u.y / ONE - SICILY[1]) < 9); expect(there.length).toBe(30); expect(new Set(there.map(u => at(w, u))).size).toBeGreaterThan(22);
    const ids = [...w.entities.keys()]; expect(ids).toEqual([...ids].sort((a, b) => a - b)); expect([...w.actors.keys()]).toEqual([...w.actors.keys()].sort((a, b) => a - b)); expect(new Set(ids).size).toBe(ids.length); for (const [id, e] of w.entities) expect(e.id).toBe(id);
  });
  it('gives riders and beasts more room', () => {
    const { s, w, rome, ship } = port(), us = [...people(w, rome, 10, 'rider'), ...people(w, rome, 5, 'ram')]; s.tick([{ player: 0, type: 'board', units: us.map(u => u.id), ship: ship.id }]); until(s, ship); expect(ship.aboard!.filter(u => u.type === 'rider').length).toBe(10); expect(ship.aboard!.filter(u => u.type === 'ram').length).toBe(2);
  });
  it('ends well for people whose ship sails away, sinks or is told to stop', () => {
    for (const how of ['move', 'sink', 'stop'] as const) {
      const { s, w, rome, ship } = port(), us = people(w, rome, 12); s.tick([{ player: 0, type: 'board', units: us.map(u => u.id), ship: ship.id }]); run(s, 25);
      if (how === 'sink') removeEntity(w, ship); else if (how === 'move') s.tick([{ player: 0, type: 'move', units: [ship.id], x: 300, y: 340, aggressive: false }]); else s.tick([{ player: 0, type: 'stop', units: [ship.id] }]); run(s, 40); expect(us.every(u => u.order === null || !w.entities.has(u.id)), how).toBe(true);
    }
  });
  it('does not keep a ship waiting for someone who was killed or called back', () => {
    const { s, w, rome, ship } = port(), us = people(w, rome, 6); s.tick([{ player: 0, type: 'board', units: us.map(u => u.id), ship: ship.id }]); removeEntity(w, us[0]!); s.tick([{ player: 0, type: 'stop', units: [us[1]!.id] }]); until(s, ship, 1500); expect(ship.aboard!.length).toBe(4);
  });
  it('refuses a landing far from any shore, and a ship of someone else', () => {
    const { s, w, rome, ship } = port(), us = people(w, rome, 3); s.tick([{ player: 0, type: 'board', units: us.map(u => u.id), ship: ship.id }]); until(s, ship); s.tick([{ player: 0, type: 'land', units: [ship.id], x: 250, y: 290, aggressive: false }]); 
    s.tick([{ player: 1, type: 'land', units: [ship.id], x: SICILY[0], y: SICILY[1], aggressive: false }, { player: 1, type: 'unstow', ship: ship.id }]); const theirs = addUnit(w, 'transport', 1, ship.x, ship.y); s.tick([{ player: 0, type: 'stop', units: [ship.id] }]); const v = people(w, rome, 1); s.tick([{ player: 0, type: 'board', units: [v[0]!.id], ship: theirs.id }]); expect(v[0]!.order).toBeNull(); expect(ship.order).toBeNull();
  });
  it('lands beside another beach when someone has built on the first', () => {
    const { s, w, rome, ship } = port(), us = people(w, rome, 8); s.tick([{ player: 0, type: 'board', units: us.map(u => u.id), ship: ship.id }]); until(s, ship); s.tick([{ player: 0, type: 'land', units: [ship.id], x: SICILY[0], y: SICILY[1], aggressive: false }]); const o = ship.order!; if (o.kind !== 'land') throw new Error(); addBuilding(w, 'wall', 1, o.beach % w.size, Math.floor(o.beach / w.size), true);
    for (let i = 0; i < 6000 && ship.order; i++) { s.tick(); for (const e of w.events) if (e.type === 'landed') expect(at(w, w.entities.get(e.id) as Unit)).not.toBe(o.beach); } expect(ship.aboard).toBeUndefined(); run(s, 600); expect([...units(w, 0)].filter(u => u.type === 'militia' && Math.hypot(u.x / ONE - SICILY[0], u.y / ONE - SICILY[1]) < 9).length).toBe(8);
  });
});

describe('goods on ships', () => {
  const total = (w: World): number => sum(wealth(w, 0)) + [...units(w, 0)].reduce((n, u) => n + sum(u.load ?? {}), 0);
  it('go on board and ashore at a harbor only, and none is lost', () => {
    const { s, w, ship, harbor } = port(), all = total(w), stow = (g: Partial<Stock>): string | undefined => { s.tick([{ player: 0, type: 'stow', ship: ship.id, goods: g }]); return w.events.flatMap(e => (e.type === 'rejected' ? [e.reason] : []))[0]; }; expect(dockOf(w, ship)).not.toBeNull();
    expect(stow({ wood: 1000, food: 400 })).toBeUndefined(); expect(total(w)).toBe(all); expect(roomOn(w, ship)).toBe(100); expect(stow({ food: 101 })).toMatch(/room/); expect(stow({ food: -50 })).toBeUndefined(); expect(stow({ gold: 1e9 })).toMatch(/gold/); expect(total(w)).toBe(all);
    s.tick([{ player: 0, type: 'move', units: [ship.id], x: 300, y: 340, aggressive: false }]); run(s, 400); expect(stow({ food: 10 })).toMatch(/harbor/); s.tick([{ player: 0, type: 'unstow', ship: ship.id }]); expect(sum(ship.load!)).toBe(1400);
    s.tick([{ player: 0, type: 'move', units: [ship.id], x: harbor.tx + 1, y: harbor.ty + 1, aggressive: false }]); run(s, 400); s.tick([{ player: 0, type: 'unstow', ship: ship.id }]); expect(ship.load).toBeUndefined(); expect(total(w)).toBe(all);
  });
  it('take the room of people, and people that of goods', () => { const { s, w, rome, ship } = port(), us = people(w, rome, 20); s.tick([{ player: 0, type: 'stow', ship: ship.id, goods: { wood: 1000 } }]); s.tick([{ player: 0, type: 'board', units: us.map(u => u.id), ship: ship.id }]); until(s, ship); expect(ship.aboard!.length).toBe(10); });
});

describe('danger at sea', () => {
  it('takes everyone and everything down with the ship, and says so', () => {
    const { s, w, rome, ship, harbor } = port(), us = people(w, rome, 9); s.tick([{ player: 0, type: 'stow', ship: ship.id, goods: { food: 200 } }]); s.tick([{ player: 0, type: 'board', units: us.map(u => u.id), ship: ship.id }]); until(s, ship); const all = heads(w), lost = w.players[0]!.stats.lost; ship.hp = 5; removeEntity(w, harbor); // It would mend the ship.
    const N = w.size; let t = 0; for (let y = -5; y < 6 && !t; y++) for (let x = -5; x < 6; x++) { const q = at(w, ship) + y * N + x; if (!isBlocked(w, q) && x * x + y * y > 4 && x * x + y * y < 20) { t = q; break; } } const foe = addUnit(w, 'slinger', 1, mid(t % N), mid(Math.floor(t / N))); foe.think = 0; let sunk = null; for (let i = 0; i < 400 && !sunk; i++) { s.tick(); sunk = w.events.find(e => e.type === 'sunk') ?? null; }
    expect(sunk).toMatchObject({ owner: 0, people: 9, goods: 200 }); expect(heads(w)).toBe(all - 9); expect(w.players[0]!.stats.lost).toBe(lost + 10); expect(w.entities.has(ship.id)).toBe(false);
  });
  it('is out of reach for swords, and nobody runs after a ship', () => {
    const { s, w, ship } = port(), N = w.size; let t = 0; for (let y = -9; y < 10 && !t; y++) for (let x = -9; x < 10; x++) { const q = at(w, ship) + y * N + x; if (!isBlocked(w, q) && x * x + y * y > 9 && x * x + y * y < 30) { t = q; break; } } const foe = addUnit(w, 'hastatus', 0 + 1, mid(t % N), mid(Math.floor(t / N))), hp = ship.hp; run(s, 200); expect(ship.hp).toBe(hp); expect(foe.order?.kind).not.toBe('attack');
    const mine = addUnit(w, 'hastatus', 0, foe.x + ONE, foe.y), theirs = addUnit(w, 'transport', 1, ship.x, ship.y); s.tick([{ player: 0, type: 'attack', units: [mine.id], target: theirs.id }]); expect(w.events.some(e => e.type === 'rejected')).toBe(true);
  });
  it('does not keep a sword from the enemy on land behind it, while a sling may choose the ship', () => {
    const { w, ship } = port(), N = w.size; let t = 0; for (let y = -9; y < 10 && !t; y++) for (let x = -9; x < 10; x++) { const q = at(w, ship) + y * N + x; if (!isBlocked(w, q) && x * x + y * y > 4 && x * x + y * y < 20) { t = q; break; } }
    const x = mid(t % N), y = mid(Math.floor(t / N)), sword = addUnit(w, 'hastatus', 1, x, y), sling = addUnit(w, 'slinger', 1, x, y), d = Math.hypot(ship.x - x, ship.y - y); expect(nearestFoe(w, sword, 9)?.id).not.toBe(ship.id); expect(nearestFoe(w, sling, 9)?.id).toBe(ship.id);
    const foot = addUnit(w, 'militia', 0, x + d + ONE, y); expect(nearestFoe(w, sword, 9)?.id).toBe(foot.id); expect(nearestFoe(w, sling, 9)?.id).toBe(ship.id);
  });
  it('feeds those on board, who grow hungry like everyone else', () => {
    const { s, w, rome, ship } = port(), us = people(w, rome, 10); s.tick([{ player: 0, type: 'board', units: us.map(u => u.id), ship: ship.id }]); until(s, ship); s.tick([{ player: 0, type: 'move', units: [ship.id], x: 330, y: 372, aggressive: false }]); run(s, 700); const n = ship.aboard!.length; for (const v of [...units(w, 0)]) if (v.type === 'villager') removeEntity(w, v); rome.queue = []; const had = rome.town!.store.food; run(s, MEAL_TICKS); expect(had - rome.town!.store.food).toBe(n);
    rome.town!.store.food = 0; run(s, MEAL_TICKS + 5); expect(ship.aboard!.every(u => u.hungry)).toBe(true);
  });
  it('does not end a world while people are at sea', () => {
    const { s, w, rome, ship } = port(), us = people(w, rome, 3); s.tick([{ player: 0, type: 'board', units: us.map(u => u.id), ship: ship.id }]); until(s, ship); w.players[0]!.stats.lost = 1; for (const v of [...units(w, 0)]) if (!afloat(v)) removeEntity(w, v); for (const b of [...buildings(w, 0)]) if (b.town) b.town.store = goods(0); run(s, 60); expect(stranded(w, 0)).toBe(false); delete ship.aboard; expect(stranded(w, 0)).toBe(true);
  });
  it('is not counted among the people of a town', () => { const { w, rome } = port(); expect(JSON.stringify([...census(w, 0).towns.values(), census(w, 0).field])).not.toContain('transport'); store(rome); });
});

describe('saves with ships', () => {
  const sailing = (): { s: Sim; ship: Unit } => { const p = port(), us = people(p.w, p.rome, 12); p.s.tick([{ player: 0, type: 'board', units: us.map(u => u.id), ship: p.ship.id }]); until(p.s, p.ship); p.s.tick([{ player: 0, type: 'land', units: [p.ship.id], x: SICILY[0], y: SICILY[1], aggressive: false }]); run(p.s, 200); return p; };
  it('go on exactly where they were, in the middle of a crossing', () => {
    const { s, ship } = sailing(); expect(ship.aboard!.length).toBe(12); const back = readSnapshot(JSON.parse(JSON.stringify(takeSnapshot(s.world, s.config, s.log))))!, t = new Sim(back.config, back); expect(t.hash()).toBe(s.hash()); for (let i = 0; i < 1500; i++) { s.tick(); t.tick(); } expect(t.hash()).toBe(s.hash()); expect([...units(t.world, 0)].some(u => u.aboard)).toBe(false);
  });
  it('are part of the hash', () => { const { s, ship } = sailing(), h = s.hash(); ship.aboard![3]!.hp--; expect(s.hash()).not.toBe(h); ship.aboard![3]!.hp++; expect(s.hash()).toBe(h); const u = ship.aboard!.pop()!; expect(s.hash()).not.toBe(h); ship.aboard!.push(u); });
  it('are refused when somebody has tampered with the people on board', () => {
    const { s, ship } = sailing(), text = JSON.stringify(takeSnapshot(s.world, s.config, s.log)); type Bad = Omit<Unit, 'aboard'> & { aboard: unknown }; const spoil = (f: (u: Bad) => void): unknown => { const d = JSON.parse(text) as { world: { actors: unknown } }, find = (v: unknown): Bad | null => { if (!v || typeof v !== 'object') return null; if ((v as Unit).id === ship.id && (v as Unit).type === 'transport') return v as Bad; for (const x of Object.values(v)) { const r = find(x); if (r) return r; } return null; }; f(find(d)!); return readSnapshot(d); };
    expect(spoil(() => {})).not.toBeNull(); expect(spoil(u => { u.aboard = 7; })).toBeNull(); expect(spoil(u => { u.aboard = [null]; })).toBeNull(); expect(spoil(u => { u.aboard = Array.from({ length: 200 }, () => (u.aboard as Unit[])[0]); })).toBeNull(); expect(spoil(u => { (u.aboard as unknown as Unit[])[0]!.owner = 1; })).toBeNull(); expect(spoil(u => { (u.aboard as unknown as Unit[])[0]!.type = 'transport'; })).toBeNull(); expect(spoil(u => { (u.aboard as unknown as Unit[])[0]!.type = 'dragon' as UnitType; })).toBeNull(); expect(spoil(u => { (u.aboard as Unit[])[1] = (u.aboard as Unit[])[0]!; })).toBeNull(); expect(spoil(u => { for (const v of u.aboard as Unit[]) v.type = 'elephant'; })).toBeNull(); expect(spoil(u => { (u as unknown as { load: unknown }).load = { food: -5 }; })).toBeNull();
  });
});
