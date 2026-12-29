import { iso, type Pt } from './camera';
export type Ctx = CanvasRenderingContext2D;
export type Tones = readonly [light: string, dark: string, top: string];

/** Small isometric drawing kit. Light comes from the left. */
export class Pen {
  /** Snow on roofs: none, some, deep. */ snow = 0; /** What stands in the fields: 0 shoots, 1 grain, 2 stubble, 3 nothing. */ crop = 1;
  constructor(readonly g: Ctx) {}
  /** Snow on one side of a roof with eave `p`-`q` and ridge `a`-`b`. It slides off from the eave first. */
  private laden(p: Pt, q: Pt, b: Pt, a: Pt, color: string): void {
    if (!this.snow) return; const deep = this.snow > 1 ? 0.86 : 0.4, n = 9, at = (t: number, k: number): Pt => { const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; return [x + (p[0] + (q[0] - p[0]) * t - x) * k, y + (p[1] + (q[1] - p[1]) * t - y) * k]; };
    this.poly([a, b, ...Array.from({ length: n + 1 }, (_, i) => at(1 - i / n, deep + ((i * 7) % 5 - 2) * (this.snow > 1 ? 0.035 : 0.075)))], color);
  }
  poly(p: Pt[], fill: string | null, stroke?: string): void { const g = this.g; g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.stroke(); } }
  line(p: Pt[], color: string, width = 2): void { const g = this.g; g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(); }
  dot(x: number, y: number, r: number, fill: string, ry = r): void { const g = this.g; g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, r, ry, 0, 0, 7); g.fill(); }
  tile(x: number, y: number, w: number, d: number, fill: string | null, stroke?: string): void { this.poly([iso(x, y), iso(x + w, y), iso(x + w, y + d), iso(x, y + d)], fill, stroke); }
  box(x: number, y: number, w: number, d: number, z: number, h: number, c: Tones): void {
    this.poly([iso(x, y + d, z), iso(x + w, y + d, z), iso(x + w, y + d, z + h), iso(x, y + d, z + h)], c[0]);
    this.poly([iso(x + w, y + d, z), iso(x + w, y, z), iso(x + w, y, z + h), iso(x + w, y + d, z + h)], c[1]);
    this.poly([iso(x, y, z + h), iso(x + w, y, z + h), iso(x + w, y + d, z + h), iso(x, y + d, z + h)], c[2]);
  }
  /** Four-sided hipped roof with a short ridge. */
  hip(x: number, y: number, w: number, d: number, z: number, h: number, c: Tones): void {
    const a = iso(x + w * 0.3, y + d / 2, z + h), b = iso(x + w * 0.7, y + d / 2, z + h);
    this.poly([iso(x, y, z), iso(x + w, y, z), b, a], c[1]); this.poly([iso(x, y, z), a, iso(x, y + d, z)], c[2]);
    this.poly([iso(x, y + d, z), iso(x + w, y + d, z), b, a], c[0]); this.poly([iso(x + w, y + d, z), iso(x + w, y, z), b], c[1]);
    for (let i = 1; i < 4; i++) { const t = i / 4, p = iso(x, y + d, z), q = iso(x + w, y + d, z); this.line([[p[0] + (a[0] - p[0]) * t, p[1] + (a[1] - p[1]) * t], [q[0] + (b[0] - q[0]) * t, q[1] + (b[1] - q[1]) * t]], '#0000001c', 1.5); }
    this.laden(iso(x, y, z), iso(x, y + d, z), a, a, '#eaf0f7'); this.laden(iso(x, y + d, z), iso(x + w, y + d, z), b, a, '#f4f8fc'); this.laden(iso(x + w, y + d, z), iso(x + w, y, z), b, b, '#c6d3e3');
    this.line([iso(x, y + d, z), a, b, iso(x + w, y + d, z)], c[2], 2); this.line([b, iso(x + w, y, z)], c[2], 2);
  }
  /** Low-pitched tiled roof with a flat gable end. The ridge runs along `axis`; `end` colors the visible gable. */
  gable(x: number, y: number, w: number, d: number, z: number, h: number, c: Tones, end: string, axis: 'x' | 'y'): void {
    const X = axis === 'x', a = X ? iso(x, y + d / 2, z + h) : iso(x + w / 2, y, z + h), b = X ? iso(x + w, y + d / 2, z + h) : iso(x + w / 2, y + d, z + h);
    const [p, q] = X ? [iso(x, y + d, z), iso(x + w, y + d, z)] : [iso(x + w, y, z), iso(x + w, y + d, z)], back = X ? [iso(x, y, z), iso(x + w, y, z)] : [iso(x, y, z), iso(x, y + d, z)];
    this.poly([back[0]!, back[1]!, b, a], X ? c[1] : c[2]); this.poly([p, q, b, a], X ? c[0] : c[1]);
    const n = Math.max(3, Math.round((X ? w : d) * 5)); for (let i = 1; i < n; i++) { const t = i / n; this.line([[p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]], '#00000022', 1.2); }
    this.laden(back[0]!, back[1]!, b, a, X ? '#c6d3e3' : '#f4f8fc'); this.laden(p, q, b, a, X ? '#f4f8fc' : '#c6d3e3');
    this.poly(X ? [iso(x + w, y + d, z), iso(x + w, y, z), b] : [iso(x, y + d, z), iso(x + w, y + d, z), b], end); this.line([p, q], c[1], 2); this.line([a, b], c[2], 2.6);
    this.line(X ? [iso(x + w, y + d, z), b, iso(x + w, y, z)] : [iso(x, y + d, z), b, iso(x + w, y + d, z)], c[2], 2.6);
  }
  /** Round post or column with a lit left edge. */
  post(x: number, y: number, z: number, h: number, light: string, dark: string, width = 5): void { const [a, b] = iso(x, y, z); this.line([[a, b], [a, b - h]], dark, width); this.line([[a - width / 5, b], [a - width / 5, b - h]], light, width * 0.55); }
  drum(x: number, y: number, r: number, z: number, h: number, c: Tones): void {
    const g = this.g, [a, b] = iso(x, y, z), R = r * 45, f = g.createLinearGradient(a - R, 0, a + R, 0); f.addColorStop(0, c[0]); f.addColorStop(1, c[1]);
    g.fillStyle = f; g.beginPath(); g.ellipse(a, b, R, R / 2, 0, 0, Math.PI); g.lineTo(a - R, b - h); g.ellipse(a, b - h, R, R / 2, 0, Math.PI, 0, true); g.closePath(); g.fill(); this.dot(a, b - h, R, c[2], R / 2);
  }
  cone(x: number, y: number, r: number, z: number, h: number, light: string, dark: string): void { const g = this.g, [a, b] = iso(x, y, z), R = r * 45, f = g.createLinearGradient(a - R, 0, a + R, 0); f.addColorStop(0.1, light); f.addColorStop(0.95, dark); g.fillStyle = f; g.beginPath(); g.ellipse(a, b, R, R / 2, 0, 0, Math.PI); g.lineTo(a, b - h); g.closePath(); g.fill();
    if (this.snow) { const k = this.snow > 1 ? 0.84 : 0.42, low: Pt[] = Array.from({ length: 10 }, (_, i) => { const t = (i / 9) * 2 - 1, q = k + (((i * 7) % 5) - 2) * 0.035; return [a + t * R * q, b - h + h * q + Math.sqrt(1 - t * t) * R * 0.5 * q]; }); this.poly([[a, b - h], ...low], '#f2f6fb'); this.poly([[a, b - h], ...low.slice(6)], '#c6d3e3'); } }
  /** A square cloth hung from a crossbar, or a long forked pennant. The shape tells the sides apart without color. */
  banner(x: number, y: number, z: number, h: number, color: string, light: string, square = true): void {
    const [a, b] = iso(x, y, z), top = b - h; this.line([[a, b], [a, top - 4]], '#4d3b30', 2.5);
    if (square) { this.line([[a - 9, top], [a + 9, top]], '#4d3b30', 2.5); this.poly([[a - 7, top + 1], [a + 7, top + 1], [a + 7, top + 17], [a - 7, top + 17]], color); this.line([[a - 7, top + 17], [a + 7, top + 17]], light, 2.5); this.dot(a, top - 6, 2.6, '#f0b92e'); }
    else { this.poly([[a, top - 3], [a + 24, top - 1], [a + 16, top + 4], [a + 24, top + 9], [a, top + 11]], color); this.line([[a, top + 4], [a + 15, top + 4]], light, 2.2); }
  }
}
