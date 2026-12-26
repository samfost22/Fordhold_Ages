import { BATTLE, UNITS } from '../data';
import { headingOf, HEADINGS, len } from '../math';
import { nearestFoe } from '../near';
import { findPath } from '../pathfind';
import { MAP_SIZE as N, ONE, type Block, type BlockMode, type PlayerId, type Unit, type World } from '../types';
import { unitSpeed } from '../upgrades';
import { blockedAt, inTruce, pathGrid, tileOf, units } from '../world';
import { travel, turn } from './movement';
import { setOrder } from './orders';

/** Usual distance between neighbors in a block. Just more than the distance at which people push each other. */
export const GAP = ONE / 2;
/** Forward and sideways for a heading, 1024 long. */
function axes(heading: number): [fx: number, fy: number, sx: number, sy: number] { const [hx, hy] = HEADINGS[heading]!, k = hx && hy ? 724 : 1024; return [hx * k, hy * k, -hy * k, hx * k]; }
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
  const [fx, fy, sx, sy] = axes(b.heading), depth = (u: Unit): number => -Math.floor((u.x * fx + u.y * fy) / 1024), side = (u: Unit): number => Math.floor((u.x * sx + u.y * sy) / 1024), line = (u: Unit): number => b.lines.indexOf(u.type);
  const all = [...us].sort((p, q) => line(p) - line(q) || depth(p) - depth(q) || p.id - q.id);
  for (let r = 0; r * b.files < all.length; r++) all.slice(r * b.files, (r + 1) * b.files).sort((p, q) => side(p) - side(q) || p.id - q.id).forEach((u, i) => { u.slot = placeOf(b, r * b.files + i, all.length); });
}
/** The place of someone who fell is taken by the next man in the same file. */
function closeRanks(b: Block, us: readonly Unit[]): void {
  const next = new Array<number>(b.files).fill(0);
  for (const u of [...us].sort((p, q) => p.slot! - q.slot! || p.id - q.id)) { const file = u.slot! % b.files; u.slot = next[file]! * b.files + file; next[file]!++; }
}
/** Turns a block, keeping the middle of its people where it is. */
function wheel(b: Block, us: readonly Unit[], heading: number): void {
  if (heading === b.heading) return;
  const [mx, my] = middleOf(us), deep = Math.floor(((Math.ceil(us.length / b.files) - 1) * b.gap) / 2); b.heading = heading; const [fx, fy] = axes(heading);
  b.x = mx + Math.trunc((fx * deep) / 1024); b.y = my + Math.trunc((fy * deep) / 1024);
}
const inside = (v: number): number => Math.max(ONE / 2, Math.min(N * ONE - ONE / 2, v));
/** Sends a block to a point. Give a heading to have it face that way, otherwise it keeps the one it has. */
export function march(w: World, b: Block, us: readonly Unit[], x: number, y: number, heading: number | null, mode: BlockMode, target: number | null = null): void {
  if (!us.length) return;
  if (heading !== null) wheel(b, us, heading);
  form(b, us); b.goal = { x: inside(x), y: inside(y) }; b.mode = mode; b.target = target; route(w, b);
}
export function halt(b: Block, us: readonly Unit[]): void {
  b.goal = null; b.target = null; b.path = []; b.mode = 'hold'; if (!us.length) return;
  // Stay where the people are, not where the front should have been by now.
  let x = 0, y = 0; const [fx, fy] = axes(b.heading); for (const u of us) { const back = Math.floor(u.slot! / b.files) * b.gap; x += u.x + Math.trunc((fx * back) / 1024); y += u.y + Math.trunc((fy * back) / 1024); }
  b.x = inside(Math.floor(x / us.length)); b.y = inside(Math.floor(y / us.length));
}
export const directionTo = (b: { x: number; y: number }, x: number, y: number): number => headingOf(x - b.x, y - b.y);

function route(w: World, b: Block): void {
  b.path = []; const g = b.goal!, d = len(g.x - b.x, g.y - b.y), steps = Math.ceil(d / (ONE / 2));
  for (let i = 1; i <= steps; i++) if (blockedAt(w, tileOf(b.x + Math.trunc(((g.x - b.x) * i) / steps)), tileOf(b.y + Math.trunc(((g.y - b.y) * i) / steps)))) { b.path = findPath(pathGrid(w), tileOf(b.y) * N + tileOf(b.x), { x: tileOf(g.x), y: tileOf(g.y), size: 0 }).path; return; }
}
/** Moves every block one tick. The soldiers follow in `keepRank`. */
export function stepBlocks(w: World): void {
  const all = musters(w);
  w.battle!.blocks.forEach((b, i) => {
    const us = all[i]!; if (!us.length) return;
    const beat = (w.tick + i * 7) % 20 === 0;
    if (beat && b.target !== null) {
      const foes = all[b.target]!; if (!foes.length) return halt(b, us);
      const [x, y] = middleOf(foes), h = directionTo(b, x, y); b.goal = { x, y };
      if (h !== b.heading && len(x - b.x, y - b.y) > 5 * ONE) { wheel(b, us, h); form(b, us); }
      route(w, b);
    }
    if ((w.tick + i * 7) % 60 === 0) closeRanks(b, us);
    if (!b.goal) return;
    let fighting = 0, late = 0; for (const u of us) { if (u.order?.kind === 'attack') { if (u.state === 'attacking') fighting++; } else { const [x, y] = slotOf(w, b, u.slot!); if (Math.max(Math.abs(x - u.x), Math.abs(y - u.y)) > 2 * ONE) late++; } }
    // Nobody marches through an enemy, and nobody leaves half the block behind.
    if (b.mode === 'attack' ? fighting * BATTLE.stopAt > us.length || late * 3 > us.length : late * 2 > us.length) return;
    let pace = Infinity; for (const u of us) pace = Math.min(pace, unitSpeed(w, u)); pace = Math.floor((pace * (b.mode === 'withdraw' ? BATTLE.withdraw : BATTLE.pace)) / 100);
    const next = b.path[0], tx = next === undefined ? b.goal.x : (next % N) * ONE + ONE / 2, ty = next === undefined ? b.goal.y : Math.floor(next / N) * ONE + ONE / 2, d = len(tx - b.x, ty - b.y);
    if (d > pace) { b.x += Math.trunc(((tx - b.x) * pace) / d); b.y += Math.trunc(((ty - b.y) * pace) / d); return; }
    b.x = tx; b.y = ty; if (next !== undefined) b.path.shift(); else if (b.target === null) { b.goal = null; b.mode = 'hold'; }
  });
}
/** On a march people only fight whoever stands in the way. Only a charge goes looking for the enemy. */
const manner = (b: Block): BlockMode | 'march' => (b.mode === 'attack' && b.target === null ? 'march' : b.mode);
/** How far a soldier looks for a fight without leaving his place for long. */
function reach(w: World, u: Unit, b: Block): number { const d = UNITS[u.type], as = manner(b); if (as === 'march') return BATTLE.reach.march; if (d.range) return Math.ceil(d.range / ONE) + (b.mode === 'attack' ? 1 : 0); return as === 'withdraw' ? BATTLE.reach.withdraw : d.volley && u.volley === 0 ? BATTLE.reach.volley : BATTLE.reach[as]; }

/** What a soldier does as part of a block: fight whoever comes close, otherwise be where he belongs. */
export function keepRank(w: World, u: Unit): void {
  const b = w.battle!.blocks[u.block!]!;
  if (--u.think <= 0) { u.think = 8; const t = inTruce(w) ? null : nearestFoe(w, u, reach(w, u, b)); if (t) return setOrder(u, { kind: 'attack', target: t.id, resume: { kind: 'rank' } }); }
  const [x, y] = slotOf(w, b, u.slot!), dx = x - u.x, dy = y - u.y, d = len(dx, dy);
  if (d < (b.goal ? 24 : 200)) { u.state = 'idle'; u.path = []; u.goal = null; u.heading = b.heading; const [hx, hy] = HEADINGS[b.heading]!; if (hx !== hy) u.facing = hx > hy ? 1 : -1; return; }
  u.state = 'moving'; const v = Math.min(d, unitSpeed(w, u)), nx = u.x + Math.trunc((dx * v) / d), ny = u.y + Math.trunc((dy * v) / d);
  // Straight there if nothing is in the way, which is nearly always. Only stragglers need a path of their own.
  if (u.path.length || blockedAt(w, tileOf(nx), tileOf(ny))) { if (travel(w, u, { x: tileOf(x), y: tileOf(y), size: 0 })) { u.goal = null; u.path = []; } return; }
  u.x = nx; u.y = ny; if (b.mode === 'withdraw') u.heading = b.heading; else turn(u, dx, dy);
}
/** Too far from his place, or told to fall back: let the enemy go. */
export function strayed(w: World, u: Unit, near: boolean): boolean {
  const b = w.battle!.blocks[u.block!]!, [x, y] = slotOf(w, b, u.slot!);
  return (b.mode === 'withdraw' && !near) || len(x - u.x, y - u.y) > BATTLE.leash[manner(b)] * ONE;
}
/** The side whose army has broken loses. If both do at once, the one that lost more of its men. */
export function broken(w: World): PlayerId | null {
  const { start, breaks } = w.battle!, lost = ([0, 1] as const).map(p => w.players[p].stats.lost), gone = ([0, 1] as const).map(p => lost[p]! * 100 >= start[p] * breaks[p]);
  if (gone[0] && gone[1]) return lost[0]! * start[1] <= lost[1]! * start[0] ? 0 : 1;
  return gone[0] ? 1 : gone[1] ? 0 : null;
}
