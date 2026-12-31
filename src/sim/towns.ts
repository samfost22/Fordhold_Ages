import { KEEPING } from './data';
import { OVERSEAS, OVERSEAS_FROM, PLACES, TOWNS } from './europeMap';
import { ONE, RESOURCES, Vis, type Building, type Cost, type PlayerId, type ResourceKind, type Stock, type Keep, type Town, type Unit, type World } from './types';
import { afloat, bears, fights, tileOf, units } from './world';

/**
 * Who pays for what. In the living Europe every Forum is a town with a store of its own, and whatever stands or happens somewhere belongs to the closest one.
 * Everywhere else a side has a single store, `Player.stock`. Systems ask here and never read either of them directly.
 */
export const empty = (): Stock => ({ food: 0, wood: 0, gold: 0, stone: 0 });
export const noKeep = (): Keep => ({ soldiers: 0, goods: empty() });
export const isForum = (b: Building): boolean => b.type === 'townCenter';
/** The finished Forums of a side, oldest first. */
export function* forums(w: World, p: PlayerId): Generator<Building> { for (const b of w.sites.values()) if (b.owner === p && b.complete && isForum(b)) yield b; }
/** Squared distance in tiles from the middle of a Forum. */
const far = (b: Building, x: number, y: number): number => (b.tx + 2 - x) * (b.tx + 2 - x) + (b.ty + 2 - y) * (b.ty + 2 - y);
/** The closest finished Forum of a side that `fits`, or null. Of two equally close ones, the older. */
export function townAt(w: World, p: PlayerId, x: number, y: number, fits: (b: Building) => boolean = () => true): Building | null {
  let best: Building | null = null, bd = Infinity; for (const b of forums(w, p)) { const d = far(b, x, y); if (d < bd && fits(b)) { bd = d; best = b; } } return best;
}
/** The store that pays for something of side `p` at tile (x, y). */
export const storeAt = (w: World, p: PlayerId, x: number, y: number): Stock => (w.europe && townAt(w, p, x, y)?.town?.store) || w.players[p]!.stock;
/** The town a building belongs to. A Forum is its own. */
export const townOf = (w: World, b: Building): Building | null => (isForum(b) && b.complete ? b : townAt(w, b.owner, b.tx + (b.size >> 1), b.ty + (b.size >> 1)));
export const storeOf = (w: World, b: Building): Stock => (w.europe && townOf(w, b)?.town?.store) || w.players[b.owner]!.stock;
/** Where a soldier at (x, y) gets bread from: the closest town that has any, so that a new one with an empty store starves nobody. */
export const larder = (w: World, p: PlayerId, x: number, y: number): { store: Stock; town: number | null } => { const b = w.europe ? townAt(w, p, x, y, b => (b.town?.store.food ?? 0) > 0) : null; return { store: b?.town?.store ?? w.players[p]!.stock, town: b?.id ?? null }; };
/** Everything that lies in the stores of a side. What is on carts does not count. */
export function wealth(w: World, p: PlayerId): Stock { const all = { ...w.players[p]!.stock }; for (const b of w.sites.values()) if (b.owner === p && b.town) add(all, b.town.store); return all; }

export function add(to: Stock, goods: Cost): void { for (const r of RESOURCES) to[r] += goods[r] ?? 0; }
export const sum = (c: Cost): number => RESOURCES.reduce((n, r) => n + (c[r] ?? 0), 0);
export const missing = (from: Stock, c: Cost): ResourceKind | null => RESOURCES.find(r => from[r] < (c[r] ?? 0)) ?? null;
export const canAfford = (from: Stock, c: Cost): boolean => missing(from, c) === null;
export function pay(from: Stock, c: Cost): void { for (const r of RESOURCES) from[r] -= c[r] ?? 0; }

/** Towns carry a number instead of a name: an index into PLACES, or from OVERSEAS_FROM on into OVERSEAS. Any other stands for a town without a known place nearby. */
export const placeName = (place: number): string => PLACES[place]?.[0] ?? OVERSEAS[place - OVERSEAS_FROM]?.[0] ?? `Colonia ${place - PLACES.length + 1}`;
/** The number of the known place closest to a tile, for telling a person which coast is meant. */
export function placeNear(tx: number, ty: number): number {
  let place = 0, bd = Infinity; for (const [list, from] of [[PLACES, 0], [OVERSEAS, OVERSEAS_FROM]] as const) list.forEach(([, x, y], k) => { const d = (x - tx) * (x - tx) + (y - ty) * (y - ty); if (d < bd) { bd = d; place = from + k; } }); return place;
}
/** The closest known place whose name is still free, at most this many tiles away. */
const NAMED = 45;
export function newTown(w: World, tx: number, ty: number): Town {
  const taken = new Set<number>(); for (const b of w.sites.values()) if (b.town) taken.add(b.town.place);
  let place = -1, bd = NAMED * NAMED; for (const [list, from] of [[PLACES, 0], [OVERSEAS, OVERSEAS_FROM]] as const) list.forEach(([, x, y], k) => { const i = from + k; const d = (x - tx - 2) * (x - tx - 2) + (y - ty - 2) * (y - ty - 2); if (d < bd && !taken.has(i)) { bd = d; place = i; } });
  if (place < 0) for (place = PLACES.length; taken.has(place);) place++;
  return { place, store: empty(), keep: noKeep(), wary: 0 };
}
/** Makes every Forum a town. The goods of each side go to its oldest one. For new worlds, and for those saved when a side still had a single store. */
export function chartTowns(w: World): void {
  const chief = Object.keys(TOWNS); w.players.forEach((p, i) => {
    const own = [...w.sites.values()].filter(b => b.owner === i && isForum(b) && !b.town), first = own.find(b => b.complete); if (!first) return;
    const id = i ? w.europe!.peoples[i - 1] ?? '' : 'rome', home = chief.indexOf(id); first.town = { place: id === 'carthaginians' ? OVERSEAS_FROM + OVERSEAS.findIndex(([name]) => name === 'Carthago') : home, store: p.stock, keep: noKeep(), wary: 0 }; p.stock = empty(); for (const b of own) b.town ??= newTown(w, b.tx, b.ty);
  });
}
/** Seconds for so many thousandths of a tile at `speed`, without any road. */
export const walkSeconds = (way: number, speed: number): number => Math.round(((way / 1000) * ONE) / speed / 20);

/** Who lives in a town, and what is on its way there. */
export interface Folk { villagers: Unit[]; /** Soldiers around the Forum. */ guards: Unit[]; /** People under way to it. */ coming: Unit[]; /** Goods on carts bound for it. */ goods: Stock }
/** The order to walk somewhere that someone has, or goes back to after a fight. */
const walk = (u: Unit): Extract<Unit['order'], { kind: 'move' }> | null => { const now = u.order?.kind === 'attack' || u.order?.kind === 'heal' ? u.order.resume : u.order, o = now?.kind === 'cross' ? now.then : now; return o?.kind === 'move' ? o : null; };
/** The town that someone moves to over the sea, or is going to build there. */
const bound = (u: Unit): number | undefined => { const o = u.order?.kind === 'cross' ? u.order.then : u.order; return o?.kind === 'build' ? o.target : walk(u)?.to; };
/**
 * Everyone of a side by town. A villager belongs to the closest one, a soldier to the one he stands guard at, and whoever is on the way to where he goes.
 * Soldiers further out are in the `field`: an army at war is nobody's to give away.
 */
export function census(w: World, p: PlayerId): { towns: Map<number, Folk>; field: Unit[] } {
  const all = [...forums(w, p)], towns = new Map<number, Folk>(), field: Unit[] = []; for (const b of w.sites.values()) if (b.owner === p && b.town) towns.set(b.id, { villagers: [], guards: [], coming: [], goods: empty() });
  const home = (x: number, y: number, reach = Infinity): number | null => { let best: number | null = null, bd = reach * reach; for (const b of all) { const d = far(b, x, y); if (d < bd) { bd = d; best = b.id; } } return best; };
  for (const u of units(w, p)) {
    if (u.type === 'trader') continue; // They belong to a route and not to a town.
    if (u.type === 'cart') { const f = u.order?.kind === 'haul' && towns.get(u.order.to); if (f) add(f.goods, u.load!); continue; }
    if (afloat(u)) { // Whoever and whatever is on board counts where it is going.
      if (u.order?.kind === 'freight' && u.load) { const f = towns.get(u.order.to); if (f) add(f.goods, u.load); } for (const v of u.aboard ?? []) towns.get(bound(v) ?? -1)?.coming.push(v); continue;
    }
    if (u.order?.kind === 'cross') { const f = towns.get(bound(u) ?? -1); if (f) f.coming.push(u); else if (bears(u)) field.push(u); continue; }
    const go = walk(u), to = go?.to === undefined ? undefined : towns.get(go.to), x = tileOf(u.x), y = tileOf(u.y); if (to) { to.coming.push(u); continue; }
    if (!bears(u)) { const t = home(x, y); if (t !== null) towns.get(t)!.villagers.push(u); continue; }
    const at = go ? home(go.x, go.y, KEEPING.guard) : home(x, y, KEEPING.guard); if (at === null) field.push(u); else if (go && home(x, y, KEEPING.guard) !== at) towns.get(at)!.coming.push(u); else towns.get(at)!.guards.push(u);
  }
  for (const b of all) for (const c of b.town!.quay ?? []) { const f = towns.get(c.to); if (f) add(f.goods, c.goods); }
  return { towns, field };
}
/** Enemy soldiers close to each Forum of a side, as far as that side can see them. */
export function threats(w: World, p: PlayerId): Map<number, number> {
  const all = [...forums(w, p)], out = new Map(all.map(b => [b.id, 0])), { vis } = w.players[p]!;
  for (const u of units(w)) if (u.owner !== p && fights(u)) { const x = tileOf(u.x), y = tileOf(u.y); if (vis.length && vis[y * w.size + x] !== Vis.Visible) continue; for (const b of all) if (far(b, x, y) < KEEPING.alarm * KEEPING.alarm) out.set(b.id, out.get(b.id)! + 1); }
  return out;
}
