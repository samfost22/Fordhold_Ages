import { MARKET } from './data';
import { storeOf } from './towns';
import { spreadOf } from './upgrades';
import type { Building, Cost, PlayerId, Stock, World } from './types';

/**
 * The Market of the living Europe swaps food, wood and stone for gold and back, `MARKET.lot` at a time.
 * Every side has prices of its own, the same in all its Markets. Selling lowers a price, buying raises it, and with time it comes back.
 * One can never get richer by swapping to and fro: whoever buys pays more than whoever sells gets, by more than a single swap moves the price.
 */
export const WARES = ['food', 'wood', 'stone'] as const;
export type Ware = (typeof WARES)[number];
export const isWare = (r: unknown): r is Ware => WARES.includes(r as Ware);
/** Prices for a new world: gold for one lot, before the Market takes its part. One row for each side, in the order of `WARES`. */
export const freshPrices = (sides: number): number[][] => Array.from({ length: sides }, () => WARES.map(() => MARKET.normal));
export const priceOf = (w: World, p: PlayerId, r: Ware): number => w.europe!.prices[p]![WARES.indexOf(r)]!;
/** Gold for one lot at such a price, for whoever sells it or buys it. `spread` is the percent the Market keeps, see `spreadOf`. */
export const goldFor = (price: number, buy: boolean, spread: number): number => (buy ? Math.ceil((price * (100 + spread)) / 100) : Math.floor((price * (100 - spread)) / 100));
const moved = (price: number, buy: boolean): number => (buy ? Math.min(MARKET.most, price + MARKET.step) : Math.max(MARKET.least, price - MARKET.step));

export interface Deal { lots: number; /** Paid or received for all of them. */ gold: number; /** Price afterwards. */ price: number }
/** What a store can swap at once, up to so many lots. Each lot moves the price for the next one. */
export function deal(w: World, p: PlayerId, store: Stock, r: Ware, lots: number, buy: boolean): Deal {
  const out: Deal = { lots: 0, gold: 0, price: priceOf(w, p, r) }, spread = spreadOf(w, p);
  while (out.lots < lots) {
    const g = goldFor(out.price, buy, spread); if (buy ? store.gold < out.gold + g : store[r] < (out.lots + 1) * MARKET.lot) break;
    out.lots++; out.gold += g; out.price = moved(out.price, buy);
  }
  return out;
}
/** Swaps as many lots as the town of this Market can pay for. A reason if that is none. */
export function swap(w: World, b: Building, r: Ware, lots: number, buy: boolean): string | null {
  const store = storeOf(w, b), d = deal(w, b.owner, store, r, lots, buy); if (!d.lots) return `Not enough ${buy ? 'gold' : r}`;
  const goods = d.lots * MARKET.lot; store[r] += buy ? goods : -goods; store.gold += buy ? -d.gold : d.gold; w.europe!.prices[b.owner]![WARES.indexOf(r)] = d.price;
  w.events.push({ type: 'swapped', owner: b.owner, ware: r, goods, gold: d.gold, buy }); return null;
}
/** Prices come back toward normal, a little at a time. */
export function settlePrices(w: World): void {
  if (w.tick % MARKET.settle) return;
  for (const row of w.europe!.prices) for (let i = 0; i < row.length; i++) row[i] = row[i]! + Math.sign(MARKET.normal - row[i]!);
}
/** What a computer side swaps next, or null. It wants to have `goal` in store, sells what it has far too much of, and buys what it lacks. With `idle` hands nothing is too dear to buy and nothing too cheap to sell. */
export function bargain(w: World, p: PlayerId, store: Stock, goal: Cost, idle = false): { ware: Ware; lots: number; buy: boolean } | null {
  const over = (r: Ware): number => store[r] - (goal[r] ?? 0), gold = store.gold - (goal.gold ?? 0);
  const short = WARES.filter(r => over(r) < 0).sort((a, b) => over(a) - over(b) || WARES.indexOf(a) - WARES.indexOf(b))[0];
  if (short && gold >= goldFor(priceOf(w, p, short), true, spreadOf(w, p)) && (idle || priceOf(w, p, short) <= MARKET.dear)) return { ware: short, lots: Math.min(3, Math.ceil(-over(short) / MARKET.lot)), buy: true };
  const rich = WARES.filter(r => over(r) >= MARKET.plenty && (idle || priceOf(w, p, r) >= MARKET.cheap || (gold < 0 && over(r) >= MARKET.heap))).sort((a, b) => over(b) - over(a) || WARES.indexOf(a) - WARES.indexOf(b))[0];
  return rich && (gold < 0 || short || over(rich) >= MARKET.heap) ? { ware: rich, lots: Math.min(5, Math.floor((over(rich) - MARKET.plenty) / MARKET.lot) + 1), buy: false } : null;
}
