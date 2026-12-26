import { BATTLE, UNITS } from '../data';
import { HEADINGS, len } from '../math';
import { foeWithin, nearestFoe } from '../near';
import { ONE, type Block, type Unit, type World } from '../types';
import { unitSpeed } from '../upgrades';
import { blockedAt, getUnit, tileOf } from '../world';
import { armsReach, axes, closeUp, filesOf, manner, postOf } from './blocks';
import { hit, throwJavelin, VOLLEY_RANGE } from './combat';
import { travel, turn } from './movement';
import { setOrder } from './orders';

/** From how far a soldier in a block can strike or shoot. */
export const weapon = (w: World, u: Unit): number => UNITS[u.type].range || armsReach(w.battle!.blocks[u.block!]!, u);

/** One tick of a soldier in a block: strike whoever is in reach, step out if his place in the block allows it, otherwise be where he belongs. */
export function soldier(w: World, u: Unit): void {
  const b = w.battle!.blocks[u.block!]!; let t = u.order?.kind === 'attack' ? getUnit(w, u.order.target) : null;
  if (--u.think <= 0 || (!t && u.order?.kind === 'attack')) {
    u.think = 6; const next = choose(w, u, b);
    if (next !== t || !u.order) setOrder(u, next ? { kind: 'attack', target: next.id, resume: { kind: 'rank' } } : { kind: 'rank' }); t = next;
  }
  if (t) {
    const d = len(t.x - u.x, t.y - u.y);
    // Falling back: a blow when the arm is ready, and another step back in between.
    if (d <= weapon(w, u) && !(b.mode === 'withdraw' && u.cooldown > 0)) {
      // The front rank presses on until those behind it can strike too.
      if (b.mode === 'attack' && u.slot! < b.files && !UNITS[u.type].range && d > closeUp(u)) step(w, u, t.x, t.y, null);
      return hit(w, u, t);
    }
    if (d <= VOLLEY_RANGE && throwJavelin(w, u, t)) return;
    if (d > weapon(w, u) && stepsOut(w, u, b, t, d)) { u.state = 'chasing'; return step(w, u, t.x, t.y, null); }
  }
  const [x, y] = postOf(w, u.block!, u), d = len(x - u.x, y - u.y);
  if (d < (b.goal ? 40 : 200)) { u.state = 'idle'; u.path = []; u.goal = null; u.heading = b.heading; const [hx, hy] = HEADINGS[b.heading]!; if (hx !== hy) u.facing = hx > hy ? 1 : -1; return; }
  u.state = 'moving'; step(w, u, x, y, b.mode === 'withdraw' ? b.heading : null);
}
/** Whom to fight, if anyone. */
function choose(w: World, u: Unit, b: Block): Unit | null {
  const javelin = u.volley === 0 && !!UNITS[u.type].volley, reach = Math.max(weapon(w, u), javelin ? VOLLEY_RANGE : 0, UNITS[u.type].range ? 0 : BATTLE.look[manner(b)] * ONE);
  const t = nearestFoe(w, u, Math.ceil(reach / ONE)); if (!t) return null;
  const dx = t.x - u.x, dy = t.y - u.y, d = len(dx, dy);
  // On a march people only strike whoever stands in the way, and archers do not stop to shoot. An order to go would mean nothing otherwise.
  if (manner(b) === 'march') { const gx = b.goal!.x - b.x, gy = b.goal!.y - b.y; return d <= Math.min(weapon(w, u), UNITS[u.type].range ? BATTLE.melee : Infinity) && 10 * (dx * gx + dy * gy) > 7 * d * len(gx, gy) ? t : null; }
  return d <= weapon(w, u) || (javelin && d <= VOLLEY_RANGE) || stepsOut(w, u, b, t, d) ? t : null;
}
/** Who may leave his place: the front rank for the last steps, and the rear rank to meet someone at its back. */
function stepsOut(w: World, u: Unit, b: Block, t: Unit, d: number): boolean {
  const as = manner(b); if (as === 'march' || as === 'withdraw' || UNITS[u.type].range || d > BATTLE.look[as] * ONE) return false;
  const [x, y] = postOf(w, u.block!, u); if (len(x - t.x, y - t.y) > (BATTLE.look[as] + 1) * ONE) return false;
  const f = filesOf(w, u.block!), file = u.slot! % b.files, rank = Math.floor(u.slot! / b.files), [fx, fy] = axes(b.heading), ahead = Math.floor(((t.x - u.x) * fx + (t.y - u.y) * fy) / 1024);
  if (rank === 0) return ahead > 0 ? d <= BATTLE.dash * ONE || !f.busy[file] : true;
  return ahead < 0 && -ahead * 2 > d && rank === f.depth[file]! - 1;
}
/** A step toward a point. Nobody walks through an enemy: whoever would come too close to one stays where he is. */
function step(w: World, u: Unit, x: number, y: number, facing: number | null): void {
  const ox = u.x, oy = u.y, dx = x - ox, dy = y - oy, d = len(dx, dy); if (!d) return;
  const v = Math.min(d, unitSpeed(w, u)), nx = ox + Math.trunc((dx * v) / d), ny = oy + Math.trunc((dy * v) / d);
  // Straight there if no water is in the way, which is nearly always. Only stragglers need a path of their own.
  if (u.path.length || blockedAt(w, tileOf(nx), tileOf(ny))) { if (travel(w, u, { x: tileOf(x), y: tileOf(y), size: 0 })) { u.goal = null; u.path = []; } }
  else { u.x = nx; u.y = ny; if (facing === null) turn(u, dx, dy); else u.heading = facing; }
  const foe = foeWithin(w, u, BATTLE.body); if (foe && len(foe.x - u.x, foe.y - u.y) < len(foe.x - ox, foe.y - oy)) { u.x = ox; u.y = oy; }
}
