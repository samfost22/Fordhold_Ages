import { describe, expect, it } from 'vitest';
import { KEEPING, TRADE, UNITS } from '../src/sim/data';
import { hashWorld } from '../src/sim/math';
import { landOf } from '../src/sim/routes';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { fare, partner } from '../src/sim/systems/trade';
import { census, storeAt, wealth } from '../src/sim/towns';
import { ONE, type Building, type Unit, type World } from '../src/sim/types';
import { addBuilding, addUnit, bears, canPlace, fights, getUnit, population, removeEntity, setRoad, tileOf, units } from '../src/sim/world';
import { damage } from '../src/sim/systems/combat';
import { Flows, tradeRoutes } from '../src/client/realm';
import { europe, forum, mid, run, second, store } from './helpers';

/** A Market as close to a Forum as it fits. */
function stall(w: World, near: Building, done = true): Building {
  for (let r = 5; r < 30; r++) for (let y = near.ty - r; y <= near.ty + r; y++) for (let x = near.tx - r; x <= near.tx + r; x++) if (Math.max(Math.abs(x - near.tx), Math.abs(y - near.ty)) === r && canPlace(w, 'market', x, y, near.owner, 1)) return addBuilding(w, 'market', near.owner, x, y, done);
  throw new Error('no room');
}
interface Pair { s: Sim; w: World; f: Building; g: Building; m: Building; n: Building }
function pair(far = 40): Pair { const s = europe(), w = s.world, f = forum(w, 0), g = second(w, far); for (const b of [f, g]) Object.assign(store(b), { food: 0, wood: 0, gold: 0, stone: 0 }); return { s, w, f, g, m: stall(w, f), n: stall(w, g) }; }
const trader = (w: World, at: Building): Unit => addUnit(w, 'trader', at.owner, mid(at.tx + 1), mid(at.ty + at.size));
const go = (us: Unit[], to: Building, player = 0) => ({ player, type: 'trade' as const, units: us.map(u => u.id), to: to.id });
const reasons = (w: World): string[] => w.events.flatMap(e => (e.type === 'rejected' ? [e.reason] : []));
/** Runs until a Trader has gold with him. */
function load(s: Sim, u: Unit): void { for (let i = 0; !u.load; i++) { if (i > 3000) throw new Error(`no load: ${JSON.stringify(u.order)}`); s.tick(); } }
/** Runs and collects what happened. */
function watch(s: Sim, ticks: number, each: () => void = () => {}): World['events'] { const out: World['events'] = []; for (let i = 0; i < ticks; i++) { s.tick(); out.push(...s.world.events); each(); } return out; }

describe('Traders', () => {
  it('are trained at a Market, need room, and set out by themselves to the closest other town', () => {
    const { s, w, f, m, n } = pair(); Object.assign(store(f), { food: 50, wood: 60 }); const { cap } = population(w, 0); expect(cap).toBeGreaterThan(0);
    s.tick([{ player: 0, type: 'train', building: m.id, unit: 'trader' }]); expect(wealth(w, 0)).toMatchObject({ food: 0, wood: 0 }); expect(population(w, 0)).toMatchObject({ used: 0, queued: 1 });
    run(s, UNITS.trader.trainTicks + 2); const [u] = [...units(w, 0)]; expect(u).toMatchObject({ type: 'trader', order: { kind: 'trade', home: m.id, away: n.id } }); expect(population(w, 0)).toMatchObject({ used: 1, queued: 0 }); expect(bears(u!) || fights(u!)).toBe(false);
    for (let i = 1; i < cap; i++) trader(w, m); Object.assign(store(f), { food: 50, wood: 60 }); s.tick([{ player: 0, type: 'train', building: m.id, unit: 'trader' }]); expect(reasons(w)).toEqual(['Build a Domus for more people']);
  });
  it('are not trained while there is nowhere to go', () => {
    const { s, w, f, m, n } = pair(); removeEntity(w, n); Object.assign(store(f), { food: 500, wood: 600 }); s.tick([{ player: 0, type: 'train', building: m.id, unit: 'trader' }]); expect(reasons(w)).toEqual(['A Trader needs a Market in another of your towns on this land']); expect(m.queue).toEqual([]);
    const near = [...stallNext(w, f)]; expect(near.length).toBe(1); expect(partner(w, m)).toBeNull(); s.tick([{ player: 0, type: 'train', building: m.id, unit: 'trader' }]); expect(m.queue).toEqual([]);
  });
  it('go where the flag of the Market points', () => {
    const { s, w, f, m, n } = pair(), h = third(w, f), o = stall(w, h), first = partner(w, m)!, other = first === n ? o : n; Object.assign(store(f), { food: 500, wood: 600 });
    s.tick([{ player: 0, type: 'rally', building: m.id, x: other.tx, y: other.ty, target: other.id }, { player: 0, type: 'train', building: m.id, unit: 'trader' }]); run(s, UNITS.trader.trainTicks + 2); expect([...units(w, 0)][0]!.order).toMatchObject({ kind: 'trade', home: m.id, away: other.id });
    removeEntity(w, other); s.tick([{ player: 0, type: 'train', building: m.id, unit: 'trader' }]); run(s, UNITS.trader.trainTicks + 2); expect([...units(w, 0)][1]!.order).toMatchObject({ away: first.id });
    s.tick([{ player: 0, type: 'rally', building: m.id, x: f.tx - 12, y: f.ty - 12, target: null }, { player: 0, type: 'train', building: m.id, unit: 'trader' }]); run(s, UNITS.trader.trainTicks + 2); expect([...units(w, 0)][2]!.order?.kind).toBe('move');
  });
  it('bring the gold for the distance to the town of their own Market, again and again', () => {
    const { s, w, f, g, m, n } = pair(), u = trader(w, m), one = fare(w, m, n); s.tick([go([u], n)]); expect(one).toBeGreaterThan(20);
    let last = 0; const seen = watch(s, 3600, () => { const now = store(f).gold; expect([0, one]).toContain(now - last); last = now; expect([undefined, one]).toContain(u.load?.gold); }), trips = seen.filter(e => e.type === 'traded'); expect(trips.length).toBeGreaterThan(1); expect(store(f).gold).toBe(trips.length * one); expect(store(g).gold).toBe(0);
    expect(trips[0]).toEqual({ type: 'traded', owner: 0, unit: u.id, home: m.id, away: n.id, gold: one }); expect(seen.filter(e => e.type === 'flow').length).toBe(trips.length);
  });
  it('earn about as much a minute as at a mine, less on short ways and more on roads', () => {
    const { s, w, m, n } = pair(90), u = trader(w, m), one = fare(w, m, n), used = new Set<number>(); s.tick([go([u], n)]);
    const rate = (): number => { const at: number[] = []; for (let i = 0; i < 6000 && at.length < 2; i++) { s.tick(); used.add(tileOf(u.y) * w.size + tileOf(u.x)); if (w.events.some(e => e.type === 'traded')) at.push(i); } return (one * 1200) / (at[1]! - at[0]!); };
    const plain = rate(); for (const t of used) if (!w.occupancy[t]) setRoad(w, t, 0); const road = rate(); expect(plain).toBeGreaterThan(40); expect(plain).toBeLessThan(55); expect(road).toBeGreaterThan(plain * 1.15); expect(road).toBeLessThan(80);
    // The short stop at each end makes a longer way pay a little better, and it brings more each time.
    const near = pair(26), v = trader(near.w, near.m); expect(fare(near.w, near.m, near.n)).toBeLessThan(one); near.s.tick([go([v], near.n)]); const at: number[] = []; for (let i = 0; i < 6000 && at.length < 2; i++) { near.s.tick(); if (near.w.events.some(e => e.type === 'traded')) at.push(i); } expect((fare(near.w, near.m, near.n) * 1200) / (at[1]! - at[0]!)).toBeLessThan(plain);
  });
  it('are never paid more than for a straight way, whatever they are told', () => {
    const { s, w, f, m, n } = pair(30), h = third(w, f), o = stall(w, h), us = [trader(w, m), trader(w, n), trader(w, o)], all = [m, n, o]; let walked = 0, seed = 5; const was = us.map(u => [u.x, u.y]);
    for (let i = 0; i < 6000; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff; const u = us[seed % 3]!, to = all[(seed >> 8) % 3]!; s.tick((seed >> 12) % 60 ? [] : [(seed >> 20) % 5 ? go([u], to) : { player: 0, type: 'stop', units: [u.id] }]);
      us.forEach((u, k) => { walked += Math.hypot(u.x - was[k]![0]!, u.y - was[k]![1]!) / ONE; was[k] = [u.x, u.y]; });
    }
    expect(wealth(w, 0).gold).toBeGreaterThan(0); expect(wealth(w, 0).gold).toBeLessThanOrEqual((walked / 2) * (TRADE.gold / 100));
  });
  it('get nothing extra for turning their route around at the other end', () => {
    const { s, w, m, n } = pair(), u = trader(w, m); s.tick([go([u], n)]); load(s, u); s.tick([go([u], m)]); expect(u.order).toMatchObject({ home: n.id, away: m.id }); const seen = [...w.events]; for (let i = 0; u.load && i < 3000; i++) { s.tick(); seen.push(...w.events); } expect(seen.find(e => e.type === 'traded')).toMatchObject({ gold: 0 }); expect(wealth(w, 0).gold).toBe(0);
  });
  it('listen only to their own side, and trade only between two towns on the same land', () => {
    const { s, w, f, m, n } = pair(), u = trader(w, m); s.tick([go([u], n, 1), go([u], f)]); expect(u.order).toBeNull(); const foe = stall(w, forum(w, 1)); s.tick([go([u], foe)]); expect(u.order).toBeNull();
    n.complete = false; expect(partner(w, m)).toBeNull(); s.tick([go([u], n)]); expect(reasons(w)).toEqual(['That Market is still being built']); n.complete = true; removeEntity(w, n); s.tick([go([u], m)]); expect(reasons(w)).toEqual(['Trade needs a Market in another of your towns on this land']); expect(u.order).toBeNull();
    const far = overseasMarket(w, m); s.tick([go([u], far)]); expect(reasons(w)).toEqual(['Traders cannot cross the sea by themselves']); expect(partner(w, m)).toBeNull();
  });
  it('take the closest other Market when theirs is lost, bring home what they carry, and stop when there is none', () => {
    const { s, w, f, m, n } = pair(), h = third(w, f), o = stall(w, h), u = trader(w, m); s.tick([go([u], n)]); load(s, u); const { gold } = u.load!; removeEntity(w, n); run(s, 5); expect(u.order).toMatchObject({ home: m.id, away: n.id, back: true });
    const seen = watch(s, 4000); expect(seen.find(e => e.type === 'traded')).toMatchObject({ gold }); expect(seen.filter(e => e.type === 'route')).toEqual([expect.objectContaining({ what: 'moved', owner: 0 })]); expect(u.order).toMatchObject({ home: m.id, away: o.id });
    load(s, u); removeEntity(w, m); s.tick(); expect(u.order).toMatchObject({ home: o.id, back: true }); const end = watch(s, 3000); expect(end.filter(e => e.type === 'route').map(e => e.type === 'route' && e.what)).toEqual(['over']); expect(u.order).toBeNull(); expect(u.load).toBeUndefined();
  });
  it('stop at once and say so when the last Market falls', () => { const { s, w, m, n } = pair(), u = trader(w, m); s.tick([go([u], n)]); run(s, 200); removeEntity(w, n); removeEntity(w, m); s.tick(); expect(w.events).toContainEqual({ type: 'route', owner: 0, x: u.x, y: u.y, what: 'over' }); expect(u.order).toBeNull(); });
  it('give up after a while when the way is shut', () => {
    const { s, w, m, n } = pair(), u = trader(w, m); s.tick([go([u], n)]); run(s, 120); for (let y = n.ty - 2; y < n.ty + 5; y++) for (let x = n.tx - 2; x < n.tx + 5; x++) if (y === n.ty - 2 || x === n.tx - 2 || y === n.ty + 4 || x === n.tx + 4) { const id = w.occupancy[y * w.size + x]; if (id) { const e = w.entities.get(id)!; if (e.kind === 'node') removeEntity(w, e); } if (!w.occupancy[y * w.size + x]) addBuilding(w, 'wall', 1, x, y, true); }
    const seen = watch(s, 4000); expect(seen.filter(e => e.type === 'route')).toEqual([expect.objectContaining({ what: 'shut' })]); expect(u.order).toBeNull();
  });
  it('lose their gold to whoever strikes them down, and nothing else is gained or lost', () => {
    for (const loaded of [true, false]) {
      const { s, w, m, n } = pair(), u = trader(w, m); s.tick([go([u], n)]); run(s, 100); if (loaded) load(s, u); const has = u.load?.gold ?? 0, near = storeAt(w, 1, tileOf(u.x), tileOf(u.y)), before = near.gold, rider = addUnit(w, 'rider', 1, u.x + ONE, u.y);
      expect(has > 0).toBe(loaded); damage(w, u, 999, rider.id); expect(w.events).toContainEqual({ type: 'robbed', owner: 0, by: 1, x: u.x, y: u.y, goods: has, trader: true }); expect(near.gold).toBe(before + has); expect(getUnit(w, u.id)).toBeNull(); expect(wealth(w, 0).gold).toBe(0);
    }
  });
  it('wait in town for a while after one was struck down, and then go on', () => {
    const { s, w, g, m, n } = pair(), us = [trader(w, m), trader(w, m), trader(w, m)]; s.tick([go([us[0]!, us[1]!], n)]); run(s, 200); s.tick([go([us[2]!], n)]); run(s, 1); const rider = addUnit(w, 'rider', 1, us[0]!.x + ONE, us[0]!.y); damage(w, us[0]!, 999, rider.id); removeEntity(w, rider); expect(store(g) && g.town!.wary).toBe(w.tick + KEEPING.wary);
    const at = [us[2]!.x, us[2]!.y], seen = watch(s, KEEPING.wary - 10); expect([us[2]!.x, us[2]!.y]).toEqual(at); expect(us[2]!.state).toBe('idle'); expect(us[1]!.load?.gold).toBe(fare(w, m, n)); expect(seen.some(e => e.type === 'traded')).toBe(false); expect(watch(s, 3000).filter(e => e.type === 'traded').length).toBeGreaterThan(1);
  });
  it('are found by soldiers of a people at war with Rome', () => { const { s, w, m, n } = pair(), u = trader(w, m); s.tick([go([u], n)]); run(s, 60); addUnit(w, 'rider', 1, u.x + 2 * ONE, u.y); const seen = watch(s, 600); expect(seen.some(e => e.type === 'robbed' && e.trader)).toBe(true); });
  it('are no villagers, soldiers or carts in any count of a town', () => { const { w, f, m } = pair(); trader(w, m); const folk = census(w, 0).towns.get(f.id)!; expect([folk.villagers, folk.guards, folk.coming]).toEqual([[], [], []]); expect(census(w, 0).field).toEqual([]); });
  it('are never trained by themselves', () => { const { s, w } = pair(); s.tick([{ player: 0, type: 'auto', unit: 'trader', on: true }]); expect(w.players[0]!.auto.units).toEqual([]); });
  it('go on after saving and loading, and the save knows where they are', () => {
    const { s, w, m, n } = pair(), u = trader(w, m); s.tick([go([u], n)]); load(s, u); run(s, 40); const kept = readSnapshot(JSON.parse(JSON.stringify(takeSnapshot(w, s.config, []))))!, t = new Sim(kept.config, { world: kept.world, log: [] }); expect(hashWorld(t.world)).toBe(hashWorld(w)); run(s, 1500); run(t, 1500); expect(hashWorld(t.world)).toBe(hashWorld(w)); expect(wealth(t.world, 0).gold).toBeGreaterThan(0);
    const order = u.order as Extract<Unit['order'], { kind: 'trade' }>, h = hashWorld(w); for (const k of ['home', 'away', 'wait'] as const) { order[k]++; expect(hashWorld(w), k).not.toBe(h); order[k]--; } order.back = !order.back; expect(hashWorld(w)).not.toBe(h); order.back = !order.back; expect(hashWorld(w)).toBe(h);
  });
  it('show what a route earns: reckoned at first, then measured, and whether it is safe', () => {
    const { s, w, f, g, m, n } = pair(50), us = [trader(w, m), trader(w, m)], flows = new Flows(), ask = () => tradeRoutes(w, 0, flows, () => true), at: number[] = []; expect(ask()).toEqual([]); s.tick([go(us, n)]); const [guess] = ask(); expect(guess).toMatchObject({ home: m, away: n, from: f, to: g, traders: 2, trip: fare(w, m, n) }); expect(guess!.way.length).toBeGreaterThan(2);
    for (let i = 0; i < 6000 && at.length < 2; i++) { s.tick(); flows.note(w.events, w.tick, 0); if (w.events.some(e => e.type === 'traded' && e.unit === us[0]!.id)) at.push(i); } for (let i = 0; us[1]!.load && i < 3000; i++) { s.tick(); flows.note(w.events, w.tick, 0); }
    const [real] = ask(); expect(Math.abs(real!.rate - (2 * fare(w, m, n) * 1200) / (at[1]! - at[0]!))).toBeLessThan(2); expect(Math.abs(real!.rate - guess!.rate)).toBeLessThan(guess!.rate / 2); expect(real!.safe.bad).toBe(false);
    const t = guess!.way[guess!.way.length >> 1]!; addUnit(w, 'rider', 1, mid(t % w.size), mid(Math.floor(t / w.size))); expect(ask()[0]!.safe.bad).toBe(true); removeEntity(w, us[0]!); expect(ask()[0]).toMatchObject({ traders: 1 }); expect(flows.trips.has(us[0]!.id)).toBe(false); s.tick([{ player: 0, type: 'stop', units: [us[1]!.id] }]); expect(ask()).toEqual([]);
  });
  it('do not slow anything down in great numbers', () => { const { s, w, m, n } = pair(60), us = Array.from({ length: 150 }, () => trader(w, m)); s.tick([go(us, n)]); const seen = watch(s, 2500); expect(new Set(seen.flatMap(e => (e.type === 'traded' ? [e.unit] : []))).size).toBe(150); });
});

/** One more Market in the same town. */
function* stallNext(w: World, f: Building): Generator<Building> { yield stall(w, f); }
/** A further town on the same land, away from both others. */
function third(w: World, f: Building): Building { return second(w, 70 + (f.tx % 2)); }
function overseasMarket(w: World, m: Building): Building {
  const land = landOf(w, m.ty * w.size + m.tx); for (let t = 0; t < w.size * w.size; t += 7) { const x = t % w.size, y = Math.floor(t / w.size), l = landOf(w, (y + 1) * w.size + x + 1); if (l >= 0 && l !== land && canPlace(w, 'market', x, y, 0, 1)) return addBuilding(w, 'market', 0, x, y, true); } throw new Error('no land');
}
