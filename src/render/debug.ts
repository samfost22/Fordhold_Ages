import type { ClientState } from '../client/state';
import type { Loop } from '../client/loop';
import { findPath } from '../sim/pathfind';
import { ONE, type PathGoal, type Unit, type UnitState } from '../sim/types';
import { centerX, centerY, isBlocked, pathGrid, tileOf, units } from '../sim/world';
import { iso, type Camera, type Pt } from './camera';
import type { Pen } from './pen';

export const STATE_COLOR: Record<UnitState, string> = { idle: '#ffffff', moving: '#7fd4ff', gathering: '#9be36a', returning: '#ffd24a', building: '#ff9d52', chasing: '#ff8ac0', attacking: '#ff5148', healing: '#c9f7ff' };
const at = (N: number, t: number): Pt => iso((t % N) + 0.5, Math.floor(t / N) + 0.5);

/** World-space layer: blocked tiles, every live path, order targets, and A* expansion for one selected unit. Read-only. */
export function drawDebugWorld(p: Pen, loop: Loop, c: ClientState, cam: Camera, position: (u: Unit) => Pt): void {
  const w = loop.sim.world, N = w.size, [cx, cy] = cam.toTile(cam.width / 2, cam.height / 2), R = Math.ceil((cam.width / 64 + cam.height / 32) / cam.zoom / 1.4);
  for (let y = Math.max(0, Math.floor(cy) - R); y < Math.min(N, cy + R); y++) for (let x = Math.max(0, Math.floor(cx) - R); x < Math.min(N, cx + R); x++) {
    const [sx, sy] = cam.toScreen(x + 0.5, y + 0.5); if (sx < -40 || sy < -40 || sx > cam.width + 40 || sy > cam.height + 40) continue;
    p.g.lineWidth = 0.6; p.tile(x, y, 1, 1, isBlocked(w, y * N + x, c.me) ? '#ff324a50' : null, '#ffffff30');
  }
  const probe = c.selection.map(i => w.entities.get(i)).find((e): e is Unit => e?.kind === 'unit' && e.goal !== null);
  if (probe) {
    const g = probe.goal as PathGoal, trace: number[] = [], r = findPath(pathGrid(w, probe.owner), tileOf(probe.y) * N + tileOf(probe.x), g, trace);
    trace.forEach((t, i) => p.tile(t % N, Math.floor(t / N), 1, 1, `hsla(${200 + (i / trace.length) * 120},90%,60%,.38)`));
    const [a, b] = iso(g.x + Math.max(1, g.size) / 2, g.y + Math.max(1, g.size) / 2); p.g.font = '700 13px ui-monospace,monospace'; label(p, `${r.expanded} expanded, ${r.path.length} steps${r.reached ? '' : ', unreachable'}`, a, b - 24, '#ffffff');
  }
  for (const u of units(w)) {
    const [x, y] = position(u), from = iso(x, y), col = STATE_COLOR[u.state];
    if (u.path.length) { p.line([from, ...u.path.map(t => at(N, t))], col, 1.8); for (const t of u.path) { const q = at(N, t); p.dot(q[0], q[1], 2.2, col); } }
    const o = u.order, t = o && 'target' in o ? w.entities.get(o.target) : undefined;
    if (t) { p.g.setLineDash([4, 5]); p.line([from, iso(centerX(t) / ONE, centerY(t) / ONE)], col + '90', 1.2); p.g.setLineDash([]); }
    p.g.font = '700 11px ui-monospace,monospace'; label(p, `${u.id} ${u.state}`, from[0], from[1] - 42, col);
  }
}
function label(p: Pen, text: string, x: number, y: number, color: string): void { const g = p.g; g.textAlign = 'center'; const m = g.measureText(text).width / 2 + 4; g.fillStyle = '#161b2dd0'; g.fillRect(x - m, y - 10, m * 2, 14); g.fillStyle = color; g.fillText(text, x, y); }

export function debugText(loop: Loop, fps: number, check: string): string {
  const w = loop.sim.world, n: Partial<Record<UnitState, number>> = {}; let paths = 0;
  for (const u of units(w)) { n[u.state] = (n[u.state] ?? 0) + 1; if (u.path.length) paths++; }
  return [`tick      ${w.tick}`, `hash      ${loop.sim.hash().toString(16).padStart(8, '0')}`, `seed      ${w.seed}`, `fps       ${fps.toFixed(0)}   sim ${loop.tickMs.toFixed(2)} ms/tick`, `entities  ${w.entities.size}   paths ${paths}   log ${loop.sim.log.length}`,
    ...(Object.keys(STATE_COLOR) as UnitState[]).map(s => `${s.padEnd(10)}${n[s] ?? 0}`), `replay    ${check}`].join('\n');
}
