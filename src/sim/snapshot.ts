import type { LoggedCommand, SimConfig } from './sim';
import { MAX_SIDES, RESOURCES, type Entity, type NodeType, type Player, type World } from './types';
import { BOUNTY, EUROPE_ERA, MARKET, UNITS } from './data';
import { freshPrices, WARES } from './market';
import { ladenWith } from './systems/ships';
import { peoplesOf } from './europe';
import { chartTowns, noKeep } from './towns';
import { greatEra } from './upgrades';
import { occupy } from './world';

type Derived = 'paved' | 'occupancy' | 'fields' | 'actors' | 'sites' | 'events';
/** A match frozen between ticks, as plain JSON. Loading one is instant, unlike replaying its whole log. Trees and mines are 4 numbers each: id, kind, tile, amount. */
export interface Snapshot { version: 5; config: SimConfig; log: LoggedCommand[]; world: Omit<World, Derived | 'terrain' | 'roads' | 'entities' | 'players'> & { terrain: string; roads: string; nodes: number[]; entities: Entity[]; players: (Omit<Player, 'vis' | 'supply'> & { vis: string; supply: string })[] } }
const KINDS: readonly NodeType[] = ['tree', 'berries', 'goldVein', 'stoneOutcrop', 'grain'];
/** Runs of equal tiles: how many in base 36 (left out for 1), then a capital letter for the value. */
function runs(a: Uint8Array): string { let s = ''; for (let i = 0; i < a.length;) { let k = i + 1; while (k < a.length && a[k] === a[i]) k++; s += (k - i > 1 ? (k - i).toString(36) : '') + String.fromCharCode(65 + a[i]!); i = k; } return s; }
/** Throws unless the runs fill exactly `n` tiles with values up to `most`. */
function tiles(s: string, n: number, most: number): Uint8Array {
  const out = new Uint8Array(n); let at = 0, read = 0;
  for (const [all, count, letter] of s.matchAll(/([0-9a-z]*)([A-Z])/g)) { const k = count ? parseInt(count, 36) : 1, v = letter!.charCodeAt(0) - 65; if (!(at + k <= n) || v > most) throw new Error('damaged'); out.fill(v, at, at + k); at += k; read += all.length; }
  if (at !== n || read !== s.length) throw new Error('damaged'); return out;
}

export function takeSnapshot(w: World, config: SimConfig, log: LoggedCommand[]): Snapshot {
  const { terrain, roads, paved: _p, occupancy: _o, fields: _f, entities, actors, sites: _s, players, events: _e, ...rest } = w, nodes: number[] = [];
  for (const e of entities.values()) if (e.kind === 'node') nodes.push(e.id, KINDS.indexOf(e.type), e.ty * w.size + e.tx, e.amount);
  return { version: 5, config, log, world: { ...rest, terrain: runs(terrain), roads: runs(roads), nodes, entities: [...actors.values()], players: players.map(p => ({ ...p, vis: runs(p.vis), supply: runs(p.supply) })) } };
}
/** Null when the data is damaged or from another version, so a stale save can never crash the menu. */
export function readSnapshot(raw: unknown): { config: SimConfig; log: LoggedCommand[]; world: World } | null {
  try {
    const s = JSON.parse(JSON.stringify(raw)) as Snapshot; if (s?.version !== 5) return null;
    const { nodes, ...rest } = s.world, size = rest.size, n = size * size, sides = rest.players.length; if (!Number.isInteger(size) || size < 8 || size > 1024 || sides < 2 || sides > MAX_SIDES || nodes.length % 4) return null;
    const terrain = tiles(rest.terrain, n, 3), roads = tiles(rest.roads, n, sides), players: Player[] = rest.players.map(p => ({ ...p, vis: tiles(p.vis, p.vis ? n : 0, 2), supply: tiles(p.supply, n, 1) })), paved = players.map(() => 0); for (const r of roads) if (r) paved[r - 1]!++;
    const all: Entity[] = [...rest.entities];
    for (let i = 0; i < nodes.length; i += 4) { const [id, kind, t, amount] = nodes.slice(i, i + 4) as [number, number, number, number], type = KINDS[kind]; if (!type || !(t >= 0 && t < n)) return null; all.push({ kind: 'node', id, type, tx: t % size, ty: Math.floor(t / size), size: 1, amount }); }
    all.sort((a, b) => a.id - b.id);
    const w: World = { ...rest, terrain, roads, paved, occupancy: new Int32Array(n), fields: new Int32Array(n), entities: new Map(all.map(e => [e.id, e])), actors: new Map(), sites: new Map(), players, events: [] };
    for (const e of all) { if (e.kind !== 'unit') occupy(w, e, e.id); if (e.kind !== 'node') w.actors.set(e.id, e); if (e.kind === 'building') w.sites.set(e.id, e); }
    if (w.europe && s.config.maxEra === undefined) w.maxEra = EUROPE_ERA; // Worlds saved before there was a fourth era may still reach it.
    w.stumps ??= []; if (!w.stumps.every(t => Number.isInteger(t) && t >= 0 && t < n)) return null; // Saved before felled trees left stumps.
    w.felled ??= w.stumps.map(() => w.tick); if (w.felled.length !== w.stumps.length || !w.felled.every(t => Number.isInteger(t) && t >= 0 && t <= w.tick)) return null; // Saved before woods grew back.
    if (w.europe) { if (!w.europe.rivals) peoplesOf(w, s.config.difficulty ?? 1); else if (![...w.sites.values()].some(b => b.town)) chartTowns(w); } // Saved before the peoples had rivals, or before towns had stores.
    if (w.europe) { w.europe.prices ??= freshPrices(players.length); const { prices } = w.europe; if (!Array.isArray(prices) || prices.length !== players.length || !prices.every(row => Array.isArray(row) && row.length === WARES.length && row.every(n => Number.isInteger(n) && n >= MARKET.least && n <= MARKET.most))) return null; } // Saved before there were Markets.
    if (w.europe) { const great = (w.europe.great ??= []); if (!Array.isArray(great) || !great.every((g, i) => greatEra(g?.type) > 0 && great.findIndex(o => greatEra(o.type) === greatEra(g.type)) === i && (g.id === 0 || (b => b?.type === g.type && b.complete && players[b.owner]!.side === 'rome')(w.sites.get(g.id))))) return null; } // Saved before there were great buildings.
    if (w.europe?.punic) { const { side, war, gap, next, gone, most, venture: v } = w.europe.punic, whole = (...all: unknown[]): boolean => all.every(n => Number.isSafeInteger(n) && (n as number) >= 0); if (!whole(side, war ?? 0, gap, next, gone, most) || !gap || side < 1 || side >= sides || (v && !((v.kind === 'raid' || v.kind === 'landing') && whole(v.x, v.y, v.place, v.size, v.leave, v.until) && v.x < size && v.y < size && typeof v.sent === 'boolean'))) return null; }
    for (const b of w.sites.values()) if (b.town) { b.town.keep ??= noKeep(); b.town.wary ??= 0; const { keep, wary } = b.town; if (![wary, keep.soldiers, ...RESOURCES.map(r => keep.goods[r])].every(n => Number.isSafeInteger(n) && n >= 0)) return null; } // Saved before towns had targets.
    for (const e of w.actors.values()) { const goods = e.kind === 'unit' ? e.load : e.town?.store; if ((goods && !RESOURCES.every(r => Number.isSafeInteger(goods[r]) && goods[r] >= 0)) || (e.kind === 'building' && e.town && !(Number.isSafeInteger(e.town.place) && e.town.place >= 0)) || (e.type === 'cart' && !goods) || (e.kind === 'unit' && e.aboard?.some(u => u.load && !RESOURCES.every(r => Number.isSafeInteger(u.load![r]) && u.load![r] >= 0))) || (w.europe && e.type === 'townCenter' && !goods)) return null; }
    for (const e of w.actors.values()) if (e.kind === 'unit' && e.aboard !== undefined) { const { aboard } = e; if (!UNITS[e.type].hold || !Array.isArray(aboard) || !aboard.every((u, i) => u?.kind === 'unit' && UNITS[u.type] && !UNITS[u.type].sea && u.type !== 'cart' && !u.aboard && aboard.findIndex(o => o?.id === u.id) === i && u.owner === e.owner && Number.isSafeInteger(u.id) && !w.entities.has(u.id) && u.hp > 0) || ladenWith(e) > (UNITS[e.type].hold! * BOUNTY.hold) / 100) return null; }
    for (const e of w.actors.values()) if (e.kind === 'unit' && ((e.marines !== undefined || UNITS[e.type].marines) && !(Number.isSafeInteger(e.marines) && e.marines! >= 0 && e.marines! <= (UNITS[e.type].marines ?? -1)) || (e.tactic !== undefined && e.tactic !== 'ram' && e.tactic !== 'board') || (e.held !== undefined && !(Number.isSafeInteger(e.held?.by) && Number.isSafeInteger(e.held.until))))) return null;
    for (const b of w.sites.values()) if (b.town?.quay !== undefined && !(Array.isArray(b.town.quay) && b.town.quay.every(c => Number.isSafeInteger(c?.to) && Number.isSafeInteger(c.wait) && c.wait >= 0 && typeof c.found === 'boolean' && RESOURCES.every(r => Number.isSafeInteger(c.goods?.[r]) && c.goods[r] >= 0)))) return null;
    return { config: s.config, log: s.log, world: w };
  } catch { return null; }
}
