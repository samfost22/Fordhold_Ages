import type { Battlefield, When } from './battlefield';
import type { Command } from './commands';
import { BATTLE, UNITS } from './data';
import { len, randInt } from './math';
import { middleOf, musters } from './systems/blocks';
import { ONE, TICK_RATE, type PlayerId, type Unit, type World } from './types';

/** Seconds before a commander acts on what he sees, by difficulty, and up to how many more by chance. */
export const REACTION: readonly (readonly [number, number])[] = [[5, 10], [3, 8], [2, 6]];
/** From this second on nobody waits for his moment any longer, so that no battle stands still. */
export const PATIENCE = 420;
/** A block with fewer than this percent of its people left is no longer worth chasing. */
const SPENT = 12;

/** Share of a block that is in a fight right now, in percent. */
const busy = (us: readonly Unit[]): number => Math.floor((us.filter(u => u.state === 'attacking').length * 100) / Math.max(1, us.length));

/** The orders of one commander: first the historical plan of each block, then whoever is nearest. Plays by the same commands as a person. */
export function commandBattle(w: World, f: Battlefield, me: PlayerId): Command[] {
  const t = w.battle!, all = musters(w), level = w.players[me].ai!.difficulty, out: Command[] = [];
  const left = (i: number): number => Math.floor((all[i]!.length * 100) / t.blocks[i]!.start), named = (name: string | undefined): number => t.blocks.findIndex(b => b.name === name);
  const met = (i: number, q: When | undefined): boolean => {
    if (w.tick > PATIENCE * TICK_RATE) return true;
    if (!q) return t.blocks[i]!.goal === null;
    if (q.after !== undefined && w.tick >= q.after * TICK_RATE) return true;
    if (q.lost && 100 - left(named(q.lost[0])) >= q.lost[1]) return true;
    if (q.arrived && t.blocks[i]!.goal === null) return true;
    return q.fighting !== undefined && busy(all[named(q.fighting)]!) * BATTLE.stopAt > 100;
  };
  t.blocks.forEach((b, i) => {
    const us = all[i]!, mind = t.minds[i]!; if (b.owner !== me || !us.length) return;
    const step = f.blocks[i]!.plan?.[mind.step], prey = b.target !== null && left(b.target) > SPENT ? b.target : null;
    // Nothing left to plan: stay on the enemy at hand, or look for the next one.
    if (!step && (prey !== null || busy(us) > 40)) { mind.due = null; return; }
    if (mind.due === null) { if (step ? met(i, step.when) : true) mind.due = w.tick + (REACTION[level]![0] + randInt(w, REACTION[level]![1] + 1)) * TICK_RATE; return; }
    if (w.tick < mind.due) return;
    mind.due = null; if (step) mind.step++;
    if (step?.shield !== undefined) out.push({ player: me, type: 'stance', units: us.filter(u => UNITS[u.type].heavy).map(u => u.id), shield: step.shield });
    if (step?.do === 'hold') { out.push({ player: me, type: 'halt', blocks: [i] }); return; }
    if (step?.to) { out.push({ player: me, type: 'march', blocks: [i], x: step.to[0], y: step.to[1], heading: step.heading ?? null, mode: step.do === 'back' ? 'withdraw' : 'attack' }); return; }
    const wanted = step?.target === undefined ? -1 : named(step.target), target = wanted >= 0 && left(wanted) > SPENT ? wanted : step?.target ? -1 : hunt(w, i, all, left, level > 0);
    if (target >= 0) out.push({ player: me, type: 'charge', blocks: [i], target });
  });
  return out;
}
/** The nearest enemy block. A good commander prefers one that is already held by friends, because its back is open. */
function hunt(w: World, me: number, all: Unit[][], left: (i: number) => number, clever: boolean): number {
  const t = w.battle!, [x, y] = middleOf(all[me]!); let best = -1, bd = Infinity;
  t.blocks.forEach((b, i) => {
    if (b.owner === t.blocks[me]!.owner || !all[i]!.length) return;
    const [ex, ey] = middleOf(all[i]!), d = len(ex - x, ey - y) + (left(i) > SPENT ? 0 : 60 * ONE) - (clever && busy(all[i]!) > 20 ? 14 * ONE : 0);
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}
