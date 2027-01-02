import { BOUNTY, TRADE } from '../data';
import { len } from '../math';
import { landOf } from '../routes';
import { ONE, type Building, type Order, type PlayerId, type Unit, type World } from '../types';
import { empty, storeOf, townOf } from '../towns';
import { stands } from '../upgrades';
import { buildings, distanceTo, getBuilding, tileOf } from '../world';
import { travel } from './movement';
import { setOrder } from './orders';

/**
 * Traders go to and fro between the Markets of two towns of their side and bring gold home. This gold comes from nowhere, like that of a mine that never runs dry,
 * so it is tied to two things: every Trader needs room in a Domus, and what a trip brings follows the straight distance between the Markets.
 * Nobody walks less than that, so no order and no detour can ever make a Trader earn faster than on a straight road.
 */

const open = (w: World, id: number, p: PlayerId): Building | null => { const b = getBuilding(w, id); return b?.type === 'market' && b.owner === p && b.complete ? b : null; };
const middle = (w: World, b: Building): number => (b.ty + (b.size >> 1)) * w.size + b.tx + (b.size >> 1);
const apart = (w: World, a: number, b: number): number => len((a % w.size) - (b % w.size), Math.floor(a / w.size) - Math.floor(b / w.size));
const pays = (w: World, p: PlayerId, from: number, to: number): number => Math.floor((apart(w, from, to) * TRADE.gold * (stands(w, p, 'saturn') ? BOUNTY.trade : 100)) / 10000);
/** What a Trader brings home from each trip between two Markets. */
export const fare = (w: World, home: Building, away: Building): number => pays(w, home.owner, middle(w, away), middle(w, home));
/** The finished Market of a side closest to a tile on the same land. With `not`, only those of other towns than that one's. */
function closest(w: World, p: PlayerId, tile: number, land: number, not: Building | null): Building | null {
  const town = not && townOf(w, not); let best: Building | null = null, bd = Infinity;
  for (const b of buildings(w, p)) if (b.type === 'market' && b.complete && landOf(w, middle(w, b)) === land && !(town && townOf(w, b) === town)) { const d = apart(w, tile, middle(w, b)); if (d < bd) { bd = d; best = b; } }
  return best;
}
/** The Market that Traders of `b` go to unless they are told otherwise: the closest one of another town. */
export const partner = (w: World, b: Building): Building | null => closest(w, b.owner, middle(w, b), landOf(w, middle(w, b)), b);

/** Sends a Trader to trade with the Market `to`. He keeps his home if that is in another town, or takes the closest. Every route begins at home, so that nobody is paid for a trip he did not make. Returns why not, if he cannot. */
export function engageTrader(w: World, u: Unit, to: Building, from: Building | null = null): string | null {
  const here = tileOf(u.y) * w.size + tileOf(u.x), land = landOf(w, middle(w, to)); if (landOf(w, here) !== land) return 'Traders cannot cross the sea by themselves';
  const now = from ?? (u.order?.kind === 'trade' ? open(w, u.order.home, u.owner) : null), home = now && townOf(w, now) !== townOf(w, to) && landOf(w, middle(w, now)) === land ? now : closest(w, u.owner, here, land, to);
  if (!home) return 'Trade needs a Market in another of your towns on this land';
  if (u.order?.kind !== 'trade' || u.order.home !== home.id || u.order.away !== to.id) { setOrder(u, { kind: 'trade', home: home.id, away: to.id, back: true, wait: 0 }); u.cooldown = 0; u.think = 0; }
  return null;
}
/** A Market is gone. Its Traders take the closest other one, or stop and say so. */
function reroute(w: World, u: Unit, o: Extract<Order, { kind: 'trade' }>, home: Building | null, away: Building | null): void {
  const here = tileOf(u.y) * w.size + tileOf(u.x), land = landOf(w, here), h = home ?? closest(w, u.owner, here, land, null);
  const a = h && (away && townOf(w, away) !== townOf(w, h) ? away : closest(w, u.owner, middle(w, h), landOf(w, middle(w, h)), h));
  // Whoever has gold with him brings it home first, even if there is nobody left to trade with.
  if (!h || (!a && !u.load)) { setOrder(u, null); w.events.push({ type: 'route', owner: u.owner, x: u.x, y: u.y, what: 'over' }); return; }
  setOrder(u, { kind: 'trade', home: h.id, away: a?.id ?? -1, back: o.back || h !== home, wait: 0 }); u.think = 0; if (a) w.events.push({ type: 'route', owner: u.owner, x: u.x, y: u.y, what: 'moved' });
}
/** Until when nobody sets out between two Markets, because a Trader was struck down on the way. Carts keep to the same date. */
export const waryUntil = (w: World, away: Building | null): number => (away && townOf(w, away)?.town?.wary) || 0;
/** One tick of a Trader. */
export function trade(w: World, u: Unit, o: Extract<Order, { kind: 'trade' }>): void {
  const home = open(w, o.home, u.owner), away = open(w, o.away, u.owner); if (!home || (!away && !(o.back && u.load))) return reroute(w, u, o, home, away);
  if (u.cooldown > 0) { if (u.state !== 'idle') u.state = 'gathering'; return; } // Loading and haggling.
  if (!u.goal && waryUntil(w, away) > w.tick) { u.state = 'idle'; u.cooldown = 20 + (u.id % 80); return; } // Those on the road go on, everyone else waits. They set out one by one.
  const goal = o.back ? home : away!; u.state = o.back ? 'returning' : 'moving'; if (!u.path.length && u.goal && --u.think > 0) return;
  if (!travel(w, u, { x: goal.tx, y: goal.ty, size: goal.size })) return;
  if (distanceTo(u.x, u.y, goal) > ONE * 1.5) { // The way is shut. He tries again for a while.
    if (++o.wait < TRADE.patience) { u.think = 100; return; } setOrder(u, null); w.events.push({ type: 'route', owner: u.owner, x: u.x, y: u.y, what: 'shut' }); return;
  }
  o.wait = 0; o.back = !o.back; u.goal = null; u.path = []; u.think = 0; u.cooldown = TRADE.stop;
  if (o.back) { u.load = { ...empty(), gold: fare(w, home, goal) }; u.work = middle(w, goal); return; }
  if (!u.load) return;
  // If he found a new home on the way, he only gets what the way to there is worth.
  const gold = Math.min(u.load.gold, pays(w, u.owner, u.work, middle(w, home))) || 0, town = townOf(w, home); delete u.load; u.work = 0; storeOf(w, home).gold += gold;
  w.events.push({ type: 'traded', owner: u.owner, unit: u.id, home: home.id, away: o.away, gold }); if (town) w.events.push({ type: 'flow', owner: u.owner, town: town.id, resource: 'gold', amount: gold });
}
