import { describe, expect, it } from 'vitest';
import { BUILDINGS, KEEPING } from '../src/sim/data';
import { OVERSEAS, OVERSEAS_FROM, PLACES } from '../src/sim/europeMap';
import { ashore, footway, landOf, voyage } from '../src/sim/routes';
import type { Command } from '../src/sim/commands';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { seize } from '../src/sim/systems/towns';
import { census, newTown, placeName, storeAt, sum } from '../src/sim/towns';
import { type Building, type Stock, type Unit } from '../src/sim/types';
import { addNode, addUnit, buildings, isBlocked, nodes, removeEntity, tileOf } from '../src/sim/world';
import { europe, forum, goods, mid, run, store } from './helpers';
import { SICILY, ashoreOn, at, go, idle, island, people, port, reasons, riches, room, ships, until } from './port';

describe('goods over the sea', () => {
  const send = (from: Building, to: Building, g: Stock, militia = 0): Command => ({ player: 0, type: 'send', from: from.id, to: to.id, people: { militia }, goods: g });
  it('go from harbor to harbor, all of them, in as many trips as it takes', () => {
    const { s, w, rome } = port(), to = island(w, true), n = riches(w); s.tick([send(rome, to, goods(2000, 1000, 0, 400))]); expect(reasons(w)).toEqual([]); expect(sum(rome.town!.quay![0]!.goods)).toBe(3400); expect(sum(census(w, 0).towns.get(to.id)!.goods)).toBe(3400);
    until(s, () => { if (riches(w) !== n) throw new Error('goods are missing'); return idle(w)() && !rome.town!.quay; }, 20000); expect(store(to)).toEqual(goods(2000, 1000, 0, 400));
  });
  it('need a harbor in both towns, and say in which one it is missing', () => {
    const { s, w, rome, harbor } = port(), to = island(w, false); s.tick([send(rome, to, goods(100))]); expect(reasons(w)).toEqual([`${placeName(to.town!.place)} has no harbor for the goods`]); expect(store(rome).food).toBe(9000);
    people(w, rome, 4); s.tick([send(rome, to, goods(0), 4)]); expect(reasons(w)).toEqual([]); until(s, idle(w)); expect(ashoreOn(w, SICILY).length).toBe(4);
    removeEntity(w, harbor); s.tick([send(rome, to, goods(100))]); expect(reasons(w)).toEqual(['Rome has no harbor for the goods']);
  });
  it('come back into the store when the harbor, the goal or the last ship is gone', () => {
    for (const what of ['harbor', 'goal', 'ship'] as const) { const { s, w, rome, harbor, ships: [ship] } = port(), to = island(w, true), n = riches(w); s.tick([send(rome, to, goods(4000))]); run(s, what === 'harbor' ? 25 : 1); removeEntity(w, what === 'harbor' ? harbor : what === 'goal' ? to : ship!); until(s, () => !rome.town!.quay && idle(w)(), 4000); expect(riches(w), what).toBe(n); expect(store(rome).food + store(to).food, what).toBe(9000); if (what !== 'harbor') expect(store(rome).food, what).toBe(9000); }
  });
  it('are brought home when the town they sail for has fallen, and wait on board if there is no harbor left', () => {
    const { s, w, rome, harbor, ships: [ship] } = port(), to = island(w, true); s.tick([send(rome, to, goods(1000))]); until(s, () => ship!.load !== undefined); run(s, 200); for (const b of [...buildings(w, 0)]) if (b !== rome && b !== harbor) removeEntity(w, b); until(s, idle(w)); expect(store(rome).food).toBe(9000);
    const b = port(), t = island(b.w, true); b.s.tick([send(b.rome, t, goods(1000))]); until(b.s, () => b.ships[0]!.load !== undefined); run(b.s, 100); for (const x of [...buildings(b.w, 0)]) if (x !== b.rome) removeEntity(b.w, x); const told = until(b.s, () => !b.ships[0]!.order); expect(b.ships[0]!.load).toEqual(goods(1000)); expect(told.filter(r => /no harbor/.test(r)).length).toBe(1);
  });
  it('are not even put on board when the harbor over there is gone', () => {
    const { s, w, rome, ships: [ship] } = port(), to = island(w, true), n = riches(w); s.tick([send(rome, to, goods(500))]); const h = [...buildings(w, 0)].find(b => b.type === 'harbor' && Math.abs(b.tx - to.tx) < 40)!; removeEntity(w, h); removeEntity(w, ship!); const v = voyage(w, 0, (rome.ty + 5) * w.size + rome.tx + 2, (to.ty + 5) * w.size + to.tx + 2)!, far = addUnit(w, 'transport', 0, mid(v.to.sea % w.size), mid(Math.floor(v.to.sea / w.size))); for (let i = 0; i < 21; i++) s.tick(); expect(far.order).toBeNull(); expect(rome.town!.quay).toBeUndefined(); expect(riches(w)).toBe(n);
  });
  it('never jump over the sea: farms, houses and stores need a town on the same land', () => {
    const { s, w, rome } = port(), us = people(w, rome, 1, 'villager'), [x, y] = room(w, 'townCenter', ...SICILY), build = (building: 'farm' | 'lumberCamp' | 'tower' | 'townCenter', dx = 0): string[] => { s.tick([{ player: 0, type: 'build', units: us.map(u => u.id), building, tx: x + dx, ty: y }]); return reasons(w); };
    expect(build('lumberCamp')).toEqual(['First found a town on this land']); expect(build('farm')).toEqual(['First found a town on this land']); expect(build('townCenter')).toEqual([]); expect(BUILDINGS.lumberCamp.accepts.length).toBeGreaterThan(0);
  });
});

describe('towns across the sea', () => {
  it('can be founded: the settlers cross first, and their goods follow and are landed on the beach', () => {
    const { s, w, rome } = port(), [tx, ty] = room(w, 'townCenter', ...SICILY); people(w, rome, 6, 'villager'); people(w, rome, 5); const n = riches(w); s.tick([{ player: 0, type: 'settle', from: rome.id, tx, ty, people: { villager: 6, militia: 5 }, goods: goods(600, 400) }]); expect(reasons(w)).toEqual([]);
    const f = [...buildings(w, 0)].find(b => b.type === 'townCenter' && !b.complete)!; expect(f.town!.place).toBeGreaterThanOrEqual(OVERSEAS_FROM); expect(OVERSEAS.map(p => p[0])).toContain(placeName(f.town!.place)); const cost = n - riches(w);
    until(s, () => f.complete && !rome.town!.quay && ships(w).every(u => !u.order), 20000); expect(store(f).food).toBeGreaterThanOrEqual(600); expect(store(f).wood).toBeGreaterThanOrEqual(400); expect(n - riches(w)).toBeLessThanOrEqual(cost); expect(ashoreOn(w, SICILY).length).toBe(11);
  });
  it('do not shut their builders in for good: those between Forum, trees and sea cut their way out', () => {
    const { s, w, rome } = port(); w.players[0]!.vis.fill(2); for (let j = -3; j <= 6; j++) for (let i = -3; i <= 6; i++) if (Math.max(Math.abs(2 * i - 3), Math.abs(2 * j - 3)) === 9) { const t = (350 + j) * w.size + 393 + i; if (!isBlocked(w, t)) addNode(w, 'tree', 393 + i, 350 + j); }
    const us = [[393, 350], [394, 351], [394, 350], [393, 351]].map(([x, y]) => addUnit(w, 'villager', 0, mid(x!), mid(y!))), had = store(rome).wood; expect(had).toBeGreaterThan(0); s.tick([{ player: 0, type: 'settle', from: rome.id, tx: 393, ty: 350, people: { villager: 4 }, goods: goods(0) }]); expect(reasons(w)).toEqual([]);
    const f = [...buildings(w, 0)].find(b => b.type === 'townCenter' && !b.complete)!; until(s, () => f.complete, 3000); let idlers = 0; for (let i = 0; i < 2000; i++) { s.tick(); idlers = Math.max(idlers, i % 10 ? 0 : us.filter(u => !u.order).length); } expect(idlers).toBe(0); expect(store(f).wood).toBeGreaterThan(0);
  });
  it('let someone shut in go on with what is in reach when the next goal is not', () => {
    const { s, w } = port(), [x, y] = SICILY; w.players[0]!.vis.fill(2); const u = addUnit(w, 'villager', 0, mid(x), mid(y)); for (const n of [...nodes(w)]) if (Math.abs(n.tx - x) < 5 && Math.abs(n.ty - y) < 5) removeEntity(w, n);
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (Math.max(Math.abs(i), Math.abs(j)) === 2 && !isBlocked(w, (y + j) * w.size + x + i)) addNode(w, 'tree', x + i, y + j); const far = [...nodes(w)].find(n => n.type === 'grain' && Math.abs(n.tx - x) < 9 && Math.abs(n.ty - y) < 9)!;
    s.tick([{ player: 0, type: 'gather', units: [u.id], target: far.id }]); let i = 0; while (i++ < 200 && u.order?.kind === 'gather' && u.order.target === far.id) s.tick(); const o = u.order; expect(o?.kind === 'gather' && w.entities.get(o.target)).toMatchObject({ type: 'tree' }); until(s, () => u.carry?.resource === 'wood', 600);
  });
  it('that fall take the goods at the quay along: whoever takes the town finds them in the store', () => {
    const { w, rome, ships: [ship] } = port(), to = island(w, true), home = forum(w, 1); removeEntity(w, ship!); home.town!.store = goods(0, 0, 0, 0); rome.town!.quay = [{ to: to.id, goods: goods(700, 50), found: false, wait: 0 }]; const had = { ...store(rome) }; seize(w, rome, 1); expect(rome.town!.quay).toBeUndefined(); expect(storeAt(w, 1, rome.tx, rome.ty).food).toBeGreaterThanOrEqual(had.food + 700);
  });
  it('give work to all who founded them, on whichever side of the Forum they stand', () => {
    const { s, w } = port(), [tx, ty] = room(w, 'townCenter', ...SICILY), us: Unit[] = []; for (const [x, y] of [[tx - 1, ty + 1], [tx + 4, ty + 2], [tx + 1, ty - 1], [tx + 2, ty + 4]] as const) if (!isBlocked(w, y * w.size + x)) us.push(addUnit(w, 'villager', 0, mid(x), mid(y))); expect(us.length).toBeGreaterThan(2);
    for (const n of [...nodes(w)]) if (Math.abs(n.tx - tx - 2) < 18 && Math.abs(n.ty - ty - 2) < 18) removeEntity(w, n); let field: [number, number] | null = null; for (let x = tx - 9; x <= tx + 13 && !field; x++) for (let y = ty - 8; y <= ty + 12; y++) if (us.every(u => { const d = Math.hypot(tileOf(u.x) - x, tileOf(u.y) - y); return d > 8 && d < 13; }) && !isBlocked(w, y * w.size + x) && landOf(w, y * w.size + x) === landOf(w, at(w, us[0]!))) { field = [x, y]; break; } expect(field).not.toBeNull(); addNode(w, 'grain', ...field!);
    s.tick([{ player: 0, type: 'build', units: us.map(u => u.id), building: 'townCenter', tx, ty }]); const f = [...buildings(w, 0)].find(b => b.type === 'townCenter' && !b.complete)!; until(s, () => f.complete, 6000); for (let i = 0; i < 40; i++) s.tick(); expect(us.map(u => u.order?.kind).filter(k => k !== 'gather' && k !== 'return')).toEqual([]);
  });
  it('are filled up by standing orders like the others, and give what they have too much of', () => {
    const { s, w, rome } = port(2), to = island(w, true); people(w, rome, 20); store(to).gold = 3000; s.tick([{ player: 0, type: 'keep', town: to.id, soldiers: 6, goods: goods(500) }, { player: 0, type: 'keep', town: rome.id, soldiers: 0, goods: goods(0, 0, 11500) }]);
    until(s, () => store(to).food >= 500 && census(w, 0).towns.get(to.id)!.guards.length >= 6 && store(rome).gold >= 11500 && idle(w)(), 9000); expect(store(to).food).toBeLessThan(700); expect(store(to).gold).toBeGreaterThanOrEqual(KEEPING.goods);
  });
  it('get help over the sea, and nobody is sent by themselves without a ship', () => {
    const { s, w, rome, ships: [ship] } = port(), to = island(w, true); store(to).food = 500; let far = 0; for (let t = 0; t < w.size ** 2 && far < 12; t++) { const x = t % w.size, y = Math.floor(t / w.size), d = Math.hypot(x - rome.tx, y - rome.ty); if (d > KEEPING.guard + 5 && d < KEEPING.guard + 12 && !isBlocked(w, t) && footway(w, t, (rome.ty + 5) * w.size + rome.tx + 2) !== null) { addUnit(w, 'militia', 0, mid(x), mid(y)); far++; } } s.tick([{ player: 0, type: 'help', town: to.id }]); expect(reasons(w)).toEqual([]); until(s, idle(w)); expect(ashoreOn(w, SICILY).length).toBeGreaterThanOrEqual(KEEPING.help);
    removeEntity(w, ship!); s.tick([{ player: 0, type: 'keep', town: to.id, soldiers: 40, goods: goods(5000) }]); for (let i = 0; i < 400; i++) { s.tick(); expect(reasons(w)).toEqual([]); }
  });
  it('have the names that lie there, and old names stay what they were', () => {
    const w = europe().world, named = (name: string): string => { const [, x, y] = OVERSEAS.find(p => p[0] === name)!; return placeName(newTown(w, x - 2, y - 2).place); }; for (const n of ['Syracusae', 'Caralis', 'Londinium', 'Utica', 'Aleria']) expect(named(n)).toBe(n);
    expect(placeName(PLACES.length)).toBe('Colonia 1'); expect(placeName(PLACES.length + 3)).toBe('Colonia 4'); expect(new Set([...PLACES, ...OVERSEAS].map(p => p[0])).size).toBe(PLACES.length + OVERSEAS.length); for (const [name, x, y] of OVERSEAS) if (!(x > 0 && y > 0 && x < w.size && y < w.size)) throw new Error(`${name} is off the map`);
  });
  it('are worth it: grain on Sicily, gold and stone on Sardinia, in every world', () => {
    for (const seed of [1, 2, 3]) { const w = europe(seed).world, on = (name: string): Record<string, number> => { const [, x, y] = OVERSEAS.find(p => p[0] === name)!, land = landOf(w, ashore(w, null, x, y, 12)!), n: Record<string, number> = {}; for (const e of nodes(w)) if ([1, -1, w.size, -w.size].some(d => landOf(w, e.ty * w.size + e.tx + d) === land)) n[e.type] = (n[e.type] ?? 0) + 1; return n; }; expect(on('Henna')['grain']).toBeGreaterThan(30); expect(on('Caralis')['goldVein']).toBeGreaterThan(20); expect(on('Caralis')['stoneOutcrop']).toBeGreaterThan(15); expect(on('Carthago')['grain']).toBeGreaterThan(40); }
  });
});

describe('what the sea does not change', () => {
  it('computer sides and those who can walk never look for a ship', () => {
    const { s, w, rome } = port(), us = people(w, rome, 6); s.tick([go(us, [rome.tx + 10, rome.ty + 14])]); expect(us.every(u => u.order?.kind === 'move')).toBe(true); expect(voyage(w, 0, at(w, us[0]!), SICILY[1] * w.size + SICILY[0])).not.toBeNull(); expect(footway(w, at(w, us[0]!), SICILY[1] * w.size + SICILY[0])).toBeNull();
  });
  it('soldiers sent at a ship on the water stay on their shore', () => {
    const { s, w, rome, ships: [ship] } = port(), us = people(w, rome, 4); ship!.owner = 5; s.tick([{ player: 0, type: 'attack', units: us.map(u => u.id), target: ship!.id }]); for (let i = 0; i < 100; i++) { s.tick(); expect(us.some(u => u.order?.kind === 'cross')).toBe(false); }
  });
  it('refuses a save with a damaged quay', () => {
    const { s, w, rome } = port(), to = island(w, true); s.tick([send0(rome, to)]); const good = JSON.stringify(takeSnapshot(w, s.config, s.log)); expect(readSnapshot(JSON.parse(good))).not.toBeNull(); for (const [a, b] of [['"found":false', '"found":7'], ['"quay":[{"to":', '"quay":[{"to":"x","t":'], ['"quay":[', '"quay":[null,']] as const) { expect(good).toContain(a); expect(readSnapshot(JSON.parse(good.replace(a, b))), a).toBeNull(); }
  });
});
const send0 = (from: Building, to: Building): Command => ({ player: 0, type: 'send', from: from.id, to: to.id, goods: goods(300) });
