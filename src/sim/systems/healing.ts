import { BUILDINGS, HEALING, HUNGRY_PERCENT } from '../data';
import { len } from '../math';
import { around, nearestFoe, workersAt } from '../near';
import { landOf } from '../routes';
import { ONE, type Order, type Unit, type World } from '../types';
import { maxUnitHp } from '../upgrades';
import { afloat, bears, buildings, centerX, centerY, distanceTo, fights, foeBuildings, getUnit, prey, tileOf } from '../world';
import { face, travel } from './movement';
import { setOrder } from './orders';

/** Healers and Temples. Health only ever comes back here, up to what someone had at first. */

/** Wounded, and nothing made of wood. */
export const curable = (w: World, u: Unit): boolean => u.type !== 'ram' && u.type !== 'cart' && !afloat(u) && u.hp < maxUnitHp(w, u);
const land = (w: World, u: Unit): number => landOf(w, tileOf(u.y) * w.size + tileOf(u.x));
/** The place someone goes back to, if he keeps one. On a march with an army there is none. */
const post = (o: Order | null): { x: number; y: number } | null => (o?.kind === 'cross' || (o?.kind === 'move' && !o.aggressive) ? o : null);
/** The closest wounded friend whom nobody else looks after. On a march only soldiers count, or he would stay behind with the villagers. */
function patient(w: World, u: Unit, then: Order | null): Unit | null {
  const at = post(then), here = land(w, u); let best: Unit | null = null, bd = HEALING.look * ONE;
  around(w, u.x, u.y, HEALING.look, t => {
    if (t.owner !== u.owner || t.id === u.id || (!at && then && !bears(t))) return; const d = len(t.x - u.x, t.y - u.y);
    if ((d < bd || (d === bd && best && t.id < best.id)) && curable(w, t) && !(at && len(t.x - at.x * ONE, t.y - at.y * ONE) > HEALING.leash * ONE) && !workersAt(w, u, t.id) && land(w, t) === here) { bd = d; best = t; }
  });
  return best;
}
/** One tick of a healer without orders. */
export function rest(w: World, u: Unit): void {
  u.state = 'idle'; if (--u.think > 0) return; u.think = 10; const back: Order = { kind: 'move', x: tileOf(u.x), y: tileOf(u.y), aggressive: false }, t = patient(w, u, back); if (t) setOrder(u, { kind: 'heal', target: t.id, resume: back });
}
/** One tick of a healer on a march. False if he stays where he is: with the wounded, or behind his army while it fights. */
export function follow(w: World, u: Unit, o: Order): boolean {
  if (--u.think <= 0) {
    u.think = 10; const t = patient(w, u, o); if (t) { setOrder(u, { kind: 'heal', target: t.id, resume: o }); return false; }
    if (!danger(w, u)) { u.state = 'moving'; u.work = 0; }
    else {
      u.state = 'idle'; u.path = []; u.goal = null; let friends = false; around(w, u.x, u.y, HEALING.with, f => { friends ||= f.owner === u.owner && fights(f) && len(f.x - u.x, f.y - u.y) <= HEALING.with * ONE; });
      // His army is gone or went another way, so he does not wait for good.
      u.work = friends ? 0 : u.work + 1; if (u.work > HEALING.alone) { u.work = 0; setOrder(u, null); }
    }
  }
  return u.state !== 'idle';
}
/** Enemies close by, or a tower or Forum that would reach him. */
function danger(w: World, u: Unit): boolean {
  if (nearestFoe(w, u, HEALING.back)) return true;
  for (const b of foeBuildings(w, u.owner)) { const { attack, range } = BUILDINGS[b.type]; if (attack && b.complete && prey(w, u.owner, b) && distanceTo(u.x, u.y, b) < range + 2 * ONE) return true; } return false;
}
/** One tick of a healer with a wounded friend. */
export function heal(w: World, u: Unit, o: Extract<Order, { kind: 'heal' }>): void {
  const t = getUnit(w, o.target), at = post(o.resume);
  if (!t || t.owner !== u.owner || !curable(w, t) || (at && len(t.x - at.x * ONE, t.y - at.y * ONE) > HEALING.leash * ONE)) { const next = patient(w, u, o.resume); u.think = 0; return setOrder(u, next ? { ...o, target: next.id } : o.resume); }
  if (distanceTo(u.x, u.y, t) <= HEALING.reach) {
    u.state = 'healing'; u.path = []; u.goal = null; face(u, t.x, t.y); if (u.cooldown > 0) return; u.cooldown = HEALING.every;
    t.hp = Math.min(maxUnitHp(w, t), t.hp + (u.hungry ? Math.floor((HEALING.hp * HUNGRY_PERCENT) / 100) : HEALING.hp)); return;
  }
  u.state = 'moving'; const x = tileOf(t.x), y = tileOf(t.y);
  // While he walks it is enough to know now and then where the other one has gone.
  if (!u.goal || !u.path.length || (w.tick + u.id) % 10 === 0) { if (u.goal && !u.path.length && u.goal.x === x && u.goal.y === y) { setOrder(u, o.resume); u.think = 200; return; } if (!u.goal || u.goal.x !== x || u.goal.y !== y) { u.goal = null; travel(w, u, { x, y, size: 0 }); return; } }
  travel(w, u, u.goal);
}
/** Once a second: Temples look after everyone around them, each person once, however many Temples there are. */
export function temples(w: World): void {
  const done = new Set<number>(); for (const b of buildings(w)) if (b.type === 'temple' && b.complete) {
    const x = centerX(b), y = centerY(b); around(w, x, y, HEALING.around + 2, u => { if (u.owner !== b.owner || done.has(u.id) || !curable(w, u) || distanceTo(u.x, u.y, b) > HEALING.around * ONE) return; done.add(u.id); u.hp = Math.min(maxUnitHp(w, u), u.hp + HEALING.temple); });
  }
}
