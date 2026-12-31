import { BATTLE, BUILDINGS, UNITS } from '../data';
import { len, randInt } from '../math';
import { nearestFoe } from '../near';
import { findPath } from '../pathfind';
import { ONE, type Building, type Order, type PathGoal, type PlayerId, type Unit, type World } from '../types';
import { effort } from '../routes';
import { afloat, bears, blockedAt, buildings, canAttack, centerX, centerY, defeat, distanceTo, foeBuildings, foes, hostile, inTruce, pathGrid, prey, removeEntity, spares, tileOf, units, warship } from '../world';
import { buildingDamage, fromBehind, isSoldier, missileDamage, projectileLook, strike, unitArmor, unitRange, unitReload, volleyDamage, volleyTicks } from '../upgrades';
import { filesOf } from './blocks';
import { face, travel } from './movement';
import { setOrder } from './orders';
import { engage, lookout } from './seafight';
import { sink } from './ships';
import { plunder, rob, seize } from './towns';

type Target = Unit | Building;
const MELEE = Math.floor(ONE * 1.1), MISSILE_SPEED = 560;
/** Melee reach to a building: anywhere on a touching tile, because that is where travel stops. Its far corner is the square root of 2 away, rounded up. */
const MELEE_BUILDING = Math.ceil(ONE * 1.42);
/** Javelins are thrown from here in. */
export const VOLLEY_RANGE = 4 * ONE;
/** Soldiers sent at a building turn on people this near, and let them go this far from the building. */
const ENGAGE = 5, LEASH = 8 * ONE;

export function acquire(w: World, u: Unit, tiles: number, includeBuildings: boolean, guard = false): Target | null {
  if (inTruce(w) || u.type === 'healer') return null;
  let best: Target | null = u.type === 'ram' ? null : nearestFoe(w, u, tiles, guard), bd = tiles * ONE;
  // Walls come last: a real target is better if there is a way round to it.
  for (const walls of [false, true]) if (!best && includeBuildings) for (const b of foeBuildings(w, u.owner)) if (isWall(b) === walls && canAttack(b) && prey(w, u.owner, b)) { const d = distanceTo(u.x, u.y, b); if (d < bd) { bd = d; best = b; } }
  return best;
}
const isWall = (b: Building): boolean => b.type === 'wall' || b.type === 'gate';
export function idle(w: World, u: Unit): void {
  u.state = 'idle'; if (warship(u)) { lookout(w, u, { kind: 'move', x: tileOf(u.x), y: tileOf(u.y), aggressive: false }); return; }
  if (!bears(u) || --u.think > 0) return;
  u.think = 10;
  const t = acquire(w, u, UNITS[u.type].sight, u.type === 'ram', true);
  if (t) setOrder(u, { kind: 'attack', target: t.id, resume: { kind: 'move', x: tileOf(u.x), y: tileOf(u.y), aggressive: false } });
}
export function attack(w: World, u: Unit, o: Extract<Order, { kind: 'attack' }>): void {
  if (afloat(u)) return engage(w, u, o);
  const t = w.entities.get(o.target), d = UNITS[u.type], range = unitRange(w, u);
  if (!t || t.kind === 'node' || t.owner === u.owner || inTruce(w) || (u.type === 'ram' && t.kind === 'unit')) { u.think = 0; return setOrder(u, o.resume); }
  if (--u.think <= 0) {
    u.think = 10; u.goal = null;
    // While marching, soldiers hitting a building turn on defenders who show up.
    if (o.resume?.kind === 'move' && o.resume.aggressive && t.kind === 'building') { const e = acquire(w, u, d.sight - 1, false); if (e) return setOrder(u, { ...o, kind: 'attack', target: e.id }); }
    // Everyone else ordered onto a building deals with the people around it, then carries on.
    else if (t.kind === 'building' && isSoldier(u) && distanceTo(u.x, u.y, t) <= ENGAGE * ONE) { const e = beside(w, u, range); if (e) return setOrder(u, { kind: 'attack', target: e.id, resume: { kind: 'attack', target: t.id, resume: o.resume } }); }
    const post = t.kind === 'unit' && o.resume?.kind === 'attack' ? w.entities.get(o.resume.target) : undefined;
    if (post?.kind === 'building' && distanceTo(u.x, u.y, post) > LEASH) return setOrder(u, o.resume);
    // A guard that chased too far goes home.
    if ((o.resume?.kind === 'cross' || (o.resume?.kind === 'move' && !o.resume.aggressive)) && len(u.x - o.resume.x * ONE, u.y - o.resume.y * ONE) > 11 * ONE) return setOrder(u, o.resume);
  }
  if (distanceTo(u.x, u.y, t) <= (range || (t.kind === 'building' ? MELEE_BUILDING : MELEE))) {
    return hit(w, u, t);
  }
  if (t.kind === 'unit' && afloat(t) !== afloat(u)) { setOrder(u, o.resume); u.think = 60; return; } // Nobody runs after a ship.
  if (t.kind === 'unit' && distanceTo(u.x, u.y, t) <= VOLLEY_RANGE && throwJavelin(w, u, t)) return;
  u.state = 'chasing';
  const goal = t.kind === 'unit' ? { x: tileOf(t.x), y: tileOf(t.y), size: 0 } : { x: t.tx, y: t.ty, size: t.size };
  if (!travel(w, u, goal)) return;
  // No way through: break what stands in the way, then carry on to the original target. Nobody marches off to a distant wall to catch a single soldier.
  const wall = obstacle(w, u, goal);
  if (wall && wall.id !== t.id && (t.kind === 'building' || distanceTo(u.x, u.y, wall) < 2.5 * ONE)) setOrder(u, { kind: 'attack', target: wall.id, resume: o.resume && o.resume.kind === 'attack' ? o.resume : { kind: 'attack', target: t.id, resume: o.resume } });
  else if (t.kind === 'building' || tileOf(t.x) !== tileOf(u.x) || tileOf(t.y) !== tileOf(u.y)) { setOrder(u, o.resume); u.think = 60; } // Out of reach for good, so march on a while before looking again.
}
/** Riders and chariots, not elephants. */
const mounted = (u: Unit): boolean => UNITS[u.type].speed > 150;
/** Strikes or shoots at someone in reach, as soon as the arm is ready again. */
export function hit(w: World, u: Unit, t: Target): void {
  const range = unitRange(w, u), sweeps = UNITS[u.type].sweep; u.state = 'attacking'; u.path = []; u.goal = null; face(u, centerX(t), centerY(t));
  if (u.cooldown > 0) return;
  u.cooldown = unitReload(w, u); let force = strike(w, u, t);
  // Hemmed in from both sides nobody covers his neighbor: every blow does as much as one from behind.
  if (t.kind === 'unit' && t.block !== undefined && !fromBehind(t, u.x, u.y) && filesOf(w, t.block).hemmed) force = Math.floor((force * BATTLE.behind) / 100);
  if (u.block !== undefined && filesOf(w, u.block).hemmed) force = Math.floor((force * BATTLE.cramped) / 100);
  if (t.kind === 'unit' && t.block !== undefined && mounted(u) && mounted(t)) force = Math.floor((force * BATTLE.horse) / 100);
  const dmg = blow(w, force);
  if (range) return launch(w, u, t, dmg);
  w.events.push({ type: 'swing', x: u.x, y: u.y }); damage(w, t, dmg, u.id); if (sweeps && t.kind === 'unit') sweep(w, u, t, Math.floor((dmg * sweeps) / 100));
}
/** Throws the javelins carried for the start of a fight. False if there are none, or not yet again. */
export function throwJavelin(w: World, u: Unit, t: Unit): boolean {
  const dmg = u.volley === 0 ? blow(w, volleyDamage(w, u)) : 0; if (!dmg) return false;
  u.volley = volleyTicks(w); u.cooldown = 8; face(u, t.x, t.y); launch(w, u, t, dmg); return true;
}
/** In a battle chance counts too, alike for everyone. What is left over after rounding decides by chance, or small differences would vanish. */
function blow(w: World, usual: number): number {
  if (!w.battle || !usual) return usual;
  return Math.max(1, Math.floor((usual * (100 - BATTLE.luck + randInt(w, 2 * BATTLE.luck + 1)) + randInt(w, 100)) / 100));
}
/** An elephant does not pick one man out of a crowd. */
function sweep(w: World, u: Unit, t: Unit, dmg: number): void { for (const e of [...units(w, t.owner)]) if (e.id !== t.id && !spares(w, u.owner, e) && afloat(e) === afloat(t) && Math.max(Math.abs(e.x - t.x), Math.abs(e.y - t.y)) < ONE) damage(w, e, dmg, u.id); }
/** The nearest enemy close by who can be shot at or reached in a few steps. Someone behind a wall does not count, or soldiers would keep switching between the two. */
function beside(w: World, u: Unit, range: number): Unit | null {
  let best: Unit | null = null, bd = ENGAGE * ONE + 1, near: Set<number> | null = null;
  for (const e of foes(w, u.owner)) {
    if (spares(w, u.owner, e)) continue;
    const d = len(e.x - u.x, e.y - u.y);
    if (d < bd && (d <= range || (near ??= stepsFrom(w, u, ENGAGE + 2)).has(tileOf(e.y) * w.size + tileOf(e.x)))) { bd = d; best = e; }
  }
  return best;
}
/** Tiles this unit can walk to in so many steps, without cutting corners. */
function stepsFrom(w: World, u: Unit, steps: number): Set<number> {
  const free = (x: number, y: number): boolean => !blockedAt(w, x, y, u.owner), start = tileOf(u.y) * w.size + tileOf(u.x), seen = new Set([start]);
  for (let i = 0, edge = [start]; i < steps && edge.length; i++) {
    const next: number[] = [];
    for (const t of edge) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = (t % w.size) + dx, y = Math.floor(t / w.size) + dy, to = y * w.size + x;
      if (free(x, y) && !seen.has(to) && (!dx || !dy || (free(x - dx, y) && free(x, y - dy)))) { seen.add(to); next.push(to); }
    }
    edge = next;
  }
  return seen;
}
/** The first enemy building on the shortest way through their walls. The way up to it is open, so it can always be reached. Someone cut off by water must not make him search all of Europe. */
function obstacle(w: World, u: Unit, goal: PathGoal): Building | null {
  const grid = pathGrid(w, u.owner), foe = (t: number): Building | null => { const e = w.entities.get(w.occupancy[t]!); return e?.kind === 'building' && hostile(w, u.owner, e.owner) && canAttack(e) && prey(w, u.owner, e) ? e : null; };
  let at = tileOf(u.y) * w.size + tileOf(u.x);
  for (const t of findPath({ ...grid, blocked: t => grid.blocked(t) && !foe(t) }, at, goal, undefined, effort(w, at, goal)).path) { const hit = foe(t) ?? foe(at - (at % w.size) + (t % w.size)) ?? foe(t - (t % w.size) + (at % w.size)); if (hit) return hit; at = t; } // Corners count, because nobody cuts them.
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
  for (const u of foes(w, b.owner)) if (!spares(w, b.owner, u)) { const q = distanceTo(u.x, u.y, b); if (q < bd) { bd = q; best = u; } }
  b.cooldown = best ? 28 : 6;
  if (best) launch(w, b, best, buildingDamage(w, b));
}
export function projectiles(w: World): void {
  for (const p of w.projectiles) {
    const t = w.entities.get(p.target);
    if (t) { p.tx = centerX(t); p.ty = centerY(t); }
    if (++p.age < p.life || !t || t.kind === 'node') continue;
    const from = w.entities.get(p.source); if (from && from.kind !== 'node' && from.owner === t.owner) continue; // It changed sides while the missile was in the air.
    damage(w, t, missileDamage(w, t, p.damage, p.x, p.y), p.source);
  }
  w.projectiles = w.projectiles.filter(p => p.age < p.life);
}
export function damage(w: World, t: Target, amount: number, source: number): void {
  if (!w.entities.has(t.id) || inTruce(w)) return;
  t.hp -= t.kind === 'unit' ? Math.max(1, amount - unitArmor(w, t)) : amount; w.events.push({ type: 'hit', id: t.id, owner: t.owner });
  const ai = w.players[t.owner].ai;
  if (ai && (t.kind === 'building' || t.type === 'villager')) ai.alarm = { x: centerX(t), y: centerY(t), tick: w.tick };
  // Nobody strikes back at a Forum that his people spares.
  const hitter = w.entities.get(source); if (t.kind === 'unit' && (isSoldier(t) || (warship(t) && hitter?.kind === 'unit' && afloat(hitter))) && !t.order && hitter && (hitter.kind !== 'building' || prey(w, t.owner, hitter))) setOrder(t, { kind: 'attack', target: source, resume: { kind: 'move', x: tileOf(t.x), y: tileOf(t.y), aggressive: false } });
  if (t.hp > 0 || (w.europe && (t.type === 'cart' ? rob(w, t, culprit(w, t, source)) : t.kind === 'building' && t.type === 'townCenter' && t.complete && seize(w, t, culprit(w, t, source))))) return;
  if (t.kind === 'unit' && t.type === 'trader') plunder(w, t, culprit(w, t, source));
  if (t.kind === 'unit' && afloat(t)) sink(w, t); else w.events.push({ type: 'death', x: centerX(t), y: centerY(t), owner: t.owner, size: t.kind === 'unit' ? 0 : t.size });
  removeEntity(w, t);
  // Whoever threw the javelin may be dead by the time it hits. With two sides it is still clear whose it was.
  const from = w.entities.get(source), by = from && from.kind !== 'node' ? from.owner : w.players.length === 2 ? 1 - t.owner : null;
  if (t.kind === 'unit') { w.players[t.owner]!.stats.lost++; if (by !== null) w.players[by]!.stats.killed++; }
  else if (t.type === 'townCenter' && ![...buildings(w, t.owner)].some(b => b.type === 'townCenter' && b.complete)) defeat(w, t.owner);
}
/** Whose blow it was. A shooter may be dead by the time his missile hits: then it was the closest enemy soldier's side. */
function culprit(w: World, t: Target, source: number): PlayerId | null {
  const from = w.entities.get(source); if (from && from.kind !== 'node' && from.owner !== t.owner) return from.owner;
  let best: PlayerId | null = null, bd = 12 * ONE; for (const u of foes(w, t.owner)) if (bears(u)) { const d = distanceTo(u.x, u.y, t); if (d < bd) { bd = d; best = u.owner; } } return best;
}
