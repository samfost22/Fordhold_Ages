import { BUILDINGS, NODES, WORKSHOP } from '../data';
import { raise } from '../great';
import { isForum, townOf } from '../towns';
import { ONE, type Building, type Unit, type World } from '../types';
import { buildings, centerX, centerY, distanceTo, getBuilding, layRoad } from '../world';
import { buildTicks, maxHp } from '../upgrades';
import { farmFor, nearestNode, nearestSource, wayOut } from './gathering';
import { face, travel } from './movement';
import { setOrder } from './orders';

export function construct(w: World, u: Unit, o: { target: number }): void {
  const b = getBuilding(w, o.target);
  if (!b) return setOrder(u, null);
  const full = maxHp(w, b), work = buildTicks(w, b.owner, b.type);
  if (b.complete && b.hp >= full) return nextJob(w, u, b);
  u.state = 'moving';
  if (!travel(w, u, { x: b.tx, y: b.ty, size: b.size })) return;
  if (distanceTo(u.x, u.y, b) > ONE * 1.3) return setOrder(u, null);
  u.state = 'building'; face(u, centerX(b), centerY(b));
  if (b.complete) { if (w.tick % 4 === 0) b.hp = Math.min(full, b.hp + 3); return; }
  // Health grows with progress; the first tenth was granted when the site was placed.
  const step = w.europe && w.tick % WORKSHOP === 0 && workshopOf(w, b) ? 2 : 1, gain = Math.floor((full * 9 * (b.built + step)) / (10 * work)) - Math.floor((full * 9 * b.built) / (10 * work));
  b.built += step; b.hp = Math.min(full, b.hp + gain);
  if (b.built >= work) { b.complete = true; if (b.type === 'road') layRoad(w, b); w.events.push({ type: 'built', owner: b.owner, building: b.type }); raise(w, b); nextJob(w, u, b); }
}
/** The finished Workshop of the town that a new building belongs to. A new Forum is a town of its own and has none. */
export function workshopOf(w: World, b: Building): Building | null {
  if (isForum(b)) return null; let town: Building | null | undefined; for (const o of buildings(w, b.owner)) if (o.type === 'workshop' && o.complete && townOf(w, o) === (town ??= townOf(w, b))) return o; return null;
}
/** Finish other nearby sites, then start gathering whatever the new building is for. */
function nextJob(w: World, u: Unit, done: Building): void {
  let site: Building | null = null, bd = 8 * ONE;
  for (const s of buildings(w, u.owner)) if (!s.complete) { const d = distanceTo(u.x, u.y, s); if (d < bd) { bd = d; site = s; } }
  if (site) return setOrder(u, { kind: 'build', target: site.id });
  if (done.type === 'farm') {
    const field = farmFor(w, u, done.id) ?? nearestSource(w, u, 'food');
    return setOrder(u, field ? { kind: 'gather', target: field.id, resource: 'food' } : null);
  }
  const far = w.europe && done.type === 'townCenter' ? 14 : 7; // Whoever founds a town may stand on its far side.
  const out = far > 7 ? wayOut(w, u) : null; if (out) return setOrder(u, out);
  const near = BUILDINGS[done.type].accepts.map(r => nearestNode(w, u, r, far)).find(n => n !== null);
  if (near) setOrder(u, { kind: 'gather', target: near.id, resource: NODES[near.type].resource });
  else setOrder(u, u.carry ? { kind: 'return', resource: u.carry.resource, resume: null } : null);
}
