import { winterAt } from './calendar';
import { ABOARD, BUILDINGS, FOREST, FOUNDING, NODES, UNITS, WINTER } from './data';
import { barredGreat, raise, topple } from './great';
import { len } from './math';
import type { PathGrid } from './pathfind';
import { newTown } from './towns';
import { isTech, maxHp, maxUnitHp, roadPercent, roomIn } from './upgrades';
import { ONE, Terrain, Vis, type Building, type BuildingType, type Entity, type NodeType, type PlayerId, type ResourceNode, type Unit, type UnitType, type World } from './types';

/** Queries and primitive mutations on World. All entity creation and removal goes through here. */
export const inMap = (w: World, x: number, y: number): boolean => x >= 0 && y >= 0 && x < w.size && y < w.size;
/** The outermost row of tiles. Nothing can be built there, so nobody may walk there either, or every wall would have a way round it. */
export const isEdge = (w: World, tile: number): boolean => { const x = tile % w.size; return x === 0 || x === w.size - 1 || tile < w.size || tile >= w.size * (w.size - 1); };
/** Ground that nobody ever crosses. */
export const closed = (w: World, tile: number): boolean => w.terrain[tile] === Terrain.Water || w.terrain[tile] === Terrain.Rock;
const seas = new WeakMap<World, Uint8Array>();
/** 1 for every tile that ships can sail on: water at least 2 tiles wide, as part of a sea and not of a lake. Rivers are narrower. Follows from the terrain, which never changes during a match. */
export function seaOf(w: World): Uint8Array {
  const known = seas.get(w); if (known) return known;
  const N = w.size, sea = new Uint8Array(N * N), wet = (t: number): boolean => w.terrain[t] === Terrain.Water && !isEdge(w, t);
  for (let t = 0; t < N * (N - 1); t++) if (wet(t) && wet(t + 1) && wet(t + N) && wet(t + N + 1)) sea[t] = sea[t + 1] = sea[t + N] = sea[t + N + 1] = 1;
  const seen = new Uint8Array(N * N); for (let t = 0; t < N * N; t++) if (sea[t] && !seen[t]) { const all = [t]; seen[t] = 1; for (const q of all) for (const to of [q + 1, q - 1, q + N, q - N]) if (sea[to] && !seen[to]) { seen[to] = 1; all.push(to); } if (all.length < ABOARD.body) for (const q of all) sea[q] = 0; }
  seas.set(w, sea); return sea;
}
export const isSea = (w: World, tile: number): boolean => seaOf(w)[tile] === 1;
const open = new WeakMap<World, Uint8Array>();
/** 1 for every tile of water with no land close by, where winter wears ships down. */
export function offshore(w: World): Uint8Array {
  const known = open.get(w); if (known) return known; const N = w.size, R = WINTER.coast, row = new Uint8Array(N * N), out = new Uint8Array(N * N);
  // First along the rows, then along the columns: `gap` counts the tiles since the last land.
  const sweep = (from: (t: number) => boolean, to: Uint8Array, step: number, line: number): void => { for (let a = 0; a < N; a++) { let gap = R; const seen = new Uint8Array(N); for (let i = 0; i < N; i++) { gap = from(a * line + i * step) ? 0 : gap + 1; if (gap <= R) seen[i] = 1; } gap = R; for (let i = N - 1; i >= 0; i--) { gap = from(a * line + i * step) ? 0 : gap + 1; if (gap <= R) seen[i] = 1; to[a * line + i * step] = seen[i]!; } } };
  sweep(t => w.terrain[t] !== Terrain.Water, row, 1, N); sweep(t => row[t] === 1, out, N, 1); for (let t = 0; t < N * N; t++) out[t] = out[t] ? 0 : 1; open.set(w, out); return out;
}
/** Winter, which counts only for ships. */
export const stormy = (w: World): boolean => w.europe !== null && winterAt(w.tick);
export const afloat = (u: { type: UnitType }): boolean => UNITS[u.type].sea === true;
/** Ships that fight. They are no soldiers: `bears` says no. */
export const warship = (u: { type: UnitType }): boolean => UNITS[u.type].marines !== undefined;
/** Sides whose people and goods cross the sea by themselves: whoever is led by a person, and Carthage. */
export const seafaring = (w: World, p: PlayerId): boolean => w.players[p]!.ai === null || w.europe?.punic?.side === p;
/** Pass `mover` to let that player's units through their own finished gates. */
export function isBlocked(w: World, tile: number, mover?: PlayerId): boolean {
  if (closed(w, tile) || (!w.battle && isEdge(w, tile))) return true;
  const id = w.occupancy[tile]!; if (id === 0) return false;
  if (mover === undefined) return true;
  const e = w.entities.get(id); return !(e?.kind === 'building' && e.type === 'gate' && e.owner === mover && e.complete);
}
export const blockedAt = (w: World, x: number, y: number, mover?: PlayerId): boolean => !inMap(w, x, y) || isBlocked(w, y * w.size + x, mover);
/** Where someone cannot go: ships keep to the sea and everyone else to the land. */
export const barred = (w: World, u: Unit, tile: number): boolean => (afloat(u) ? !isSea(w, tile) : isBlocked(w, tile, u.owner));
export const barredAt = (w: World, u: Unit, x: number, y: number): boolean => !inMap(w, x, y) || barred(w, u, y * w.size + x);
export function pathGrid(w: World, mover?: PlayerId, sea = false): PathGrid {
  if (sea) { const s = seaOf(w); return { size: w.size, blocked: t => s[t] !== 1 }; }
  const grid: PathGrid = { size: w.size, blocked: t => isBlocked(w, t, mover) }, steps = [1000, ...w.players.map((_, p) => (w.paved[p] ? Math.floor(100000 / roadPercent(w, p)) : 1000))];
  const least = Math.min(...steps);
  return least < 1000 ? { ...grid, least, cost: t => steps[w.roads[t]!]! } : grid;
}
/** Straight 8-connected run of tiles. Diagonal steps still seal, because units never cut corners. */
export function lineTiles(x0: number, y0: number, x1: number, y1: number): [number, number][] {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)), out: [number, number][] = [];
  for (let i = 0; i <= n; i++) out.push([x0 + Math.round(((x1 - x0) * i) / Math.max(1, n)), y0 + Math.round(((y1 - y0) * i) / Math.max(1, n))]);
  return out;
}
export const tileOf = (v: number): number => Math.floor(v / ONE);
export const centerX = (e: Entity): number => (e.kind === 'unit' ? e.x : e.tx * ONE + (e.size * ONE) / 2);
export const centerY = (e: Entity): number => (e.kind === 'unit' ? e.y : e.ty * ONE + (e.size * ONE) / 2);

/** Distance from a point to a unit's center or to the edge of a footprint. */
export function distanceTo(x: number, y: number, e: Entity): number {
  if (e.kind === 'unit') return len(e.x - x, e.y - y);
  const x0 = e.tx * ONE, y0 = e.ty * ONE, s = e.size * ONE;
  return len(Math.max(x0 - x, 0, x - x0 - s), Math.max(y0 - y, 0, y - y0 - s));
}
export const inTruce = (w: World): boolean => w.tick < w.truceUntil;
export const getUnit = (w: World, id: number): Unit | null => { const e = w.entities.get(id); return e?.kind === 'unit' ? e : null; };
export const getBuilding = (w: World, id: number): Building | null => { const e = w.entities.get(id); return e?.kind === 'building' ? e : null; };
export const getNode = (w: World, id: number): ResourceNode | null => { const e = w.entities.get(id); return e?.kind === 'node' ? e : null; };
export function* units(w: World, owner?: PlayerId): Generator<Unit> { for (const e of w.actors.values()) if (e.kind === 'unit' && (owner === undefined || e.owner === owner)) yield e; }
export function* buildings(w: World, owner?: PlayerId): Generator<Building> { for (const e of w.sites.values()) if (owner === undefined || e.owner === owner) yield e; }
export function* nodes(w: World): Generator<ResourceNode> { for (const e of w.entities.values()) if (e.kind === 'node') yield e; }

/** Who fights whom. Everyone but oneself. */
export const hostile = (_w: World, a: PlayerId, b: PlayerId): boolean => a !== b;
/** Everyone a side may fight, in id order. */
export function* foes(w: World, me: PlayerId): Generator<Unit> { for (const u of units(w)) if (hostile(w, me, u.owner)) yield u; }
export function* foeBuildings(w: World, me: PlayerId): Generator<Building> { for (const b of buildings(w)) if (hostile(w, me, b.owner)) yield b; }
/** What soldiers may attack without being told to. In the living Europe a people goes only for the buildings of its rival, and leaves the Forum of another people standing. Rome takes on whatever is there. */
export const prey = (w: World, me: PlayerId, b: Building): boolean => !w.europe || me === 0 || (b.owner === w.europe.rivals[me] && (b.owner === 0 || b.type !== 'townCenter'));
/** Carts and Traders: they follow the road and stay out of every fight. */
export const drives = (u: { type: Unit['type'] }): boolean => u.type === 'cart' || u.type === 'trader';
/** Everyone who goes with an army on land and eats like a soldier, healers too. Villagers, carts, Traders and ships do not. */
export const bears = (u: Unit): boolean => u.type !== 'villager' && !drives(u) && !afloat(u);
/** Everyone who fights on land. */
export const fights = (u: Unit): boolean => bears(u) && u.type !== 'healer';
/** Raiders of one people let the villagers of another work on. Rome neither gives nor gets that mercy. */
export const spares = (w: World, me: PlayerId, u: Unit): boolean => w.europe !== null && me !== 0 && u.owner !== 0 && !bears(u) && !warship(u);
/** Guards of a computer side leave everyone alone who stays on their own land, unless they are struck themselves. Only raiders, who march, go there. */
export const minding = (w: World, me: PlayerId, u: Unit): boolean => w.europe !== null && w.players[me]!.ai !== null && nearestForum(w, tileOf(u.x), tileOf(u.y)) === u.owner;
/** Whose Forum lies closest to a tile. Beaten sides do not count. */
function nearestForum(w: World, x: number, y: number): PlayerId | null {
  let best: PlayerId | null = null, bd = Infinity; for (const b of buildings(w)) if (b.type === 'townCenter' && !w.players[b.owner]!.out) { const d = (b.tx + 2 - x) * (b.tx + 2 - x) + (b.ty + 2 - y) * (b.ty + 2 - y); if (d < bd) { bd = d; best = b.owner; } } return best;
}
/**
 * With `share` below 100 a border strip counts as foreign too: 44 keeps to where one's own Forum is at most two thirds as far as the other (squares are compared).
 * Tells for each tile whether it lies closer to the Forum of another living side than to one of `me`. Computer sides of the living Europe keep to their own land:
 * otherwise neighbors would cut the same wood and be at each other's throats from the first minute.
 */
export function abroad(w: World, me: PlayerId, share = 100): (x: number, y: number) => boolean {
  if (!w.europe || !w.players[me]!.ai) return () => false;
  const own: Building[] = [], others: Building[] = []; for (const b of buildings(w)) if (b.type === 'townCenter') { if (b.owner === me) own.push(b); else if (!w.players[b.owner]!.out) others.push(b); }
  const far = (all: Building[], x: number, y: number): number => all.reduce((d, b) => Math.min(d, (b.tx + 2 - x) * (b.tx + 2 - x) + (b.ty + 2 - y) * (b.ty + 2 - y)), Infinity);
  return (x, y) => own.length > 0 && far(others, x, y) * share < far(own, x, y) * 100;
}
/** Takes a beaten side out of the match. The last one standing wins, except in the living world, which has no end. */
export function defeat(w: World, p: PlayerId): void {
  if (w.winner !== null || w.players[p]!.out) return; w.players[p]!.out = true; w.events.push({ type: 'fallen', owner: p });
  // The soldiers of a beaten people go home. Their villagers stay for whoever takes the town.
  if (w.europe && w.players[p]!.ai) for (const u of [...units(w, p)]) if (bears(u) || afloat(u)) removeEntity(w, u);
  const left = [...w.players.keys()].filter(i => !w.players[i]!.out); if (left.length === 1 && !w.europe) w.winner = left[0]!;
}
/** A finished road on this tile, or none. */
export function setRoad(w: World, tile: number, owner: PlayerId | null): void {
  const was = w.roads[tile]!; if (was) w.paved[was - 1]!--;
  w.roads[tile] = owner === null ? 0 : owner + 1; if (owner !== null) w.paved[owner]!++;
}

/** People walk over these, so they live in `fields` instead of `occupancy`. */
export const isFlat = (t: BuildingType | NodeType): boolean => t === 'farm' || t === 'road';
/** Nothing to break: a road becomes part of the ground. */
export const canAttack = (e: Entity): boolean => e.kind === 'unit' || (e.kind === 'building' && e.type !== 'road');
export function occupy(w: World, e: Building | ResourceNode, value: number): void {
  const grid = isFlat(e.type) ? w.fields : w.occupancy;
  for (let j = 0; j < e.size; j++) for (let i = 0; i < e.size; i++) grid[(e.ty + j) * w.size + e.tx + i] = value;
}
export function addUnit(w: World, type: UnitType, owner: PlayerId, x: number, y: number): Unit {
  const u: Unit = { kind: 'unit', id: w.nextId++, owner, type, x, y, hp: maxUnitHp(w, { type, owner }), facing: owner === 0 ? 1 : -1, heading: owner === 0 ? 7 : 3, shield: false, state: 'idle', order: null, path: [], goal: null, cooldown: 0, think: w.nextId % 8, work: 0, volley: 0, hungry: false, carry: null, ...(UNITS[type].marines && { marines: UNITS[type].marines }) };
  w.entities.set(u.id, u); w.actors.set(u.id, u); return u;
}
export function addBuilding(w: World, type: BuildingType, owner: PlayerId, tx: number, ty: number, complete: boolean): Building {
  const d = BUILDINGS[type];
  const b: Building = { kind: 'building', id: w.nextId++, owner, type, tx, ty, size: d.size, hp: Math.floor(maxHp(w, { type, owner }) / (complete ? 1 : 10)), built: complete ? d.buildTicks : 0, complete, queue: [], rally: null, cooldown: 0, seenBy: 1 << owner };
  if (w.europe && type === 'townCenter') b.town = newTown(w, tx, ty);
  w.entities.set(b.id, b); w.actors.set(b.id, b); w.sites.set(b.id, b); occupy(w, b, b.id);
  // Walls and gates stand across a road. Anything else is built over it.
  if (type !== 'wall' && type !== 'gate' && type !== 'road') for (let j = 0; j < b.size; j++) for (let i = 0; i < b.size; i++) setRoad(w, (ty + j) * w.size + tx + i, null);
  if (complete) raise(w, b); return b;
}
/**
 * Moves units standing where `b` was just placed to the closest free tile beside it, since
 * nobody can walk out from the middle of a large footprint. Corners are skipped: reaching one could
 * mean slipping between two diagonal wall pieces.
 */
export function clearFootprint(w: World, b: Building): void {
  if (isFlat(b.type) || b.size < 2) return;
  const lo = -1, hi = b.size;
  for (const u of units(w)) {
    if (w.occupancy[tileOf(u.y) * w.size + tileOf(u.x)] !== b.id) continue;
    let best: [number, number] | null = null, bd = Infinity;
    for (let j = lo; j <= hi; j++) for (let i = lo; i <= hi; i++) {
      const sideX = i === lo || i === hi, sideY = j === lo || j === hi;
      if (sideX === sideY || blockedAt(w, b.tx + i, b.ty + j, u.owner)) continue;
      const x = (b.tx + i) * ONE + ONE / 2, y = (b.ty + j) * ONE + ONE / 2, d = len(x - u.x, y - u.y);
      if (d < bd) { bd = d; best = [x, y]; }
    }
    if (best) { [u.x, u.y] = best; u.goal = null; u.path = []; }
  }
}
export function addNode(w: World, type: NodeType, tx: number, ty: number): ResourceNode {
  const r: ResourceNode = { kind: 'node', id: w.nextId++, type, tx, ty, size: 1, amount: NODES[type].amount };
  w.entities.set(r.id, r); occupy(w, r, r.id); return r;
}
export function removeEntity(w: World, e: Entity): void { w.entities.delete(e.id); w.actors.delete(e.id); w.sites.delete(e.id); if (e.kind !== 'unit') occupy(w, e, 0); if (e.kind === 'building') topple(w, e); }

/** Worked out from the trees, so felling a wood takes the cover away. */
export function inForest(w: World, tx: number, ty: number): boolean {
  let n = 0;
  for (let y = Math.max(0, ty - 2); y <= Math.min(w.size - 1, ty + 2); y++) for (let x = Math.max(0, tx - 2); x <= Math.min(w.size - 1, tx + 2); x++) { const id = w.occupancy[y * w.size + x]!; if (id && w.entities.get(id)?.type === 'tree' && ++n >= FOREST) return true; }
  return false;
}
/** The unit stands among trees and is one that profits from it. */
export const inCover = (w: World, u: Unit): boolean => UNITS[u.type].forest !== undefined && inForest(w, tileOf(u.x), tileOf(u.y));

export function population(w: World, p: PlayerId): { used: number; queued: number; cap: number } {
  let used = 0, queued = 0, cap = 0;
  for (const e of w.actors.values()) {
    if (e.kind === 'unit' && e.owner === p) { if (afloat(e)) used += e.aboard?.length ?? 0; else if (e.type !== 'cart') used++; }
    else if (e.kind === 'building' && e.owner === p) { queued += e.queue.filter(q => !isTech(q.type) && !UNITS[q.type].sea).length; if (e.complete) cap += roomIn(w, e); }
  }
  return { used, queued, cap };
}
/** A finished road site turns into ground. */
export function layRoad(w: World, b: Building): void { removeEntity(w, b); setRoad(w, b.ty * w.size + b.tx, b.owner); }
/** Living Europe: a new Forum here would stand too close to another one, whoever owns that. */
export const crowded = (w: World, tx: number, ty: number): boolean => { for (const b of w.sites.values()) if (b.type === 'townCenter' && (b.tx - tx) * (b.tx - tx) + (b.ty - ty) * (b.ty - ty) < FOUNDING.apart * FOUNDING.apart) return true; return false; };
/** A harbor at (tx, ty) would touch the open sea with enough of its sides. */
export function onShore(w: World, tx: number, ty: number): boolean {
  const s = BUILDINGS.harbor.size; let n = 0; for (let i = 0; i < s; i++) for (const [x, y] of [[tx + i, ty - 1], [tx + i, ty + s], [tx - 1, ty + i], [tx + s, ty + i]] as const) if (inMap(w, x, y) && isSea(w, y * w.size + x)) n++;
  return n >= ABOARD.shore;
}
/** Water, fords and banks stay clear so nobody can wall off a crossing. Roads may use fords and run under your own gates. */
export function canPlace(w: World, type: BuildingType, tx: number, ty: number, p: PlayerId, margin = 0): boolean {
  const s = BUILDINGS[type].size; if ((BUILDINGS[type].europe && (!w.europe || barredGreat(w, p, type))) || (type === 'harbor' && !onShore(w, tx, ty))) return false; if (type === 'townCenter' && w.europe && crowded(w, tx, ty)) return false;
  if (type === 'gate' && inMap(w, tx, ty)) { const on = w.entities.get(w.occupancy[ty * w.size + tx]!); if (on?.kind === 'building' && on.type === 'wall' && on.owner === p) return true; }
  if (type === 'road') {
    const t = ty * w.size + tx; if (tx < 1 || ty < 1 || tx >= w.size - 1 || ty >= w.size - 1) return false;
    return !isBlocked(w, t, p) && w.fields[t] === 0 && w.roads[t] === 0 && (w.players[p].ai !== null || w.players[p].vis[t] !== Vis.Hidden);
  }
  for (let y = ty - margin; y < ty + s + margin; y++) for (let x = tx - margin; x < tx + s + margin; x++) {
    if (x < 1 || y < 1 || x >= w.size - 1 || y >= w.size - 1) return false;
    const t = y * w.size + x;
    if (w.terrain[t] !== Terrain.Grass || w.occupancy[t] !== 0 || w.fields[t] !== 0) return false;
    if (w.players[p].ai ? w.roads[t] !== 0 : w.players[p].vis[t] === Vis.Hidden) return false;
  }
  return true;
}
