import { ABOARD, UNITS } from '../data';
import { len } from '../math';
import { muster } from '../ranks';
import { ashore, beach } from '../routes';
import { add, canAfford, empty, missing, pay, storeOf, sum, townOf } from '../towns';
import { ONE, type Building, type Order, type Stock, type Unit, type World } from '../types';
import { holdOf, maxUnitHp } from '../upgrades';
import { afloat, bears, buildings, distanceTo, getUnit, isBlocked, removeEntity, tileOf, units } from '../world';
import { travel } from './movement';
import { setOrder } from './orders';

/**
 * Ships of the living Europe. People on board are kept in `Unit.aboard` and nowhere else, so nothing that looks at everyone sees them.
 * They come ashore under a new id, because everything in `World.entities` has to stay in the order of the ids.
 */
type Of<K extends Order['kind']> = Extract<Order, { kind: K }>;

/** Places that someone takes on board. */
export const placesOf = (u: { type: Unit['type'] }): number => UNITS[u.type].places ?? 1;
/** How full a ship is, counted in goods. */
export const ladenWith = (s: Unit): number => sum(s.load ?? {}) + ABOARD.each * (s.aboard ?? []).reduce((n, u) => n + placesOf(u), 0);
/** Room left on a ship, counted in goods. None if it holds more than it should, because the Porticus Aemilia is lost. */
export const roomOn = (w: World, s: Unit): number => Math.max(0, holdOf(w, s) - ladenWith(s));
/** Whether `u` finds a place on board. */
export const fitsOn = (w: World, s: Unit, u: Unit): boolean => roomOn(w, s) >= ABOARD.each * placesOf(u);
const at = (w: World, u: Unit): number => tileOf(u.y) * w.size + tileOf(u.x);
const middle = (v: number): number => v * ONE + ONE / 2;

/** Sails to a place at the beach. Once there, a ship that others push aside a little counts as lying there still. */
export function berth(w: World, s: Unit, x: number, y: number): boolean {
  if (s.goal && s.goal.x === x && s.goal.y === y && !s.path.length && len(s.x - middle(x), s.y - middle(y)) < 1.5 * ONE) return true; return travel(w, s, { x, y, size: 0 });
}
/** Sends `us` and `ship` to the beach where they meet soonest. Those who find no room stay where they are, and so does everyone if there is no such beach. Says who goes. */
export function meet(w: World, us: readonly Unit[], ship: Unit): Unit[] {
  // The way of the one in the middle counts for all.
  const mx = us.reduce((n, u) => n + u.x, 0) / us.length, my = us.reduce((n, u) => n + u.y, 0) / us.length, u = us.reduce((a, b) => (Math.abs(b.x - mx) + Math.abs(b.y - my) < Math.abs(a.x - mx) + Math.abs(a.y - my) ? b : a)), spot = beach(w, u.owner, at(w, u), at(w, ship)); if (!spot) return [];
  let room = roomOn(w, ship); for (const v of units(w, ship.owner)) if (v.order?.kind === 'board' && v.order.ship === ship.id && !us.includes(v)) room -= ABOARD.each * placesOf(v);
  const N = w.size, go: Unit[] = []; for (const v of us) { const need = ABOARD.each * placesOf(v); if (need > room) continue; room -= need; go.push(v); setOrder(v, { kind: 'board', ship: ship.id, x: spot.land % N, y: Math.floor(spot.land / N), wait: 0 }); }
  if (go.length) setOrder(ship, { kind: 'fetch', x: spot.sea % N, y: Math.floor(spot.sea / N) }); return go;
}
/** One tick of someone on the way to a ship. Nobody waits for good: whoever finds no ship at the beach gives up. */
export function board(w: World, u: Unit, o: Of<'board'>): void {
  const s = getUnit(w, o.ship); if (!s || s.owner !== u.owner || s.order?.kind !== 'fetch' || !fitsOn(w, s, u)) return setOrder(u, null);
  if (!s.path.length && s.goal && distanceTo(u.x, u.y, s) <= ABOARD.reach) { u.state = 'idle'; if (s.cooldown <= 0) embark(w, u, s); return; }
  u.state = 'moving'; if (!travel(w, u, { x: o.x, y: o.y, size: 0 }) || --u.think > 0) return;
  u.think = 20; if (!s.path.length && ++o.wait > ABOARD.wait) setOrder(u, null);
}
/** Steps aboard. `then` is what to go on with ashore. */
export function embark(w: World, u: Unit, s: Unit, then: Order | null = null): void {
  setOrder(u, then); u.state = 'idle'; u.shield = false; removeEntity(w, u); (s.aboard ??= []).push(u); s.cooldown = ABOARD.pace; w.events.push({ type: 'boarded', owner: u.owner, id: u.id, ship: s.id });
}
/** One tick of a ship that takes people on board. Once nobody else is coming, it is free again. */
export function fetch(w: World, s: Unit, o: Of<'fetch'>): void {
  s.state = 'moving'; if (!berth(w, s, o.x, o.y)) return;
  s.state = 'idle'; if (--s.think > 0) return; s.think = 20;
  for (const u of units(w, s.owner)) if (u.order?.kind === 'board' && u.order.ship === s.id) return; setOrder(s, null);
}
/** The order to put everyone ashore near (x, y), or null if no ship can land there. */
export function landing(w: World, s: Unit, x: number, y: number, aggressive: boolean): Of<'land'> | null {
  const N = w.size, goal = ashore(w, null, x, y, ABOARD.click), spot = goal === null ? null : beach(w, s.owner, goal, at(w, s)); return goal !== null && spot ? { kind: 'land', x: goal % N, y: Math.floor(goal / N), aggressive, at: spot.sea, beach: spot.land, sorted: false, wait: 0 } : null;
}
/** One tick of a ship that puts people ashore. */
export function land(w: World, s: Unit, o: Of<'land'>): void {
  const N = w.size; if (!s.aboard?.length) return setOrder(s, null);
  s.state = 'moving'; if (!berth(w, s, o.at % N, Math.floor(o.at / N))) return;
  s.state = 'idle'; if (s.cooldown > 0) return;
  // Somebody built on the beach meanwhile: look for another one, but not forever.
  if (isBlocked(w, o.beach, s.owner)) { const next = o.wait < ABOARD.wait ? landing(w, s, o.x, o.y, o.aggressive) : null; setOrder(s, next && { ...next, sorted: o.sorted, wait: o.wait + 1 }); if (!next) w.events.push({ type: 'rejected', owner: s.owner, reason: 'There is no room to land' }); return; }
  const bx = o.beach % N, by = Math.floor(o.beach / N);
  if (!o.sorted) {
    o.sorted = true; for (const u of s.aboard) { u.x = middle(bx); u.y = middle(by); }
    const { x, y, near, spots } = muster(w, s.aboard, o.x, o.y), via = near ? { via: { x, y, near } } : {};
    for (const u of s.aboard) { const [px, py] = spots.get(u.id)!; setOrder(u, { kind: 'move', x: px, y: py, aggressive: o.aggressive && bears(u), ...via }); }
  }
  const u = s.aboard.shift()!, was = u.id; if (!s.aboard.length) delete s.aboard; u.id = w.nextId++; u.x = middle(bx); u.y = middle(by); w.entities.set(u.id, u); w.actors.set(u.id, u);
  s.cooldown = ABOARD.pace; w.events.push({ type: 'landed', owner: u.owner, id: u.id, was, ship: s.id });
}

/** The closest finished harbor of the same side that a ship lies at. */
export function dockOf(w: World, s: Unit): Building | null {
  let best: Building | null = null, bd = ABOARD.dock + 1; for (const b of buildings(w, s.owner)) if (b.type === 'harbor' && b.complete) { const d = distanceTo(s.x, s.y, b); if (d < bd) { bd = d; best = b; } } return best;
}
/** Takes goods on board from the town that the harbor belongs to. Says what stands in the way, or null. */
export function stow(w: World, s: Unit, goods: Stock): string | null {
  const b = dockOf(w, s); if (!b) return 'The ship has to lie at one of your harbors'; const store = storeOf(w, b);
  if (!canAfford(store, goods)) return `Not enough ${missing(store, goods)}`; if (sum(goods) > roomOn(w, s)) return 'No room left on board';
  pay(store, goods); add((s.load ??= empty()), goods); return null;
}
/** Brings everything on board into the store of the town that the harbor belongs to. */
export function unstow(w: World, s: Unit): string | null {
  const b = dockOf(w, s); if (!b) return 'Goods can only be brought ashore at one of your harbors'; if (!s.load) return null;
  add(storeOf(w, b), s.load); const town = townOf(w, b)?.town; if (town) w.events.push({ type: 'delivered', owner: s.owner, place: town.place, goods: sum(s.load) }); delete s.load; return null;
}
/** A harbor mends the ships of its side that lie still beside it, and fills up their marines. Called once a second. */
export function mend(w: World, b: Building): void {
  for (const s of units(w, b.owner)) if (afloat(s) && !s.order && distanceTo(s.x, s.y, b) <= ABOARD.dock) { s.hp = Math.max(s.hp, Math.min(maxUnitHp(w, s), s.hp + ABOARD.mend)); if (s.marines !== undefined) s.marines = Math.min(UNITS[s.type].marines!, s.marines + 1); }
}
/** A ship goes down with everyone and everything on it. */
export function sink(w: World, s: Unit): void {
  const people = s.aboard?.length ?? 0; w.players[s.owner]!.stats.lost += people;
  w.events.push({ type: 'sunk', owner: s.owner, x: s.x, y: s.y, people, goods: sum(s.load ?? {}) });
}
