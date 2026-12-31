import { HEALING, NODES } from '../data';
import { earned } from '../eras';
import { canTrain, completeTech, eraOf, isTech, queueCost, queueTicks, techCost, trainsAt } from '../upgrades';
import { ONE, RESOURCES, type Building, type PlayerId, type ResourceKind, type TechId, type Unit, type UnitType, type World } from '../types';
import { addUnit, afloat, fights, blockedAt, getBuilding, inMap, isSea, buildings, getNode, population, tileOf, units } from '../world';
import { around, moorings } from '../ranks';
import { canAfford, forums, pay, storeOf, townOf } from '../towns';
import { farmFor, nearestSource } from './gathering';
import { setOrder } from './orders';
import { engageTrader, partner } from './trade';

export function produce(w: World, b: Building): void {
  if (!b.queue.length && !w.players[b.owner].ai) autoTrain(w, b);
  const q = b.queue[0]; if (!q) return;
  const ticks = queueTicks(w, b.owner, q.type);
  if (q.progress < ticks) q.progress++;
  if (q.progress < ticks) return;
  if (isTech(q.type)) { b.queue.shift(); return completeTech(w, b.owner, q.type); }
  const sails = afloat({ type: q.type }), pop = population(w, b.owner); if (!sails && pop.used >= pop.cap) return; // A ship needs no Domus.
  const at = exit(w, b, b.rally, sails); if (!at) return;
  b.queue.shift();
  const u = addUnit(w, q.type, b.owner, at[0] * ONE + ONE / 2, at[1] * ONE + ONE / 2);
  w.players[b.owner].stats.trained++; w.events.push({ type: 'trained', owner: b.owner });
  if (u.type === 'trader') { const flag = b.rally?.target == null ? null : getBuilding(w, b.rally.target), to = flag?.type === 'market' && flag.owner === b.owner && flag.complete ? flag : b.rally && b.rally.target === null ? null : partner(w, b); if (to && !engageTrader(w, u, to, b)) return; }
  if (!b.rally) { if (u.type === 'villager' && !w.players[b.owner].ai) findWork(w, u); return; }
  if (sails) { const [x, y] = moorings(w, [u], b.rally.x, b.rally.y).get(u.id)!; return setOrder(u, { kind: 'move', x, y, aggressive: false }); }
  const n = b.rally.target === null ? null : getNode(w, b.rally.target);
  const field = u.type === 'villager' && b.rally.target !== null && w.entities.get(b.rally.target)?.kind === 'building' ? farmFor(w, u, b.rally.target) ?? nearestSource(w, u, 'food') : null;
  if (field) return setOrder(u, { kind: 'gather', target: field.id, resource: 'food' });
  setOrder(u, n && u.type === 'villager' ? { kind: 'gather', target: n.id, resource: NODES[n.type].resource } : { kind: 'move', ...standing(w, u, b.rally.x, b.rally.y), aggressive: false });
}
/** The closest place to the flag where nobody of `u`'s side stands or is about to, so that recruits do not pile up on one tile. */
function standing(w: World, u: Unit, x: number, y: number): { x: number; y: number } {
  const taken = new Set<number>(); for (const o of units(w, u.owner)) if (o.id !== u.id) taken.add(o.order?.kind === 'move' ? o.order.y * w.size + o.order.x : tileOf(o.y) * w.size + tileOf(o.x));
  const t = around(w, y * w.size + x, 400, u.owner).find(t => !taken.has(t)) ?? y * w.size + x; return { x: t % w.size, y: Math.floor(t / w.size) };
}
/**
 * True for a side that lost all its people and can never train anyone again. Without this rule such a match has no end.
 * A cart on its way counts as somebody, because what it carries can pay for new villagers. An empty ship does not.
 * A side that never lost anybody is exempt, so a scenario can still hold an empty town that has to be razed.
 */
export function stranded(w: World, p: PlayerId): boolean {
  if (p === w.europe?.warband.side || !w.players[p].stats.lost) return false; for (const u of units(w, p)) if (!afloat(u) || u.aboard || u.load) return false;
  return [...buildings(w, p)].every(b => !b.queue.length && !(b.complete && trainsAt(w, b.type).some(t => canTrain(w, p, t) && canAfford(storeOf(w, b), queueCost(w, p, t)))));
}
/** Carries out the town's standing orders. Builds whichever chosen soldier there are fewest of, so a mix stays even. */
function autoTrain(w: World, b: Building): void {
  const p = w.players[b.owner], pick = trainsAt(w, b.type).filter(t => p.auto.units.includes(t) && canTrain(w, b.owner, t)); if (!pick.length) return;
  const pop = population(w, b.owner); if (pop.used + pop.queued >= pop.cap) return;
  const have = {} as Partial<Record<UnitType, number>>, add = (t: UnitType): void => { have[t] = (have[t] ?? 0) + 1; }; let rising = false, armed = 0;
  for (const e of w.actors.values()) if (e.kind === 'unit' && e.owner === b.owner) { add(e.type); if (fights(e)) armed++; } else if (e.kind === 'building' && e.owner === b.owner) for (const q of e.queue) if (isTech(q.type)) rising ||= eraOf(q.type) > 0; else add(q.type);
  // Nobody saves for an era that is not earned yet, or the people it asks for would never come. With several towns only the oldest one saves up, or a small one could never raise anybody.
  const store = storeOf(w, b), next = p.auto.saving && (!w.europe || townOf(w, b) === forums(w, b.owner).next().value) && !rising && p.level < w.maxEra && earned(w, b.owner, p.level + 1) ? techCost(w, b.owner, `era${p.level + 1}` as TechId) : {};
  for (const t of pick.sort((x, y) => (have[x] ?? 0) - (have[y] ?? 0))) {
    if (t === 'villager' && (have.villager ?? 0) >= p.auto.villagers) continue;
    // A Temple trains nobody else, so it needs a measure.
    if (t === 'healer' && ((have.healer ?? 0) + 1) * HEALING.per > armed) continue;
    const cost = queueCost(w, b.owner, t); if (!RESOURCES.every(r => !cost[r] || store[r] - cost[r] >= (t === 'villager' ? 0 : next[r] ?? 0))) continue;
    pay(store, cost); b.queue.push({ type: t, progress: 0 }); return;
  }
}
/** New villagers without a rally point, and those who have moved to a town, join whichever basic resource is shortest of hands. In the living Europe only hands nearby count. */
export function findWork(w: World, u: Unit): void {
  const hands: Record<ResourceKind, number> = { food: 0, wood: 0, gold: 0, stone: 0 }, share: [ResourceKind, number][] = [['food', 5], ['wood', 4], ['gold', 2]];
  const near = (v: Unit): boolean => !w.europe || Math.max(Math.abs(v.x - u.x), Math.abs(v.y - u.y)) < 20 * ONE;
  for (const v of units(w, u.owner)) if ((v.order?.kind === 'gather' || v.order?.kind === 'return') && near(v)) hands[v.order.resource]++;
  share.sort((a, b) => hands[a[0]] * b[1] - hands[b[0]] * a[1] || b[1] - a[1]);
  for (const [r] of share) { const n = nearestSource(w, u, r, 16); if (n) return setOrder(u, { kind: 'gather', target: n.id, resource: r }); }
}
/** Free perimeter tile closest to the rally point, or to `toward`. For ships it lies in the open sea. */
export function exit(w: World, b: Building, toward = b.rally, sea = false): [number, number] | null {
  const gx = toward?.x ?? b.tx + 2, gy = toward?.y ?? b.ty + b.size + 2;
  for (let m = 1; m <= 3; m++) {
    let best: [number, number] | null = null, bd = Infinity;
    for (let y = b.ty - m; y < b.ty + b.size + m; y++) for (let x = b.tx - m; x < b.tx + b.size + m; x++) {
      const edge = x === b.tx - m || y === b.ty - m || x === b.tx + b.size + m - 1 || y === b.ty + b.size + m - 1;
      const d = (x - gx) * (x - gx) + (y - gy) * (y - gy);
      if (edge && d < bd && (sea ? inMap(w, x, y) && isSea(w, y * w.size + x) : !blockedAt(w, x, y))) { bd = d; best = [x, y]; }
    }
    if (best) return best;
  }
  return null;
}
