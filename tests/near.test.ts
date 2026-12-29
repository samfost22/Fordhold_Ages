import { describe, expect, it } from 'vitest';
import { len } from '../src/sim/math';
import { closePairs, nearestFoe, sortUnits, workersAt } from '../src/sim/near';
import { setOrder } from '../src/sim/systems/orders';
import { TOWN_SIZE, ONE, type Unit, type World } from '../src/sim/types';
import { addUnit, removeEntity, units } from '../src/sim/world';
import { field } from './helpers';

let r = 1; const dice = (n: number): number => { r = (Math.imul(r, 48271) >>> 0) % 2147483647; return r % n; };
/** What the fast search has to agree with: everyone in id order, the first of the closest wins. */
function plain(w: World, u: Unit, tiles: number): Unit | null { let best: Unit | null = null, bd = tiles * ONE; for (const e of units(w)) if (e.owner !== u.owner) { const d = len(e.x - u.x, e.y - u.y); if (d < bd) { bd = d; best = e; } } return best; }
function crowd(n: number, spread: number, step = 1): World {
  const w = field().world, at = (TOWN_SIZE * ONE - spread) >> 1;
  for (let i = 0; i < n; i++) addUnit(w, 'militia', dice(2) as 0 | 1, at + Math.floor(dice(spread) / step) * step, at + Math.floor(dice(spread) / step) * step);
  return w;
}

describe('looking only at neighbors', () => {
  it('finds the same enemy as looking at everyone, in thin and thick crowds and on the edge of the map', () => {
    for (const [n, spread] of [[40, 60 * ONE], [300, 20 * ONE], [6, 64 * ONE - 2], [200, 64 * ONE - 2]] as const) {
      const w = crowd(n, spread); sortUnits(w);
      for (const u of units(w)) for (const tiles of [1, 5, 9, 90]) expect(nearestFoe(w, u, tiles)?.id, `${n} ${tiles}`).toBe(plain(w, u, tiles)?.id);
    }
  });
  it('counts the workers of a field like a look at everyone, also after orders within the same tick', () => {
    const w = crowd(120, 20 * ONE), other = crowd(120, 20 * ONE), all = [...units(w)], hire = (v: World): void => { const u = [...units(v)][dice([...units(v)].length)]!, at = 900 + dice(4); setOrder(u, [null, { kind: 'gather', target: at, resource: 'food' }, { kind: 'return', resource: 'food', resume: at }, { kind: 'return', resource: 'food', resume: null }, { kind: 'move', x: 5, y: 5, aggressive: false }][dice(5)] as Unit['order']); };
    const slow = (u: Unit, id: number): number => [...units(w, u.owner)].filter(v => v !== u && ((v.order?.kind === 'gather' && v.order.target === id) || (v.order?.kind === 'return' && v.order.resume === id))).length;
    let most = 0; const agree = (): void => { for (const u of all.slice(0, 30)) for (let id = 900; id < 905; id++) { const n = slow(u, id); most = Math.max(most, n); expect(workersAt(w, u, id)).toBe(n); } };
    for (let i = 0; i < 80; i++) hire(w); agree(); sortUnits(w); agree(); for (let round = 0; round < 6; round++) { for (let i = 0; i < 25; i++) hire(w); removeEntity(w, all[60 + round]!); agree(); if (round === 3) { sortUnits(other); hire(other); agree(); } if (round === 4) sortUnits(w); } expect(most).toBeGreaterThan(5);
  });
  it('takes the older of two equally close enemies', () => {
    const w = crowd(250, 16 * ONE, 2 * ONE); let ties = 0; sortUnits(w);
    for (const u of units(w)) { const best = plain(w, u, 9)!, d = len(best.x - u.x, best.y - u.y); if ([...units(w)].some(e => e.owner !== u.owner && e !== best && len(e.x - u.x, e.y - u.y) === d)) ties++; expect(nearestFoe(w, u, 9)?.id).toBe(best.id); }
    expect(ties).toBeGreaterThan(50);
  });
  it('notices who moved, died or arrived after the sorting', () => {
    const w = crowd(200, 14 * ONE); sortUnits(w);
    for (const u of [...units(w)]) { u.x += dice(1200) - 600; u.y += dice(1200) - 600; if (dice(4) === 0) removeEntity(w, u); }
    for (let i = 0; i < 20; i++) addUnit(w, 'militia', dice(2) as 0 | 1, 30 * ONE + dice(4 * ONE), 30 * ONE + dice(4 * ONE));
    for (const u of units(w)) for (const tiles of [2, 6]) expect(nearestFoe(w, u, tiles)?.id).toBe(plain(w, u, tiles)?.id);
  });
  it('pushes the same pairs in the same order as two loops over everyone', () => {
    for (const spread of [2 * ONE, 6 * ONE, 25 * ONE]) {
      const make = (): Unit[] => [...units(crowd(220, spread))], from = r, a = make(); r = from; const b = make(), R = 480, one: string[] = [], two: string[] = [];
      const push = (log: string[]) => (p: Unit, q: Unit): boolean => { const dx = p.x - q.x, dy = p.y - q.y, d = len(dx, dy); if (d >= R) return false; log.push(`${p.id} ${q.id}`); const k = R - d, px = d ? Math.trunc((dx * k) / d) : k, py = d ? Math.trunc((dy * k) / d) : k; p.x += px; p.y += py; q.x -= px; q.y -= py; return true; };
      const slow = push(one); for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) if (Math.abs(a[i]!.x - a[j]!.x) < R && Math.abs(a[i]!.y - a[j]!.y) < R) slow(a[i]!, a[j]!);
      closePairs(TOWN_SIZE, b, R, push(two)); expect(one.length).toBeGreaterThan(5); expect(two).toEqual(one); expect(b.map(u => [u.x, u.y])).toEqual(a.map(u => [u.x, u.y]));
    }
  });
});
