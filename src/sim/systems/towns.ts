import { CART, CROSSING, FOUNDING, KEEPING } from '../data';
import { ONE, RESOURCES, type Building, type PlayerId, type Stock, type Unit, type UnitType, type World } from '../types';
import { around, muster } from '../ranks';
import { landOf } from '../routes';
import { clearQuay, cross, fleetOf, harborOf, overseas, quay, reach } from './crossings';
import { add, census, empty, forums, isForum, noKeep, storeAt, sum, threats, townAt, townOf, type Folk } from '../towns';
import { maxHp, maxUnitHp, queueCost } from '../upgrades';
import { addUnit, afloat, bears, buildings, centerX, centerY, defeat, distanceTo, fights, getBuilding, removeEntity, tileOf, units } from '../world';
import { travel } from './movement';
import { setOrder } from './orders';
import { exit } from './production';

/** What happens between the towns of the living Europe: carts on the road, robbed ones, people who move, help, and Forums that change hands. Goods only ever move from one place to another here. */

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
/** The closest town of a side that `u` can walk to. */
const nearby = (w: World, u: Unit, p: PlayerId): Building | null => { const own = landOf(w, tileOf(u.y) * w.size + tileOf(u.x)); return townAt(w, p, tileOf(u.x), tileOf(u.y), b => own < 0 || landOf(w, (b.ty + 2) * w.size + b.tx + 2) === own); };
/** One tick of a cart. If its goal is lost it heads for the closest town that is left. Where the way is shut, or the Forum is still being built, it waits and tries again. */
export function haul(w: World, u: Unit, o: { to: number }): void {
  const b = getBuilding(w, o.to);
  if (!b?.town || b.owner !== u.owner) { const other = nearby(w, u, u.owner); return setOrder(u, other && { kind: 'haul', to: other.id }); }
  if (u.cooldown > 0) return; // They leave one after another, so that a train of carts is a line and not a heap.
  u.state = 'moving'; if (!u.path.length && u.goal && --u.think > 0) return;
  if (!travel(w, u, { x: b.tx, y: b.ty, size: b.size })) return;
  if (distanceTo(u.x, u.y, b) > ONE * 1.5) { u.think = 100; return; }
  if (!b.complete) { u.state = 'idle'; return; }
  add(b.town.store, u.load!); w.events.push({ type: 'delivered', owner: u.owner, place: b.town.place, goods: sum(u.load!) }); removeEntity(w, u);
}
/** A cart is struck down: it belongs to the robber now and drives to the closest of his towns. Raiders without any take what is on it. Always true, because the cart is dealt with. */
export function rob(w: World, u: Unit, by: PlayerId | null): boolean {
  if (by === null) { u.hp = 1; return true; }
  const goal = u.order?.kind === 'haul' ? getBuilding(w, u.order.to) : null; if (goal?.town && goal.owner === u.owner) goal.town.wary = w.tick + KEEPING.wary;
  w.events.push({ type: 'robbed', owner: u.owner, by, x: u.x, y: u.y, goods: sum(u.load!) });
  const home = nearby(w, u, by);
  if (!home) { add(storeAt(w, by, tileOf(u.x), tileOf(u.y)), u.load!); removeEntity(w, u); return true; }
  u.owner = by; u.hp = maxUnitHp(w, u); setOrder(u, { kind: 'haul', to: home.id }); return true;
}
/** A Trader is struck down. Whoever did it takes the gold he had with him to his closest town. The others wait for a while before they go that way again. */
export function plunder(w: World, u: Unit, by: PlayerId | null): void {
  if (by === null) return; const goal = u.order?.kind === 'trade' ? getBuilding(w, u.order.away) : null, town = goal?.owner === u.owner ? townOf(w, goal)?.town : null; if (town) town.wary = w.tick + KEEPING.wary; if (u.load) add(storeAt(w, by, tileOf(u.x), tileOf(u.y)), u.load); w.events.push({ type: 'robbed', owner: u.owner, by, x: u.x, y: u.y, goods: sum(u.load ?? {}), trader: true });
}
/** A finished Forum falls. A person moves in: its buildings, villagers and goods come along. A computer side razes it and carries the goods home. True if it still stands. */
export function seize(w: World, b: Building, by: PlayerId | null): boolean {
  if (by === null) { b.hp = 1; return true; }
  clearQuay(b); const was = b.owner, town = b.town!, last = ![...buildings(w, was)].some(o => o !== b && isForum(o) && o.complete), mine = (x: number, y: number): boolean => last || townAt(w, was, x, y) === b;
  if (w.players[by]!.ai || by === w.europe!.warband.side) {
    add(storeAt(w, by, b.tx, b.ty), town.store); town.store = empty(); w.events.push({ type: 'taken', owner: was, by, place: town.place, razed: true, people: 0 }); return false;
  }
  const houses = [...buildings(w, was)].filter(o => (last ? true : townOf(w, o) === b)), people = [...units(w, was)].filter(u => !bears(u) && !afloat(u) && mine(tileOf(centerX(u)), tileOf(centerY(u))));
  if (last) defeat(w, was);
  for (const o of houses) {
    for (const q of o.queue) add(town.store, queueCost(w, was, q.type));
    o.queue = []; o.rally = null; o.owner = by; o.seenBy |= 1 << by; o.hp = Math.min(o.hp, maxHp(w, o));
  }
  for (const u of people) { u.owner = by; u.hp = Math.min(u.hp, maxUnitHp(w, u)); if (u.type !== 'cart' && u.order && !['gather', 'return', 'build'].includes(u.order.kind)) setOrder(u, null); }
  town.keep = noKeep(); town.wary = 0; b.hp = Math.floor((maxHp(w, b) * FOUNDING.left) / 100); w.events.push({ type: 'taken', owner: was, by, place: town.place, razed: false, people: people.length }); return true;
}

/** Sends people to a town of theirs, all by the same way, soldiers ready to fight. Those who move there count as belonging to it from now on. */
export function relocate(w: World, us: Unit[], b: Building): void {
  if (!us.length) return; const tx = b.tx + 2, ty = b.ty + b.size + 3, far = overseas(w, us, tx, ty);
  // Without a ship they stay where they are.
  if (far.length) { if (cross(w, far, tx, ty, (u, x, y, via) => ({ kind: 'move', x, y, aggressive: bears(u), ...via, to: b.id })) !== null) for (const u of far) setOrder(u, null); us = us.filter(u => !far.includes(u)); if (!us.length) return; }
  const all = [...us].sort((p, q) => p.id - q.id), { x, y, near, spots } = muster(w, all, tx, ty), via = near ? { via: { x, y, near } } : {};
  for (const u of all) { const [px, py] = spots.get(u.id)!; setOrder(u, { kind: 'move', x: px, y: py, aggressive: bears(u), ...via, to: b.id }); }
}
/** Someone on the way to a town that is lost turns to the closest one that is left. True if so. */
export function astray(w: World, u: Unit, to: number): boolean {
  const b = getBuilding(w, to); if (b?.town && b.owner === u.owner) return false;
  const other = nearby(w, u, u.owner) ?? townAt(w, u.owner, tileOf(u.x), tileOf(u.y)); if (other) relocate(w, [u], other); else setOrder(u, null); return true;
}
/** As many people of each kind as were asked for, or as many as there are. Those without work go first. */
export function choose(folk: Folk, people: Partial<Record<UnitType, number>>): Unit[] {
  const out: Unit[] = [], all = [...folk.villagers, ...folk.guards].sort((a, b) => Number(a.order !== null) - Number(b.order !== null) || a.id - b.id);
  for (const type of Object.keys(people).sort()) out.push(...all.filter(u => u.type === type).slice(0, Math.max(0, Math.floor(Number(people[type as UnitType])) || 0))); return out;
}
/** Other towns with a way to `b`, closest first. With `ships` that may lead over the sea. */
const byWay = (w: World, all: readonly Building[], b: Building, ships: boolean): { o: Building; sea: boolean }[] => { const door = (o: Building): number => (o.ty + 2) * w.size + o.tx + 2; return all.filter(o => o !== b).flatMap(o => { const r = reach(w, door(o), door(b), ships); return r ? [{ o, ...r }] : []; }).sort((p, q) => p.d - q.d || p.o.id - q.o.id); };
/** Soldiers of a town who stand idle beyond what it needs itself. */
const spare = (b: Building, folk: Folk): Unit[] => folk.guards.filter(u => !u.order && fights(u)).slice(0, Math.max(0, folk.guards.filter(fights).length - Math.max(b.town!.keep.soldiers, KEEPING.soldiers)));

/** Standing orders: towns below their target get what is missing from the closest ones that can spare it. Nobody gives below his own target, and nobody under attack gives at all. */
export function refill(w: World): void {
  for (const [p, { ai, out }] of w.players.entries()) {
    if (ai || out) continue; const all = [...forums(w, p)]; if (all.length < 2 || !all.some(b => b.town!.keep.soldiers || sum(b.town!.keep.goods))) continue;
    const { towns } = census(w, p), danger = threats(w, p);
    // Ships that nobody else is waiting for. Standing orders never make a queue at the shore.
    let spareShips = fleetOf(w, p).free.length - all.reduce((n, b) => n + (b.town!.quay?.length ?? 0), 0); for (const u of units(w, p)) if (u.order?.kind === 'cross' && !u.order.ship) { spareShips = 0; break; }
    for (const b of all) {
      const { keep, store, wary } = b.town!, folk = towns.get(b.id)!, givers = byWay(w, all, b, spareShips > 0).filter(({ o }) => !danger.get(o.id)); let lack = keep.soldiers - folk.guards.filter(fights).length - folk.coming.filter(fights).length;
      for (const { o: g, sea } of givers) { if (lack <= 0) break; if (sea && spareShips <= 0) continue; const from = towns.get(g.id)!, us = spare(g, from).slice(0, lack); if (sea && us.length) spareShips--; relocate(w, us, b); lack -= us.length; from.guards = from.guards.filter(u => !us.includes(u)); folk.coming.push(...us); }
      if (w.tick < wary || danger.get(b.id)) continue;
      const need = empty(); for (const r of RESOURCES) { const n = keep.goods[r] - store[r] - folk.goods[r]; if (n > 0 && n * KEEPING.share >= keep.goods[r]) need[r] = n; }
      for (const { o: g, sea } of givers) {
        if (sea && (spareShips <= 0 || !harborOf(w, g) || !harborOf(w, b))) continue;
        const goods = empty(), own = g.town!; let room = CART.load * CART.most; for (const r of RESOURCES) { goods[r] = Math.max(0, Math.min(need[r], room, own.store[r] - Math.max(own.keep.goods[r], KEEPING.goods))); room -= goods[r]; }
        // Not a cart for every handful, unless a handful is all there is to bring.
        if (sum(goods) < Math.min(sea ? CROSSING.least : 50, sum(need)) || !sum(goods)) continue;
        if (sea) { quay(w, g, b, goods); spareShips--; } else if (!sendCarts(w, g, b, goods)) continue;
        for (const r of RESOURCES) { need[r] -= goods[r]; folk.goods[r] += goods[r]; }
      }
    }
  }
}
/** A call for help: the closest soldiers without anything to do set out, twice as many as there are enemies. How many that are. */
export function help(w: World, p: PlayerId, b: Building): number {
  const { towns, field } = census(w, p), danger = threats(w, p), t = (b.ty + 2) * w.size + b.tx + 2, many = Math.max(KEEPING.help, 2 * (danger.get(b.id) ?? 0)), free = field.filter(u => !u.order && fights(u)), ships = fleetOf(w, p).all > 0;
  for (const o of forums(w, p)) if (o !== b && !danger.get(o.id)) free.push(...spare(o, towns.get(o.id)!));
  const us = free.flatMap(u => { const r = reach(w, tileOf(u.y) * w.size + tileOf(u.x), t, ships); return r ? [{ u, d: r.d }] : []; }).sort((x, y) => x.d - y.d || x.u.id - y.u.id).slice(0, many).map(e => e.u); relocate(w, us, b); return us.length;
}
