import type { Camera } from './camera';
import type { Ctx } from './pen';
import type { Weather } from './season';

/** Drops and flakes on a screen of a thousand by a thousand. */
const DROPS = 330, FLAKES = 230;
const part = (i: number, k: number): number => { let n = Math.imul(i + 1, 2654435761) ^ Math.imul(k + 7, 974711); n = Math.imul(n ^ (n >>> 15), 2246822519); return ((n ^ (n >>> 13)) >>> 0) / 4294967296; };
const wrap = (v: number, n: number): number => ((v % n) + n) % n;
/** Rain and snow in front of the world, and the gray light that comes with them. They hang in the air, so they stay behind when the view moves. */
export class Sky {
  private rain = 0; private snow = 0; private readonly still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** After a change of match. */
  reset(): void { this.rain = this.snow = 0; }
  draw(g: Ctx, cam: Camera, dpr: number, now: number, dt: number, to: Weather): void {
    const k = Math.min(1, dt * 0.4); this.rain += (to.rain - this.rain) * k; this.snow += (to.snow - this.snow) * k; const { rain, snow } = this, all = rain + snow; if (all < 0.02) return;
    const W = cam.width, H = cam.height, room = Math.min(2.2, (W * H) / 1e6), ox = cam.x * cam.zoom, oy = cam.y * cam.zoom, t = now / 1000; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = `rgba(38,52,84,${0.24 * rain + 0.07 * snow})`; g.fillRect(0, 0, W, H); if (this.still) return;
    if (rain > 0.02) {
      const n = Math.floor(DROPS * room * rain); g.beginPath(); for (let i = 0; i < n; i++) { const v = 0.8 + part(i, 2) * 0.5, x = wrap(part(i, 0) * W - ox - t * 170 * v, W + 40) - 20, y = wrap(part(i, 1) * H - oy + t * 1050 * v, H + 60) - 30, l = 13 + 9 * v; g.moveTo(x, y); g.lineTo(x - l * 0.16, y + l); }
      g.strokeStyle = 'rgba(220,234,248,0.5)'; g.lineWidth = 1.2; g.lineCap = 'butt'; g.stroke();
      // Each drop that lands makes a small ring for a moment, always somewhere else.
      g.beginPath(); for (let i = 0; i < n * 0.4; i++) { const q = t * 2.2 + part(i, 5), f = q % 1, j = Math.floor(q), x = wrap(part(i, j) * W - ox, W), y = wrap(part(i, j + 3) * H - oy, H), r = 1 + f * 4.5; g.moveTo(x + r, y); g.ellipse(x, y, r, r * 0.5, 0, 0, 7); } g.strokeStyle = 'rgba(224,238,250,0.3)'; g.lineWidth = 1; g.stroke();
    }
    if (snow > 0.02) for (const [size, a] of [[1.5, 0.75], [2.4, 0.9]] as const) {
      g.beginPath(); const n = Math.floor(FLAKES * room * snow * (size < 2 ? 0.65 : 0.35)); for (let i = 0; i < n; i++) { const v = 0.7 + part(i, 12) * 0.6, x = wrap(part(i, size * 20) * W - ox + Math.sin(t * 0.9 + i) * 16 - t * 22, W + 20) - 10, y = wrap(part(i, 11 + size * 10) * H - oy + t * 62 * v * size * 0.7, H + 20) - 10; g.moveTo(x + size, y); g.arc(x, y, size, 0, 7); }
      g.fillStyle = `rgba(255,255,255,${a})`; g.fill();
    }
  }
}
