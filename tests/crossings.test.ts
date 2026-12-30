import { describe, expect, it } from 'vitest';
import { ABOARD, CROSSING, NODES } from '../src/sim/data';
import { OVERSEAS } from '../src/sim/europeMap';
import { hashWorld } from '../src/sim/math';
import { ashore, landOf } from '../src/sim/routes';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { overseas } from '../src/sim/systems/crossings';
import { addBuilding, addUnit, afloat, buildings, isBlocked, nodes, removeEntity, tileOf, units } from '../src/sim/world';
import { around } from '../src/sim/ranks';
import { goods, mid, run } from './helpers';
import { FULL, SICILY, ashoreOn, at, folk, go, idle, island, people, port, reasons, room, ships, until } from './port';

describe('crossing the sea', () => {
  it('takes one order: they walk to the shore, are fetched, land, and go on to where they were sent', () => {
    const { s, w, rome, ships: [ship] } = port(), us = people(w, rome, 20); s.tick([go(us)]); expect(w.events.find(e => e.type === 'crossing')).toMatchObject({ people: 20, ships: 1 }); expect(us.every(u => u.order?.kind === 'cross')).toBe(true);
    expect(until(s, idle(w))).toEqual([]); const there = ashoreOn(w, SICILY); expect(there.length).toBe(20); for (const u of there) expect(Math.hypot(tileOf(u.x) - SICILY[0], tileOf(u.y) - SICILY[1])).toBeLessThan(9); expect(ship!.aboard).toBeUndefined(); expect(new Set(there.map(u => at(w, u))).size).toBeGreaterThan(15);
  });
  it('needs several trips when there are too few places, and everyone gets a place of their own', () => {
    const { s, w, rome } = port(), n = FULL * 2 + 10, us = people(w, rome, n); s.tick([go(us)]); let trips = 0, sailing = false; const [ship] = ships(w); until(s, () => { const now = ship!.order?.kind === 'land'; if (now && !sailing) trips++; sailing = now; return idle(w)(); }, 20000);
    expect(trips).toBe(3); expect(ashoreOn(w, SICILY).length).toBe(n); expect(new Set(ashoreOn(w, SICILY).map(u => at(w, u))).size).toBeGreaterThan(n * 0.8);
  });
  it('uses as many ships as it takes, and no more', () => {
    const { s, w, rome } = port(3), us = people(w, rome, FULL + 5); s.tick([go(us)]); run(s, 25); expect(ships(w).filter(u => u.order?.kind === 'ferry').length).toBe(2); until(s, idle(w)); expect(ashoreOn(w, SICILY).length).toBe(FULL + 5);
  });
  it('takes as many trips as needed, and nobody loses patience while the only ship is at work', () => {
    const { s, w, rome } = port(), us = people(w, rome, FULL * 4); s.tick([go(us)]); const t = w.tick; let last = t; until(s, () => { for (const u of units(w, 0)) if (u.order?.kind === 'cross' && !u.order.ship) last = w.tick; return idle(w)(); }, 12000); expect(last - t).toBeGreaterThan(CROSSING.patience * 20 + 100); expect(ashoreOn(w, SICILY).length).toBe(FULL * 4);
  });
  it('those who wait at the shore strike back, and then still cross', () => {
    const { s, w, rome, harbor, ships: [ship] } = port(), us = people(w, rome, 8); removeEntity(w, ship!); harbor.queue.push({ type: 'transport', progress: -600 }); s.tick([go(us)]); until(s, () => us.every(u => u.order?.kind === 'cross' && !u.path.length), 600); const near = around(w, at(w, us[0]!), 60, 1).at(-1)!, foe = addUnit(w, 'militia', 1, mid(near % w.size), mid(Math.floor(near / w.size))); until(s, () => !w.entities.has(foe.id), 600, true); until(s, idle(w), 6000, true); expect(ashoreOn(w, SICILY).length).toBeGreaterThan(5);
  });
  it('is only for sides that a person leads', () => {
    const { w, rome } = port(), us = people(w, rome, 2), goal: [number, number] = [SICILY[0], SICILY[1]]; expect(overseas(w, us, ...goal).length).toBe(2); w.players[0]!.ai = {} as never; expect(overseas(w, us, ...goal)).toEqual([]);
  });
  it('gives two groups at one beach a spot each', () => {
    const { s, w, rome } = port(2), us = people(w, rome, 10); s.tick([go(us.slice(0, 5)), go(us.slice(5), [396, 350])]); const spots = (): number[] => ships(w).flatMap(u => (u.order?.kind === 'ferry' ? [u.order.sea] : [])); until(s, () => spots().length === 2, 200); expect(new Set(spots()).size).toBe(2);
  });
  it('someone who has waited long is not given up on the moment a ship comes', () => {
    const next = port(0), them = people(next.w, next.rome, 3); next.harbor.queue.push({ type: 'transport', progress: -1e6 }); next.s.tick([go(them)]); for (let i = 0; i < 20 * (ABOARD.wait + 10); i++) next.s.tick(); const wait = (): number => Math.max(...them.map(u => (u.order?.kind === 'cross' ? u.order.wait : -1))); expect(wait()).toBeGreaterThan(ABOARD.wait); const beach = them[0]!.order; if (beach?.kind !== 'cross') throw new Error('does not wait'); addUnit(next.w, 'transport', 0, mid(beach.sea % next.w.size), mid(Math.floor(beach.sea / next.w.size))); until(next.s, () => them.some(u => u.order?.kind === 'cross' && u.order.ship > 0)); expect(wait()).toBeLessThanOrEqual(1);
  });
  it('spreads the ships along the shore, on both sides', () => {
    const { s, w, rome } = port(3); people(w, rome, FULL * 3); const us = [...units(w, 0)].filter(u => !afloat(u)), berths = new Set<number>(), beaches = new Set<number>(); s.tick([go(us)]); until(s, () => { for (const u of ships(w)) if (u.order?.kind === 'ferry') berths.add(u.order.sea); else if (u.order?.kind === 'land') beaches.add(u.order.beach); return idle(w)(); }, 12000); expect(berths.size).toBe(3); expect(beaches.size).toBeGreaterThan(1); expect(ashoreOn(w, SICILY).length).toBe(FULL * 3);
  });
  it('says what is missing when there is no ship, and waits for one that is being built', () => {
    const { s, w, rome, harbor, ships: [ship] } = port(), us = people(w, rome, 5); removeEntity(w, ship!); s.tick([go(us)]); expect(reasons(w)[0]).toMatch(/Transport/); expect(us.every(u => !u.order)).toBe(true);
    s.tick([{ player: 0, type: 'train', building: harbor.id, unit: 'transport' }]); s.tick([go(us)]); expect(reasons(w)).toEqual([]); expect(us.every(u => u.order?.kind === 'cross')).toBe(true); until(s, idle(w)); expect(ashoreOn(w, SICILY).length).toBe(5);
  });
  it('leaves nobody waiting for good', () => {
    const { s, w, rome, ships: [ship] } = port(), us = people(w, rome, 5); s.tick([go(us)]); run(s, 25); removeEntity(w, ship!); expect(until(s, idle(w), 200).some(r => /No Transport is left/.test(r))).toBe(true); expect(ashoreOn(w, SICILY).length).toBe(0);
    // A ship that is busy with something else for good.
    const b = port(), them = people(b.w, b.rome, 5), other = people(b.w, b.rome, 1); b.ships[0]!.aboard = [other[0]!]; removeEntity(b.w, other[0]!); b.s.tick([go(them)]); const told = until(b.s, () => them.every(u => !u.order), (CROSSING.patience + 40) * 20); expect(told.some(r => /No Transport is free/.test(r))).toBe(true);
  });
  it('sends no ship again and again for someone who cannot get to the shore', () => {
    const { s, w, rome, ships: [ship] } = port(), us = people(w, rome, 6), shut = us[5]!, x = tileOf(shut.x), y = tileOf(shut.y); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) if (!isBlocked(w, (y + j) * w.size + x + i)) addBuilding(w, 'wall', 0, x + i, y + j, true);
    s.tick([go(us)]); let trips = 0, was = ''; const told = until(s, () => { const now = ship!.order?.kind ?? ''; if (now === 'ferry' && was !== now) trips++; was = now; return idle(w)(); }, 12000); expect(told).toContain('Someone cannot get to the shore'); expect(trips).toBe(1); expect(ashoreOn(w, SICILY).length).toBe(5);
  });
  it('goes on with the next ship when one is lost on the way to them', () => {
    const { s, w, rome } = port(2), us = people(w, rome, 12); s.tick([go(us)]); run(s, 25); const [busy] = ships(w).filter(u => u.order?.kind === 'ferry'); expect(busy).toBeDefined(); removeEntity(w, busy!); until(s, idle(w)); expect(ashoreOn(w, SICILY).length).toBe(12);
  });
  it('loses only those on board when a ship goes down at sea', () => {
    const { s, w, rome } = port(2), n = FULL + 8, us = people(w, rome, n); s.tick([go(us)]); until(s, () => ships(w).some(u => u.order?.kind === 'land')); const gone = ships(w).find(u => u.order?.kind === 'land')!, lost = gone.aboard!.length; removeEntity(w, gone); expect(lost).toBeGreaterThan(0); until(s, idle(w), 9000, true); expect(ashoreOn(w, SICILY).length).toBe(n - lost);
  });
  it('puts an army ashore that fights who stands there', () => {
    const { s, w, rome } = port(), us = people(w, rome, 24), foe = addUnit(w, 'militia', 5, mid(SICILY[0]), mid(SICILY[1])); s.tick([go(us, SICILY, true)]); until(s, idle(w), 9000, true); expect(w.entities.has(foe.id)).toBe(false); expect(ashoreOn(w, SICILY).length).toBeGreaterThan(20);
  });
  it('lands somewhere else when the beach is built over, and stays home if there is nowhere to land', () => {
    const { s, w, rome, ships: [ship] } = port(), us = people(w, rome, 6); s.tick([go(us)]); until(s, () => ship!.order?.kind === 'land'); const o = ship!.order!; if (o.kind !== 'land') throw new Error(); addBuilding(w, 'wall', 5, o.beach % w.size, Math.floor(o.beach / w.size), true); until(s, idle(w)); expect(ashoreOn(w, SICILY).length).toBe(6);
  });
  it('takes villagers to work: to gather, and to build', () => {
    const { s, w, rome } = port(), grain = [...nodes(w)].find(n => n.type === 'grain' && landOf(w, ashore(w, null, n.tx, n.ty, 9)!) === landOf(w, ashore(w, null, ...SICILY, 9)!))!, us = people(w, rome, 4, 'villager'); s.tick([{ player: 0, type: 'gather', units: us.map(u => u.id), target: grain.id }]);
    until(s, () => grain.amount < NODES.grain.amount); expect(ashoreOn(w, SICILY).length).toBeGreaterThan(0); expect(ashoreOn(w, SICILY).every(u => u.order?.kind === 'gather' || u.order?.kind === 'return')).toBe(true);
    const b = port(), f = room(b.w, 'townCenter', ...SICILY), them = people(b.w, b.rome, 6, 'villager'); b.s.tick([{ player: 0, type: 'build', units: them.map(u => u.id), building: 'townCenter', tx: f[0], ty: f[1] }]); until(b.s, () => [...buildings(b.w, 0)].filter(x => x.type === 'townCenter' && x.complete).length === 2, 16000);
  });
  it('fetches people back, and brings them from one island to another', () => {
    const { s, w, rome } = port(), us = people(w, rome, 8); s.tick([go(us)]); until(s, idle(w)); const sardinia = OVERSEAS.find(p => p[0] === 'Caralis')!, to = [sardinia[1], sardinia[2]] as const; s.tick([go(ashoreOn(w, SICILY), to)]); until(s, idle(w)); expect(ashoreOn(w, to).length).toBe(8); s.tick([go(ashoreOn(w, to), [rome.tx + 2, rome.ty + 8])]); until(s, idle(w)); expect(ashoreOn(w, [rome.tx + 2, rome.ty + 8]).length).toBe(8);
  });
  it('calls people on the way back at any time, on land and at sea', () => {
    const { s, w, rome, ships: [ship] } = port(), us = people(w, rome, 6); s.tick([go(us)]); run(s, 40); s.tick([go(us, [rome.tx + 2, rome.ty + 8])]); until(s, idle(w)); expect(ashoreOn(w, SICILY).length).toBe(0);
    s.tick([go(us)]); until(s, () => ship!.order?.kind === 'land'); run(s, 60); s.tick([{ player: 0, type: 'land', units: [ship!.id], x: rome.tx + 2, y: rome.ty + 6, aggressive: false }]); until(s, idle(w)); expect(ashoreOn(w, SICILY).length).toBe(0); expect(folk(w).length).toBe(6);
  });
  it('goes on exactly the same after saving and loading in the middle of it', () => {
    const { s, w, rome } = port(2); people(w, rome, FULL + 4); const other = island(w, true), us = [...units(w, 0)].filter(u => !afloat(u)); s.tick([go(us), { player: 0, type: 'send', from: rome.id, to: other.id, goods: goods(500) }]);
    for (const wait of [30, 400, 700]) { run(s, wait); const d = readSnapshot(JSON.parse(JSON.stringify(takeSnapshot(w, s.config, s.log))))!, t = new Sim(d.config, d); expect(hashWorld(t.world)).toBe(hashWorld(w)); run(t, 300); const copy = hashWorld(t.world); run(s, 300); expect(hashWorld(w)).toBe(copy); }
  });
});
