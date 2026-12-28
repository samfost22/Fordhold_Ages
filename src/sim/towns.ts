import { UNITS } from './data';
import { PLACES, TOWNS } from './europeMap';
import { ONE, RESOURCES, type Building, type Cost, type PlayerId, type ResourceKind, type Stock, type Town, type World } from './types';

/**
 * Who pays for what. In the living Europe every Forum is a town with a store of its own, and whatever stands or happens somewhere belongs to the closest one.
 * Everywhere else a side has a single store, `Player.stock`. Systems ask here and never read either of them directly.
 */
export const empty = (): Stock => ({ food: 0, wood: 0, gold: 0, stone: 0 });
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
export const larder = (w: World, p: PlayerId, x: number, y: number): Stock => (w.europe && townAt(w, p, x, y, b => (b.town?.store.food ?? 0) > 0)?.town?.store) || w.players[p]!.stock;
/** Everything that lies in the stores of a side. What is on carts does not count. */
export function wealth(w: World, p: PlayerId): Stock { const all = { ...w.players[p]!.stock }; for (const b of w.sites.values()) if (b.owner === p && b.town) add(all, b.town.store); return all; }

export function add(to: Stock, goods: Cost): void { for (const r of RESOURCES) to[r] += goods[r] ?? 0; }
export const sum = (c: Cost): number => RESOURCES.reduce((n, r) => n + (c[r] ?? 0), 0);
export const missing = (from: Stock, c: Cost): ResourceKind | null => RESOURCES.find(r => from[r] < (c[r] ?? 0)) ?? null;
export const canAfford = (from: Stock, c: Cost): boolean => missing(from, c) === null;
export function pay(from: Stock, c: Cost): void { for (const r of RESOURCES) from[r] -= c[r] ?? 0; }

/** Towns carry a number instead of a name: an index into PLACES, or beyond its end for one without a known place nearby. */
export const placeName = (place: number): string => PLACES[place]?.[0] ?? `Colonia ${place - PLACES.length + 1}`;
/** The closest known place whose name is still free, at most this many tiles away. */
const NAMED = 45;
export function newTown(w: World, tx: number, ty: number): Town {
  const taken = new Set<number>(); for (const b of w.sites.values()) if (b.town) taken.add(b.town.place);
  let place = -1, bd = NAMED * NAMED; PLACES.forEach(([, x, y], i) => { const d = (x - tx - 2) * (x - tx - 2) + (y - ty - 2) * (y - ty - 2); if (d < bd && !taken.has(i)) { bd = d; place = i; } });
  if (place < 0) for (place = PLACES.length; taken.has(place);) place++;
  return { place, store: empty() };
}
/** Makes every Forum a town. The goods of each side go to its oldest one. For new worlds, and for those saved when a side still had a single store. */
export function chartTowns(w: World): void {
  const chief = Object.keys(TOWNS); w.players.forEach((p, i) => {
    const own = [...w.sites.values()].filter(b => b.owner === i && isForum(b) && !b.town), first = own.find(b => b.complete); if (!first) return;
    const home = chief.indexOf(i ? w.europe!.peoples[i - 1] ?? '' : 'rome'); first.town = { place: home, store: p.stock }; p.stock = empty(); for (const b of own) b.town ??= newTown(w, b.tx, b.ty);
  });
}
/** Seconds a cart needs for so many thousandths of a tile without any road. */
export const cartSeconds = (way: number): number => Math.round(((way / 1000) * ONE) / UNITS.cart.speed / 20);
