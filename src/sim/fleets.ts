import { winterAt } from './calendar';
import type { Command } from './commands';
import { FLEET, UNITS } from './data';
import { PEOPLES } from './europe';
import { OVERSEAS } from './europeMap';
import { len, randInt } from './math';
import { around } from './ranks';
import { alongShore, ashore, beach, footway, landOf } from './routes';
import { fleetOf, harborOf, tend } from './systems/crossings';
import { nearestNode } from './systems/gathering';
import { empty, forums, placeNear, sum, wealth } from './towns';
import { ONE, RESOURCES, type Building, type Cost, type PlayerId, type PunicWar, type ResourceKind, type Stock, type Unit, type UnitType, type World } from './types';
import { buildCost, canTrain, levelOf, queueCost } from './upgrades';
import { abroad, afloat, bears, buildings, canAttack, canPlace, centerX, centerY, population, stormy, tileOf, units, warship } from './world';

/**
 * The computer at sea. Four peoples keep a few triremes near their harbor. Carthage has a fleet, towns across the sea, and a war with Rome:
 * it raids ships and lands armies, tells so 90 seconds ahead, and pays for every ship and soldier. It gives the same commands as a person, and its people and goods cross the sea in the same way.
 */
const tile = (w: World, u: Unit): number => tileOf(u.y) * w.size + tileOf(u.x);
const door = (w: World, b: Building): number => (b.ty + 2) * w.size + b.tx + 2;
const gate = (w: World, b: Building): number => (b.ty + 4) * w.size + b.tx + 1;
/** Forums overseas that Carthage would like to have: the west of Sicily and the south of Sardinia. */
const COLONIES = (['Lilybaeum', 'Sulci'] as const).map(name => { const [, x, y] = OVERSEAS.find(p => p[0] === name)!; return [x, y] as const; });
/** Goods in a store that ships and harbors may cost. */
const spare = (store: Stock, c: Cost, keep: number = FLEET.spare): boolean => RESOURCES.every(r => !c[r] || store[r] >= c[r]! + keep);
/** How far a number follows the wealth of Rome. */
function follow(w: World, d: { least: number; most: number; perPeople: number; perGoods: number }): number {
  return Math.min(d.most, d.least + Math.floor(population(w, 0).used / d.perPeople) + Math.floor(sum(wealth(w, 0)) / d.perGoods));
}
/** Warships of a raid, and soldiers of a landing, that the wealth of Rome draws. */
export const raidSize = (w: World): number => follow(w, FLEET.warships);
export const landingSize = (w: World): number => follow(w, FLEET.soldiers);

/** Called once a second. */
export function leadFleets(w: World): Command[] {
  const { peoples, punic } = w.europe!, out: Command[] = [];
  peoples.forEach((id, i) => { const p = i + 1, n = PEOPLES.find(q => q.id === id)?.ships, tc = n && w.tick % 200 === (p % 10) * 20 ? forums(w, p).next().value : undefined; if (n && tc && w.players[p]!.ai) out.push(...shipyard(w, p, tc, [['trireme', n]])); });
  if (punic) out.push(...carthage(w, punic)); return out;
}
/** Builds the harbor of a town, then whatever is missing of these ships, one after the other. */
function shipyard(w: World, p: PlayerId, tc: Building, fleet: readonly (readonly [UnitType, number])[]): Command[] {
  const store = tc.town!.store, own = [...buildings(w, p)], yards = own.filter(b => b.type === 'harbor'), h = yards.find(b => b.complete && b === harborOf(w, tc)), land = landOf(w, door(w, tc));
  if (!h) {
    if (yards.some(b => landOf(w, b.ty * w.size + b.tx) === land) || !own.some(b => b.type === 'barracks' && b.complete)) return [];
    return quayside(w, p, tc, [...units(w, p)].filter(u => u.type === 'villager'), 2);
  }
  if (h.queue.length) return []; const have = new Map<UnitType, number>(); for (const s of units(w, p)) if (afloat(s)) have.set(s.type, (have.get(s.type) ?? 0) + 1);
  for (const [t, n] of fleet) if ((have.get(t) ?? 0) < n && canTrain(w, p, t)) return spare(store, queueCost(w, p, t)) ? [{ player: p, type: 'train', building: h.id, unit: t }] : []; return [];
}
/** Has `many` of these villagers build a harbor on the closest shore that belongs to the town. */
function quayside(w: World, p: PlayerId, b: Building, vills: readonly Unit[], many: number): Command[] {
  const N = w.size, R = FLEET.reach, land = landOf(w, door(w, b)); if (levelOf(w, 'harbor') > w.players[p]!.level || !spare(b.town!.store, buildCost(w, p, 'harbor'), 0)) return [];
  // `footway` knows nothing of trees, and a shore behind a thick wood would never be finished.
  const open = new Set(around(w, gate(w, b), 4 * R * R, p)), handy = (x: number, y: number): boolean => { for (let i = -1; i <= 3; i++) if (open.has((y - 1) * N + x + i) || open.has((y + 3) * N + x + i) || open.has((y + i) * N + x - 1) || open.has((y + i) * N + x + 3)) return true; return false; };
  const foreign = abroad(w, p); let best: [number, number] | null = null, bd = R * 1000; for (let y = Math.max(1, b.ty - R); y < Math.min(N - 4, b.ty + R); y++) for (let x = Math.max(1, b.tx - R); x < Math.min(N - 4, b.tx + R); x++) if (landOf(w, y * N + x) === land && canPlace(w, 'harbor', x, y, p) && !foreign(x, y)) { const d = Math.max(footway(w, gate(w, b), y * N + x) ?? Infinity, len(x - b.tx, y - b.ty) * 1000); if (d < bd && handy(x, y)) { bd = d; best = [x, y]; } }
  if (!best) return []; const [x, y] = best, far = (u: Unit): number => len(tileOf(u.x) - x, tileOf(u.y) - y), team = vills.filter(u => u.order?.kind !== 'build' && u.order?.kind !== 'cross' && landOf(w, tile(w, u)) === land).sort((a, c) => far(a) - far(c) || a.id - c.id).slice(0, many);
  return team.length ? [{ player: p, type: 'build', units: team.map(u => u.id), building: 'harbor', tx: x, ty: y }] : [];
}

function carthage(w: World, c: PunicWar): Command[] {
  const p = c.side, me = w.players[p]!, home = me.out || !me.ai ? undefined : forums(w, p).next().value; if (!home) { c.venture = null; return []; }
  const out: Command[] = [], ships = [...units(w, p)].filter(warship), slow = w.tick % 100 === 0;
  if (c.war === null && slow && !w.players[0]!.out && provoked(w, home)) { c.war = w.tick; c.next = w.tick + c.gap; c.most = ships.length; w.events.push({ type: 'punicWar' }); }
  // A fleet that has lost more than half of its ships since it was strongest is broken, and stays at home for a while.
  c.most = Math.max(c.most, ships.length); if (c.war !== null && c.most > 2 && ships.length * 2 < c.most) { c.most = ships.length; c.next = w.tick + c.gap * FLEET.peace; if (c.venture?.kind === 'raid') c.venture = null; w.events.push({ type: 'broken', owner: p }); }
  if (slow) {
    const sail = c.war === null ? 2 : raidSize(w) + FLEET.guards, big = me.level > 3 ? sail >> 1 : 0, boats = c.war === null ? 2 : 2 + Math.ceil((landingSize(w) * ABREAST) / UNITS.transport.hold!);
    out.push(...shipyard(w, p, home, [['transport', 2], ['trireme', 2], ['transport', boats], ['trireme', sail - big], ['quinquereme', big]]), ...colonies(w, c, home));
    for (const s of ships) if (!s.order) tend(w, s);
  }
  if (w.players[0]!.out) c.venture = null; if (c.venture) out.push(...venture(w, c, home, ships)); else { if (c.war !== null && !w.players[0]!.out && w.tick >= c.next) prepare(w, c, home, ships); if (slow) out.push(...homeward(w, c, home, ships)); }
  return out;
}
/** Goods that a soldier with his gear takes the room of, on average: some ride. */
const ABREAST = 60;
/** Carthage goes to war once Rome has entered the Early Republic, or has set foot on Sicily, Sardinia or Africa. */
function provoked(w: World, home: Building): boolean {
  if (w.players[0]!.level >= 3) return true; const lands = new Set([landOf(w, door(w, home)), ...COLONIES.map(([x, y]) => { const t = ashore(w, null, x, y, 12); return t === null ? -2 : landOf(w, t); })]);
  for (const b of buildings(w, 0)) if (lands.has(landOf(w, b.ty * w.size + b.tx))) return true; for (const u of units(w, 0)) if (!afloat(u) && lands.has(landOf(w, tile(w, u)))) return true; return false;
}
const near = (u: Unit, x: number, y: number, tiles: number): boolean => len(u.x - x * ONE, u.y - y * ONE) <= tiles * ONE;
/** Whether a ship lies near one of the harbors of its side. */
const moored = (w: World, s: Unit): boolean => { for (const b of buildings(w, s.owner)) if (b.type === 'harbor' && near(s, b.tx + 1, b.ty + 1, FLEET.home)) return true; return false; };

/** Announces the next venture if there is a goal for it and somebody to send. Nobody sails into the winter. */
function prepare(w: World, c: PunicWar, home: Building, ships: readonly Unit[]): void {
  if (stormy(w) || winterAt(w.tick + FLEET.gather + 60 * 20)) return; c.next = w.tick + 400; const N = w.size, p = c.side, harbor = harborOf(w, home); if (!harbor) return;
  const start = (kind: 'raid' | 'landing', x: number, y: number, size: number): void => { const leave = w.tick + FLEET.gather; c.gone++; c.venture = { kind, x, y, place: placeNear(x, y), size, leave, until: leave + FLEET.away, sent: false }; w.events.push({ type: 'fleet', on: 0, kind, size, place: c.venture.place, x, y, ticks: FLEET.gather }); };
  if (c.gone % FLEET.landing === FLEET.landing - 1) { const at = coast(w, p, harbor), size = Math.min(landingSize(w), army(w, p, home).length >> 1, seats(w, p)); if (at && size >= FLEET.soldiers.least) return start('landing', at.land % N, Math.floor(at.land / N), size); }
  const size = Math.min(raidSize(w), ships.filter(s => !s.order).length - 1), goals = [...units(w, 0)].filter(afloat); if (!goals.length) { c.gone++; c.next = w.tick + c.gap; return; } // Without ships there is nothing to raid.
  if (size >= FLEET.warships.least) { const s = goals[randInt(w, goals.length)]!; start('raid', tileOf(s.x), tileOf(s.y), size); }
}
/** Soldiers at home who have nothing to do. */
const army = (w: World, p: PlayerId, home: Building): Unit[] => { const land = landOf(w, door(w, home)); return [...units(w, p)].filter(u => bears(u) && !u.order && landOf(w, tile(w, u)) === land); };
/** As how many men someone counts in a landing. An elephant costs and fights like four. */
const worth = (u: Unit): number => (UNITS[u.type].beasts ? FLEET.beast : 1);
/** An even pick of an army that counts as no more than `n` men. The oldest alone would be hardly anything but slingers. */
function some(all: readonly Unit[], n: number): Unit[] {
  for (let k = Math.min(n, all.length); k > 0; k--) { const us = all.filter((_, i) => Math.floor(((i + 1) * k) / all.length) > Math.floor((i * k) / all.length)); if (us.reduce((m, u) => m + worth(u), 0) <= n) return us; } return [];
}
/** Soldiers that find room on the transports that are free now. */
const seats = (w: World, p: PlayerId): number => Math.floor((fleetOf(w, p).free.length * UNITS.transport.hold!) / ABREAST);
/** A beach near one of the towns of Rome, not under its walls. The closest towns are the likeliest. */
function coast(w: World, p: PlayerId, harbor: Building): { land: number; sea: number } | null {
  const N = w.size, water = ashore(w, null, harbor.tx, harbor.ty, 12, true), all = [...forums(w, 0)], here = landOf(w, harbor.ty * N + harbor.tx); if (water === null) return null;
  const forts = [...buildings(w, 0)].filter(b => b.type === 'tower' || b.type === 'townCenter'), clear = (t: number): boolean => forts.every(b => len((t % N) - b.tx - 1, Math.floor(t / N) - b.ty - 1) >= FLEET.off);
  const towns = all.filter(b => landOf(w, door(w, b)) !== here).flatMap(b => { const at = beach(w, p, door(w, b), water), d = at && footway(w, water, at.sea, true); return at && d !== null ? [{ at, d, id: b.id }] : []; }).sort((a, b) => a.d - b.d || a.id - b.id);
  for (let i = Math.min(randInt(w, 3), randInt(w, 3)); towns.length;) { const { at } = towns.splice(Math.min(i, towns.length - 1), 1)[0]!, spots = alongShore(w, p, at.land, at.sea, 24).filter(q => clear(q.land)).slice(0, 6); if (spots.length) return spots[randInt(w, spots.length)]!; i = 0; } return null;
}

/** One second of a venture: it waits, sets out, fights and turns back. */
function venture(w: World, c: PunicWar, home: Building, ships: readonly Unit[]): Command[] {
  const v = c.venture!, p = c.side, N = w.size, out: Command[] = []; if (w.tick < v.leave) return out; const over = (): void => { c.venture = null; c.next = Math.max(c.next, w.tick + c.gap); };
  const sail = (us: readonly Unit[], x: number, y: number, aggressive = true): void => { if (us.length) out.push({ player: p, type: 'move', units: us.map(u => u.id), x, y, aggressive }); };
  if (!v.sent) {
    // Ships that are still on their way home with goods are waited for, but not for ever.
    if (v.kind === 'landing' && w.tick < v.leave + FLEET.late && seats(w, p) < v.size) return out;
    v.sent = true; const free = ships.filter(s => !s.order), fleet = free.slice(0, Math.max(0, Math.min(v.kind === 'raid' ? v.size : v.size >> 3, free.length - 1))); v.until = w.tick + FLEET.away;
    if (v.kind === 'raid') { if (!fleet.length) { over(); return out; } sail(fleet, v.x, v.y); }
    else { const room = seats(w, p), us = some(army(w, p, home), Math.min(v.size, room)); if (us.length < FLEET.soldiers.least >> 1) { over(); return out; } v.size = us.length; sail(us, v.x, v.y); const sea = ashore(w, null, v.x, v.y, 12, true); if (sea !== null) sail(fleet, sea % N, Math.floor(sea / N)); }
    w.events.push({ type: 'fleet', on: 0, kind: v.kind, size: v.size, place: v.place, x: v.x, y: v.y, ticks: 0 }); return out;
  }
  if (w.tick % 100) return out; const late = w.tick >= v.until;
  if (v.kind === 'raid') {
    // Raiders without a ship in sight look for the closest one that is left, and go home when there is none.
    const away = ships.filter(s => !moored(w, s)), busy = ships.some(s => s.order?.kind === 'attack' || (s.order?.kind === 'move' && s.order.aggressive)), free = away.filter(s => !s.order), lead = free[0]; let goal: Unit | null = null, bd = FLEET.hunt * ONE;
    if (lead) for (const t of units(w, 0)) if (afloat(t)) { const d = len(t.x - lead.x, t.y - lead.y); if (d < bd) { bd = d; goal = t; } }
    if (!late && goal) sail(free, tileOf(goal.x), tileOf(goal.y)); else if (late || !busy) { over(); sail(away, ...port(w, home), false); } return out;
  }
  const land = landOf(w, v.y * N + v.x), us = [...units(w, p)].filter(u => bears(u) && landOf(w, tile(w, u)) === land && !guarding(w, u)), coming = [...units(w, p)].some(u => u.order?.kind === 'cross' && u.order.then?.kind === 'move' || u.aboard?.some(bears));
  if (!coming || w.tick - v.leave > FLEET.away >> 1) { if (late || us.length * 4 < v.size) { over(); sail(us, ...at(home), false); sail(ships.filter(s => !moored(w, s)), ...port(w, home), false); } else strike(w, us.filter(u => !u.order), sail); }
  return out;
}
/** A soldier who stands guard at a town of his own. */
const guarding = (w: World, u: Unit): boolean => { for (const b of forums(w, u.owner)) if (near(u, b.tx + 2, b.ty + 2, FLEET.home)) return true; return false; };
const at = (b: Building): [number, number] => [b.tx + 2, b.ty + b.size + 3];
const port = (w: World, home: Building): [number, number] => { const h = harborOf(w, home) ?? home; return [h.tx + 1, h.ty + 1]; };
/** Those ashore go for the closest building of Rome on that land, all together. */
function strike(w: World, us: readonly Unit[], go: (us: readonly Unit[], x: number, y: number) => void): void {
  const lead = us[0]; if (!lead) return; const land = landOf(w, tile(w, lead)); let goal: Building | null = null, bd = Infinity;
  for (const b of buildings(w, 0)) if (canAttack(b) && landOf(w, b.ty * w.size + b.tx) === land) { const d = len(centerX(b) - lead.x, centerY(b) - lead.y); if (d < bd) { bd = d; goal = b; } } if (goal) go(us, goal.tx, goal.ty);
}
/** Whoever is still away after a venture comes home. Soldiers whom no ship can fetch fight on where they are. */
function homeward(w: World, c: PunicWar, home: Building, ships: readonly Unit[]): Command[] {
  const p = c.side, out: Command[] = [], land = landOf(w, door(w, home)), lost = [...ships, ...fleetOf(w, p).free].filter(s => !s.order && !moored(w, s)), left = [...units(w, p)].filter(u => bears(u) && !u.order && landOf(w, tile(w, u)) !== land && !guarding(w, u));
  if (lost.length) { const [x, y] = port(w, home); out.push({ player: p, type: 'move', units: lost.map(s => s.id), x, y, aggressive: false }); }
  if (left.length && fleetOf(w, p).all) { const [x, y] = at(home); out.push({ player: p, type: 'move', units: left.map(u => u.id), x, y, aggressive: false }); }
  else strike(w, left, (us, x, y) => out.push({ player: p, type: 'move', units: us.map(u => u.id), x, y, aggressive: true })); return out;
}

/** Towns across the sea: founds them where nobody else is, keeps their people at work, and brings home what they gather. */
function colonies(w: World, c: PunicWar, home: Building): Command[] {
  const p = c.side, N = w.size, out: Command[] = [], own = [...buildings(w, p)].filter(b => b.type === 'townCenter'), mine = [...units(w, p)], vills = mine.filter(u => u.type === 'villager'), harbor = harborOf(w, home), pop = population(w, p);
  for (const b of own) if (b !== home) {
    const land = landOf(w, door(w, b)); if (land === landOf(w, door(w, home))) continue; const here = vills.filter(u => landOf(w, tile(w, u)) === land), store = b.town!.store;
    // Nobody left who would finish it.
    if (!b.complete) { const bound = (u: Unit): boolean => { const o = u.order?.kind === 'cross' ? u.order.then : u.order; return o?.kind === 'build' && o.target === b.id; }; if (!mine.some(u => bound(u) || u.aboard?.some(bound))) { const u = here.find(u => !u.order); out.push(u ? { player: p, type: 'assist', units: [u.id], target: b.id } : { player: p, type: 'demolish', building: b.id }); } continue; }
    here.filter(u => !u.order).forEach((u, i) => { for (let k = 0; k < LOOK.length; k++) { const n = nearestNode(w, u, LOOK[(u.id + i + k) % LOOK.length]!, 24); if (n) { out.push({ player: p, type: 'gather', units: [u.id], target: n.id }); return; } } });
    if (here.length < FLEET.colony && !b.queue.length && pop.used + pop.queued < pop.cap && spare(store, queueCost(w, p, 'villager'), 0)) out.push({ player: p, type: 'train', building: b.id, unit: 'villager' });
    const quay = harborOf(w, b), site = [...buildings(w, p)].find(h => h.type === 'harbor' && !h.complete && landOf(w, h.ty * N + h.tx) === land);
    if (!quay) { if (!site) out.push(...quayside(w, p, b, here, 3)); else if (!here.some(u => u.order?.kind === 'build') && here[0]) out.push({ player: p, type: 'assist', units: [here[0].id], target: site.id }); continue; }
    const goods = empty(); for (const r of RESOURCES) goods[r] = Math.max(0, store[r] - (r === 'food' ? 100 : 0)); if (harbor && !b.town!.quay && sum(goods) >= FLEET.cargo && fleetOf(w, p).free.length) { let room = UNITS.transport.hold!; for (const r of RESOURCES) { goods[r] = Math.min(goods[r], room); room -= goods[r]; } out.push({ player: p, type: 'send', from: b.id, to: home.id, goods }); }
  }
  // One at a time, and only while there are hands enough at home and a ship that waits.
  const cost = { ...PACK }; for (const r of RESOURCES) cost[r] += buildCost(w, p, 'townCenter')[r] ?? 0;
  if (w.tick % 1200 || c.venture || stormy(w) || !harbor || own.some(b => !b.complete) || w.players[p]!.level < levelOf(w, 'townCenter') || !spare(home.town!.store, cost) || !fleetOf(w, p).free.length || vills.filter(u => landOf(w, tile(w, u)) === landOf(w, door(w, home))).length < 14) return out;
  for (const [x, y] of COLONIES) {
    const t = ashore(w, null, x, y, 12), land = t === null ? -1 : landOf(w, t); if (land < 0 || [...buildings(w)].some(b => b.type === 'townCenter' && landOf(w, door(w, b)) === land)) continue;
    let best: [number, number] | null = null, bd = Infinity; for (let j = y - 24; j <= y + 24; j++) for (let i = x - 24; i <= x + 24; i++) { const d = (i - x) * (i - x) + (j - y) * (j - y); if (d < bd && canPlace(w, 'townCenter', i, j, p, 1) && landOf(w, (j + 2) * N + i + 2) === land) { bd = d; best = [i, j]; } }
    if (best) { out.push({ player: p, type: 'settle', from: home.id, tx: best[0], ty: best[1], goods: PACK, people: { villager: 4, spaniard: 3, slinger: 2 } }); return out; }
  }
  return out;
}
const LOOK: readonly ResourceKind[] = ['gold', 'food', 'gold', 'stone'];
/** What settlers bring along: enough for a harbor and their first bread. */
const PACK: Stock = { food: 150, wood: 150, gold: 0, stone: 50 };
