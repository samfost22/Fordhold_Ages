import { BATTLE, UNITS } from '../data';
import { headingOf, HEADINGS, len } from '../math';
import { findPath } from '../pathfind';
import { ONE, type Block, type BlockMode, type PlayerId, type Unit, type World } from '../types';
import { unitSpeed } from '../upgrades';
import { blockedAt, pathGrid, tileOf, units } from '../world';

/** Usual distance between neighbors in a block. Just more than the distance at which people push each other. */
export const GAP = ONE / 2;
/** Forward and sideways for a heading, 1024 long. */
export function axes(heading: number): [fx: number, fy: number, sx: number, sy: number] { const [hx, hy] = HEADINGS[heading]!, k = hx && hy ? 724 : 1024; return [hx * k, hy * k, -hy * k, hx * k]; }
/** The place of the n-th person of `count`, counted from the front. A last, shorter rank stands in the middle. */
export function placeOf(b: Block, n: number, count: number): number { const rank = Math.floor(n / b.files), rest = count - rank * b.files; return n + (rest < b.files ? (b.files - rest) >> 1 : 0); }
/** Where a place in a block is on the field. */
export function slotOf(w: World, b: Block, slot: number): [number, number] {
  const rank = Math.floor(slot / b.files), file = slot % b.files, [fx, fy, sx, sy] = axes(b.heading), side = Math.trunc(((2 * file - b.files + 1) * b.gap) / 2), back = rank * b.gap;
  let x = b.x + Math.trunc((sx * side - fx * back) / 1024), y = b.y + Math.trunc((sy * side - fy * back) / 1024);
  // In the water or off the map: closer to the middle of the front, where the way is clear.
  for (let i = 0; i < 12 && blockedAt(w, tileOf(x), tileOf(y)); i++) { x = b.x + Math.trunc(((x - b.x) * 3) / 4); y = b.y + Math.trunc(((y - b.y) * 3) / 4); }
  return [x, y];
}
/** Everyone still standing, by block. */
export function musters(w: World): Unit[][] { const out: Unit[][] = w.battle!.blocks.map(() => []); for (const u of units(w)) if (u.block !== undefined) out[u.block]!.push(u); return out; }
export function middleOf(us: readonly Unit[]): [number, number] { let x = 0, y = 0; for (const u of us) { x += u.x; y += u.y; } return [Math.floor(x / us.length), Math.floor(y / us.length)]; }

/** Everyone gets a new place, as near as possible to where they stand. The kinds keep their order, front to back. */
export function form(b: Block, us: readonly Unit[]): void {
  const [fx, fy, sx, sy] = axes(b.heading), depth = (u: Unit): number => -Math.floor((u.x * fx + u.y * fy) / 1024), side = (u: Unit): number => Math.floor((u.x * sx + u.y * sy) / 1024), close = us.some(u => !UNITS[u.type].range),
    // On a charge those who throw go behind those who strike.
    line = (u: Unit): number => b.lines.indexOf(u.type) + (close && b.target !== null && UNITS[u.type].range ? 100 : 0);
  const all = [...us].sort((p, q) => line(p) - line(q) || depth(p) - depth(q) || p.id - q.id);
  for (let r = 0; r * b.files < all.length; r++) all.slice(r * b.files, (r + 1) * b.files).sort((p, q) => side(p) - side(q) || p.id - q.id).forEach((u, i) => { u.slot = placeOf(b, r * b.files + i, all.length); });
}
/** The place of someone who fell is taken by the next man in the same file. */
function closeRanks(b: Block, us: readonly Unit[]): void {
  const next = new Array<number>(b.files).fill(0);
  for (const u of [...us].sort((p, q) => p.slot! - q.slot! || p.id - q.id)) { const file = u.slot! % b.files; u.slot = next[file]! * b.files + file; next[file]!++; }
  // Where a file has grown thin, the last man of the deepest one moves over.
  const thin = next.indexOf(Math.min(...next)), deep = next.indexOf(Math.max(...next)); if (next[deep]! - next[thin]! > 1) { const last = us.find(u => u.slot === (next[deep]! - 1) * b.files + deep); if (last) last.slot = next[thin]! * b.files + thin; }
}
/** Turns a block, keeping the middle of its people where it is. */
function wheel(b: Block, us: readonly Unit[], heading: number): void {
  if (heading !== b.heading) { b.heading = heading; [b.x, b.y] = head(b, us); }
}
/** Where the middle of the first rank would be if the block stood in order around the middle of its people. */
function head(b: Block, us: readonly Unit[]): [number, number] {
  const [mx, my] = middleOf(us), deep = Math.floor(((Math.ceil(us.length / b.files) - 1) * b.gap) / 2), [fx, fy] = axes(b.heading);
  return [mx + Math.trunc((fx * deep) / 1024), my + Math.trunc((fy * deep) / 1024)];
}
const inside = (w: World, v: number): number => Math.max(ONE / 2, Math.min(w.size * ONE - ONE / 2, v));
/** Sends a block to a point. Give a heading to have it face that way, otherwise it keeps the one it has. */
export function march(w: World, b: Block, us: readonly Unit[], x: number, y: number, heading: number | null, mode: BlockMode, target: number | null = null): void {
  if (!us.length) return;
  if (heading !== null) wheel(b, us, heading);
  b.mode = mode; b.target = target; b.round = null; b.wait = 0; form(b, us); b.goal = { x: inside(w, x), y: inside(w, y) }; route(w, b);
  // An order counts at once, also for those in the middle of a fight.
  for (const u of us) u.think = 0;
}
export function halt(w: World, b: Block, us: readonly Unit[]): void {
  b.goal = null; b.target = null; b.path = []; b.round = null; b.wait = 0; b.mode = 'hold'; if (!us.length) return;
  // Stay where the people are, not where the front should have been by now.
  let x = 0, y = 0; const [fx, fy] = axes(b.heading); for (const u of us) { const back = Math.floor(u.slot! / b.files) * b.gap; x += u.x + Math.trunc((fx * back) / 1024); y += u.y + Math.trunc((fy * back) / 1024); }
  b.x = inside(w, Math.floor(x / us.length)); b.y = inside(w, Math.floor(y / us.length));
}
export const directionTo = (b: { x: number; y: number }, x: number, y: number): number => headingOf(x - b.x, y - b.y);

function route(w: World, b: Block): void {
  b.path = []; const g = b.goal!, d = len(g.x - b.x, g.y - b.y), steps = Math.ceil(d / (ONE / 2));
  for (let i = 1; i <= steps; i++) if (blockedAt(w, tileOf(b.x + Math.trunc(((g.x - b.x) * i) / steps)), tileOf(b.y + Math.trunc(((g.y - b.y) * i) / steps)))) { b.path = findPath(pathGrid(w), tileOf(b.y) * w.size + tileOf(b.x), { x: tileOf(g.x), y: tileOf(g.y), size: 0 }).path; return; }
}
/** A charge goes for a block, a march for a place. */
export const manner = (b: Block): BlockMode | 'march' => (b.mode === 'attack' && b.target === null ? 'march' : b.mode);

/** How near the front rank goes: so far that the ranks behind it reach the enemy as well, one with swords and two with pikes. */
export const closeUp = (u: Unit): number => (UNITS[u.type].pike ? UNITS[u.type].pike! - 2 * GAP : BATTLE.melee - GAP) - 60;
/** How far a blow reaches. Where people stand with more room, so do their weapons, up to a point: a horse's length for riders. */
export const armsReach = (b: Block, u: Unit): number => UNITS[u.type].pike || BATTLE.melee + Math.min(300, Math.max(0, b.gap - GAP));
/** For each file of a block: how many stand in it, and whether anyone at its head is striking. Worked out anew every tick from what is in World, so it is not part of it. */
interface Files { depth: number[]; busy: boolean[]; /** Files with people in them, and those whose head strikes. */ filled: number; engaged: number; fighting: boolean; /** The body of enemies a charge has met, if its own line is longer. */ round: Extent | null; /** Struck from the front and from the rear at once, by at least a tenth of its own number on each side. */ hemmed: boolean }
/** Where a group stands, seen along a direction: from side to side, and from its nearest to its farthest. */
interface Extent { lo: number; hi: number; near: number; far: number }
const files = new WeakMap<World, { tick: number; blocks: Files[] }>();
function countFiles(w: World, b: Block, all: readonly Unit[][], i: number): Files {
  const us = all[i]!;
  const depth = new Array<number>(b.files).fill(0), busy = new Array<boolean>(b.files).fill(false), met = new Set<number>(); let strikes = 0;
  for (const u of us) { const file = u.slot! % b.files; depth[file]!++; if (u.state === 'attacking') { strikes++; if (u.slot! >= 3 * b.files || UNITS[u.type].range) continue; busy[file] = true;
    const t = u.order?.kind === 'attack' ? w.entities.get(u.order.target) : null; if (t?.kind !== 'unit') continue; const [x, y] = slotOf(w, b, file); if (len(t.x - x, t.y - y) <= closeUp(u) + 40) met.add(file); } }
  const filled = depth.filter(n => n).length, engaged = met.size; return { depth, busy, filled, engaged, fighting: strikes > 0, round: engaged ? longer(w, b, all) : null, hemmed: false };
}
function count(w: World, all: readonly Unit[][]): Files[] {
  const { blocks } = w.battle!, out = all.map((_, k) => countFiles(w, blocks[k]!, all, k)), middles = all.map(us => (us.length ? middleOf(us) : null)), front = all.map(() => 0), rear = all.map(() => 0);
  for (const us of all) for (const u of us) {
    if (u.state !== 'attacking' || UNITS[u.type].range || u.order?.kind !== 'attack') continue; const t = w.entities.get(u.order.target); if (t?.kind !== 'unit' || t.block === undefined) continue;
    const [mx, my] = middles[t.block]!, [fx, fy] = axes(blocks[t.block]!.heading); if ((u.x - mx) * fx + (u.y - my) * fy > 0) front[t.block]!++; else rear[t.block]!++;
  }
  out.forEach((f, k) => { const least = Math.min(front[k]!, rear[k]!); f.hemmed = least > 1 && least * 10 >= all[k]!.length; }); return out;
}
/** The enemy a charge is fighting, if the line reaches past one of its ends with nobody else standing there. */
function longer(w: World, b: Block, all: readonly Unit[][]): Extent | null {
  const foes = b.target === null ? [] : all[b.target]!; if (!foes.length) return null;
  const [fx, fy, sx, sy] = axes(b.heading), front = Math.floor((b.x * fx + b.y * fy) / 1024), side = Math.floor((b.x * sx + b.y * sy) / 1024), half = (b.files * b.gap) >> 1, e = spread(foes, fx, fy); if (e.near > front + 2 * ONE) return null;
  const free = (lo: number, hi: number): boolean => w.battle!.blocks.every((o, k) => { if (o.owner === b.owner || k === b.target || !all[k]!.length) return true; const x = spread(all[k]!, fx, fy); return x.hi < lo || x.lo > hi || x.near > front + 6 * ONE || x.far < front - 2 * ONE; });
  const left = side - half < e.lo - ONE && free(side - half, e.lo), right = side + half > e.hi + ONE && free(e.hi, side + half); return left || right ? { ...e, lo: left ? e.lo : -Infinity, hi: right ? e.hi : Infinity } : null;
}
/** Where someone in a block should be right now. Usually his place, but the ends of a longer line bend round the enemy: along his side first, then behind his back. */
export function postOf(w: World, i: number, u: Unit): [number, number] {
  const b = w.battle!.blocks[i]!, at = slotOf(w, b, u.slot!), r = filesOf(w, i).round; if (!r) return at;
  const [fx, fy, sx, sy] = axes(b.heading), side = Math.floor((at[0] * sx + at[1] * sy) / 1024), way = side > r.hi + ONE / 2 ? 1 : side < r.lo - ONE / 2 ? -1 : 0; if (!way) return at;
  const edge = way > 0 ? r.hi : r.lo, room = BATTLE.close + Math.floor(u.slot! / b.files) * b.gap, over = Math.abs(side - edge), deep = r.far - r.near, ahead = r.near + Math.min(over, deep + room), rest = over - deep - room;
  let across = edge + way * room; if (rest > 0 && Math.floor((u.x * fx + u.y * fy) / 1024) > r.far + BATTLE.body / 2) across -= way * Math.min(rest + room, (r.hi === Infinity || r.lo === -Infinity ? rest + room : (r.hi - r.lo) >> 1));
  const x = Math.trunc((sx * across + fx * ahead) / 1024), y = Math.trunc((sy * across + fy * ahead) / 1024); return blockedAt(w, tileOf(x), tileOf(y)) ? at : [x, y];
}
export function filesOf(w: World, i: number): Files {
  let f = files.get(w); if (!f || f.tick !== w.tick) { f = { tick: w.tick, blocks: count(w, musters(w)) }; files.set(w, f); }
  return f.blocks[i]!;
}
/** People who throw or shoot stand loosely. Others can pass between them, and they between others. */
const loose = (us: readonly Unit[]): boolean => us.filter(u => UNITS[u.type].range).length * 2 > us.length;
/** What keeps a block from moving on: the enemy, its own people who fell behind, or friends in the way. */
export type Holdup = 'enemy' | 'late' | 'friends' | null;
function heldBy(w: World, i: number, us: readonly Unit[], f: Files): Holdup {
  const b = w.battle!.blocks[i]!;
  const strikes = us.filter(u => u.state === 'attacking').length;
  if (loose(us) ? b.mode === 'attack' && strikes * 3 > us.length : b.mode === 'attack' && f.engaged * BATTLE.stopAt > f.filled) return 'enemy';
  // On a charge, whoever is four tiles behind counts twice. Whoever is held up by a fight counts too, or the block would leave its own people behind. Only on the way back they strike between two steps.
  let late = 0; for (const u of us) if (b.mode !== 'withdraw' || u.state !== 'attacking') { const [x, y] = postOf(w, i, u), off = Math.max(Math.abs(x - u.x), Math.abs(y - u.y)); if (off > 2 * ONE) late += b.target !== null && off > 4 * ONE ? 2 : 1; }
  return late * (b.target !== null ? 3 : 2) > us.length ? 'late' : b.wait && b.wait < patience(b) ? 'friends' : null;
}
/** Seconds a block waits for friends in its way. Shorter on a march, because whoever is told to leave should leave. */
const patience = (b: Block): number => (b.target === null ? BATTLE.patience >> 1 : BATTLE.patience);
export const holdup = (w: World, i: number, us: readonly Unit[]): Holdup => heldBy(w, i, us, filesOf(w, i));

/** Half the width of a block and half its depth, seen along a direction 1024 long. */
function spread(us: readonly Unit[], dx: number, dy: number): Extent {
  let lo = Infinity, hi = -Infinity, near = Infinity, far = -Infinity;
  for (const u of us) { const side = Math.floor((-u.x * dy + u.y * dx) / 1024), ahead = Math.floor((u.x * dx + u.y * dy) / 1024); lo = Math.min(lo, side); hi = Math.max(hi, side); near = Math.min(near, ahead); far = Math.max(far, ahead); }
  return { lo, hi, near, far };
}
/** Friends in close order just ahead: a point beside them to go round by, 'wait' if that is too far, or null if the way is open. */
function friendsAhead(w: World, i: number, all: readonly Unit[][], tx: number, ty: number): { x: number; y: number } | 'wait' | null {
  const { blocks } = w.battle!, b = blocks[i]!, us = all[i]!, d = len(tx - b.x, ty - b.y); if (b.mode !== 'attack' || !d || loose(us)) return null;
  const dx = Math.trunc(((tx - b.x) * 1024) / d), dy = Math.trunc(((ty - b.y) * 1024) / d), me = spread(us, dx, dy), others: Extent[] = [];
  blocks.forEach((o, k) => { if (k !== i && o.owner === b.owner && all[k]!.length && !loose(all[k]!)) others.push(spread(all[k]!, dx, dy)); });
  const wide = Math.max(1, me.hi - me.lo), inWay = (o: Extent): boolean => o.near > me.near && o.near - me.far < ONE && o.far > me.far && (Math.min(o.hi, me.hi) - Math.max(o.lo, me.lo)) * 4 > Math.min(wide, o.hi - o.lo);
  const first = others.find(inWay); if (!first || first.near - me.far > d) return null;
  // Friends who stand side by side with too little room between them are one obstacle.
  let { lo, hi } = first; for (let more = true; more;) { more = false; for (const o of others) if (o.near < first.far + ONE && o.far > first.near - ONE && o.lo < hi + wide && o.hi > lo - wide && (o.lo < lo || o.hi > hi)) { lo = Math.min(lo, o.lo); hi = Math.max(hi, o.hi); more = true; } }
  const mid = (me.lo + me.hi) >> 1, left = lo - (wide >> 1) - ONE, right = hi + (wide >> 1) + ONE, side = mid - left <= right - mid ? left : right, far = Math.abs(side - mid); if (far > BATTLE.detour * ONE) return 'wait';
  const x = b.x + Math.trunc((-dy * (side - mid)) / 1024), y = b.y + Math.trunc((dx * (side - mid)) / 1024); return x < ONE || y < ONE || x > (w.size - 1) * ONE || y > (w.size - 1) * ONE || blockedAt(w, tileOf(x), tileOf(y)) ? 'wait' : { x, y };
}
/** Moves every block one tick. The soldiers follow in `soldier`. */
export function stepBlocks(w: World): void {
  const all = musters(w), counted = count(w, all); files.set(w, { tick: w.tick, blocks: counted });
  w.battle!.blocks.forEach((b, i) => {
    const us = all[i]!; if (!us.length) return;
    const beat = (w.tick + i * 7) % 20 === 0; if (beat) closeRanks(b, us);
    if (beat && b.target !== null) {
      const foes = all[b.target]!; if (!foes.length) return halt(w, b, us);
      const [x, y] = middleOf(foes), h = directionTo(b, x, y); b.goal = { x, y };
      if (h !== b.heading && !b.round && !counted[i]!.fighting && len(x - b.x, y - b.y) > 5 * ONE) { wheel(b, us, h); form(b, us); }
      // A fight wanders. When most of a block has been carried away by it, the ranks form again where the people are.
      if (us.filter(u => u.state === 'attacking').length * 2 > us.length) { const [hx, hy] = head(b, us); if (len(hx - b.x, hy - b.y) > 3 * ONE) { b.x = inside(w, hx); b.y = inside(w, hy); b.round = null; b.heading = directionTo(b, x, y); form(b, us); } }
      route(w, b);
    }
    if (!b.goal) return;
    const next = b.path[0], [gx, gy] = b.round ? [b.round.x, b.round.y] : next === undefined ? [b.goal.x, b.goal.y] : [(next % w.size) * ONE + ONE / 2, Math.floor(next / w.size) * ONE + ONE / 2];
    if (beat && !b.round) {
      const way = friendsAhead(w, i, all, gx, gy); if (way && way !== 'wait') { b.round = way; b.wait = 0; return; }
      // Two blocks could wait for each other forever, so after a while they squeeze past, and do not stop again until they are through.
      b.wait = way === 'wait' ? Math.min(b.wait + 1, patience(b)) : 0;
    }
    if (heldBy(w, i, us, counted[i]!)) return;
    let pace = Infinity; for (const u of us) pace = Math.min(pace, unitSpeed(w, u)); pace = Math.floor((pace * (b.mode === 'withdraw' ? BATTLE.withdraw : BATTLE.pace)) / 100);
    const d = len(gx - b.x, gy - b.y); if (d > pace) { b.x += Math.trunc(((gx - b.x) * pace) / d); b.y += Math.trunc(((gy - b.y) * pace) / d); return; }
    b.x = gx; b.y = gy; if (b.round) { b.round = null; route(w, b); } else if (next !== undefined) b.path.shift(); else if (b.target === null) { b.goal = null; b.mode = 'hold'; }
  });
}
/** The side whose army has broken loses. If both do at once, the one that lost more of its men. */
export function broken(w: World): PlayerId | null {
  const { start, breaks } = w.battle!, lost = ([0, 1] as const).map(p => w.players[p].stats.lost), gone = ([0, 1] as const).map(p => lost[p]! * 100 >= start[p] * breaks[p]);
  if (gone[0] && gone[1]) return lost[0]! * start[1] <= lost[1]! * start[0] ? 0 : 1;
  return gone[0] ? 1 : gone[1] ? 0 : null;
}
