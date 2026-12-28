import { ONE } from '../sim/types';
import type { Loop } from '../client/loop';
import { HX, HY, type Camera, type Pt } from './camera';
import type { Renderer } from './renderer';
import { RESOURCE_COLOR, TEAMS } from './sprites';
import { NODES } from '../sim/data';

export class Minimap {
  private readonly g;
  constructor(readonly canvas: HTMLCanvasElement, private readonly loop: Loop, private readonly view: Renderer, private readonly cam: Camera) { this.g = canvas.getContext('2d')!; }
  resize(): void { const r = this.canvas.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); this.canvas.width = r.width * d; this.canvas.height = r.height * d; }
  /** Client coordinates to a point on the isometric plane. */
  toPlane(cx: number, cy: number): Pt { const N = this.cam.size, r = this.canvas.getBoundingClientRect(), k = (N * HX * 2) / r.width; return [(cx - r.left - r.width / 2) * k, (cy - r.top) * k]; }
  toTile(cx: number, cy: number): Pt { const [a, b] = this.toPlane(cx, cy); return [(a / HX + b / HY) / 2, (b / HY - a / HX) / 2]; }
  private readonly layer = document.createElement('canvas'); private fresh = 0;
  /** Roads, trees and mines. They change slowly, so a big map looks through all of them only every other second. */
  private standing(): HTMLCanvasElement {
    const { layer } = this, w = this.loop.sim.world, N = w.size; if (layer.width !== N) { layer.width = layer.height = N; this.fresh = 0; }
    if (this.fresh-- > 0) return layer; this.fresh = N > 128 ? 20 : 0;
    const g = layer.getContext('2d')!, vis = this.view.sight(); g.clearRect(0, 0, N, N); g.fillStyle = '#d9bd8a'; for (let t = 0; t < N * N; t++) if (w.roads[t] && (!vis || vis[t])) g.fillRect(t % N, Math.floor(t / N), 1, 1);
    for (const e of w.entities.values()) if (e.kind === 'node' && (!vis || vis[e.ty * N + e.tx])) { g.fillStyle = e.type === 'tree' ? '#2f6e4e' : RESOURCE_COLOR[NODES[e.type].resource]; g.fillRect(e.tx, e.ty, 1, 1); }
    return layer;
  }
  /** After a change of match. */
  reset(): void { this.fresh = 0; }
  draw(): void {
    const g = this.g, W = this.canvas.width, w = this.loop.sim.world, N = w.size, k = W / (2 * N); if (!W) return;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, this.canvas.height); g.setTransform(k, k / 2, -k, k / 2, W / 2, 0); g.drawImage(this.view.ground.flat, 0, 0, N, N);
    g.drawImage(this.standing(), 0, 0);
    if (!w.battle) g.drawImage(this.view.fog.canvas, 0, 0); g.strokeStyle = '#55618a'; g.lineWidth = 0.7; g.strokeRect(0, 0, N, N);
    for (const e of w.actors.values()) if (this.view.visible(e)) { g.fillStyle = e.owner === 0 ? (e.kind === 'unit' ? '#ffffff' : '#e0343f') : e.kind === 'unit' && !w.europe ? '#a9e0ff' : TEAMS[e.owner]!.base; const d = Math.max(0.8, 1.5 / k); if (e.kind === 'unit') g.fillRect(e.x / ONE - d, e.y / ONE - d, 2 * d, 2 * d); else { const s = Math.max(e.size, 2.6 / k); g.fillRect(e.tx + (e.size - s) / 2, e.ty + (e.size - s) / 2, s, s); } }
    g.setTransform(1, 0, 0, 1, 0, 0); const q = W / (N * HX * 2), c = this.cam; g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.strokeRect((c.x - c.width / 2 / c.zoom) * q + W / 2, (c.y - c.height / 2 / c.zoom) * q, (c.width / c.zoom) * q, (c.height / c.zoom) * q);
  }
}
