import { BUILDINGS, UNITS } from '../data';
import { ONE, Vis, type World } from '../types';
import { buildings, centerX, centerY } from '../world';

/** Computer sides on big maps know the land and have no `vis` at all. */
export function updateVision(w: World): void {
  for (const p of w.players) for (let i = 0; i < p.vis.length; i++) if (p.vis[i] === Vis.Visible) p.vis[i] = Vis.Explored;
  for (const e of w.actors.values()) {
    const vis = w.players[e.owner].vis; if (!vis.length) continue; const r = e.kind === 'unit' ? UNITS[e.type].sight : e.complete ? BUILDINGS[e.type].sight : 3;
    const cx = centerX(e), cy = centerY(e), rr = r * r * ONE * ONE, x0 = Math.floor(cx / ONE), y0 = Math.floor(cy / ONE);
    for (let y = Math.max(0, y0 - r); y <= Math.min(w.size - 1, y0 + r); y++) for (let x = Math.max(0, x0 - r); x <= Math.min(w.size - 1, x0 + r); x++) {
      const dx = x * ONE + ONE / 2 - cx, dy = y * ONE + ONE / 2 - cy;
      if (dx * dx + dy * dy < rr) vis[y * w.size + x] = Vis.Visible;
    }
  }
  for (const b of buildings(w)) w.players.forEach((p, i) => {
    if (b.seenBy & (1 << i)) return;
    for (let y = b.ty; y < b.ty + b.size; y++) for (let x = b.tx; x < b.tx + b.size; x++) if (p.vis[y * w.size + x] === Vis.Visible) b.seenBy |= 1 << i;
  });
}
