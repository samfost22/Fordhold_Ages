import { BUILDINGS, UNITS } from '../data';
import { len } from '../math';
import { ONE, type Building, type Order, type Unit, type World } from '../types';
import { buildings, centerX, centerY, distanceTo, inTruce, removeEntity, tileOf, units } from '../world';
import { buildingDamage, projectileLook, unitArmor, unitDamage, unitRange, unitReload } from '../upgrades';
import { face, travel } from './movement';
import { setOrder } from './orders';

type Target = Unit | Building;
/** Tiles within which soldiers leave a building they were told to attack. */
const ENGAGE = 5;
/** Melee reach to a building: anywhere on a touching tile, corners included (the square root of 2, rounded up). */
const MELEE_WALL = Math.ceil(ONE * 1.42);
const MELEE = Math.floor(ONE * 1.1), ARROW_SPEED = 560;

export function acquire(w: World, u: Unit, tiles: number, includeBuildings: boolean): Target | null {
  if (inTruce(w)) return null;
  let best: Target | null = null, bd = tiles * ONE;
  if (u.type !== 'ram') for (const e of units(w)) if (e.owner !== u.owner) { const d = len(e.x - u.x, e.y - u.y); if (d < bd) { bd = d; best = e; } }
  // Walls come last: a real target is better if there is a way round to it.
  for (const walls of [false, true]) if (!best && includeBuildings) for (const b of buildings(w)) if (b.owner !== u.owner && isWall(b) === walls) { const d = distanceTo(u.x, u.y, b); if (d < bd) { bd = d; best = b; } }
  return best;
}
const isWall = (b: Building): boolean => b.type === 'wall' || b.type === 'gate';
export function idle(w: World, u: Unit): void {
  u.state = 'idle';
  if (u.type === 'villager' || --u.think > 0) return;
  u.think = 10;
  const t = acquire(w, u, UNITS[u.type].sight, u.type === 'ram');
  if (t) setOrder(u, { kind: 'attack', target: t.id, resume: { kind: 'move', x: tileOf(u.x), y: tileOf(u.y), aggressive: false } });
}
export function attack(w: World, u: Unit, o: { target: number; resume: Order | null }): void {
  const t = w.entities.get(o.target), d = UNITS[u.type], range = unitRange(w, u);
  if (!t || t.kind === 'node' || inTruce(w) || (u.type === 'ram' && t.kind === 'unit')) { u.think = 0; return setOrder(u, o.resume); }
  if (--u.think <= 0) {
    u.think = 10; u.goal = null;
    // While marching, soldiers hitting a building turn on defenders who show up.
    if (o.resume?.kind === 'move' && o.resume.aggressive && t.kind === 'building') { const e = acquire(w, u, d.sight - 1, false); if (e) return setOrder(u, { ...o, kind: 'attack', target: e.id }); }
    // Ordered onto a building, soldiers still deal with people beside it, then go back to the building.
    if (t.kind === 'building' && u.type !== 'ram' && u.type !== 'villager') { const e = acquire(w, u, ENGAGE, false); if (e) return setOrder(u, { kind: 'attack', target: e.id, resume: o.resume?.kind === 'attack' ? o.resume : { kind: 'attack', target: t.id, resume: o.resume } }); }
    if (t.kind === 'unit' && o.resume?.kind === 'attack') { const b = w.entities.get(o.resume.target); if (b?.kind === 'building' && distanceTo(u.x, u.y, b) > 8 * ONE) return setOrder(u, o.resume); }
    // A guard that chased too far goes home.
    if (o.resume?.kind === 'move' && !o.resume.aggressive && len(u.x - o.resume.x * ONE, u.y - o.resume.y * ONE) > 11 * ONE) return setOrder(u, o.resume);
  }
  if (distanceTo(u.x, u.y, t) <= (range || (t.kind === 'building' ? MELEE_WALL : MELEE))) {
    u.state = 'attacking'; u.path = []; u.goal = null; face(u, centerX(t), centerY(t));
    if (u.cooldown > 0) return;
    u.cooldown = unitReload(w, u);
    const dmg = unitDamage(w, u, t.kind === 'building');
    if (range) launch(w, u, t, dmg);
    else { w.events.push({ type: 'swing', x: u.x, y: u.y }); damage(w, t, dmg, u.id); }
    return;
  }
  u.state = 'chasing';
  const goal = t.kind === 'unit' ? { x: tileOf(t.x), y: tileOf(t.y), size: 0 } : { x: t.tx, y: t.ty, size: t.size };
  if (!travel(w, u, goal)) return;
  // No way through: break whatever stands closest, then carry on to the original target.
  let wall: Building | null = null, bd = Math.floor(ONE * 2.5);
  for (const b of buildings(w)) if (b.owner !== u.owner && b.id !== t.id) { const q = distanceTo(u.x, u.y, b); if (q < bd) { bd = q; wall = b; } }
  if (wall) setOrder(u, { kind: 'attack', target: wall.id, resume: o.resume && o.resume.kind === 'attack' ? o.resume : { kind: 'attack', target: t.id, resume: o.resume } });
  else if (t.kind === 'building' || tileOf(t.x) !== tileOf(u.x) || tileOf(t.y) !== tileOf(u.y)) setOrder(u, o.resume);
}
function launch(w: World, from: Unit | Building, t: Target, dmg: number): void {
  const x = centerX(from), y = centerY(from), tx = centerX(t), ty = centerY(t);
  w.projectiles.push({ x, y, tx, ty, target: t.id, source: from.id, damage: dmg, look: projectileLook(w, from.owner, from.type), age: 0, life: Math.max(3, Math.ceil(len(tx - x, ty - y) / ARROW_SPEED)) });
}
export function towers(w: World, b: Building): void {
  const d = BUILDINGS[b.type]; if (b.cooldown > 0) b.cooldown--;
  if (!d.attack || !b.complete || b.cooldown > 0 || inTruce(w)) return;
  let best: Unit | null = null, bd = d.range;
  for (const u of units(w)) if (u.owner !== b.owner) { const q = distanceTo(u.x, u.y, b); if (q < bd) { bd = q; best = u; } }
  b.cooldown = best ? 28 : 6;
  if (best) launch(w, b, best, buildingDamage(w, b));
}
export function projectiles(w: World): void {
  for (const p of w.projectiles) {
    const t = w.entities.get(p.target);
    if (t) { p.tx = centerX(t); p.ty = centerY(t); }
    if (++p.age < p.life || !t || t.kind === 'node') continue;
    damage(w, t, p.damage, p.source);
    if (p.look === 'shell') for (const u of [...units(w, t.owner)]) if (u.id !== t.id && len(u.x - p.tx, u.y - p.ty) < UNITS.cannon.splash) damage(w, u, Math.floor(UNITS.cannon.attack / 2), p.source);
  }
  w.projectiles = w.projectiles.filter(p => p.age < p.life);
}
export function damage(w: World, t: Target, amount: number, source: number): void {
  if (!w.entities.has(t.id) || inTruce(w)) return;
  t.hp -= t.kind === 'unit' ? Math.max(1, amount - unitArmor(w, t)) : amount; w.events.push({ type: 'hit', id: t.id, owner: t.owner });
  const ai = w.players[t.owner].ai;
  if (ai && (t.kind === 'building' || t.type === 'villager')) ai.alarm = { x: centerX(t), y: centerY(t), tick: w.tick };
  if (t.kind === 'unit' && t.type !== 'villager' && t.type !== 'ram' && !t.order && w.entities.has(source)) setOrder(t, { kind: 'attack', target: source, resume: { kind: 'move', x: tileOf(t.x), y: tileOf(t.y), aggressive: false } });
  if (t.hp > 0) return;
  w.events.push({ type: 'death', x: centerX(t), y: centerY(t), owner: t.owner, size: t.kind === 'unit' ? 0 : t.size });
  removeEntity(w, t);
  const foe = t.owner === 0 ? 1 : 0;
  if (t.kind === 'unit') { w.players[t.owner].stats.lost++; w.players[foe].stats.killed++; }
  else if (t.type === 'townCenter' && w.winner === null && ![...buildings(w, t.owner)].some(b => b.type === 'townCenter' && b.complete)) w.winner = foe;
}
