import { BUILDINGS, FOREST, NODES, POP_LIMIT, UNITS } from './data';
import { len } from './math';
import type { PathGrid } from './pathfind';
import { isTech, maxHp, maxUnitHp, roadPercent, roomIn } from './upgrades';
import { MAP_SIZE as N, ONE, RESOURCES, Terrain, Vis, type Building, type BuildingType, type Cost, type Entity, type NodeType, type PlayerId, type ResourceKind, type ResourceNode, type Unit, type UnitType, type World } from './types';

/** Queries and primitive mutations on World. All entity creation and removal goes through here. */
export const inMap = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < N && y < N;
/** The outermost row of tiles. Nothing can be built there, so nobody may walk there either, or every wall would have a way round it. */
export const isEdge = (tile: number): boolean => { const x = tile % N; return x === 0 || x === N - 1 || tile < N || tile >= N * (N - 1); };
/** Pass `mover` to let that player's units through their own finished gates. */
export function isBlocked(w: World, tile: number, mover?: PlayerId): boolean {
  if (w.terrain[tile] === Terrain.Water || (!w.battle && isEdge(tile))) return true;
  const id = w.occupancy[tile]!; if (id === 0) return false;
  if (mover === undefined) return true;
  const e = w.entities.get(id); return !(e?.kind === 'building' && e.type === 'gate' && e.owner === mover && e.complete);
}
export const blockedAt = (w: World, x: number, y: number, mover?: PlayerId): boolean => !inMap(x, y) || isBlocked(w, y * N + x, mover);
export function pathGrid(w: World, mover?: PlayerId): PathGrid {
  const grid: PathGrid = { size: N, blocked: t => isBlocked(w, t, mover) }, steps = [1000];
  for (const p of [0, 1] as const) steps.push(w.roads.includes(p + 1) ? Math.floor(100000 / roadPercent(w, p)) : 1000);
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
export function* buildings(w: World, owner?: PlayerId): Generator<Building> { for (const e of w.actors.values()) if (e.kind === 'building' && (owner === undefined || e.owner === owner)) yield e; }
export function* nodes(w: World): Generator<ResourceNode> { for (const e of w.entities.values()) if (e.kind === 'node') yield e; }

/** People walk over these, so they live in `fields` instead of `occupancy`. */
export const isFlat = (t: BuildingType | NodeType): boolean => t === 'farm' || t === 'road';
/** Nothing to break: a road becomes part of the ground. */
export const canAttack = (e: Entity): boolean => e.kind === 'unit' || (e.kind === 'building' && e.type !== 'road');
export function occupy(w: World, e: Building | ResourceNode, value: number): void {
  const grid = isFlat(e.type) ? w.fields : w.occupancy;
  for (let j = 0; j < e.size; j++) for (let i = 0; i < e.size; i++) grid[(e.ty + j) * N + e.tx + i] = value;
}
export function addUnit(w: World, type: UnitType, owner: PlayerId, x: number, y: number): Unit {
  const u: Unit = { kind: 'unit', id: w.nextId++, owner, type, x, y, hp: maxUnitHp(w, { type, owner }), facing: owner === 0 ? 1 : -1, heading: owner === 0 ? 7 : 3, shield: false, state: 'idle', order: null, path: [], goal: null, cooldown: 0, think: w.nextId % 8, work: 0, volley: 0, hungry: false, carry: null };
  w.entities.set(u.id, u); w.actors.set(u.id, u); return u;
}
export function addBuilding(w: World, type: BuildingType, owner: PlayerId, tx: number, ty: number, complete: boolean): Building {
  const d = BUILDINGS[type];
  const b: Building = { kind: 'building', id: w.nextId++, owner, type, tx, ty, size: d.size, hp: Math.floor(maxHp(w, { type, owner }) / (complete ? 1 : 10)), built: complete ? d.buildTicks : 0, complete, queue: [], rally: null, cooldown: 0, seenBy: 1 << owner };
  w.entities.set(b.id, b); w.actors.set(b.id, b); occupy(w, b, b.id);
  // Walls and gates stand across a road. Anything else is built over it.
  if (type !== 'wall' && type !== 'gate' && type !== 'road') for (let j = 0; j < b.size; j++) for (let i = 0; i < b.size; i++) w.roads[(ty + j) * N + tx + i] = 0;
  return b;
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
    if (w.occupancy[tileOf(u.y) * N + tileOf(u.x)] !== b.id) continue;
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
export function removeEntity(w: World, e: Entity): void { w.entities.delete(e.id); w.actors.delete(e.id); if (e.kind !== 'unit') occupy(w, e, 0); }

/** Worked out from the trees, so felling a wood takes the cover away. */
export function inForest(w: World, tx: number, ty: number): boolean {
  let n = 0;
  for (let y = Math.max(0, ty - 2); y <= Math.min(N - 1, ty + 2); y++) for (let x = Math.max(0, tx - 2); x <= Math.min(N - 1, tx + 2); x++) { const id = w.occupancy[y * N + x]!; if (id && w.entities.get(id)?.type === 'tree' && ++n >= FOREST) return true; }
  return false;
}
/** The unit stands among trees and is one that profits from it. */
export const inCover = (w: World, u: Unit): boolean => UNITS[u.type].forest !== undefined && inForest(w, tileOf(u.x), tileOf(u.y));
export const canAfford = (w: World, p: PlayerId, c: Cost): boolean => RESOURCES.every(r => w.players[p].stock[r] >= (c[r] ?? 0));
export const missing = (w: World, p: PlayerId, c: Cost): ResourceKind | null => RESOURCES.find(r => w.players[p].stock[r] < (c[r] ?? 0)) ?? null;
export function pay(w: World, p: PlayerId, c: Cost, sign: 1 | -1 = 1): void { for (const r of RESOURCES) w.players[p].stock[r] -= sign * (c[r] ?? 0); }

export function population(w: World, p: PlayerId): { used: number; queued: number; cap: number } {
  let used = 0, queued = 0, cap = 0;
  for (const e of w.actors.values()) {
    if (e.kind === 'unit' && e.owner === p) used++;
    else if (e.kind === 'building' && e.owner === p) { queued += e.queue.filter(q => !isTech(q.type)).length; if (e.complete) cap += roomIn(w, e); }
  }
  return { used, queued, cap: Math.min(cap, POP_LIMIT) };
}
/** A finished road site turns into ground. */
export function layRoad(w: World, b: Building): void { removeEntity(w, b); w.roads[b.ty * N + b.tx] = b.owner + 1; }
/** Water, fords and banks stay clear so nobody can wall off a crossing. Roads may use fords and run under your own gates. */
export function canPlace(w: World, type: BuildingType, tx: number, ty: number, p: PlayerId, margin = 0): boolean {
  const s = BUILDINGS[type].size;
  if (type === 'gate' && inMap(tx, ty)) { const on = w.entities.get(w.occupancy[ty * N + tx]!); if (on?.kind === 'building' && on.type === 'wall' && on.owner === p) return true; }
  if (type === 'road') {
    const t = ty * N + tx; if (tx < 1 || ty < 1 || tx >= N - 1 || ty >= N - 1) return false;
    return !isBlocked(w, t, p) && w.fields[t] === 0 && w.roads[t] === 0 && (w.players[p].ai !== null || w.players[p].vis[t] !== Vis.Hidden);
  }
  for (let y = ty - margin; y < ty + s + margin; y++) for (let x = tx - margin; x < tx + s + margin; x++) {
    if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1) return false;
    const t = y * N + x;
    if (w.terrain[t] !== Terrain.Grass || w.occupancy[t] !== 0 || w.fields[t] !== 0) return false;
    if (w.players[p].ai ? w.roads[t] !== 0 : w.players[p].vis[t] === Vis.Hidden) return false;
  }
  return true;
}
