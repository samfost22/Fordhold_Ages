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
  draw(): void {
    const g = this.g, W = this.canvas.width, w = this.loop.sim.world, N = w.size, k = W / (2 * N); if (!W) return;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, this.canvas.height); g.setTransform(k, k / 2, -k, k / 2, W / 2, 0); g.drawImage(this.view.ground.flat, 0, 0, N, N);
    g.fillStyle = '#d9bd8a'; const vis = this.view.sight(); for (let t = 0; t < N * N; t++) if (w.roads[t] && (!vis || vis[t])) g.fillRect(t % N, Math.floor(t / N), 1, 1);
    for (const e of w.entities.values()) if (e.kind === 'node' && this.view.visible(e)) { g.fillStyle = e.type === 'tree' ? '#2f6e4e' : RESOURCE_COLOR[NODES[e.type].resource]; g.fillRect(e.tx, e.ty, 1, 1); }
    if (!w.battle) g.drawImage(this.view.fog.canvas, 0, 0); g.strokeStyle = '#55618a'; g.lineWidth = 0.7; g.strokeRect(0, 0, N, N);
    for (const e of w.actors.values()) if (this.view.visible(e)) { g.fillStyle = e.owner === 0 ? (e.kind === 'unit' ? '#ffffff' : '#e0343f') : e.kind === 'unit' ? '#a9e0ff' : TEAMS[1].base; if (e.kind === 'unit') g.fillRect(e.x / ONE - 0.8, e.y / ONE - 0.8, 1.6, 1.6); else g.fillRect(e.tx, e.ty, e.size, e.size); }
    g.setTransform(1, 0, 0, 1, 0, 0); const q = W / (N * HX * 2), c = this.cam; g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.strokeRect((c.x - c.width / 2 / c.zoom) * q + W / 2, (c.y - c.height / 2 / c.zoom) * q, (c.width / c.zoom) * q, (c.height / c.zoom) * q);
  }
}
