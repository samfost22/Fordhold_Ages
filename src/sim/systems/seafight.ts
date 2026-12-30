import { CORVUS, SEAFIGHT, UNITS, WINTER } from '../data';
import { HEADINGS, len, randInt } from '../math';
import { ONE, type Order, type Unit, type UnitType, type World } from '../types';
import { boardingPercent, gripped, isSoldier, maxUnitHp, unitReload, unitSpeed, winterWear } from '../upgrades';
import { afloat, getUnit, inTruce, isSea, offshore, seafaring, stormy, tileOf, units, warship } from '../world';
import { sum } from '../towns';
import { acquire, damage } from './combat';
import { homeward } from './crossings';
import { sight, travel, turn } from './movement';
import { setOrder } from './orders';

/**
 * Fighting at sea in the living Europe. Warships fight ships and nothing else, in one of two ways that are the same for every side:
 * they ram, which hurts from the side and from behind and hardly from the front, or they lie alongside and fight man against man. Whoever still has men on deck then has both ships.
 */
type Of<K extends Order['kind']> = Extract<Order, { kind: K }>;

/** Who fights when a ship is boarded: its marines, and the soldiers it carries. */
export const defenders = (s: Unit): number => (s.marines ?? 0) + (s.aboard ?? []).reduce((n, u) => n + (isSoldier(u) ? 1 : 0), 0);
/** Whether (x, y) lies in the quarter of the circle before the bow. */
export function aheadOf(t: Unit, x: number, y: number): boolean {
  const [hx, hy] = HEADINGS[t.heading]!, dx = x - t.x, dy = y - t.y, along = hx * dx + hy * dy; return along > 0 && 2 * along * along > (dx * dx + dy * dy) * (hx * hx + hy * hy);
}
/** Whether this ship would rather board than ram. Without an order its captain boards whoever has far fewer men, and keeps at it as long as he is not outnumbered. */
export function boards(w: World, u: Unit, t: Unit): boolean {
  const percent = boardingPercent(w, u), own = Math.floor((defenders(u) * percent) / 100), theirs = defenders(t); if (!own || u.tactic === 'ram') return false; return u.tactic === 'board' || own >= theirs * (u.work > 0 ? 1 : percent > 100 ? CORVUS.odds : SEAFIGHT.odds);
}
/** Sails straight for a point if the water between is open, or else finds a way round. True once it is there. */
function sail(w: World, u: Unit, x: number, y: number): boolean {
  const dx = x - u.x, dy = y - u.y, d = len(dx, dy), tx = tileOf(x), ty = tileOf(y);
  if (d >= SEAFIGHT.straight * ONE || !sight(w, u, tx, ty)) return travel(w, u, u.goal && u.think % 10 ? u.goal : { x: tx, y: ty, size: 0 }); // A moving goal is looked up twice a second.
  u.path = []; u.goal = null; const v = unitSpeed(w, u); if (d <= v) { u.x = x; u.y = y; } else { u.x += Math.trunc((dx * v) / d); u.y += Math.trunc((dy * v) / d); }
  if (d > ONE / 8 && v) turn(u, dx, dy); return d <= v;
}
/** Where to turn before a ram: beside the other ship, on the side where one is already. Null where land is in the way on both sides. */
function flank(w: World, u: Unit, t: Unit): [number, number] | null {
  const [hx, hy] = HEADINGS[t.heading]!, k = len(hx * ONE, hy * ONE), off = SEAFIGHT.aside * ONE, side = -hy * (u.x - t.x) + hx * (u.y - t.y), first = side > 0 || (side === 0 && u.id % 2) ? 1 : -1;
  for (const s of [first, -first]) { const x = t.x + Math.trunc((-hy * s * off * ONE) / k), y = t.y + Math.trunc((hx * s * off * ONE) / k); if (x > 0 && y > 0 && tileOf(x) < w.size && tileOf(y) < w.size && isSea(w, tileOf(y) * w.size + tileOf(x))) return [x, y]; }
  return null;
}
/** One tick of a warship that goes for another ship. */
export function engage(w: World, u: Unit, o: Of<'attack'>): void {
  const t = getUnit(w, o.target); if (!t || !afloat(t) || t.owner === u.owner || !warship(u) || inTruce(w) || (--u.think <= 0 && !(u.think = 10, watched(w, u, o.resume, t)))) { u.think = 0; u.work = 0; return setOrder(u, o.resume); }
  const d = len(t.x - u.x, t.y - u.y); if (boards(w, u, t)) { if (d <= SEAFIGHT.grip) return grapple(w, u, t); u.work = 0; u.state = 'chasing'; sail(w, u, t.x, t.y); return; }
  u.work = 0; u.state = 'chasing'; const ahead = aheadOf(t, u.x, u.y), ready = u.cooldown <= 0 && !gripped(w, u) && (!ahead || u.volley <= 0);
  if (ready && d <= SEAFIGHT.ram) return ram(w, u, t, ahead);
  const beside = ready && (!ahead || d < 2 * SEAFIGHT.aside * ONE) ? null : flank(w, u, t); if (!beside) sail(w, u, t.x, t.y); else if (sail(w, u, ...beside)) turn(u, t.x - u.x, t.y - u.y);
}
/** Whether a warship on watch goes on with a fight. Whoever turns away from an enemy close by is struck from behind, so then it lets itself be drawn away twice as far. */
const watched = (w: World, u: Unit, post: Order | null, t: Unit): boolean => near(w, post, t) || (len(t.x - u.x, t.y - u.y) < SEAFIGHT.close * ONE && near(w, post, t, 2));
/** Whether a ship is close enough to the place that a warship watches. Without such a place it is hunted wherever it goes. */
function near(w: World, post: Order | null, t: Unit, times = 1): boolean {
  const R = SEAFIGHT.guard * times * ONE, mid = (v: number): number => v * ONE + ONE / 2;
  if (post?.kind === 'move' && !post.aggressive) return len(t.x - mid(post.x), t.y - mid(post.y)) <= R;
  if (post?.kind === 'escort') { const s = getUnit(w, post.ship); return s !== null && len(t.x - s.x, t.y - s.y) <= R; }
  if (post?.kind === 'patrol') { // From the closest point on the way between both ends.
    const ax = mid(post.ax), ay = mid(post.ay), bx = mid(post.x) - ax, by = mid(post.y) - ay, l = bx * bx + by * by, k = l ? Math.max(0, Math.min(1, ((t.x - ax) * bx + (t.y - ay) * by) / l)) : 0; return len(t.x - ax - Math.trunc(bx * k), t.y - ay - Math.trunc(by * k)) <= R;
  }
  return true;
}
/** A warship on watch goes for an enemy ship that comes close, and returns to `post` afterwards. */
export function lookout(w: World, u: Unit, post: Order): boolean {
  if (--u.think > 0) return false; u.think = 10; const t = acquire(w, u, UNITS[u.type].sight, false, true); if (!t || t.kind !== 'unit' || !near(w, post, t)) return false; u.work = 0; setOrder(u, { kind: 'attack', target: t.id, resume: post }); return true;
}
/** Chance decides a little, alike for everyone, or two equal ships would always end the same way. */
function ram(w: World, u: Unit, t: Unit, ahead: boolean): void {
  const force = Math.floor((UNITS[u.type].attack * (ahead ? 100 : SEAFIGHT.flank) * (100 - SEAFIGHT.luck + randInt(w, 2 * SEAFIGHT.luck + 1))) / 10000);
  u.state = 'attacking'; turn(u, t.x - u.x, t.y - u.y); u.cooldown = unitReload(w, u); u.volley = u.cooldown + SEAFIGHT.patience; w.events.push({ type: 'rammed', x: t.x, y: t.y, hard: !ahead }); damage(w, t, force, u.id);
}
/** Lies alongside. Neither ship gets away while men fight on the decks. */
function grapple(w: World, u: Unit, t: Unit): void {
  if (!gripped(w, t) || t.held!.by === u.id) t.held = { by: u.id, until: w.tick + 1 }; else t.held!.until = w.tick + 1;
  u.state = 'attacking'; u.path = []; u.goal = null; u.heading = t.heading; if (++u.work % SEAFIGHT.every) return;
  // Those on the other ship strike back at the one that came first, unless they are boarding it themselves.
  const own = defenders(u), theirs = defenders(t), kills = (n: number, percent = 100): number => Math.floor((n * SEAFIGHT.kills * percent + randInt(w, 100) * 100) / 10000), a = kills(own, boardingPercent(w, u)), b = t.held!.by === u.id && !(t.order?.kind === 'attack' && t.order.target === u.id && t.work > 0) ? kills(theirs) : 0;
  fall(w, t, a, u); fall(w, u, b, t); if (!defenders(u) && defenders(t)) return capture(w, t, u); if (defenders(u) && !defenders(t) && u.work >= SEAFIGHT.seize) capture(w, u, t);
}
/** So many men on a ship fall: marines first, then soldiers on board. */
function fall(w: World, s: Unit, n: number, by: Unit): void {
  if (n <= 0 || !defenders(s)) return; w.events.push({ type: 'hit', id: s.id, owner: s.owner }); const m = Math.min(n, s.marines ?? 0); if (m) s.marines = s.marines! - m;
  for (let left = n - m, i = (s.aboard?.length ?? 0) - 1; left > 0 && i >= 0; i--) if (isSoldier(s.aboard![i]!)) { s.aboard!.splice(i, 1); left--; w.players[s.owner]!.stats.lost++; w.players[by.owner]!.stats.killed++; } if (!s.aboard?.length) delete s.aboard;
}
/** The ship `t` now belongs to whoever sails `by`, with the goods and all who cannot fight. Half of the marines that are left go over to it. */
export function capture(w: World, by: Unit, t: Unit): void {
  const was = t.owner, crew = Math.min(UNITS[t.type].marines ?? 0, (by.marines ?? 0) >> 1); setOrder(t, null); t.owner = by.owner; t.state = 'idle'; t.work = t.think = 0; delete t.held; delete by.held; delete t.tactic; by.work = 0; if (by.order?.kind === 'attack') by.think = 0;
  if (t.marines !== undefined) t.marines = crew; if (crew) by.marines! -= crew;
  for (const u of [t, ...(t.aboard ?? [])]) { u.owner = by.owner; u.hp = Math.min(u.hp, maxUnitHp(w, u)); if (u !== t) { u.order = null; u.state = 'idle'; } }
  w.players[was]!.stats.lost++; w.players[by.owner]!.stats.killed++; w.events.push({ type: 'captured', owner: was, by: by.owner, x: t.x, y: t.y, ship: t.type as UnitType, people: t.aboard?.length ?? 0, goods: sum(t.load ?? {}) });
  if (t.load && UNITS[t.type].hold && seafaring(w, t.owner)) homeward(w, t);
}
/** One tick of a warship that sails to and fro between two places. */
export function patrol(w: World, u: Unit, o: Of<'patrol'>): void {
  if (lookout(w, u, o)) return; u.state = 'moving'; if (travel(w, u, o.back ? { x: o.ax, y: o.ay, size: 0 } : { x: o.x, y: o.y, size: 0 })) { o.back = !o.back; u.goal = null; }
}
/** One tick of a warship that stays with another ship. */
export function escort(w: World, u: Unit, o: Of<'escort'>): void {
  const s = getUnit(w, o.ship); if (!s || s.owner !== u.owner) return setOrder(u, null); if (lookout(w, u, o)) return;
  if (len(s.x - u.x, s.y - u.y) <= SEAFIGHT.beside * ONE) { u.state = 'idle'; u.path = []; u.goal = null; } else { u.state = 'moving'; sail(w, u, s.x, s.y); }
}
/** Winter at sea wears down whoever is away from the coast, the same for every side, but never sinks a ship. Called once a second. */
export function wear(w: World): void {
  if (!stormy(w)) return; const far = offshore(w); for (const s of units(w)) if (afloat(s) && far[tileOf(s.y) * w.size + tileOf(s.x)]) s.hp = Math.max(Math.min(s.hp, Math.ceil((maxUnitHp(w, s) * WINTER.least) / 100)), s.hp - winterWear(w, s));
}
