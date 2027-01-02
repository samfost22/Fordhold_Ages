import type { Command, People } from '../sim/commands';
import { sideName } from '../sim/europe';
import { ABOARD, BUILDINGS, KEEPING, TRADE, UNITS, WINTER } from '../sim/data';
import { footway, voyage, wayOf } from '../sim/routes';
import { fleetOf } from '../sim/systems/crossings';
import { fare } from '../sim/systems/trade';
import { add, census, empty, forums, isForum, threats, townAt, townOf, walkSeconds, type Folk } from '../sim/towns';
import { ONE, RESOURCES, TICK_RATE, type Building, type Keep, type PlayerId, type ResourceKind, type SimEvent, type Stock, type UnitType, type World } from '../sim/types';
import { buildCost, holdOf } from '../sim/upgrades';
import { bears, buildings, fights, getBuilding, stormy, tileOf, units, warship } from '../sim/world';

/** What a person can tell about their towns, worked out from the world and never written to it. No page code in here, so that tests can ask the same questions. */

/** What came into each store and was eaten from it over the last minute of the match. Building and training are not counted, because nobody does those steadily. */
export class Flows {
  private list: { tick: number; town: number; resource: ResourceKind; amount: number }[] = []; private since = 0;
  /** When each Trader last came home, and how many ticks the whole trip took. */ readonly trips = new Map<number, { tick: number; home: number; away: number; took: number | null }>();
  reset(tick: number): void { this.list = []; this.since = tick; this.trips.clear(); }
  note(events: readonly SimEvent[], tick: number, me: PlayerId): void { for (const e of events) if (e.type === 'flow' && e.owner === me) this.list.push({ tick, town: e.town, resource: e.resource, amount: e.amount }); else if (e.type === 'traded' && e.owner === me) { const last = this.trips.get(e.unit); this.trips.set(e.unit, { tick, home: e.home, away: e.away, took: last && last.home === e.home && last.away === e.away ? tick - last.tick : null }); } }
  /** Per minute, or null as long as there is too little to go by. */
  rate(town: number, tick: number): Stock | null {
    const MINUTE = 60 * TICK_RATE, old = this.list.findIndex(f => f.tick > tick - MINUTE); if (old > 0) this.list.splice(0, old); else if (old < 0) this.list = [];
    const span = Math.min(MINUTE, tick - this.since); if (span < MINUTE / 4) return null; const out = empty(); for (const f of this.list) if (f.town === town) out[f.resource] += f.amount; for (const r of RESOURCES) out[r] = Math.round((out[r] * MINUTE) / span); return out;
  }
}
/** What orders that are still waiting, because the game is paused, will take out of a town. */
export function promised(w: World, queue: readonly Command[], town: number): { goods: Stock; people: People } {
  const goods = empty(), people: People = {}; for (const c of queue) if ((c.type === 'send' || c.type === 'settle') && c.from === town) { add(goods, c.goods); if (c.type === 'settle') add(goods, buildCost(w, c.player, 'townCenter')); for (const [t, n] of Object.entries(c.people ?? {})) people[t as UnitType] = (people[t as UnitType] ?? 0) + n; } return { goods, people };
}
/** The target of a town, counting an order that is still waiting. */
export function targetOf(queue: readonly Command[], b: Building): Keep { const last = queue.filter(c => c.type === 'keep' && c.town === b.id).at(-1); return last?.type === 'keep' ? { soldiers: last.soldiers, goods: { ...empty(), ...last.goods } } : b.town!.keep; }

export interface Report { town: Building; folk: Folk; idle: number; soldiers: number; coming: number; rate: Stock | null; keep: Keep; /** Enemy soldiers at the gate. */ enemies: number; /** 3 attack, 2 hunger, 1 something is missing, 0 nothing. */ need: 0 | 1 | 2 | 3; what: string }
const minutes = (n: number): string => (n < 1 ? 'less than a minute' : `${Math.floor(n)} min`);
/** One report for each finished town, the one in greatest need first. `struck` holds towns that have been hit a moment ago. */
export function reports(w: World, me: PlayerId, flows: Flows, queue: readonly Command[], struck: ReadonlySet<number> = new Set()): { towns: Report[]; field: ReturnType<typeof census>['field'] } {
  const { towns, field } = census(w, me), danger = threats(w, me), out: Report[] = [];
  for (const town of forums(w, me)) {
    const folk = towns.get(town.id)!, keep = targetOf(queue, town), rate = flows.rate(town.id, w.tick), enemies = danger.get(town.id) ?? 0, soldiers = folk.guards.filter(fights).length, coming = folk.coming.filter(fights).length, idle = folk.villagers.filter(u => u.state === 'idle').length, food = town.town!.store.food; let need: Report['need'] = 0, what = '';
    const lack = [...(keep.soldiers > soldiers + coming ? [`${keep.soldiers - soldiers - coming} soldier${keep.soldiers - soldiers - coming > 1 ? 's' : ''}`] : []), ...RESOURCES.filter(r => (keep.goods[r] - town.town!.store[r] - folk.goods[r]) * KEEPING.share >= Math.max(1, keep.goods[r])).map(r => `${keep.goods[r] - town.town!.store[r] - folk.goods[r]} ${r}`)];
    if (enemies || struck.has(town.id)) { need = 3; what = enemies ? `${enemies} ${enemies > 1 ? 'enemies' : 'enemy'} at the gate` : 'Under attack'; }
    else if (rate && rate.food < 0 && food < -3 * rate.food) { need = 2; what = food ? `Food for ${minutes(food / -rate.food)}` : 'No food left'; }
    else if (lack.length) { need = 1; what = `Lacks ${lack.join(', ')}`; } else if (idle) { need = 1; what = `${idle} without work`; }
    out.push({ town, folk, idle, soldiers, coming, rate, keep, enemies, need, what });
  }
  return { towns: out.sort((a, b) => b.need - a.need || a.town.id - b.town.id), field };
}

/** Seconds that a group needs, which is what its slowest member needs. */
export const journey = (way: number, types: readonly UnitType[]): number => walkSeconds(way, Math.min(...(types.length ? types : (['cart'] as const)).map(t => UNITS[t].speed)));
/** Tiles on both sides of a way within which enemy soldiers and foreign towns count as dangerous. */
const WIDE = 8, GATE = 14;
/** Whether a way is safe as far as this side can know. `sees` tells which enemies are in sight. */
export function safety(w: World, me: PlayerId, way: readonly number[], sees: (e: Parameters<typeof bears>[0] | Building) => boolean): { bad: boolean; text: string } {
  const N = w.size, close = (x: number, y: number, r: number): boolean => way.some(t => { const a = (t % N) - x, b = Math.floor(t / N) - y; return a * a + b * b < r * r; }), names = (all: Set<PlayerId>): string => [...all].map(p => `the ${sideName(w, p)}`).join(' and '), there = new Set<PlayerId>(), gates = new Set<PlayerId>();
  for (const u of units(w)) if (u.owner !== me && bears(u) && !there.has(u.owner) && sees(u) && close(u.x / ONE, u.y / ONE, WIDE)) there.add(u.owner); if (there.size) return { bad: true, text: `Soldiers of ${names(there)} are on the way` };
  for (const b of buildings(w)) if (b.owner !== me && isForum(b) && !gates.has(b.owner) && sees(b) && close(b.tx + 2, b.ty + 2, GATE)) gates.add(b.owner); if (gates.size) return { bad: true, text: `Leads past a town of ${names(gates)}` };
  const { vis } = w.players[me]!; return vis.length && way.some(t => !vis[t]) ? { bad: true, text: 'Leads through land nobody has seen' } : { bad: false, text: 'No danger in sight' };
}
/** Traders between the same two Markets. `trip` is the gold that one of them brings each time, `rate` what all of them bring in a minute: measured on their last trips, or reckoned without roads before there were any. */
export interface TradeRoute { home: Building; away: Building; from: Building | null; to: Building | null; traders: number; trip: number; rate: number; way: number[]; safe: { bad: boolean; text: string } }
export function tradeRoutes(w: World, me: PlayerId, flows: Flows, sees: Parameters<typeof safety>[3]): TradeRoute[] {
  const all = new Map<string, { home: Building; away: Building; ids: number[] }>(), door = (b: Building): number => (b.ty + 1) * w.size + b.tx + 1; for (const id of flows.trips.keys()) if (!w.entities.has(id)) flows.trips.delete(id);
  for (const u of units(w, me)) if (u.order?.kind === 'trade') { const home = getBuilding(w, u.order.home), away = getBuilding(w, u.order.away); if (!home || !away) continue; const k = `${home.id}/${away.id}`, r = all.get(k); if (r) r.ids.push(u.id); else all.set(k, { home, away, ids: [u.id] }); }
  return [...all.values()].map(({ home, away, ids }) => {
    const trip = fare(w, home, away), way = wayOf(w, door(home), door(away)) ?? [], long = 2 * (((footway(w, door(home), door(away)) ?? 0) / 1000) * (ONE / UNITS.trader.speed) + TRADE.stop); let rate = 0;
    for (const id of ids) { const t = flows.trips.get(id); rate += (trip * 60 * TICK_RATE) / (t?.took && t.home === home.id && t.away === away.id ? t.took : long); }
    return { home, away, from: townOf(w, home), to: townOf(w, away), traders: ids.length, trip, rate: Math.round(rate), way, safe: safety(w, me, way, sees) };
  }).sort((a, b) => b.rate - a.rate || a.home.id - b.home.id || a.away.id - b.away.id);
}
/** Whether the sea on a way is safe as far as this side can know: no enemy warship is there, nobody shoots at it from the shore, and it is not winter. */
export function waters(w: World, me: PlayerId, way: readonly number[], sees: Parameters<typeof safety>[3]): { bad: boolean; text: string } {
  const N = w.size; for (const u of units(w)) if (u.owner !== me && warship(u) && sees(u) && way.some(t => (t % N - u.x / ONE) ** 2 + (Math.floor(t / N) - u.y / ONE) ** 2 < WIDE * WIDE)) return { bad: true, text: `Warships of the ${sideName(w, u.owner)} are on the way` };
  for (const b of buildings(w)) { const r = BUILDINGS[b.type].range / ONE + b.size / 2 + 1; if (b.owner !== me && b.complete && BUILDINGS[b.type].attack && sees(b) && way.some(t => (t % N - b.tx - b.size / 2) ** 2 + (Math.floor(t / N) - b.ty - b.size / 2) ** 2 < r * r)) return { bad: true, text: `Passes in range of the ${sideName(w, b.owner)}` }; }
  const { vis } = w.players[me]!; return vis.length && way.some(t => !vis[t]) ? { bad: true, text: 'Leads over waters nobody has seen' } : way.length && stormy(w) ? { bad: true, text: 'Winter at sea: slower, and ships wear down' } : { bad: false, text: 'No danger in sight' };
}
/** A way from one tile to another, over the sea if there is no other. The numbers are thousandths of a tile on foot, at sea, on foot again, and for the closest free ship to get to the beach, or null while none is free. */
export interface Passage { way: number[]; parts: readonly [land: number[], sea: number[], land: number[]]; sea: boolean; walk: number; sail: number; onward: number; fetch: number | null; ships: number; /** Goods that fit on each of them. */ hold: number; /** Speed of ships in percent. */ pace: number }
export function passage(w: World, me: PlayerId, from: number, to: number): Passage | null {
  const walk = footway(w, from, to); if (walk !== null) { const way = wayOf(w, from, to)!; return { way, parts: [way, [], []], sea: false, walk, sail: 0, onward: 0, fetch: 0, ships: 0, hold: 0, pace: 100 }; }
  const v = voyage(w, me, from, to); if (!v) return null; const N = w.size, { all, free } = fleetOf(w, me), parts = [wayOf(w, from, v.from.land) ?? [], wayOf(w, v.from.sea, v.to.sea, true) ?? [], wayOf(w, v.to.land, to) ?? []] as const, near = free.map(s => footway(w, tileOf(s.y) * N + tileOf(s.x), v.from.sea, true)).filter(d => d !== null);
  return { way: parts.flat(), parts, sea: true, walk: v.walk, sail: v.sail, onward: v.onward, fetch: near.length ? Math.min(...near) : null, ships: all, hold: holdOf(w, { type: 'transport', owner: me }), pace: stormy(w) ? WINTER.pace : 100 };
}
/** Seconds until the last of so many people, or of so many goods, has arrived by ship, and how many trips each ship makes. */
export function crossingTime(p: Passage, people: Partial<Record<UnitType, number>> | null, goods = 0): { seconds: number; trips: number } {
  const SHIP = UNITS.transport, types = Object.keys(people ?? {}) as UnitType[], slow = Math.min(...(types.length ? types : (['villager'] as const)).map(t => UNITS[t].speed)), fleet = Math.max(1, p.ships), speed = (SHIP.speed * p.pace) / 100, sail = walkSeconds(p.sail, speed), start = walkSeconds(p.fetch ?? 0, speed);
  if (goods) { const trips = Math.ceil(goods / p.hold / fleet); return { seconds: start + sail * (2 * trips - 1), trips }; }
  const heads = types.reduce((n, t) => n + people![t]!, 0), places = types.reduce((n, t) => n + people![t]! * (UNITS[t].places ?? 1), 0), trips = Math.max(1, Math.ceil((places * ABOARD.each) / p.hold / fleet)), steps = Math.ceil((2 * heads * ABOARD.pace) / fleet / TICK_RATE);
  return { seconds: Math.max(start, walkSeconds(p.walk, slow)) + steps + sail * (2 * trips - 1) + walkSeconds(p.onward, slow), trips };
}
/** How safe the whole way is, on land and at sea. */
export function dangers(w: World, me: PlayerId, p: Passage, sees: Parameters<typeof safety>[3]): { bad: boolean; text: string } { const all = [safety(w, me, p.parts[0], sees), waters(w, me, p.parts[1], sees), safety(w, me, p.parts[2], sees)]; return all.find(s => s.bad) ?? all[0]!; }
/** The town that something at (x, y) belongs to, if one of yours is near enough to speak of. */
export function townNear(w: World, me: PlayerId, x: number, y: number, reach = 30): Building | null { const b = townAt(w, me, tileOf(x), tileOf(y)); return b?.town && Math.abs(b.tx + 2 - tileOf(x)) <= reach && Math.abs(b.ty + 2 - tileOf(y)) <= reach ? b : null; }
