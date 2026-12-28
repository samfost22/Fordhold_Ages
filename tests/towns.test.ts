import { describe, expect, it } from 'vitest';
import type { Command } from '../src/sim/commands';
import { BUILDINGS, CART, FOUNDING, TECHS, UNITS } from '../src/sim/data';
import { PEOPLES } from '../src/sim/europe';
import { PLACES, TOWNS } from '../src/sim/europeMap';
import { hashWorld } from '../src/sim/math';
import { footway } from '../src/sim/routes';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { damage } from '../src/sim/systems/combat';
import { forums, placeName, storeAt, storeOf, sum, townOf, wealth } from '../src/sim/towns';
import { ONE, RESOURCES, type Building, type PlayerId, type Stock, type Unit, type World } from '../src/sim/types';
import { maxHp } from '../src/sim/upgrades';
import { addBuilding, addUnit, buildings, canPlace, distanceTo, population, removeEntity, units } from '../src/sim/world';
import { field, mid, run } from './helpers';

/** The living Europe with nobody in it but the towns, so that every single thing can be counted. */
function europe(seed = 1): Sim {
  const s = new Sim({ seed, ai: [false, ...PEOPLES.map(() => true)], europe: true }), w = s.world; for (const u of [...units(w)]) removeEntity(w, u); for (const p of w.players) { p.ai = null; p.vis.fill(1); } w.europe!.warband.next = 1e9; return s;
}
/** The name of the chief town of a side. */
const chief = (w: World, p: PlayerId): string => PLACES[Object.keys(TOWNS).indexOf(p ? w.europe!.peoples[p - 1]! : 'rome')]![0];
const goods = (food: number, wood = 0, gold = 0, stone = 0): Stock => ({ food, wood, gold, stone });
const forum = (w: World, p: PlayerId): Building => forums(w, p).next().value!;
const store = (b: Building): Stock => b.town!.store;
/** A spot for a further Forum on the land around `a`, at least `far` tiles away on foot. */
function spot(w: World, a: Building, far: number, p = 0): [number, number] {
  for (let r = FOUNDING.apart; r < 120; r++) for (let y = a.ty - r; y <= a.ty + r; y++) for (let x = a.tx - r; x <= a.tx + r; x += Math.abs(y - a.ty) === r ? 1 : 2 * r) {
    const way = canPlace(w, 'townCenter', x, y, p) ? footway(w, (a.ty + 4) * w.size + a.tx + 1, (y + 4) * w.size + x + 1) : null; if (way !== null && way >= far * 1000 && way < (far + 60) * 1000) return [x, y];
  }
  throw new Error('no room');
}
const second = (w: World, far = 30): Building => addBuilding(w, 'townCenter', 0, ...spot(w, forum(w, 0), far), true);
/** Everything there is: in all stores, and on all carts. */
const all = (w: World): number => w.players.reduce((n, _, p) => n + sum(wealth(w, p)), 0) + [...units(w)].reduce((n, u) => n + (u.load ? sum(u.load) : 0), 0);
const carts = (w: World): Unit[] => [...units(w)].filter(u => u.type === 'cart');
/** Runs until nobody has a cart any more and says whether anything was ever gained or lost on the way. */
function arrive(s: Sim, most = 6000): boolean { const n = all(s.world); let ok = true; for (let i = 0; i < most && carts(s.world).length; i++) { s.tick(); ok &&= all(s.world) === n; } return ok && !carts(s.world).length; }
const events = (s: Sim, commands: Command[] = []): string[] => { s.tick(commands); return s.world.events.map(e => (e.type === 'rejected' ? e.reason : e.type)); };

describe('every town has a store of its own', { timeout: 60000 }, () => {
  it('what is gathered, built and trained belongs to the closest town', () => {
    const s = europe(), w = s.world, rome = forum(w, 0), b = second(w); expect(store(b)).toEqual(goods(0)); expect(w.players[0]!.stock).toEqual(goods(0)); expect(store(rome).food).toBeGreaterThan(0);
    store(rome).food = store(b).food = 1000; const near = addUnit(w, 'villager', 0, mid(b.tx + 1), mid(b.ty + 5)); near.carry = { resource: 'wood', amount: 7 }; const was = { ...store(rome) };
    s.tick([{ player: 0, type: 'dropOff', units: [near.id] }]); run(s, 60); expect(store(b).wood).toBe(7);
    s.tick([{ player: 0, type: 'train', building: b.id, unit: 'villager' }]); expect(b.queue.length).toBe(1); expect(store(b).food).toBe(1000 - UNITS.villager.cost.food!);
    s.tick([{ player: 0, type: 'cancel', building: b.id, index: 0 }]); expect(store(b).food).toBe(1000); expect(store(rome)).toEqual(was);
    store(b).wood = 0; store(rome).wood = 5000; let x = b.tx, y = b.ty; for (let i = -9; i < 13; i++) for (let j = -9; j < 13; j++) if (canPlace(w, 'house', b.tx + i, b.ty + j, 0, 1)) { x = b.tx + i; y = b.ty + j; }
    const house: Command = { player: 0, type: 'build', units: [near.id], building: 'house', tx: x, ty: y }; expect(events(s, [house])).toContain('Not enough wood'); store(b).wood = 100; s.tick([house]); expect(store(b).wood).toBe(100 - BUILDINGS.house.cost.wood!); expect(store(rome).wood).toBe(5000);
    const site = [...buildings(w, 0)].find(o => o.type === 'house')!; expect(townOf(w, site)).toBe(b); expect(storeOf(w, site)).toBe(store(b)); s.tick([{ player: 0, type: 'demolish', building: site.id }]); expect(store(b).wood).toBe(100);
  });
  it('soldiers in the field eat from the closest town that has any bread', () => {
    const s = europe(), w = s.world, rome = forum(w, 0), b = second(w, 40); store(rome).food = 100; store(b).food = 1; w.players[0]!.supply.fill(0);
    const u = addUnit(w, 'militia', 0, mid(b.tx - 1), mid(b.ty - 1)), meal = (): void => { for (let i = 0; i < 300; i++) { w.players[0]!.supply.fill(0); s.tick(); } }; expect(storeAt(w, 0, b.tx, b.ty)).toBe(store(b));
    meal(); expect([store(b).food, store(rome).food]).toEqual([0, 100]); meal(); expect([store(b).food, store(rome).food]).toEqual([0, 99]); expect(u.hungry).toBe(false);
  });
  it('only the oldest town saves up for the next era', () => {
    const s = europe(), w = s.world, rome = forum(w, 0), b = second(w); w.players[0]!.auto = { units: ['militia'], villagers: 0, saving: true }; const camp = (f: Building): Building => { for (let r = 4; r < 14; r++) for (let i = -r; i <= r; i++) for (const [x, y] of [[f.tx + i, f.ty + r], [f.tx + r, f.ty + i], [f.tx + i, f.ty - r], [f.tx - r, f.ty + i]] as const) if (canPlace(w, 'barracks', x, y, 0)) return addBuilding(w, 'barracks', 0, x, y, true); throw new Error('no room'); };
    const a = camp(rome), c = camp(b), cost = TECHS.era2.cost; for (const f of [rome, b]) f.town!.store = goods(cost.food!, cost.wood!, cost.gold ?? 0, cost.stone ?? 0); expect(townOf(w, a)).toBe(rome); expect(townOf(w, c)).toBe(b); run(s, 40); expect(a.queue.length).toBe(0); expect(c.queue.length).toBeGreaterThan(0);
  });
  it('outside the living Europe there is one store as before', () => { const w = field().world, b = townCenterOf(w); expect(b.town).toBeUndefined(); expect(storeOf(w, b)).toBe(w.players[0].stock); expect(storeAt(w, 0, 5, 5)).toBe(w.players[0].stock); });
});
const townCenterOf = (w: World): Building => [...buildings(w, 0)].find(b => b.type === 'townCenter')!;

describe('founding a town', { timeout: 60000 }, () => {
  it('waits for the Kingdom, keeps away from other Forums, and the closest town pays', () => {
    const s = europe(), w = s.world, rome = forum(w, 0), [tx, ty] = spot(w, rome, 30), v = addUnit(w, 'villager', 0, mid(tx - 1), mid(ty - 1)), found: Command = { player: 0, type: 'build', units: [v.id], building: 'townCenter', tx, ty }; rome.town!.store = goods(500, 500, 500, 500);
    expect(events(s, [found])).toContain('Needs the Kingdom era'); w.players[0]!.level = 2; const [cx, cy] = [rome.tx + FOUNDING.apart - 1, rome.ty]; expect(canPlace(w, 'townCenter', cx, cy, 0)).toBe(false); expect(events(s, [{ ...found, tx: cx, ty: cy } as Command])).toContain('Too close to another Forum');
    const etruscan = forum(w, 2); expect(canPlace(w, 'townCenter', etruscan.tx, etruscan.ty - 12, 0)).toBe(false);
    s.tick([found]); const b = [...buildings(w, 0)].find(o => o.type === 'townCenter' && o !== rome)!; expect(sum(store(rome))).toBe(2000 - sum(BUILDINGS.townCenter.cost)); expect([...forums(w, 0)].length).toBe(1); expect(store(b)).toEqual(goods(0));
    // Not finished yet, so it is no town that pays, and it can still be called off.
    expect(storeAt(w, 0, tx, ty)).toBe(store(rome)); s.tick([{ player: 0, type: 'demolish', building: b.id }]); expect(sum(store(rome))).toBe(2000); s.tick([found]); const c = [...buildings(w, 0)].find(o => o.type === 'townCenter' && o !== rome)!; for (let i = 0; i < 6000 && !c.complete; i++) s.tick(); expect(c.complete).toBe(true); expect(storeAt(w, 0, tx, ty)).toBe(store(c));
    s.tick([{ player: 0, type: 'demolish', building: c.id }]); expect(w.entities.has(c.id)).toBe(true);
  });
  it('gives every town a name of its own, that of the closest Roman place still free', () => {
    const w = europe().world; for (let p = 0; p < 11; p++) expect(placeName(forum(w, p).town!.place)).toBe(chief(w, p)); expect(chief(w, 1)).toBe('Circeii'); expect(new Set(PLACES.map(p => p[0])).size).toBe(PLACES.length);
    const a = addBuilding(w, 'townCenter', 0, 340, 296, true), b = addBuilding(w, 'townCenter', 0, 341, 300, true); expect(placeName(a.town!.place)).toBe('Capua'); expect(placeName(b.town!.place)).toBe('Neapolis');
    const c = addBuilding(w, 'townCenter', 0, 5, 5, true), d = addBuilding(w, 'townCenter', 0, 12, 5, true); expect([c, d].map(t => placeName(t.town!.place))).toEqual(['Colonia 1', 'Colonia 2']);
  });
});

describe('carts', { timeout: 60000 }, () => {
  it('take goods out of one store and into another, and nothing appears or vanishes', () => {
    for (const seed of [1, 2]) {
      const s = europe(seed), w = s.world, rome = forum(w, 0), b = second(w, 60); rome.town!.store = goods(500, 300, 200, 100); const n = all(w); s.tick([{ player: 0, type: 'send', from: rome.id, to: b.id, goods: { food: 400, wood: 230, stone: 100 } }]);
      expect(carts(w).length).toBe(3); expect(carts(w).every(c => sum(c.load!) <= CART.load)).toBe(true); expect(store(rome)).toEqual(goods(100, 70, 200, 0)); expect(all(w)).toBe(n); expect(arrive(s)).toBe(true); expect(store(b)).toEqual(goods(400, 230, 0, 100)); expect(all(w)).toBe(n);
    }
  });
  it('are refused when the order makes no sense', () => {
    const s = europe(), w = s.world, rome = forum(w, 0), b = second(w), foreign = forum(w, 2); rome.town!.store = goods(9999, 9999, 9999, 9999); const before = JSON.stringify([...w.sites.values()].map(t => t.town)), send = (from: Building, to: Building, g: object, player = 0): string[] => events(s, [{ player, type: 'send', from: from.id, to: to.id, goods: g } as Command]);
    send(rome, rome, { food: 10 }); send(rome, foreign, { food: 10 }); send(foreign, b, { food: 10 }); send(rome, b, { food: 10 }, 2); send(rome, b, {}); send(rome, b, { food: -50, wood: 100 }); send(rome, b, { food: NaN }); send(rome, b, { food: Infinity }); send(rome, b, null as never); expect(send(b, rome, { food: 1 })).toContain('Not enough food'); expect(send(rome, b, { food: 5001 })).toContain('At most 5000 at once');
    expect(carts(w).length).toBe(0); expect(JSON.stringify([...w.sites.values()].map(t => t.town))).toBe(before); send(rome, b, { food: 5000 }); expect(carts(w).length).toBe(CART.most);
  });
  it('drive home if the town they were meant for is gone, and can be sent elsewhere', () => {
    const s = europe(), w = s.world, rome = forum(w, 0), b = second(w, 60); rome.town!.store = goods(500); s.tick([{ player: 0, type: 'send', from: rome.id, to: b.id, goods: { food: 500 } }]); run(s, 400); removeEntity(w, b); expect(arrive(s)).toBe(true); expect(store(rome)).toEqual(goods(500));
    const c = second(w, 40); s.tick([{ player: 0, type: 'send', from: rome.id, to: c.id, goods: { food: 200 } }]); run(s, 200); const [u] = carts(w); s.tick([{ player: 0, type: 'stop', units: [u!.id] }]); run(s, 200); expect(carts(w).length).toBe(1); s.tick([{ player: 0, type: 'haul', units: [u!.id], to: rome.id }]); expect(arrive(s)).toBe(true); expect(store(rome)).toEqual(goods(500));
  });
  it('turn round when their goal belongs to someone else, and wait where the way is shut', () => {
    const s = europe(), w = s.world, rome = forum(w, 0), b = second(w, 60), send = (): void => { rome.town!.store = goods(500); s.tick([{ player: 0, type: 'send', from: rome.id, to: b.id, goods: { food: 500 } }]); }; send(); run(s, 100); b.owner = 1; expect(arrive(s)).toBe(true); expect(store(rome)).toEqual(goods(500)); expect(store(b)).toEqual(goods(0)); b.owner = 0;
    const fence: Building[] = []; for (let i = -2; i < 6; i++) for (let j = -2; j < 6; j++) if (i === -2 || j === -2 || i === 5 || j === 5) { const e = w.entities.get(w.occupancy[(b.ty + j) * w.size + b.tx + i]!); if (e) removeEntity(w, e); fence.push(addBuilding(w, 'wall', 0, b.tx + i, b.ty + j, true)); }
    send(); run(s, 2500); expect(carts(w).length).toBe(2); expect(store(b)).toEqual(goods(0)); for (const e of fence) removeEntity(w, e); expect(arrive(s)).toBe(true); expect(store(b)).toEqual(goods(500));
  });
  it('leave one after another', () => { const s = europe(), w = s.world, rome = forum(w, 0), b = second(w, 60); rome.town!.store = goods(1500); s.tick([{ player: 0, type: 'send', from: rome.id, to: b.id, goods: { food: 1500 } }]); const us = carts(w), at = us.map(u => u.x + u.y * 1e6), moved = (): boolean[] => us.map((u, i) => u.x + u.y * 1e6 !== at[i]); run(s, 10); expect(moved()[0]).toBe(true); expect(us[5]!.path.length).toBe(0); run(s, 120); expect(us[5]!.path.length).toBeGreaterThan(0); });
  it('need no room and no bread, and as long as one is on its way there is hope', () => {
    const s = europe(), w = s.world, rome = forum(w, 0), b = second(w, 60); rome.town!.store = goods(100); w.players[0]!.stats.lost = 1; s.tick([{ player: 0, type: 'send', from: rome.id, to: b.id, goods: { food: 100 } }]); expect(carts(w).length).toBe(1); expect(population(w, 0).used).toBe(0);
    for (let i = 0; i < 400; i++) { w.players[0]!.supply.fill(0); s.tick(); } expect(carts(w)[0]?.hungry).toBe(false); expect(w.players[0]!.out).toBe(false); expect(arrive(s)).toBe(true); run(s, 40); expect(w.players[0]!.out).toBe(false); expect(store(b).food).toBe(100); store(b).food = 0; run(s, 40); expect(w.players[0]!.out).toBe(true);
  });
  it('are faster on a road', () => {
    const time = (road: boolean): number => { const s = europe(), w = s.world, rome = forum(w, 0), b = second(w, 40); if (road) w.roads.forEach((_, t) => { if (!w.terrain[t]) w.roads[t] = 1; }); rome.town!.store = goods(10); s.tick([{ player: 0, type: 'send', from: rome.id, to: b.id, goods: { food: 10 } }]); expect(arrive(s)).toBe(true); return w.tick; };
    expect(time(true) * 1.25).toBeLessThan(time(false));
  });
});

describe('robbers', { timeout: 60000 }, () => {
  const onTheWay = (load: number): { s: Sim; w: World; rome: Building; b: Building; cart: Unit } => { const s = europe(), w = s.world, rome = forum(w, 0), b = second(w, 80); rome.town!.store = goods(load); s.tick([{ player: 0, type: 'send', from: rome.id, to: b.id, goods: { food: load } }]); run(s, 250); // Out of reach of every Forum.
    return { s, w, rome, b, cart: carts(w)[0]! }; };
  it('of a people drive the cart to their own town, and it can be won back', () => {
    const { s, w, rome, b, cart } = onTheWay(200), n = all(w), thief = addUnit(w, 'gaul', 1, cart.x + ONE, cart.y); s.tick([{ player: 1, type: 'attack', units: [thief.id], target: cart.id }]); let robbed = 0; for (let i = 0; i < 400 && cart.owner === 0; i++) { w.players[1]!.supply.fill(1); s.tick(); robbed += w.events.filter(e => e.type === 'robbed').length; expect(all(w)).toBe(n); } expect(robbed).toBe(1); expect(cart.owner).toBe(1); expect(w.players[0]!.stats.lost).toBe(0);
    removeEntity(w, thief); const guard = addUnit(w, 'gaul', 0, cart.x + ONE, cart.y); s.tick([{ player: 0, type: 'attack', units: [guard.id], target: cart.id }]); for (let i = 0; i < 400 && cart.owner === 1; i++) { w.players[0]!.supply.fill(1); s.tick(); } expect(cart.owner).toBe(0); s.tick(); expect(guard.order?.kind).not.toBe('attack'); removeEntity(w, guard); expect(arrive(s)).toBe(true); expect(sum(store(rome)) + sum(store(b))).toBe(200); expect(all(w)).toBe(n);
    const { s: s2, w: w2, cart: c2 } = onTheWay(200), m = all(w2), had = sum(wealth(w2, 1)); const g2 = addUnit(w2, 'gaul', 1, c2.x + ONE, c2.y); damage(w2, c2, 999, g2.id); removeEntity(w2, g2); expect(arrive(s2)).toBe(true); expect(sum(wealth(w2, 1))).toBe(had + 200); expect(all(w2)).toBe(m);
  });
  it('from beyond the Alps have no town and take the load with them', () => { const { w, cart } = onTheWay(200), n = all(w), { side } = w.europe!.warband, had = w.players[side]!.stock.food; damage(w, cart, 999, addUnit(w, 'gaul', side, cart.x + ONE, cart.y).id); expect(carts(w).length).toBe(0); expect(w.players[side]!.stock.food).toBe(had + 200); expect(all(w)).toBe(n); });
  it('who died before their missile hit still have friends nearby, and without any the cart gets away', () => { const { w, cart } = onTheWay(200), n = all(w); damage(w, cart, 999, 123456); expect(cart.owner).toBe(0); expect(cart.hp).toBe(1); addUnit(w, 'slinger', 3, cart.x + 4 * ONE, cart.y); damage(w, cart, 999, 123456); expect(cart.owner).toBe(3); expect(all(w)).toBe(n); });
});

describe('a Forum that falls', { timeout: 60000 }, () => {
  it('goes to a person with its houses, villagers and goods, and the beaten soldiers go home', () => {
    const s = europe(), w = s.world, f = forum(w, 1), rome = forum(w, 0); w.players[1]!.ai = { difficulty: 1, nextWave: 1e9, waves: 0, alarm: null, staging: null, recall: null }; w.players[1]!.level = 2; f.hp = 10; f.town!.store = goods(300, 200); let house: Building | null = null; for (let i = -9; i < 13 && !house; i++) for (let j = -9; j < 13 && !house; j++) if (canPlace(w, 'house', f.tx + i, f.ty + j, 1, 1)) house = addBuilding(w, 'house', 1, f.tx + i, f.ty + j, true);
    f.queue = [{ type: 'villager', progress: 5 }]; const v = addUnit(w, 'villager', 1, mid(f.tx + 1), mid(f.ty + 5)), guard = addUnit(w, 'militia', 1, mid(f.tx + 3), mid(f.ty + 5)), u = addUnit(w, 'ram', 0, mid(f.tx - 1), mid(f.ty)), n = all(w);
    damage(w, f, 999, u.id); expect(f.owner).toBe(0); expect(house!.owner).toBe(0); expect(v.owner).toBe(0); expect(w.entities.has(guard.id)).toBe(false); expect(w.players[1]!.out).toBe(true); expect(f.hp).toBe(Math.floor((maxHp(w, f) * FOUNDING.left) / 100)); expect(f.queue).toEqual([]); expect(all(w)).toBe(n + sum(UNITS.villager.cost)); expect(store(f)).toEqual(goods(300 + UNITS.villager.cost.food!, 200));
    expect(w.events.find(e => e.type === 'taken')).toMatchObject({ owner: 1, by: 0, razed: false, people: 1 }); expect([...forums(w, 0)]).toEqual([rome, f]); expect(placeName(f.town!.place)).toBe(chief(w, 1)); s.tick([{ player: 0, type: 'train', building: f.id, unit: 'villager' }]); expect(f.queue.length).toBe(1);
  });
  it('is razed by a computer side, which carries the goods home. You are out only with the last one', () => {
    const s = europe(), w = s.world, rome = forum(w, 0), b = second(w, 40), thief = forum(w, 1); b.town!.store = goods(100, 50); addUnit(w, 'villager', 0, mid(rome.tx + 1), mid(rome.ty + 5)); w.players[1]!.ai = { difficulty: 1, nextWave: 1e9, waves: 0, alarm: null, staging: null, recall: null }; const u = addUnit(w, 'gaul', 1, mid(b.tx - 1), mid(b.ty - 1)), n = all(w), had = sum(store(thief));
    damage(w, b, 1e6, u.id); expect(w.entities.has(b.id)).toBe(false); expect(sum(store(thief))).toBe(had + 150); expect(all(w)).toBe(n); expect(w.players[0]!.out).toBe(false); run(s, 40); expect(w.players[0]!.out).toBe(false);
    const left = all(w); damage(w, rome, 1e6, u.id); expect(w.players[0]!.out).toBe(true); expect(all(w)).toBe(left);
  });
  it('keeps the houses of the other towns with their owner', () => {
    const s = europe(), w = s.world, a = forum(w, 1), [x, y] = spot(w, a, 40, 1), b = addBuilding(w, 'townCenter', 1, x, y, true), near = addUnit(w, 'villager', 1, mid(a.tx + 1), mid(a.ty + 5)), far = addUnit(w, 'villager', 1, mid(b.tx + 1), mid(b.ty + 5)), guard = addUnit(w, 'militia', 1, mid(b.tx + 2), mid(b.ty + 5));
    damage(w, a, 1e6, addUnit(w, 'ram', 0, mid(a.tx - 1), mid(a.ty)).id); expect([a.owner, b.owner, near.owner, far.owner, guard.owner]).toEqual([0, 1, 0, 1, 1]); expect(w.players[1]!.out).toBe(false); expect(s.world.events.some(e => e.type === 'fallen')).toBe(false);
  });
  it('is no longer struck by those who took it', () => {
    const s = europe(), w = s.world, f = forum(w, 1); f.hp = 1; const us = [0, 1, 2, 3].map(i => addUnit(w, 'hastatus', 0, mid(f.tx + i), mid(f.ty + 4))), slinger = addUnit(w, 'slinger', 0, mid(f.tx + 1), mid(f.ty + 8)); s.tick([{ player: 0, type: 'attack', units: [...us, slinger].map(u => u.id), target: f.id }]); run(s, 200); expect(f.owner).toBe(0); expect(f.hp).toBe(Math.floor((maxHp(w, f) * FOUNDING.left) / 100)); expect(us.every(u => u.order?.kind !== 'attack')).toBe(true); expect(distanceTo(us[0]!.x, us[0]!.y, f)).toBeLessThan(4 * ONE);
    const g = forum(w, 2), left = Math.floor((maxHp(w, g) * FOUNDING.left) / 100); for (let i = 0; i < 8; i++) addUnit(w, 'slinger', 0, mid(g.tx + i - 2), mid(g.ty + 6)); s.tick([{ player: 0, type: 'attack', units: [...units(w, 0)].slice(-8).map(u => u.id), target: g.id }]); g.hp = 1e6; for (let i = 0; i < 100 && w.projectiles.filter(p => p.target === g.id).length < 4; i++) s.tick(); expect(w.projectiles.length).toBeGreaterThan(3);
    damage(w, g, 1e7, us[0]!.id); expect(g.owner).toBe(0); run(s, 100); expect(g.hp).toBe(left);
  });
});

describe('saving towns and carts', { timeout: 60000 }, () => {
  const playing = (): Sim => { const s = new Sim({ seed: 3, ai: [false, ...PEOPLES.map(() => true)], europe: true }), w = s.world; w.players[0]!.vis.fill(1); const rome = forum(w, 0), b = second(w, 60); rome.town!.store = goods(900, 500, 100, 100); s.restart(JSON.stringify(takeSnapshot(w, s.config, []))); s.tick([{ player: 0, type: 'send', from: rome.id, to: b.id, goods: { food: 600, gold: 50 } }]); run(s, 200); return s; };
  const copy = (s: Sim): Record<string, never> => JSON.parse(JSON.stringify(takeSnapshot(s.world, s.config, []))) as Record<string, never>;
  it('a loaded world and a replay go on exactly alike', () => { const s = playing(), back = readSnapshot(copy(s))!, twin = new Sim(back.config, back); expect(carts(twin.world).length).toBe(3); run(s, 1200); run(twin, 1200); expect(twin.hash()).toBe(s.hash()); expect(Sim.fromReplay(s.replay()).hash()).toBe(s.hash()); });
  it('every number counts in the fingerprint', () => { const s = playing(), w = s.world, f = forum(w, 0), h = hashWorld(w), [c] = carts(w), try1 = (change: () => void, undo: () => void): void => { change(); expect(hashWorld(w)).not.toBe(h); undo(); expect(hashWorld(w)).toBe(h); }; for (const r of RESOURCES) { try1(() => { f.town!.store[r]++; }, () => { f.town!.store[r]--; }); try1(() => { c!.load![r]++; }, () => { c!.load![r]--; }); } try1(() => { f.town!.place = 50; }, () => { f.town!.place = 0; }); const o = c!.order as { to: number }, to = o.to; try1(() => { o.to = f.id; }, () => { o.to = to; }); });
  it('damaged goods are refused', () => {
    type Raw = { world: { entities: (Unit | Building)[] } }; const s = playing(), broken = (f: (e: Unit | Building) => void): unknown => { const raw = copy(s) as unknown as Raw; raw.world.entities.forEach(f); return readSnapshot(raw); }, town = (e: Unit | Building): e is Building => e.kind === 'building' && e.town !== undefined && e.owner === 0; expect(broken(() => {})).not.toBeNull();
    for (const bad of [-1, 1.5, '7', null]) { expect(broken(e => { if (town(e)) e.town!.store.gold = bad as number; })).toBeNull(); expect(broken(e => { if (e.kind === 'unit' && e.load) e.load.food = bad as number; })).toBeNull(); } expect(broken(e => { if (town(e)) e.town!.place = -3; })).toBeNull(); expect(broken(e => { if (town(e)) delete e.town; })).toBeNull(); expect(broken(e => { if (e.kind === 'unit') delete e.load; })).toBeNull();
  });
  it('a world saved before towns had stores gets them, with the goods of each side in its first Forum', () => {
    const s = new Sim({ seed: 4, ai: [false, ...PEOPLES.map(() => true)], europe: true }), old = copy(s) as unknown as { world: { entities: Building[]; players: { stock: Stock }[] } }; old.world.players.forEach((p, i) => { const f = old.world.entities.find(e => e.town && e.owner === i); if (f) { p.stock = { ...f.town!.store, food: 1000 + i }; } }); for (const e of old.world.entities) delete e.town;
    const w = readSnapshot(old)!.world; for (let p = 0; p < 11; p++) { expect(store(forum(w, p)).food).toBe(1000 + p); expect(sum(w.players[p]!.stock)).toBe(0); expect(placeName(forum(w, p).town!.place)).toBe(chief(w, p)); }
  });
});
