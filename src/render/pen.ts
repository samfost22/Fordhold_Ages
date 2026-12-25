import { iso, type Pt } from './camera';
export type Ctx = CanvasRenderingContext2D;
export type Tones = readonly [light: string, dark: string, top: string];

/** Small isometric drawing kit. Light comes from the left. */
export class Pen {
  constructor(readonly g: Ctx) {}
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
    this.line([iso(x, y + d, z), a, b, iso(x + w, y + d, z)], c[2], 2); this.line([b, iso(x + w, y, z)], c[2], 2);
  }
  drum(x: number, y: number, r: number, z: number, h: number, c: Tones): void {
    const g = this.g, [a, b] = iso(x, y, z), R = r * 45, f = g.createLinearGradient(a - R, 0, a + R, 0); f.addColorStop(0, c[0]); f.addColorStop(1, c[1]);
    g.fillStyle = f; g.beginPath(); g.ellipse(a, b, R, R / 2, 0, 0, Math.PI); g.lineTo(a - R, b - h); g.ellipse(a, b - h, R, R / 2, 0, Math.PI, 0, true); g.closePath(); g.fill(); this.dot(a, b - h, R, c[2], R / 2);
  }
  cone(x: number, y: number, r: number, z: number, h: number, light: string, dark: string): void { const g = this.g, [a, b] = iso(x, y, z), R = r * 45, f = g.createLinearGradient(a - R, 0, a + R, 0); f.addColorStop(0.1, light); f.addColorStop(0.95, dark); g.fillStyle = f; g.beginPath(); g.ellipse(a, b, R, R / 2, 0, 0, Math.PI); g.lineTo(a, b - h); g.closePath(); g.fill(); }
  banner(x: number, y: number, z: number, h: number, color: string, light: string): void { const [a, b] = iso(x, y, z); this.line([[a, b], [a, b - h]], '#4d3b30', 2.5); this.poly([[a, b - h], [a + 14, b - h], [a + 14, b - h + 20], [a + 7, b - h + 15], [a, b - h + 20]], color); this.poly([[a, b - h], [a + 14, b - h], [a + 14, b - h + 4], [a, b - h + 4]], light); }
}
