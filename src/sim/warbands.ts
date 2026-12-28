import type { Command } from './commands';
import { WARBAND } from './data';
import { GATHERINGS } from './europeMap';
import { randInt } from './math';
import { around } from './ranks';
import { ONE, RESOURCES, type Unit, type UnitType, type World } from './types';
import { addUnit, buildings, canAttack, removeEntity, tileOf, units } from './world';

/** How many Gauls the wealth of Rome draws: its people, and the goods in its stores. */
export function bandSize(w: World): number {
  const goods = RESOURCES.reduce((n, r) => n + w.players[0]!.stock[r], 0);
  return Math.min(WARBAND.most, WARBAND.least + Math.floor([...units(w, 0)].length / WARBAND.perPeople) + Math.floor(goods / WARBAND.perGoods));
}
/** Leads the Gauls from beyond the Alps: they gather, march on Rome, and go home with whoever is left. Called once a second. */
export function leadWarband(w: World): Command[] {
  const e = w.europe!, { side } = e.warband, rome = w.players[0]!, { band } = e.warband, us = [...units(w, side)], out: Command[] = [];
  if (!band) { if (w.tick >= e.warband.next && !rome.out) gather(w); return out; }
  if (!us.length) { e.warband.band = null; e.warband.next = w.tick + e.warband.gap; return out; }
  if (w.tick < band.leave) return out;
  if (w.tick >= band.until || us.length * 4 < band.size || rome.out) {
    for (const u of us) if (Math.max(Math.abs(tileOf(u.x) - band.x), Math.abs(tileOf(u.y) - band.y)) < 10) removeEntity(w, u);
    const late = us.filter(u => w.entities.has(u.id) && (u.order?.kind !== 'move' || u.order.aggressive)); if (late.length) out.push({ player: side, type: 'move', units: late.map(u => u.id), x: band.x, y: band.y, aggressive: false }); return out;
  }
  if (w.tick - band.leave < 20) w.events.push({ type: 'raid', owner: side, on: 0 });
  const free = us.filter(u => !u.order); if (!free.length || (w.tick - band.leave) % 100 >= 20) return out;
  const x = middle(free, u => u.x), y = middle(free, u => u.y); let to: { tx: number; ty: number } | null = null, bd = Infinity;
  for (const b of buildings(w, 0)) if (canAttack(b)) { const d = (b.tx - x) * (b.tx - x) + (b.ty - y) * (b.ty - y); if (d < bd) { bd = d; to = b; } }
  if (to) out.push({ player: side, type: 'move', units: free.map(u => u.id), x: to.tx, y: to.ty, aggressive: true }); return out;
}
const middle = (us: readonly Unit[], at: (u: Unit) => number): number => tileOf(Math.floor(us.reduce((n, u) => n + at(u), 0) / us.length));

function gather(w: World): void {
  const { warband } = w.europe!, me = w.players[warband.side]!, [x, y] = GATHERINGS[randInt(w, GATHERINGS.length)]!, many = bandSize(w), places = around(w, y * w.size + x, many, warband.side).slice(0, many), size = places.length;
  // As far along as Rome is, and with bread for the way in their bags.
  me.level = w.players[0]!.level; me.stock.food = size * 25; warband.band = { x, y, size, leave: w.tick + WARBAND.gather, until: w.tick + WARBAND.gather + WARBAND.away };
  places.forEach((t, i) => { const type: UnitType = me.level > 1 && i % 7 === 6 ? 'chariot' : 'gaul'; addUnit(w, type, warband.side, (t % w.size) * ONE + ONE / 2, Math.floor(t / w.size) * ONE + ONE / 2); });
  w.events.push({ type: 'gathering', on: 0, ticks: WARBAND.gather });
}
