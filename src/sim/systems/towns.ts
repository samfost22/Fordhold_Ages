import { CART, FOUNDING } from '../data';
import { ONE, RESOURCES, type Building, type PlayerId, type Stock, type Unit, type World } from '../types';
import { around } from '../ranks';
import { add, empty, isForum, storeAt, sum, townAt, townOf } from '../towns';
import { maxHp, maxUnitHp, queueCost } from '../upgrades';
import { addUnit, bears, buildings, centerX, centerY, defeat, distanceTo, getBuilding, removeEntity, tileOf, units } from '../world';
import { travel } from './movement';
import { setOrder } from './orders';
import { exit } from './production';

/** What happens between the towns of the living Europe: carts on the road, robbed ones, and Forums that change hands. Goods only ever move from one place to another here. */

/** Takes `goods` out of the store and sends them off, as many carts as it takes. False if there is no room for them outside. */
export function sendCarts(w: World, from: Building, to: Building, goods: Stock): boolean {
  const many = Math.ceil(sum(goods) / CART.load), gate = exit(w, from, { x: to.tx + 2, y: to.ty + 2, target: null }); if (!gate) return false;
  const places = around(w, gate[1] * w.size + gate[0], many, from.owner), left = { ...goods };
  for (let i = 0; i < many; i++) {
    const load = empty(); let room = CART.load; for (const r of RESOURCES) { const n = Math.min(left[r], room); load[r] = n; left[r] -= n; room -= n; from.town!.store[r] -= n; }
    const t = places[i % places.length]!, u = addUnit(w, 'cart', from.owner, (t % w.size) * ONE + ONE / 2, Math.floor(t / w.size) * ONE + ONE / 2); u.load = load; u.cooldown = i * 20; setOrder(u, { kind: 'haul', to: to.id });
  }
  return true;
}
/** One tick of a cart. If its goal is lost it heads for the closest town that is left, and where the way is shut it waits and tries again. */
export function haul(w: World, u: Unit, o: { to: number }): void {
  const b = getBuilding(w, o.to);
  if (!b?.town || !b.complete || b.owner !== u.owner) { const other = townAt(w, u.owner, tileOf(u.x), tileOf(u.y)); return setOrder(u, other && { kind: 'haul', to: other.id }); }
  if (u.cooldown > 0) return; // They leave one after another, so that a train of carts is a line and not a heap.
  u.state = 'moving'; if (!u.path.length && u.goal && --u.think > 0) return;
  if (!travel(w, u, { x: b.tx, y: b.ty, size: b.size })) return;
  if (distanceTo(u.x, u.y, b) > ONE * 1.5) { u.think = 100; return; }
  add(b.town.store, u.load!); w.events.push({ type: 'delivered', owner: u.owner, place: b.town.place, goods: sum(u.load!) }); removeEntity(w, u);
}
/** A cart is struck down: it belongs to the robber now and drives to the closest of his towns. Raiders without any take what is on it. Always true, because the cart is dealt with. */
export function rob(w: World, u: Unit, by: PlayerId | null): boolean {
  if (by === null) { u.hp = 1; return true; }
  w.events.push({ type: 'robbed', owner: u.owner, by, x: u.x, y: u.y, goods: sum(u.load!) });
  const home = townAt(w, by, tileOf(u.x), tileOf(u.y));
  if (!home) { add(w.players[by]!.stock, u.load!); removeEntity(w, u); return true; }
  u.owner = by; u.hp = maxUnitHp(w, u); setOrder(u, { kind: 'haul', to: home.id }); return true;
}
/** A finished Forum falls. A person moves in: its buildings, villagers and goods come along. A computer side razes it and carries the goods home. True if it still stands. */
export function seize(w: World, b: Building, by: PlayerId | null): boolean {
  if (by === null) { b.hp = 1; return true; }
  const was = b.owner, town = b.town!, last = ![...buildings(w, was)].some(o => o !== b && isForum(o) && o.complete), mine = (x: number, y: number): boolean => last || townAt(w, was, x, y) === b;
  if (w.players[by]!.ai || by === w.europe!.warband.side) {
    add(storeAt(w, by, b.tx, b.ty), town.store); town.store = empty(); w.events.push({ type: 'taken', owner: was, by, place: town.place, razed: true, people: 0 }); return false;
  }
  const houses = [...buildings(w, was)].filter(o => (last ? true : townOf(w, o) === b)), people = [...units(w, was)].filter(u => !bears(u) && mine(tileOf(centerX(u)), tileOf(centerY(u))));
  if (last) defeat(w, was);
  for (const o of houses) {
    for (const q of o.queue) add(town.store, queueCost(w, was, q.type));
    o.queue = []; o.rally = null; o.owner = by; o.seenBy |= 1 << by; o.hp = Math.min(o.hp, maxHp(w, o));
  }
  for (const u of people) { u.owner = by; u.hp = Math.min(u.hp, maxUnitHp(w, u)); if (u.type !== 'cart' && u.order && !['gather', 'return', 'build'].includes(u.order.kind)) setOrder(u, null); }
  b.hp = Math.floor((maxHp(w, b) * FOUNDING.left) / 100); w.events.push({ type: 'taken', owner: was, by, place: town.place, razed: false, people: people.length }); return true;
}
