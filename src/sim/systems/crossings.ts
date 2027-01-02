import { ABOARD, CROSSING, UNITS } from '../data';
import { len } from '../math';
import { muster } from '../ranks';
import { ashore, beach, footway, landOf, overWater, alongShore, voyage } from '../routes';
import { add, empty, forums, sum, townOf } from '../towns';
import { ONE, RESOURCES, type Building, type Order, type PlayerId, type Stock, type Unit, type UnitType, type World } from '../types';
import { holdOf, maxUnitHp } from '../upgrades';
import { afloat, bears, buildings, distanceTo, getBuilding, getUnit, seafaring, tileOf, units } from '../world';
import { acquire } from './combat';
import { sight, travel } from './movement';
import { setOrder } from './orders';
import { exit } from './production';
import { berth, dockOf, embark, fitsOn, landing, placesOf, roomOn } from './ships';

/**
 * Crossing the sea without being led by hand, for sides that a person leads and for Carthage. People get the order `cross` and walk to the beach. Once a second `conduct` sends free transports to them, and to goods that wait at a quay.
 * There is no list of crossings: who waits for what is written in the orders themselves. Whatever goes wrong on the way, nobody and nothing may wait for good.
 */
type Of<K extends Order['kind']> = Extract<Order, { kind: K }>;
const tile = (w: World, u: Unit): number => tileOf(u.y) * w.size + tileOf(u.x);
const middle = (v: number): number => v * ONE + ONE / 2;
/** Where people stand who walk up to a Forum. */
const door = (w: World, b: Building): number => (b.ty + 2) * w.size + b.tx + 2;

/** Those of `us` who cannot get to (x, y) on foot, because the sea lies between. */
export function overseas(w: World, us: readonly Unit[], x: number, y: number): Unit[] {
  if (!w.europe || !us.length || !seafaring(w, us[0]!.owner)) return []; const goal = ashore(w, null, Math.floor(x), Math.floor(y), ABOARD.click), land = goal === null ? -1 : landOf(w, goal); if (land < 0) return [];
  return us.filter(u => { const own = landOf(w, tile(w, u)); return own >= 0 && own !== land && u.type !== 'cart' && !afloat(u); });
}
/** Whether a side has a ship that carries people and goods, or is building one. */
export function fleetOf(w: World, p: PlayerId): { all: number; free: Unit[]; coming: number } {
  const free: Unit[] = []; let all = 0, coming = 0; for (const s of units(w, p)) if (UNITS[s.type].hold) { all++; if (!s.order && !s.aboard && !s.load) free.push(s); }
  for (const b of buildings(w, p)) coming += b.queue.filter(q => UNITS[q.type as UnitType]?.hold).length; return { all, free, coming };
}
const NONE = 'You need a Transport to cross the sea. A Harbor builds them';
/** Sends people over the sea to (x, y), where each goes on with what `then` says. It gets the place that is meant for them in the group. Returns why that cannot be, or null. */
export function cross(w: World, all: readonly Unit[], x: number, y: number, then: (u: Unit, x: number, y: number, via: { via?: { x: number; y: number; near: number } }) => Order): string | null {
  const N = w.size, us = [...all].sort((a, b) => a.id - b.id), p = us[0]!.owner, goal = ashore(w, null, Math.floor(x), Math.floor(y), ABOARD.click); if (goal === null) return 'No ship can land there';
  const { all: ships, free, coming } = fleetOf(w, p); if (!ships && !coming) return NONE;
  const groups = new Map<number, Unit[]>(); for (const u of us) { const l = landOf(w, tile(w, u)), g = groups.get(l); if (g) g.push(u); else groups.set(l, [u]); }
  let gone = 0;
  for (const g of groups.values()) {
    // The way of the one in the middle counts for all.
    const mx = g.reduce((n, u) => n + u.x, 0) / g.length, my = g.reduce((n, u) => n + u.y, 0) / g.length, off = (u: Unit): number => Math.abs(u.x - mx) + Math.abs(u.y - my), mid = g.reduce((a, b) => (off(b) < off(a) ? b : a)), v = voyage(w, p, tile(w, mid), goal); if (!v) continue;
    const lx = v.from.land % N, ly = Math.floor(v.from.land / N), wait = muster(w, g, lx, ly);
    // Their places on the other side are given out now, for everyone together, so that one ship after another fills up the same rows.
    const there = muster(w, g.map(u => ({ ...u, x: middle(v.to.land % N), y: middle(Math.floor(v.to.land / N)) })), goal % N, Math.floor(goal / N)), via = there.near ? { via: { x: there.x, y: there.y, near: there.near } } : {};
    for (const u of g) { const [px, py] = wait.spots.get(u.id)!, [tx, ty] = there.spots.get(u.id)!; setOrder(u, { kind: 'cross', x: px, y: py, land: v.from.land, sea: v.from.sea, gx: goal % N, gy: Math.floor(goal / N), ship: 0, wait: 0, then: then(u, tx, ty, via), ...(wait.near && { via: { x: wait.x, y: wait.y, near: wait.near } }) }); } gone += g.length;
  }
  if (!gone) return 'No ship can land there'; w.events.push({ type: 'crossing', owner: p, people: gone, ships: free.length }); return null;
}
/** A thousand people who all look for their way in the same tick would make the game stutter, so they set off within a quarter of a second. */
const later = (w: World, u: Unit): boolean => !u.goal && (w.tick + u.id) % 5 !== 0;
/** One tick of someone who crosses: to the beach, then aboard the ship that has come for them. */
export function waitAshore(w: World, u: Unit, o: Of<'cross'>): void {
  const s = o.ship ? getUnit(w, o.ship) : null, at = s?.order?.kind === 'ferry' ? s.order : null;
  if (o.ship && (!s || s.owner !== u.owner || !at || at.gx !== o.gx || at.gy !== o.gy || !fitsOn(w, s, u))) { o.ship = 0; o.wait = 0; }
  else if (s && at) {
    if (!s.path.length && s.goal && distanceTo(u.x, u.y, s) <= ABOARD.reach) { u.state = 'moving'; u.path = []; u.goal = null; if (s.cooldown <= 0) { at.wait = 0; embark(w, u, s, o.then); } return; }
    if (later(w, u)) return;
    // Someone shut in by trees or walls gives up, so that no ship comes for them again and again.
    u.state = 'moving'; if (!travel(w, u, { x: at.land % w.size, y: Math.floor(at.land / w.size), size: 0 }) || s.path.length || --u.think > 0) return;
    u.think = 20; if (++o.wait > ABOARD.wait) { setOrder(u, null); w.events.push({ type: 'rejected', owner: u.owner, reason: 'Someone cannot get to the shore' }); } return;
  }
  // Soldiers on the beach defend it.
  if (bears(u) && --u.think <= 0) { u.think = 10; const t = acquire(w, u, UNITS[u.type].sight, false, true); if (t) return setOrder(u, { kind: 'attack', target: t.id, resume: o }); }
  if (later(w, u)) return; u.state = 'moving';
  if (o.via) { // One way for the whole group until they are close, as on a march.
    const { x, y, near } = o.via; if (len(tileOf(u.x) - x, tileOf(u.y) - y) > near && !travel(w, u, { x, y, size: 0 })) return;
    delete o.via; if (sight(w, u, o.x, o.y)) { u.goal = { x: o.x, y: o.y, size: 0 }; u.path = [o.y * w.size + o.x]; return; }
  }
  travel(w, u, { x: o.x, y: o.y, size: 0 });
}
/** One tick of a ship that fetches people. It leaves once everyone it came for is aboard, or nobody has come for a while. */
export function ferry(w: World, s: Unit, o: Of<'ferry'>): void {
  const N = w.size; s.state = 'moving'; if (!berth(w, s, o.sea % N, Math.floor(o.sea / N))) return;
  s.state = 'idle'; if (--s.think > 0) return; s.think = 20;
  if (++o.wait <= CROSSING.linger) for (const u of units(w, s.owner)) if (u.order?.kind === 'cross' && u.order.ship === s.id) return;
  if (!s.aboard) return setOrder(s, null);
  // Nowhere to land any more: they are better off where they came from than at sea.
  const to = landing(w, s, o.gx, o.gy, false); if (to) { // Ships that arrive together land side by side.
    const taken = new Set<number>(); for (const u of units(w, s.owner)) if (u.order?.kind === 'land') taken.add(u.order.at); const spot = taken.has(to.at) ? alongShore(w, s.owner, to.beach, to.at, CROSSING.berths).find(q => !taken.has(q.sea)) : undefined; if (spot) { to.at = spot.sea; to.beach = spot.land; }
  } else w.events.push({ type: 'rejected', owner: s.owner, reason: 'No ship can land there' });
  setOrder(s, to ? { ...to, sorted: true } : { kind: 'land', x: o.land % N, y: Math.floor(o.land / N), aggressive: false, at: o.sea, beach: o.land, sorted: false, wait: 0 });
}

/** The oldest finished harbor of a town. */
export function harborOf(w: World, town: Building): Building | null { for (const b of buildings(w, town.owner)) if (b.type === 'harbor' && b.complete && townOf(w, b) === town) return b; return null; }
/** What stands in the way of sending goods by ship, or null. `to` is null for a new town, whose first goods go ashore on the beach. */
export function noCargo(w: World, from: Building, to: Building | null): 'ship' | 'from' | 'to' | null { const { all, coming } = fleetOf(w, from.owner); return !all && !coming ? 'ship' : !harborOf(w, from) ? 'from' : to && !harborOf(w, to) ? 'to' : null; }
/** Takes goods out of the store and leaves them at the quay, where the next free ship picks them up. */
export function quay(w: World, from: Building, to: Building, goods: Stock, found = false): void {
  const t = from.town!, same = t.quay?.find(c => c.to === to.id && c.found === found); for (const r of RESOURCES) t.store[r] -= goods[r];
  if (same) { add(same.goods, goods); same.wait = 0; } else (t.quay ??= []).push({ to: to.id, goods: { ...goods }, found, wait: 0 }); w.events.push({ type: 'quayed', owner: from.owner, place: t.place, goods: sum(goods) });
}
/** Whatever waits at the quay goes back into the store. */
export function clearQuay(b: Building): void { const t = b.town; if (!t?.quay) return; for (const c of t.quay) add(t.store, c.goods); delete t.quay; }
/** The spot at a harbor for this ship. */
function mooring(w: World, s: Unit, h: Building): number { const at = exit(w, h, { x: tileOf(s.x), y: tileOf(s.y), target: null }, true); return at ? at[1] * w.size + at[0] : -1; }
/** A ship whose goods have lost their goal brings them to the closest harbor that is left. Without any it waits with its load. */
export function homeward(w: World, s: Unit): void {
  let best: Building | null = null, bd = Infinity; for (const h of buildings(w, s.owner)) if (h.type === 'harbor' && h.complete) { const t = townOf(w, h), m = t?.town ? mooring(w, s, h) : -1, d = m < 0 ? null : footway(w, tile(w, s), m, true); if (t && d !== null && d < bd) { bd = d; best = t; } }
  setOrder(s, best && { kind: 'freight', from: 0, to: best.id, at: -1, found: false, wait: 0 }); if (!best) w.events.push({ type: 'rejected', owner: s.owner, reason: 'A ship with goods finds no harbor of yours' });
}
/** One tick of a ship that carries goods: to the quay, then to the other harbor. */
export function freight(w: World, s: Unit, o: Of<'freight'>): void {
  const N = w.size, full = s.load !== undefined; if (o.at >= 0) { s.state = 'moving'; if (!berth(w, s, o.at % N, Math.floor(o.at / N))) return; } s.state = 'idle'; if (s.cooldown > 0) return;
  // It lies where it was going, or has just begun. What it finds there decides.
  const from = getBuilding(w, o.from), to = getBuilding(w, o.to), mine = (b: Building | null): b is Building => b?.town !== undefined && b.owner === s.owner;
  if (!full) {
    const q = mine(from) ? from.town!.quay?.find(c => c.to === o.to && c.found === o.found) : undefined, h = q && harborOf(w, from!); if (!q || !h) return setOrder(s, null);
    if (o.at < 0 || distanceTo(s.x, s.y, h) > ABOARD.dock) return head(w, s, o, mooring(w, s, h));
    let room = roomOn(w, s); const load = empty(); for (const r of RESOURCES) { load[r] = Math.min(q.goods[r], room); room -= load[r]; q.goods[r] -= load[r]; } if (!sum(q.goods)) { const t = from!.town!; t.quay = t.quay!.filter(c => c !== q); if (!t.quay.length) delete t.quay; }
    s.load = load; o.at = -1; o.wait = 0; return;
  }
  if (!mine(to)) return homeward(w, s); const h = harborOf(w, to), unload = (): void => { add(to.town!.store, s.load!); w.events.push({ type: 'delivered', owner: s.owner, place: to.town!.place, goods: sum(s.load!) }); delete s.load; setOrder(s, null); };
  if (h) return o.at >= 0 && distanceTo(s.x, s.y, h) <= ABOARD.dock ? unload() : head(w, s, o, mooring(w, s, h));
  if (!o.found) return homeward(w, s); const near = o.wait ? { sea: o.at } : beach(w, s.owner, door(w, to), tile(w, s)); if (!near) return homeward(w, s);
  if (!o.wait) { if (o.at !== near.sea) return head(w, s, o, near.sea); o.wait = 1; }
  if (to.complete) return unload(); s.cooldown = 20; if (++o.wait > CROSSING.found) homeward(w, s);
}
/** Sets sail for a tile, or gives up if it is no place for a ship. If it keeps being pushed away from there, it waits a moment before it tries again. */
function head(w: World, s: Unit, o: Of<'freight'>, at: number): void { if (at < 0) { if (s.load) homeward(w, s); else setOrder(s, null); return; } if (o.at === at) s.cooldown = 20; o.at = at; }

/** A ship that has nothing to do and is badly worn goes to the closest harbor to be mended. */
export function tend(w: World, s: Unit): void {
  if (s.hp * 100 >= maxUnitHp(w, s) * CROSSING.worn || dockOf(w, s)) return; let best = -1, bd = Infinity;
  for (const h of buildings(w, s.owner)) if (h.type === 'harbor' && h.complete) { const m = mooring(w, s, h), d = m < 0 ? null : footway(w, tile(w, s), m, true); if (d !== null && d < bd) { bd = d; best = m; } } if (best >= 0) setOrder(s, { kind: 'move', x: best % w.size, y: Math.floor(best / w.size), aggressive: false });
}
/** Once a second: free transports are sent to people who wait, then to goods. */
export function conduct(w: World): void {
  const N = w.size;
  for (const [p, { out }] of w.players.entries()) {
    if (out || !seafaring(w, p)) continue; const groups = new Map<string, Unit[]>(), free: Unit[] = [], fetching = new Map<string, number>(), taken = new Set<number>(); let ships = 0, working = false;
    for (const u of units(w, p)) {
      const o = u.order; if (UNITS[u.type].hold) { ships++; if (o) working = true; if (o?.kind === 'ferry') taken.add(o.sea); if (!o && !u.aboard && !u.load) free.push(u); else if (o?.kind === 'freight' && !u.load) { const k = `${o.from}>${o.to}`; fetching.set(k, (fetching.get(k) ?? 0) + 1); } continue; }
      if (o?.kind === 'cross' && !o.ship) { const k = `${o.land}/${o.gx}/${o.gy}`, g = groups.get(k); if (g) g.push(u); else groups.set(k, [u]); }
    }
    if (!groups.size && ![...forums(w, p)].some(b => b.town!.quay)) { for (const s of free) tend(w, s); continue; } if (!ships) ships = fleetOf(w, p).coming;
    /** The free ship that is there first. */ const call = (at: number): Unit | null => { let best = -1, bd = Infinity; free.forEach((s, i) => { const d = footway(w, tile(w, s), at, true); if (d !== null && d < bd) { bd = d; best = i; } }); return best < 0 ? null : free.splice(best, 1)[0]!; };
    for (const g of groups.values()) {
      const first = g[0]!.order as Of<'cross'>, bx = middle(first.land % N), by = middle(Math.floor(first.land / N)), far = new Map(g.map(u => [u, len(u.x - bx, u.y - by)])); let left = g.sort((a, b) => far.get(a)! - far.get(b)! || a.id - b.id);
      for (const spot of free.length ? alongShore(w, p, first.land, first.sea, CROSSING.berths) : []) {
        if (!left.length) break; if (taken.has(spot.sea)) continue; const s = call(spot.sea); if (!s) break; working = true; taken.add(spot.sea); let room = roomOn(w, s); const rest: Unit[] = [];
        for (const u of left) { const need = ABOARD.each * placesOf(u); if (need > room) { rest.push(u); continue; } room -= need; const o = u.order as Of<'cross'>; o.ship = s.id; o.wait = 0; u.goal = null; }
        setOrder(s, { kind: 'ferry', land: spot.land, sea: spot.sea, gx: first.gx, gy: first.gy, wait: 0 }); s.think = 0; if (rest.length === left.length) break; left = rest;
      }
      // As long as any ship is at work it will be free some day, so they are patient, however many trips it takes.
      let stop = false; for (const u of left) { const o = u.order as Of<'cross'>; o.wait = working ? 0 : o.wait + 1; if (o.wait > CROSSING.patience || !ships) stop = true; }
      if (stop) { for (const u of left) setOrder(u, null); w.events.push({ type: 'rejected', owner: p, reason: ships ? `No Transport is free. ${left.length} wait at the shore` : `No Transport is left. ${left.length} wait at the shore` }); }
    }
    // Goods wait while an army gathers for a landing, or it would stand at the shore without ships.
    const punic = w.europe?.punic, army = punic?.side === p && punic.venture?.kind === 'landing' && !punic.venture.sent;
    for (const b of forums(w, p)) for (const c of [...(b.town!.quay ?? [])]) {
      const to = getBuilding(w, c.to), h = harborOf(w, b), lost = !to?.town || to.owner !== p || !ships || !h || (!c.found && !harborOf(w, to));
      if (!lost) { const k = `${b.id}>${c.to}`, trips = Math.ceil(sum(c.goods) / holdOf(w, { type: 'transport', owner: p })); for (let i = army ? trips : fetching.get(k) ?? 0; i < trips; i++) { const m = mooring(w, free[0] ?? { x: middle(h.tx), y: middle(h.ty) } as Unit, h), s = m < 0 ? null : call(m); if (!s) break; setOrder(s, { kind: 'freight', from: b.id, to: c.to, at: -1, found: c.found, wait: 0 }); working = true; } c.wait = working || army ? 0 : c.wait + 1; }
      if (!lost && c.wait <= CROSSING.patience) continue;
      const t = b.town!; add(t.store, c.goods); t.quay = t.quay!.filter(q => q !== c); if (!t.quay.length) delete t.quay; w.events.push({ type: 'rejected', owner: p, reason: `${sum(c.goods)} goods are back in the store, no ship could take them` });
    }
  }
}
/** Tells how far it is from one tile to another for people of side `p`, over the sea if need be, in thousandths of a tile on foot. */
export function reach(w: World, a: number, b: number, ships: boolean): { d: number; sea: boolean } | null { const d = footway(w, a, b); if (d !== null) return { d, sea: false }; const s = ships ? overWater(w, a, b) : null; return s === null ? null : { d: s, sea: true }; }
