import { describe, expect, it } from 'vitest';
import type { Command } from '../src/sim/commands';
import { AI_LEVELS, FLEET, SEAFIGHT, UNITS } from '../src/sim/data';
import { PEOPLES } from '../src/sim/europe';
import { TOWNS } from '../src/sim/europeMap';
import { landingSize, raidSize } from '../src/sim/fleets';
import { chooseRivals } from '../src/sim/rivals';
import { landOf } from '../src/sim/routes';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { damage } from '../src/sim/systems/combat';
import { forums, placeName, sum, wealth } from '../src/sim/towns';
import { ONE, type Building, type SimEvent, type Unit, type UnitType, type World } from '../src/sim/types';
import { addBuilding, addNode, addUnit, afloat, bears, buildings, canPlace, defeat, isSea, removeEntity, stormy, tileOf, units, warship } from '../src/sim/world';
import { forum, goods, mid, run } from './helpers';
import { room } from './port';

const NEW = [false, ...PEOPLES.map(() => true)], SIDE = PEOPLES.findIndex(p => p.id === 'carthaginians') + 1, SARDINIA = [294, 400] as const, WEST = [375, 372] as const;
const at = (w: World, u: Unit): number => tileOf(u.y) * w.size + tileOf(u.x), land = (w: World, b: Building): number => landOf(w, (b.ty + 2) * w.size + b.tx + 2);
const mine = (w: World, p = SIDE): Unit[] => [...units(w, p)], fleet = (w: World, p = SIDE): Unit[] => mine(w, p).filter(warship);
/** Everybody of a side, on board or not. */
const folk = (w: World, p = SIDE): number => mine(w, p).reduce((n, u) => n + (afloat(u) ? 0 : 1) + (u.aboard?.length ?? 0), 0);
interface Scene { s: Sim; w: World; home: Building; harbor: Building; rome: Building }
/** Carthage alone in the world with an empty Rome: a harbor, soldiers, ships, and riches if asked for. */
function carthage(o: { soldiers?: number; warships?: number; transports?: number; level?: 1 | 2 | 3 | 4; rich?: boolean } = {}): Scene {
  const s = new Sim({ seed: 1, ai: NEW, europe: true }), w = s.world; for (const u of [...units(w)]) removeEntity(w, u); w.europe!.warband.next = 1e9; w.players.forEach((p, i) => { if (i !== SIDE) p.ai = null; p.level = i === SIDE ? o.level ?? 3 : 1; });
  for (const p of w.players) p.vis.fill(1); const home = forum(w, SIDE), rome = forum(w, 0), [x, y] = room(w, 'harbor', home.tx + 2, home.ty + 6), harbor = addBuilding(w, 'harbor', SIDE, x, y, true); addBuilding(w, 'barracks', SIDE, ...room(w, 'townCenter', home.tx + 2, home.ty + 6), true);
  home.town!.store = o.rich ? goods(9000, 9000, 9000, 9000) : goods(0); crew(w, 'libyan', o.soldiers ?? 0); for (const [t, n] of [['transport', o.transports ?? 0], ['trireme', o.warships ?? 0]] as const) for (let i = 0; i < n; i++) moor(w, t, SIDE, x, y);
  return { s, w, home, harbor, rome };
}
/** People in front of the Forum of Carthage. */
function crew(w: World, t: UnitType, n: number): Unit[] { const f = forum(w, SIDE), out: Unit[] = []; for (let r = 3; out.length < n && r < 20; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (out.length < n && Math.max(Math.abs(i), Math.abs(j)) === r && canPlace(w, 'road', f.tx + 2 + i, f.ty + 2 + j, SIDE)) out.push(addUnit(w, t, SIDE, mid(f.tx + 2 + i), mid(f.ty + 2 + j))); return out; }
/** A ship on the open sea, as close to (x, y) as there is room. */
function moor(w: World, t: UnitType, p: number, x: number, y: number): Unit {
  const taken = new Set([...units(w)].filter(afloat).map(u => at(w, u))); for (let r = 1; r < 40; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const n = (y + j) * w.size + x + i; if (Math.max(Math.abs(i), Math.abs(j)) === r && isSea(w, n) && !taken.has(n) && !(i & 1) && !(j & 1)) return addUnit(w, t, p, mid(x + i), mid(y + j)); } throw new Error('no sea');
}
/** Runs and collects what Rome is told. */
const listen = (s: Sim, n: number, stop: (e: SimEvent) => boolean = () => false): (SimEvent & { tick: number })[] => { const out: (SimEvent & { tick: number })[] = []; for (let i = 0; i < n; i++) { s.tick(); for (const e of s.world.events) { out.push({ ...e, tick: s.world.tick }); if (stop(e)) return out; } } return out; };
const fleets = (es: readonly SimEvent[]): Extract<SimEvent, { type: 'fleet' }>[] => es.flatMap(e => (e.type === 'fleet' ? [e] : []));
const war = (w: World, gone = 0): void => { Object.assign(w.europe!.punic!, { war: 0, next: 0, gone }); };

describe('Carthage', { timeout: 60000 }, () => {
  it('lives at its real place, across the sea from everyone else, and only in new worlds', () => {
    for (const seed of [1, 2, 3, 4]) {
      const w = new Sim({ seed, ai: NEW, europe: true }).world, f = forum(w, SIDE), [x, y] = TOWNS.carthaginians; expect(Math.hypot(f.tx - x, f.ty - y)).toBeLessThan(12); expect(placeName(f.town!.place)).toBe('Carthago'); expect(w.europe!.punic!.side).toBe(SIDE); expect(w.europe!.warband.side).toBe(SIDE + 1); expect(w.players[SIDE]!.side).toBe('punic');
      const lands = [...w.players.keys()].slice(0, SIDE).map(p => land(w, forum(w, p))); expect(new Set(lands).size).toBe(1); expect(land(w, f)).not.toBe(lands[0]); expect(w.europe!.rivals[SIDE]).toBeNull(); expect(w.europe!.rivals.slice(0, SIDE)).not.toContain(SIDE);
      let trees = 0; for (const e of w.entities.values()) if (e.kind === 'node' && e.type === 'tree' && Math.hypot(e.tx - f.tx, e.ty - f.ty) < 40) trees++; expect(trees).toBeGreaterThan(250);
    }
    const old = new Sim({ seed: 1, ai: NEW.slice(0, 11), europe: true }).world; expect(old.europe!.peoples).toEqual(PEOPLES.slice(0, 10).map(p => p.id)); expect(old.europe!.punic).toBeUndefined(); expect(old.players.length).toBe(12); expect(old.europe!.warband.side).toBe(11);
  });
  it('an old world opens, runs and is saved again without it', () => {
    const a = new Sim({ seed: 3, ai: NEW.slice(0, 11), europe: true }); run(a, 400); const m = readSnapshot(JSON.parse(JSON.stringify(takeSnapshot(a.world, a.config, []))))!, b = new Sim(m.config, m); run(a, 400); run(b, 400); expect(b.hash()).toBe(a.hash()); expect(b.world.europe!.punic).toBeUndefined();
  });
  it('goes to war when Rome enters the Early Republic or lands on its side of the sea, and not before', () => {
    const calm = carthage({ warships: 4 }); expect(listen(calm.s, 400).some(e => e.type === 'punicWar')).toBe(false); expect(calm.w.europe!.rivals[SIDE]).toBeNull();
    const era = carthage(); era.w.players[0]!.level = 3; expect(listen(era.s, 120).filter(e => e.type === 'punicWar').length).toBe(1); chooseRivals(era.w); expect(era.w.europe!.rivals[SIDE]).toBe(0); expect(era.w.europe!.punic!.next).toBeGreaterThan(era.w.tick + AI_LEVELS[1].waveGap);
    for (const [x, y] of [WEST, SARDINIA, [TOWNS.carthaginians[0] + 20, TOWNS.carthaginians[1] + 14]] as const) { const c = carthage(), [tx, ty] = room(c.w, 'harbor', x, y, 30); addUnit(c.w, 'villager', 0, mid(tx + 1), mid(ty + 1)); expect(listen(c.s, 120).some(e => e.type === 'punicWar'), `${x}, ${y}`).toBe(true); }
    const home = carthage(); addUnit(home.w, 'villager', 0, mid(home.rome.tx + 1), mid(home.rome.ty + 5)); moor(home.w, 'transport', 0, 330, 380); expect(listen(home.s, 120).some(e => e.type === 'punicWar')).toBe(false);
  });
  it('raids the ships of Rome, and tells so 90 seconds ahead with the coast', () => {
    const { s, w, rome } = carthage({ warships: 6 }); const prey = moor(w, 'transport', 0, rome.tx + 3, rome.ty + 12), hp = prey.hp; war(w); const first = listen(s, 200, e => e.type === 'fleet'), e = fleets(first)[0]!; expect(e).toMatchObject({ on: 0, kind: 'raid', ticks: 90 * 20, x: tileOf(prey.x), y: tileOf(prey.y) }); expect(placeName(e.place)).toMatch(/Ostia|Antium|Rome/); expect(e.size).toBe(raidSize(w));
    const c = w.europe!.punic!, v = c.venture!; expect(v.leave - w.tick).toBeGreaterThan(90 * 20 - 3); while (w.tick < v.leave - 1) { s.tick(); expect(fleet(w).every(u => u.order?.kind !== 'move')).toBe(true); } expect(prey.hp).toBe(hp);
    const then = listen(s, 2400); expect(fleets(then).map(f => f.ticks)).toEqual([0]); expect(then.some(f => (f.type === 'captured' && f.owner === 0) || (f.type === 'sunk' && f.owner === 0))).toBe(true); expect(fleet(w).length).toBe(6);
    // Nothing is left to raid, so everyone goes home, and the next venture is a good while off.
    expect(c.venture).toBeNull(); expect(c.next).toBeGreaterThan(w.tick); run(s, 1600); for (const u of fleet(w)) expect(Math.hypot(tileOf(u.x) - forum(w, SIDE).tx, tileOf(u.y) - forum(w, SIDE).ty)).toBeLessThan(FLEET.reach);
  });
  it('does not raid a Rome without ships, and always keeps a ship at home', () => {
    const none = carthage({ warships: 6 }); war(none.w); expect(fleets(listen(none.s, 300))).toEqual([]); expect(none.w.europe!.punic!.gone).toBe(1);
    const few = carthage({ warships: 3 }); moor(few.w, 'transport', 0, few.rome.tx + 3, few.rome.ty + 12); few.rome.town!.store = goods(1e6); expect(raidSize(few.w)).toBeGreaterThan(9); war(few.w); expect(fleets(listen(few.s, 200))[0]!.size).toBe(2); const alone = carthage({ warships: 1 }); moor(alone.w, 'transport', 0, alone.rome.tx + 3, alone.rome.ty + 12); war(alone.w); expect(fleets(listen(alone.s, 500))).toEqual([]);
  });
  it('comes in greater numbers the richer Rome is, but never with more than it has', () => {
    const { s, w, rome } = carthage({ warships: 30, soldiers: 60, transports: 6 }), poor = [raidSize(w), landingSize(w)] as const; expect(poor).toEqual([FLEET.warships.least, FLEET.soldiers.least]); rome.town!.store = goods(FLEET.warships.perGoods * 3); expect(raidSize(w)).toBe(poor[0] + 3); expect(landingSize(w)).toBe(poor[1] + (FLEET.warships.perGoods * 3) / FLEET.soldiers.perGoods);
    rome.town!.store = goods(1e7); expect([raidSize(w), landingSize(w)]).toEqual([FLEET.warships.most, FLEET.soldiers.most]); war(w, 2); const e = fleets(listen(s, 200))[0]!; expect(e.kind).toBe('landing'); expect(e.size).toBe(30); // Half of the army stays at home.
  });
  it('lands an army on the coast, away from walls and towers, which fights there and goes home when its time is up', () => {
    const { s, w, rome } = carthage({ warships: 4, soldiers: 40, transports: 3 }), hut = addBuilding(w, 'house', 0, ...room(w, 'harbor', rome.tx + 8, rome.ty + 6), true), was = hut.hp + rome.hp; for (let i = 0; i < 90; i++) addUnit(w, 'villager', 0, mid(rome.tx + (i % 9) - 2), mid(rome.ty - 3)); war(w, 2);
    const es = listen(s, 200, e => e.type === 'fleet'), e = fleets(es)[0]!, v = w.europe!.punic!.venture!; expect(e.kind).toBe('landing'); expect(e.ticks).toBe(1800); expect(e.size).toBeGreaterThan(FLEET.soldiers.least); expect(Math.hypot(e.x - rome.tx, e.y - rome.ty)).toBeGreaterThanOrEqual(FLEET.off - 1); expect(landOf(w, e.y * w.size + e.x)).toBe(land(w, rome));
    while (w.tick < v.leave - 1) s.tick(); expect(mine(w).every(u => !bears(u) || !u.order)).toBe(true); const ashore = (): number => mine(w).filter(u => bears(u) && landOf(w, at(w, u)) === land(w, rome)).length; for (let i = 0; i < 3000 && ashore() < e.size; i++) s.tick(); expect(ashore()).toBe(e.size); expect(folk(w)).toBe(40);
    for (let i = 0; i < 1800 && hut.hp + rome.hp >= was; i++) s.tick(); expect(hut.hp + rome.hp).toBeLessThan(was); rome.hp = 1e6; for (const u of [...units(w, 0)]) if (!afloat(u)) removeEntity(w, u); v.until = w.tick; const n = folk(w); run(s, 5000); expect(w.europe!.punic!.venture).toBeNull(); expect(ashore()).toBe(0); expect(folk(w)).toBeGreaterThan(n - 12); expect(folk(w)).toBeGreaterThan(20);
  });
  it('an army that meets defenders on the beach fights them there', () => {
    const { s, w } = carthage({ warships: 4, soldiers: 60, transports: 4 }); forum(w, 0).town!.store = goods(12000); war(w, 2); const e = fleets(listen(s, 200))[0]!; const spots: [number, number][] = []; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) if (canPlace(w, 'road', e.x + i, e.y + j, 0)) spots.push([e.x + i, e.y + j]); expect(spots.length).toBeGreaterThan(15); for (const [x, y] of spots.slice(0, 20)) addUnit(w, 'hastatus', 0, mid(x), mid(y));
    run(s, 5400); expect([...units(w, 0)].filter(bears).length).toBeLessThan(20); expect(w.players[0]!.stats.lost + w.players[SIDE]!.stats.lost).toBeGreaterThan(8); expect(mine(w).some(u => u.order?.kind === 'cross' || u.aboard) && w.europe!.punic!.venture === null && w.tick > 20000).toBe(false);
  });
  it('sails for Rome only outside winter', () => {
    const { s, w, rome } = carthage({ warships: 6 }); moor(w, 'transport', 0, rome.tx + 3, rome.ty + 12); while (!stormy(w)) w.tick += 20; war(w); expect(fleets(listen(s, 600))).toEqual([]); while (stormy(w)) w.tick += 20; expect(fleets(listen(s, 600)).length).toBe(1);
  });
  it('has peace for a while when more than half of its fleet is gone, and says so', () => {
    const { s, w, rome } = carthage({ warships: 8, soldiers: 4 }); moor(w, 'transport', 0, rome.tx + 3, rome.ty + 12); w.europe!.punic!.war = 0; w.europe!.punic!.next = 1e6; run(s, 40); const c = w.europe!.punic!; expect(c.most).toBe(8); const ships = fleet(w); for (const u of ships.slice(0, 4)) damage(w, u, 1e6, 0); expect(listen(s, 40).some(e => e.type === 'broken')).toBe(false);
    c.next = 0; c.venture = null; damage(w, ships[4]!, 1e6, 0); const es = listen(s, 40); expect(es.filter(e => e.type === 'broken').length).toBe(1); expect(c.next).toBeGreaterThanOrEqual(w.tick + c.gap * FLEET.peace - 60); expect(fleets(listen(s, 1200))).toEqual([]);
  });
  it('pays for every harbor, ship, soldier and settler', () => {
    const poor = carthage(); crew(poor.w, 'villager', 6); poor.w.players[0]!.level = 3; for (const n of [...poor.w.entities.values()]) if (n.kind === 'node') n.amount = 0; run(poor.s, 1200); expect(fleet(poor.w).length + mine(poor.w).filter(afloat).length).toBe(0); expect(folk(poor.w)).toBe(6);
    const { s, home, harbor } = carthage({ level: 3 }); home.town!.store = goods(1000, 1000, 1000, 1000); run(s, 102); expect(harbor.queue.map(q => q.type)).toEqual(['transport']); expect(home.town!.store.wood).toBe(1000 - UNITS.transport.cost.wood!); expect(home.town!.store.gold).toBeLessThanOrEqual(1000 - UNITS.transport.cost.gold!);
    // In a whole world nobody appears whom nobody trained, wherever they are.
    const a = new Sim({ seed: 2, ai: NEW, europe: true, startEra: 3 }), v = a.world; let n = folk(v) + mine(v).filter(afloat).length, worth = 0; const yard = (): number => [...buildings(v, SIDE)].filter(b => b.type === 'harbor' || b.type === 'townCenter').length; let sites = yard();
    for (let i = 0; i < 9000; i++) { const before = sum(wealth(v, SIDE)); a.tick(); const trained = v.events.filter(e => e.type === 'trained' && e.owner === SIDE).length, now = folk(v) + mine(v).filter(afloat).length, more = yard(); expect(now).toBeLessThanOrEqual(n + trained); if (more > sites) expect(sum(wealth(v, SIDE))).toBeLessThan(before - 100); worth += trained; n = now; sites = more; } expect(worth).toBeGreaterThan(10); expect(sites).toBeGreaterThan(1);
  });
  it('never puts a harbor on a shore that a wood shuts off', () => {
    const { s, w, home, harbor } = carthage({ rich: true }), [x, y] = [harbor.tx, harbor.ty]; crew(w, 'villager', 6); removeEntity(w, harbor); for (let j = -2; j <= 4; j++) for (let i = -2; i <= 4; i++) if (Math.max(Math.abs(i - 1), Math.abs(j - 1)) === 3 && canPlace(w, 'road', x + i, y + j, SIDE)) addNode(w, 'tree', x + i, y + j); expect(canPlace(w, 'harbor', x, y, SIDE)).toBe(true);
    const yard = (): Building | undefined => [...buildings(w, SIDE)].find(b => b.type === 'harbor'); for (let i = 0; i < 4000 && !yard()?.complete; i++) s.tick(); expect(yard()?.complete).toBe(true); expect([yard()!.tx, yard()!.ty]).not.toEqual([x, y]); expect(landOf(w, yard()!.ty * w.size + yard()!.tx)).toBe(land(w, home));
  });
  it('marches on the closest building of Rome when nobody comes to meet it', () => {
    const { s, w, rome } = carthage({ warships: 4, soldiers: 40, transports: 3 }), was = rome.hp; war(w, 2); listen(s, 200); const v = w.europe!.punic!.venture!; expect(v.kind).toBe('landing');
    while (rome.hp === was && w.tick < v.leave + FLEET.away) s.tick(); expect(rome.hp).toBeLessThan(was);
  });
  it('is nobody\'s rival on land across the sea, and has none before the war', () => {
    const w = new Sim({ seed: 4, ai: NEW, europe: true }).world; chooseRivals(w); const r = w.europe!.rivals; expect(r[SIDE] ?? null).toBeNull(); for (const [p, t] of r.entries()) if (p !== SIDE) expect(t).not.toBe(SIDE);
    const greeks = PEOPLES.findIndex(p => p.id === 'greeks') + 1; for (let p = 0; p < SIDE; p++) if (p !== greeks) defeat(w, p); chooseRivals(w); expect(w.europe!.rivals[greeks] ?? null).toBeNull(); // Not even when nobody else is left.
  });
  it('lands with a cross-section of its army, not only with those who have served longest', () => {
    const { s, w, home } = carthage({ warships: 4, transports: 3 }), k = crew(w, 'slinger', 20).length + crew(w, 'libyan', 20).length + crew(w, 'numidian', 20).length; expect(k).toBe(60); war(w, 2); listen(s, 200); const v = w.europe!.punic!.venture!; expect(v.kind).toBe('landing');
    while (!v.sent) s.tick(); run(s, 2); const who = mine(w).filter(u => bears(u) && u.order?.kind === 'cross'), count = (t: UnitType): number => who.filter(u => u.type === t).length; expect(who.length).toBe(v.size); expect(home.hp).toBeGreaterThan(0);
    for (const t of ['slinger', 'libyan', 'numidian'] as const) expect(Math.abs(count(t) - v.size / 3)).toBeLessThan(2);
  });
  it('counts an elephant as four men, so that an army full of them is no larger blow', () => {
    const { s, w } = carthage({ warships: 4, transports: 4 }); crew(w, 'elephant', 20); crew(w, 'libyan', 20); war(w, 2); listen(s, 200); const v = w.europe!.punic!.venture!, told = v.size; expect(v.kind).toBe('landing');
    while (!v.sent) s.tick(); run(s, 2); const who = mine(w).filter(u => bears(u) && u.order?.kind === 'cross'), beasts = who.filter(u => u.type === 'elephant').length; expect(beasts).toBeGreaterThan(0); expect(who.length).toBe(v.size); expect(beasts * FLEET.beast + who.length - beasts).toBeLessThanOrEqual(told); expect(who.length).toBeGreaterThan(1);
  });
  it('keeps its Transports for an army that it has told of, and goods wait until that has sailed', () => {
    const { s, w, home } = carthage({ warships: 4, soldiers: 40, transports: 2 }), [x, y] = room(w, 'townCenter', 372, 372), far = addBuilding(w, 'townCenter', SIDE, x, y, true); expect(landOf(w, (y + 4) * w.size + x + 1)).not.toBe(land(w, home)); war(w, 2); listen(s, 200, e => e.type === 'fleet'); const v = w.europe!.punic!.venture!; expect(v.kind).toBe('landing');
    home.town!.quay = [{ to: far.id, goods: goods(3000), found: true, wait: 0 }]; const carries = (): boolean => mine(w).some(u => u.order?.kind === 'freight'); while (!v.sent) { s.tick(); expect(carries()).toBe(false); } expect(w.tick).toBeLessThan(v.leave + 40); expect(home.town!.quay!.length).toBe(1);
    let landed = 0, took = false; for (let i = 0; i < 9000 && !(landed && took); i++) { s.tick(); took ||= carries(); landed += w.events.filter(e => e.type === 'landed' && e.owner === SIDE).length; } expect(landed).toBeGreaterThan(0); expect(took).toBe(true);
  });
  it('waits for ships that are still out when an army is to sail, but not for ever', () => {
    for (const back of [true, false]) {
      const { s, w } = carthage({ warships: 4, soldiers: 40, transports: 2 }); war(w, 2); listen(s, 200, e => e.type === 'fleet'); const v = w.europe!.punic!.venture!; while (w.tick < v.leave - 5) s.tick(); const boats = mine(w).filter(u => u.type === 'transport'); for (const b of boats) b.load = goods(10);
      run(s, 400); expect(v.sent).toBe(false); expect(w.europe!.punic!.venture).toBe(v); if (back) { for (const b of boats) delete b.load; run(s, 40); expect(v.sent).toBe(true); expect(mine(w).some(u => bears(u) && u.order?.kind === 'cross')).toBe(true); } else { run(s, FLEET.late); expect(w.europe!.punic!.venture).toBeNull(); }
    }
  });
  it('never lands under a tower', () => {
    const { s, w } = carthage({ warships: 4, soldiers: 40, transports: 3 }), c = w.europe!.punic!, seen = new Set<string>();
    for (let i = 0; i < 2; i++) {
      c.venture = null; war(w, 2); const e = fleets(listen(s, 200, e => e.type === 'fleet'))[0]!; expect(e.kind).toBe('landing');
      for (const b of buildings(w, 0)) if (b.type === 'tower' || b.type === 'townCenter') expect(Math.hypot(e.x - b.tx - 1, e.y - b.ty - 1)).toBeGreaterThanOrEqual(FLEET.off); seen.add(`${e.x},${e.y}`);
      addBuilding(w, 'tower', 0, ...room(w, 'tower', e.x, e.y), true); // The next one has to look elsewhere.
    }
    expect(seen.size).toBe(2);
  });
  it('settles in the west of Sicily and on Sardinia, builds harbors there, and its ships bring the goods home', () => {
    const { s, w, home } = carthage({ transports: 2, rich: true, soldiers: 10 }); crew(w, 'villager', 20); let sent = 0; for (let i = 0; i < 14400 && sent < 2; i++) { s.tick(); sent += w.events.filter(e => e.type === 'delivered' && e.owner === SIDE && e.place === home.town!.place).length; }
    const towns = [...forums(w, SIDE)], lands = towns.map(b => land(w, b)); expect(towns.length).toBe(3); expect(new Set(lands).size).toBe(3); expect(sent).toBe(2); for (const b of towns.slice(1)) expect([...buildings(w, SIDE)].some(h => h.type === 'harbor' && h.complete && landOf(w, h.ty * w.size + h.tx) === land(w, b))).toBe(true);
  });
  it('leaves an island alone where somebody else has a town', () => {
    const { s, w } = carthage({ transports: 2, rich: true, soldiers: 10 }); crew(w, 'villager', 20); w.players[0]!.level = 2; for (const [x, y] of [WEST, SARDINIA]) addBuilding(w, 'townCenter', 0, ...room(w, 'townCenter', x, y, 30), true); run(s, 4000); expect([...buildings(w, SIDE)].filter(b => b.type === 'townCenter').length).toBe(1);
  });
  it('can be robbed: whoever takes a ship with goods has the goods', () => {
    const { s, w, harbor } = carthage(); const t = moor(w, 'transport', SIDE, harbor.tx, harbor.ty), h = moor(w, 'trireme', 0, tileOf(t.x) + 6, tileOf(t.y)); t.load = goods(0, 0, 200, 0); s.tick([{ player: 0, type: 'attack', units: [h.id], target: t.id } as Command]); for (let i = 0; i < 1200 && t.owner !== 0; i++) { h.hp = 300; s.tick(); } expect(t.owner).toBe(0); expect(t.load?.gold).toBe(200);
  });
  it('can be taken: Rome gets the city, and the war at sea is over', () => {
    const { s, w, home } = carthage({ warships: 4 }); moor(w, 'transport', 0, forum(w, 0).tx + 3, forum(w, 0).ty + 12); war(w); run(s, 40); expect(w.europe!.punic!.venture).not.toBeNull(); damage(w, home, 1e6, addUnit(w, 'hastatus', 0, mid(home.tx + 1), mid(home.ty + 5)).id); s.tick(); expect(home.owner).toBe(0); expect(w.players[SIDE]!.out).toBe(true); run(s, 60); expect(w.europe!.punic!.venture).toBeNull(); expect(fleets(listen(s, 2400))).toEqual([]);
    const b = carthage({ warships: 4 }); war(b.w); defeat(b.w, 0); expect(fleets(listen(b.s, 400))).toEqual([]);
  });
  it('a world saved in the middle of a landing goes on in the same way, and replays', () => {
    const { s: a, w } = carthage({ warships: 4, soldiers: 40, transports: 3 }); forum(w, 0).town!.store = goods(9000); war(w, 2); while (!mine(w).some(u => u.aboard) && w.tick < 9000) a.tick(); expect(w.europe!.punic!.venture!.sent).toBe(true); const text = JSON.stringify(takeSnapshot(w, a.config, [])); a.restart(text); const m = readSnapshot(JSON.parse(text))!, b = new Sim(m.config, m); expect(b.hash()).toBe(a.hash()); run(a, 1500); run(b, 1500); expect(b.hash()).toBe(a.hash()); expect(Sim.fromReplay(JSON.parse(JSON.stringify(a.replay()))).hash()).toBe(a.hash());
    const c = w.europe!.punic!, h = a.hash(); c.venture ??= { kind: 'raid', x: 1, y: 1, place: 1, size: 1, leave: 1, until: 1, sent: false }; const h2 = a.hash(); expect(h2 === h).toBe(!!m.world.europe!.punic!.venture && h2 === h); for (const k of ['war', 'gap', 'next', 'gone', 'most'] as const) { const was = c[k]!; c[k] = was + 1; expect(a.hash(), k).not.toBe(h2); c[k] = was; } for (const k of ['x', 'y', 'place', 'size', 'leave', 'until'] as const) { c.venture[k]++; expect(a.hash(), k).not.toBe(h2); c.venture[k]--; } expect(a.hash()).toBe(h2);
  });
  it('a damaged save is refused', () => {
    const { s, w } = carthage({ warships: 4 }); moor(w, 'transport', 0, forum(w, 0).tx + 3, forum(w, 0).ty + 12); war(w); run(s, 40); const text = JSON.stringify(takeSnapshot(w, s.config, [])), bad = (f: (p: Record<string, unknown> & { venture: Record<string, unknown> }) => void): unknown => { const d = JSON.parse(text); f(d.world.europe.punic); return readSnapshot(d); }; expect(bad(() => {})).not.toBeNull();
    for (const f of [p => { p['side'] = 0; }, p => { p['side'] = 99; }, p => { p['gap'] = 0; }, p => { p['next'] = 'soon'; }, p => { p['war'] = -1; }, p => { p['most'] = 1.5; }, p => { p.venture['kind'] = '<b>'; }, p => { p.venture['x'] = 99999; }, p => { p.venture['place'] = -1; }, p => { p.venture['sent'] = 1; }, p => { p.venture['until'] = null; }] as Parameters<typeof bad>[0][]) expect(bad(f), String(f)).toBeNull();
  });
});

describe('the small fleets', { timeout: 60000 }, () => {
  it('Etruscans, Greeks, Illyrians and Macedonians build a few triremes and stay at home', () => {
    expect(PEOPLES.filter(p => p.ships).map(p => p.id).sort()).toEqual(['etruscans', 'greeks', 'illyrians', 'macedonians']); const s = new Sim({ seed: 1, ai: NEW, europe: true, startEra: 3 }), w = s.world, p = PEOPLES.findIndex(q => q.id === 'greeks') + 1, f = forum(w, p); w.players.forEach((q, i) => { if (i !== p) q.ai = null; }); for (let i = 0; i < 12000; i++) { if (i % 200 === 0) for (const r of ['food', 'wood', 'gold', 'stone'] as const) f.town!.store[r] = Math.max(f.town!.store[r], 900); s.tick(); }
    const ships = fleet(w, p), h = [...buildings(w, p)].find(b => b.type === 'harbor')!; expect(ships.map(u => u.type)).toEqual(['trireme', 'trireme', 'trireme']); expect(mine(w, p).some(u => u.type === 'transport')).toBe(false); for (const u of ships) expect(Math.hypot(tileOf(u.x) - h.tx, tileOf(u.y) - h.ty)).toBeLessThan(FLEET.home);
    // They strike whoever comes close, and let those go who stay away.
    const far = moor(w, 'transport', 0, 330, 380), whole = far.hp; for (const u of ships) u.hp = UNITS.trireme.hp; const u = ships[0]!, near = moor(w, 'transport', 0, tileOf(u.x) + 4, tileOf(u.y)); expect(Math.hypot(near.x - u.x, near.y - u.y)).toBeLessThan(SEAFIGHT.guard * ONE); run(s, 600); expect(w.entities.get(near.id) === undefined || near.owner === p).toBe(true); expect(far.hp).toBe(whole);
  });
});
