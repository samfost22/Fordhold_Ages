import { BUILDINGS, CARRY, FARM, NODES } from '../data';
import { ONE, Vis, type Building, type Order, type ResourceKind, type ResourceNode, type Unit, type World } from '../types';
import { abroad, buildings, distanceTo, getBuilding, getNode, removeEntity, tileOf } from '../world';
import { workersAt } from '../near';
import { around } from '../ranks';
import { gatherTicks } from '../upgrades';
import { storeOf, townOf } from '../towns';
import { close } from '../routes';
import { face, travel } from './movement';
import { setOrder } from './orders';

const REACH = Math.floor(ONE * 1.3);

export function nearestNode(w: World, u: Unit, r: ResourceKind, maxTiles = 14): ResourceNode | null {
  let best: ResourceNode | null = null, bd = maxTiles * ONE; const p = w.players[u.owner], N = w.size, cx = tileOf(u.x), cy = tileOf(u.y), foreign = abroad(w, u.owner);
  // Rings of tiles outward, because a big map has tens of thousands of trees. Of two equally close ones, the older.
  for (let k = 0; k <= maxTiles && (k - 1) * ONE <= bd; k++) for (let y = Math.max(0, cy - k); y <= Math.min(N - 1, cy + k); y++) for (let x = cx - k; x <= cx + k; x += Math.abs(y - cy) === k ? 1 : 2 * k || 1) {
    const id = x < 0 || x >= N ? 0 : w.occupancy[y * N + x]!; if (!id) continue; const n = w.entities.get(id);
    if (n?.kind !== 'node' || NODES[n.type].resource !== r || (!p.ai && p.vis[y * N + x] === Vis.Hidden)) continue;
    const d = distanceTo(u.x, u.y, n); if (d < bd || (d === bd && best && n.id < best.id)) { if (foreign(x, y) || !close(w, cy * N + cx, y * N + x)) continue; bd = d; best = n; }
  }
  return best;
}
/** Whoever can walk to fewer tiles than this is shut in. */
const POCKET = 120;
/** A new Forum between trees and the sea can shut people in. They cut their way out: what to gather at the edge of the pocket, or null for someone who is free to go. Only in the living Europe and for a side that a person leads. */
export function wayOut(w: World, u: Unit): Order | null {
  if (!w.europe || w.players[u.owner]!.ai) return null; const N = w.size, room = around(w, tileOf(u.y) * N + tileOf(u.x), POCKET, u.owner); if (room.length >= POCKET) return null;
  for (const t of room) for (const to of [t + 1, t - 1, t + N, t - N]) { const n = getNode(w, w.occupancy[to] ?? 0); if (n) return { kind: 'gather', target: n.id, resource: NODES[n.type].resource }; } return null;
}
/** The complete farm with this id if `u` may work it: own side, and a place free for it. */
export function farmFor(w: World, u: Unit, id: number): Building | null {
  const f = getBuilding(w, id);
  if (!f || f.type !== 'farm' || f.owner !== u.owner || !f.complete) return null;
  return workersAt(w, u, id) < FARM.workers ? f : null;
}
/** Closest place to gather `r`, counting open farms as food. */
export function nearestSource(w: World, u: Unit, r: ResourceKind, maxTiles = 14): ResourceNode | Building | null {
  let best: ResourceNode | Building | null = nearestNode(w, u, r, maxTiles), bd = best ? distanceTo(u.x, u.y, best) : maxTiles * ONE;
  if (r === 'food') for (const b of buildings(w, u.owner)) if (b.type === 'farm') { const d = distanceTo(u.x, u.y, b); if (d < bd && farmFor(w, u, b.id)) { bd = d; best = b; } }
  return best;
}
export function nearestDropOff(w: World, u: Unit, r: ResourceKind): Building | null {
  let best: Building | null = null, bd = Infinity;
  for (const b of buildings(w, u.owner)) if (b.complete && BUILDINGS[b.type].accepts.includes(r)) { const d = distanceTo(u.x, u.y, b); if (d < bd) { bd = d; best = b; } }
  return best;
}
export function gather(w: World, u: Unit, o: { target: number; resource: ResourceKind }): void {
  const farm = farmFor(w, u, o.target), n = getNode(w, o.target);
  if (farm) {
    u.state = 'moving';
    // Corner tiles spread the workers out without storing a slot.
    if (!travel(w, u, { x: farm.tx + (u.id & 1) * 2, y: farm.ty + (u.id & 2), size: 0 })) return;
    if (distanceTo(u.x, u.y, farm) > 0) return setOrder(u, null);
    return harvest(w, u, o, FARM.ticksPerUnit);
  }
  if (!n) {
    const other = nearestSource(w, u, o.resource);
    if (other) setOrder(u, { kind: 'gather', target: other.id, resource: o.resource });
    else setOrder(u, u.carry ? { kind: 'return', resource: u.carry.resource, resume: null } : null);
    return;
  }
  u.state = 'moving';
  if (!travel(w, u, { x: n.tx, y: n.ty, size: 1 })) return;
  if (distanceTo(u.x, u.y, n) > REACH) return setOrder(u, wayOut(w, u));
  face(u, n.tx * ONE + ONE / 2, n.ty * ONE + ONE / 2);
  const before = u.carry?.resource === o.resource ? u.carry.amount : 0;
  harvest(w, u, o, NODES[n.type].ticksPerUnit);
  if ((u.carry?.amount ?? 0) > before && --n.amount <= 0) { removeEntity(w, n); if (n.type === 'tree') { w.stumps.push(n.ty * w.size + n.tx); w.felled.push(w.tick); } }
}
/** One tick of work. Leaves for the drop-off when the load is full. */
function harvest(w: World, u: Unit, o: { target: number; resource: ResourceKind }, ticksPerUnit: number): void {
  u.state = 'gathering';
  if (u.carry && u.carry.resource !== o.resource) { u.carry = null; u.work = 0; }
  if (++u.work < gatherTicks(w, u.owner, o.resource, ticksPerUnit)) return;
  u.work = 0;
  u.carry = { resource: o.resource, amount: (u.carry?.amount ?? 0) + 1 };
  if (u.carry.amount >= CARRY) setOrder(u, { kind: 'return', resource: o.resource, resume: o.target });
}
export function returnCargo(w: World, u: Unit, o: { resource: ResourceKind; resume: number | null }): void {
  const b = nearestDropOff(w, u, o.resource);
  if (!b) return setOrder(u, null);
  u.state = 'returning';
  if (!travel(w, u, { x: b.tx, y: b.ty, size: b.size })) return;
  if (distanceTo(u.x, u.y, b) > REACH) return setOrder(u, null);
  if (u.carry) { const { resource, amount } = u.carry, t = w.europe && townOf(w, b); storeOf(w, b)[resource] += amount; if (t) w.events.push({ type: 'flow', owner: u.owner, town: t.id, resource, amount }); u.carry = null; }
  setOrder(u, o.resume === null ? null : { kind: 'gather', target: o.resume, resource: o.resource });
}
