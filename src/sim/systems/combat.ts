import { BUILDINGS, UNITS } from '../data';
import { len } from '../math';
import { findPath } from '../pathfind';
import { MAP_SIZE as N, ONE, type Building, type Order, type PathGoal, type Unit, type World } from '../types';
import { buildings, canAttack, centerX, centerY, distanceTo, inTruce, pathGrid, removeEntity, tileOf, units } from '../world';
import { buildingDamage, missileDamage, projectileLook, strike, unitArmor, unitRange, unitReload, volleyDamage } from '../upgrades';
import { face, travel } from './movement';
import { setOrder } from './orders';

type Target = Unit | Building;
/** Tiles within which soldiers leave a building they were told to attack. */
const ENGAGE = 5;
const MELEE = Math.floor(ONE * 1.1), MISSILE_SPEED = 560;
/** Melee reach to a building: anywhere on a touching tile, because that is where travel stops. Its far corner is the square root of 2 away, rounded up. */
const MELEE_BUILDING = Math.ceil(ONE * 1.42);
/** Javelins are thrown from here in, and take this long to replace. */
const VOLLEY_RANGE = 4 * ONE, VOLLEY_TICKS = 25 * 20;

export function acquire(w: World, u: Unit, tiles: number, includeBuildings: boolean): Target | null {
  if (inTruce(w)) return null;
  let best: Target | null = null, bd = tiles * ONE;
  if (u.type !== 'ram') for (const e of units(w)) if (e.owner !== u.owner) { const d = len(e.x - u.x, e.y - u.y); if (d < bd) { bd = d; best = e; } }
  // Walls come last: a real target is better if there is a way round to it.
  for (const walls of [false, true]) if (!best && includeBuildings) for (const b of buildings(w)) if (b.owner !== u.owner && isWall(b) === walls && canAttack(b)) { const d = distanceTo(u.x, u.y, b); if (d < bd) { bd = d; best = b; } }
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
  if (distanceTo(u.x, u.y, t) <= (range || (t.kind === 'building' ? MELEE_BUILDING : MELEE))) {
    u.state = 'attacking'; u.path = []; u.goal = null; face(u, centerX(t), centerY(t));
    if (u.cooldown > 0) return;
    u.cooldown = unitReload(w, u);
    const dmg = strike(w, u, t);
    if (range) launch(w, u, t, dmg);
    else { w.events.push({ type: 'swing', x: u.x, y: u.y }); damage(w, t, dmg, u.id); }
    return;
  }
  if (u.volley === 0 && t.kind === 'unit' && distanceTo(u.x, u.y, t) <= VOLLEY_RANGE) {
    const dmg = volleyDamage(w, u);
    if (dmg) { u.volley = VOLLEY_TICKS; u.cooldown = 8; face(u, t.x, t.y); return launch(w, u, t, dmg); }
  }
  u.state = 'chasing';
  const goal = t.kind === 'unit' ? { x: tileOf(t.x), y: tileOf(t.y), size: 0 } : { x: t.tx, y: t.ty, size: t.size };
  if (!travel(w, u, goal)) return;
  // No way through: break what stands in the way, then carry on to the original target. Nobody marches off to a distant wall to catch a single soldier.
  const wall = obstacle(w, u, goal);
  if (wall && wall.id !== t.id && (t.kind === 'building' || distanceTo(u.x, u.y, wall) < 2.5 * ONE)) setOrder(u, { kind: 'attack', target: wall.id, resume: o.resume && o.resume.kind === 'attack' ? o.resume : { kind: 'attack', target: t.id, resume: o.resume } });
  else if (t.kind === 'building' || tileOf(t.x) !== tileOf(u.x) || tileOf(t.y) !== tileOf(u.y)) { setOrder(u, o.resume); u.think = 60; } // Out of reach for good, so march on a while before looking again.
}
/** The first enemy building on the shortest way through their walls. The way up to it is open, so it can always be reached. */
function obstacle(w: World, u: Unit, goal: PathGoal): Building | null {
  const grid = pathGrid(w, u.owner), foe = (t: number): Building | null => { const e = w.entities.get(w.occupancy[t]!); return e?.kind === 'building' && e.owner !== u.owner && canAttack(e) ? e : null; };
  let at = tileOf(u.y) * N + tileOf(u.x);
  for (const t of findPath({ ...grid, blocked: t => grid.blocked(t) && !foe(t) }, at, goal).path) { const hit = foe(t) ?? foe(at - (at % N) + (t % N)) ?? foe(t - (t % N) + (at % N)); if (hit) return hit; at = t; } // Corners count, because nobody cuts them.
  return null;
}
function launch(w: World, from: Unit | Building, t: Target, dmg: number): void {
  const x = centerX(from), y = centerY(from), tx = centerX(t), ty = centerY(t);
  w.projectiles.push({ x, y, tx, ty, target: t.id, source: from.id, damage: dmg, look: projectileLook(from.type), age: 0, life: Math.max(3, Math.ceil(len(tx - x, ty - y) / MISSILE_SPEED)) });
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
    damage(w, t, missileDamage(t, p.damage, p.x, p.y), p.source);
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
