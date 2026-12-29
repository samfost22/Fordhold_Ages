import type { Sim } from '../sim/sim';
import { ONE, type Entity, type Unit } from '../sim/types';
import { afloat, units } from '../sim/world';
import { HX, HY, iso, type Camera } from '../render/camera';
import type { Renderer } from '../render/renderer';

export function pick(sim: Sim, view: Renderer, cam: Camera, sx: number, sy: number): Entity | null {
  const w = sim.world, [a, b] = cam.toPlane(sx, sy); let best: Unit | null = null, bd = 19;
  for (const u of units(w)) { if (!view.visible(u)) continue; const [x, y] = iso(...view.position(u)), ship = afloat(u), d = ship ? Math.hypot((x - a) * 0.5, (y - 16 - b) * 0.6) : Math.hypot((x - a) * 1.5, (y - 15 - b) * 0.8); if (d < bd) { bd = d; best = u; } }
  if (best) return best;
  // Sprites rise above their footprint, so also probe the tiles further down the screen.
  for (const drop of [0, 16, 32, 48]) {
    const y = b + drop, tx = Math.floor((a / HX + y / HY) / 2), ty = Math.floor((y / HY - a / HX) / 2); if (tx < 0 || ty < 0 || tx >= w.size || ty >= w.size) continue;
    const e = w.entities.get(w.occupancy[ty * w.size + tx]! || (drop === 0 ? w.fields[ty * w.size + tx]! : 0)); if (!e || !view.visible(e)) continue;
    if (e.kind === 'building' || drop <= (e.kind === 'node' && e.type === 'tree' ? 32 : 16)) return e;
  }
  return null;
}
/** Battles: the block under a point. A standard counts before the crowd below it. */
export function pickBlock(sim: Sim, view: Renderer, cam: Camera, sx: number, sy: number): number | null {
  const [a, b] = cam.toPlane(sx, sy), hit = view.banners().reverse().find(o => Math.abs(a - o.x) < 16 * o.k && b > o.y - 50 * o.k && b < o.y - 4 * o.k); if (hit) return hit.block;
  const e = pick(sim, view, cam, sx, sy); return e?.kind === 'unit' && e.block !== undefined ? e.block : null;
}
export function unitsInBox(sim: Sim, view: Renderer, cam: Camera, owner: number, b: { x0: number; y0: number; x1: number; y1: number }): Unit[] {
  const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1);
  return [...units(sim.world)].filter(u => { if (u.owner !== owner) return false; const [x, y] = cam.toScreen(...view.position(u), 14); return x >= x0 && x <= x1 && y >= y0 && y <= y1; });
}
export const tilesOf = (u: Unit): [number, number] => [u.x / ONE, u.y / ONE];
