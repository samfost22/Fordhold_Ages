import type { Battlefield, Step, When } from './battlefield';
import type { Command } from './commands';
import { BATTLE, UNITS } from './data';
import { HEADINGS, headingOf, len, randInt } from './math';
import { axes, filesOf, middleOf, musters } from './systems/blocks';
import { TOWN_SIZE, ONE, TICK_RATE, type PlayerId, type Unit, type World } from './types';
import { strike } from './upgrades';
import { blockedAt, tileOf } from './world';

/** Seconds before a commander acts on what he sees, by difficulty, and up to how many more by chance. It is one of two things difficulty changes, see `SKILL`. */
export const REACTION: readonly (readonly [number, number])[] = [[8, 10], [3, 6], [1, 3]];
/** What a commander is able to do, by difficulty. The armies themselves are always the same. */
export const SKILL: readonly { /** Sends reserves against an enemy in a friend's flank or back. */ covers: boolean; /** Goes round an enemy who is busy, to strike him from the side. */ flanks: boolean; /** Has a fresh block relieve a worn one, and pulls out a beaten one while others hold the enemy. */ saves: boolean; /** Concentrates his force: an enemy who already has a fight on his hands counts as this many tiles nearer. */ piles: number; /** When the second line goes in: once the first is worn down, or as soon as it has the enemy busy. */ second: 'worn' | 'busy' }[] = [
  { covers: false, flanks: false, saves: false, piles: 0, second: 'worn' }, { covers: true, flanks: true, saves: false, piles: 5, second: 'busy' }, { covers: true, flanks: true, saves: true, piles: 10, second: 'busy' }];
/** From this second on nobody waits for his moment any longer, so that no battle stands still. */
export const PATIENCE = 420;
/** A block with fewer than this percent of its people left is no longer worth chasing, and one with fewer than WORN only joins a fight others are holding. */
const SPENT = 12, WORN = 35;
/** At this percent a block gives its place to a fresh one behind it. */
const TIRED = 60;

/** How hard a block fights right now: the people who strike, in percent of its front rank. The ranks behind cannot strike, so a deep block must not count as idle. */
const busy = (us: readonly Unit[], files: number): number => Math.min(100, Math.floor((us.filter(u => u.state === 'attacking').length * 100) / Math.max(1, Math.min(files, us.length))));

/** What a commander can see of the field: who stands where, which way, how many are left and who is fighting. Not what the other side has been ordered to do. */
interface View { me: PlayerId; all: Unit[][]; mid: [number, number][]; left(i: number): number; busy: number[] }
type Deed = { do: 'charge'; target: number } | { do: 'march' | 'back'; x: number; y: number };

/** The orders of one commander: first the historical plan of each block, then what the field asks for. Plays by the same commands as a person. */
export function commandBattle(w: World, f: Battlefield, me: PlayerId): Command[] {
  const t = w.battle!, all = musters(w), level = w.players[me].ai!.difficulty, out: Command[] = [];
  const v: View = { me, all, mid: all.map(us => (us.length ? middleOf(us) : [0, 0])), left: i => Math.floor((all[i]!.length * 100) / t.blocks[i]!.start), busy: all.map((us, i) => busy(us, t.blocks[i]!.files)) }, { left } = v, named = (name: string | undefined): number => t.blocks.findIndex(b => b.name === name);
  const met = (i: number, q: When | undefined): boolean => {
    if (w.tick > PATIENCE * TICK_RATE) return true;
    if (!q) return t.blocks[i]!.goal === null;
    if (q.after !== undefined && w.tick >= q.after * TICK_RATE) return true;
    if (q.lost && 100 - left(named(q.lost[0])) >= q.lost[1]) return true;
    if (q.arrived && t.blocks[i]!.goal === null) return true;
    return q.fighting !== undefined && v.busy[named(q.fighting)]! * BATTLE.stopAt > 100;
  };
  const cover = SKILL[level]!.covers ? guards(w, v, i => !!f.blocks[i]!.plan?.[t.minds[i]!.step]) : new Map<number, number>();
  t.blocks.forEach((b, i) => {
    const us = all[i]!, mind = t.minds[i]!; if (b.owner !== me || !us.length) return;
    const step = f.blocks[i]!.plan?.[mind.step], guard = cover.get(i), ready = step ? met(i, step.when) : false, deed = guard !== undefined ? { do: 'charge' as const, target: guard } : ready ? null : react(w, v, i, level, !!step);
    if (!deed && !ready) { mind.due = null; return; }
    if (mind.due === null) { mind.due = w.tick + (REACTION[level]![0] + randInt(w, REACTION[level]![1] + 1)) * TICK_RATE; return; }
    if (w.tick < mind.due) return;
    mind.due = null;
    // Whoever has been called away from the plan does not return to it.
    if (deed) { if (step) mind.step = f.blocks[i]!.plan!.length; out.push(order(me, i, deed)); return; }
    mind.step++; follow(step!, i, us);
  });
  return out;
  function follow(step: Step, i: number, us: readonly Unit[]): void {
    if (step.shield !== undefined) out.push({ player: me, type: 'stance', units: us.filter(u => UNITS[u.type].heavy).map(u => u.id), shield: step.shield });
    if (step.do === 'hold') { out.push({ player: me, type: 'halt', blocks: [i] }); return; }
    if (step.to) { out.push({ player: me, type: 'march', blocks: [i], x: step.to[0], y: step.to[1], heading: step.heading ?? null, mode: step.do === 'back' ? 'withdraw' : 'attack' }); return; }
    const wanted = named(step.target), target = step.target === undefined ? hunt(w, v, i, 0) : wanted >= 0 && left(wanted) > SPENT ? wanted : -1;
    if (target >= 0) out.push({ player: me, type: 'charge', blocks: [i], target });
  }
}
const order = (player: PlayerId, i: number, d: Deed): Command => (d.do === 'charge' ? { player, type: 'charge', blocks: [i], target: d.target } : { player, type: 'march', blocks: [i], x: d.x / ONE, y: d.y / ONE, heading: null, mode: d.do === 'back' ? 'withdraw' : 'attack' });

/** What a block should do that no plan foresaw, or null to go on as it is. */
function react(w: World, v: View, i: number, level: number, planned: boolean): Deed | null {
  const t = w.battle!, b = t.blocks[i]!, skill = SKILL[level]!, us = v.all[i]!, held = v.busy[i]! * BATTLE.stopAt > 100, [x, y] = v.mid[i]!;
  if (held) {
    // Caught by someone on the way to a far target or to a place beside an enemy: turn to him with the whole line.
    const by = nearest(w, v, i); if (level > 0 && by >= 0 && b.mode !== 'withdraw' && (b.target === null ? !planned : b.target !== by && near(v, i, b.target) > near(v, i, by) + 4 * ONE)) return { do: 'charge', target: by };
    if (!skill.saves || b.mode === 'withdraw' || v.left(i) > TIRED || v.left(i) <= SPENT) return null;
    const foe = nearest(w, v, i), fresh = friends(w, v, i).some(k => v.busy[k]! <= 10 && v.left(k) > v.left(i) + 25 && v.all[k]!.length * 2 > v.all[i]!.length && near(v, k, i) < 7 * ONE && !UNITS[v.all[k]![0]!.type].range);
    if (foe < 0 || (!fresh && v.left(i) > WORN) || (!fresh && !friends(w, v, i).some(k => v.busy[k]! * BATTLE.stopAt > 100 && v.left(k) > WORN && near(v, k, foe) < 8 * ONE))) return null;
    const [fx, fy] = axes(b.heading); return { do: 'back', x: inside(x - fx * 9), y: inside(y - fy * 9) };
  }
  if (planned) return null;
  // What is left of a beaten block stays out of it, because the army runs once half of it has fallen.
  const spent = skill.saves && v.left(i) < WORN && friends(w, v, i).some(k => v.left(k) >= WORN);
  const now = b.target !== null && v.left(b.target) > SPENT ? b.target : -1, best = hunt(w, v, i, skill.piles); if (best < 0 || spent) return null;
  if (b.goal && now < 0 && b.target === null) {
    // On his way round someone: strike as soon as he is beside or behind him.
    return exposed(w, v, i, best) && near(v, i, best) < 12 * ONE ? { do: 'charge', target: best } : null;
  }
  // Friends stand between them and the enemy: go round, or find someone else to fight.
  if (now >= 0 && v.busy[i]! <= 10 && near(v, i, now) < 8 * ONE && b.wait > 0) {
    const side = skill.flanks ? around(w, v, i, now) : null; if (side) return { do: 'march', x: side[0], y: side[1] };
    const other = hunt(w, v, i, skill.piles, now); return skill.flanks && other >= 0 && v.busy[other]! <= 20 && near(v, i, other) < 14 * ONE ? { do: 'charge', target: other } : null;
  }
  // By now friends hold the enemy he runs at from the front: go for the side instead, while there is room to turn.
  if (skill.flanks && now >= 0 && now === best && v.busy[i]! <= 10 && near(v, i, now) > 9 * ONE) { const side = around(w, v, i, now); if (side) return { do: 'march', x: side[0], y: side[1] }; }
  // Someone on a good charge goes on, unless another enemy is a much better choice by now.
  if (now >= 0 && (now === best || worth(w, v, i, best, skill.piles) < worth(w, v, i, now, skill.piles) + 9 * ONE)) return null;
  // The second line: a slow commander sends it once the first is worn down, a good one as soon as the enemy is busy, the best at once and into the flank.
  const ahead = now < 0 && w.tick < PATIENCE * TICK_RATE && near(v, i, nearest(w, v, i)) > 7 * ONE ? friends(w, v, i).filter(k => !UNITS[v.all[k]![0]!.type].range && near(v, k, best) + 3 * ONE < near(v, i, best) && near(v, k, i) < 14 * ONE) : [];
  if (ahead.length) {
    if (skill.second === 'worn' ? ahead.every(k => v.left(k) > TIRED) : v.busy[best]! <= 20) return null;
  }
  const side = skill.flanks && now < 0 && us.length > 4 ? around(w, v, i, best) : null; return side ? { do: 'march', x: side[0], y: side[1] } : { do: 'charge', target: best };
}
const inside = (p: number): number => Math.max(2 * ONE, Math.min((TOWN_SIZE - 2) * ONE, p));
const near = (v: View, a: number, b: number): number => len(v.mid[a]![0] - v.mid[b]![0], v.mid[a]![1] - v.mid[b]![1]);
const friends = (w: World, v: View, i: number): number[] => w.battle!.blocks.flatMap((b, k) => (k !== i && b.owner === v.me && v.all[k]!.length ? [k] : []));
const foes = (w: World, v: View): number[] => w.battle!.blocks.flatMap((b, k) => (b.owner !== v.me && v.all[k]!.length ? [k] : []));
function nearest(w: World, v: View, i: number): number { let best = -1, bd = Infinity; for (const k of foes(w, v)) { const d = near(v, i, k); if (d < bd) { bd = d; best = k; } } return best; }
/** Whether block `i` stands beside or behind block `k`, where he cannot face it. */
function exposed(w: World, v: View, i: number, k: number): boolean { const [fx, fy] = axes(w.battle!.blocks[k]!.heading), dx = v.mid[i]![0] - v.mid[k]![0], dy = v.mid[i]![1] - v.mid[k]![1]; return 3 * (dx * fx + dy * fy) < len(dx, dy) * 1024; }
/** How a fight between two blocks would go, in percent: 100 is even, more is good for `i`. */
function odds(w: World, v: View, i: number, k: number): number {
  const a = v.all[i]!, e = v.all[k]!, one = (p: Unit, q: Unit): number => strike(w, p, { ...q, heading: headingOf(p.x - q.x, p.y - q.y) || 0 }) * 100 / q.hp, mine = one(a[0]!, e[0]!) * a.length, his = one(e[0]!, a[0]!) * e.length; return Math.min(300, Math.floor((mine * 100) / Math.max(1, his)));
}
/** What an enemy is worth to a block, in distance: near is good, and a good commander prefers one who is busy, best of all from the side or the back. */
function worth(w: World, v: View, i: number, k: number, piles: number): number {
  let n = -near(v, i, k); if (v.left(k) <= SPENT) n -= 60 * ONE; if (v.busy[k]! > 20) n += piles * ONE + (piles && exposed(w, v, i, k) ? 3 * ONE : 0); return n;
}
function hunt(w: World, v: View, i: number, piles: number, but = -1): number { let best = -1, most = -Infinity; for (const k of foes(w, v)) { if (k === but) continue; const n = worth(w, v, i, k, piles); if (n > most) { most = n; best = k; } } return best; }
/** A place beside an enemy who is held by others, from where a charge takes him in the flank. Null if he is free, if we are there already, or if someone is in the way. */
function around(w: World, v: View, i: number, k: number): [number, number] | null {
  if (v.busy[k]! <= 20 || exposed(w, v, i, k) || filesOf(w, k).depth.length < 4) return null;
  const e = w.battle!.blocks[k]!, [fx, fy, sx, sy] = axes(e.heading), [mx, my] = v.mid[k]!, wide = (filesOf(w, k).filled * e.gap) / ONE / 2 + 5; let best: [number, number] | null = null, bd = 22 * ONE;
  for (const s of [-1, 1]) {
    const x = Math.trunc(mx + sx * s * wide - fx * 3), y = Math.trunc(my + sy * s * wide - fy * 3), d = len(x - v.mid[i]![0], y - v.mid[i]![1]); if (x !== inside(x) || y !== inside(y) || blockedAt(w, tileOf(x), tileOf(y))) continue;
    if (foes(w, v).some(o => o !== k && v.busy[o]! <= 20 && len(v.mid[o]![0] - x, v.mid[o]![1] - y) < 13 * ONE)) continue; if (d < bd) { bd = d; best = [x, y]; }
  }
  return best;
}
/** Which free block goes against which enemy that threatens the side or the back of a friend in a fight. One block for each threat, the nearest that can stand up to it. */
function guards(w: World, v: View, waiting: (i: number) => boolean): Map<number, number> {
  const t = w.battle!, out = new Map<number, number>(), mine = t.blocks.flatMap((b, i) => (b.owner === v.me && v.all[i]!.length ? [i] : []));
  for (const k of foes(w, v)) {
    // Whoever has a friend in front of him is held. Whoever strikes at a back is not, however busy he is.
    if (v.left(k) <= SPENT || (v.busy[k]! > 20 && mine.some(i => v.busy[i]! > 20 && near(v, i, k) < 8 * ONE && !exposed(w, v, k, i)))) continue;
    if (!mine.some(i => v.busy[i]! > 20 && near(v, i, k) < 11 * ONE && exposed(w, v, k, i) && coming(w, v, k, i))) continue;
    if (mine.some(i => t.blocks[i]!.target === k)) continue; let best = -1, bd = 16 * ONE;
    for (const i of mine) { const b = t.blocks[i]!; if (out.has(i) || v.busy[i]! > 5 || v.left(i) < WORN || (b.goal && !waiting(i)) || odds(w, v, i, k) < 60) continue; const d = near(v, i, k); if (d < bd) { bd = d; best = i; } }
    if (best >= 0) out.set(best, k);
  }
  return out;
}
/** Whether a block faces another, roughly. */
function coming(w: World, v: View, k: number, i: number): boolean { const [hx, hy] = HEADINGS[w.battle!.blocks[k]!.heading]!, dx = v.mid[i]![0] - v.mid[k]![0], dy = v.mid[i]![1] - v.mid[k]![1]; return dx * hx + dy * hy > 0; }
