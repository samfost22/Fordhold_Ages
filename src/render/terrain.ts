import { valueNoise } from '../sim/math';
import { Terrain, type World } from '../sim/types';
import { HX, HY, iso } from './camera';
import { Pen, type Ctx } from './pen';

type Color = readonly [number, number, number];
const cl = (v: number): number => Math.max(0, Math.min(1, v)), mix = (p: Color, q: Color, k: number): Color => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
/** Part of the screen on the plane of the ground. */
export interface Window { l: number; t: number; r: number; b: number }
/** Tiles along a piece of ground, texels along a tile, and room around a piece for grass that leans over its edge. */
const PIECE = 16, Q = 8, ROOM = 26;
/** Milliseconds a picture may spend on painting new ground, and how many pieces are kept. */
const TIME = 10, KEPT = 72;

/** The ground, painted in pieces as they come into view. `flat` is all of it in a small picture without tilt, for the minimap and for places not painted yet. */
export class Ground {
  readonly flat: HTMLCanvasElement; private readonly pieces = new Map<number, HTMLCanvasElement>();
  private readonly wet: Float32Array; private readonly ford: Float32Array; private readonly rock: Float32Array; private readonly a; private readonly b;
  constructor(private readonly w: World) {
    this.a = valueNoise(w.seed + 1); this.b = valueNoise(w.seed + 2);
    this.wet = this.blur(t => t === Terrain.Water || t === Terrain.Ford); this.ford = this.blur(t => t === Terrain.Ford); this.rock = this.blur(t => t === Terrain.Rock);
    this.flat = this.texture(0, 0, w.size, Math.max(1, Math.floor(512 / w.size)), 0);
  }
  /** Blurs the tile grid into continuous fields: how wet a point is (0.5 = shoreline), how much of that is ford, how rocky it is. */
  private blur(test: (t: number) => boolean): Float32Array {
    const { size: N, terrain } = this.w, on = new Uint8Array(N * N), out = new Float32Array(N * N); for (let t = 0; t < N * N; t++) if (test(terrain[t]!)) on[t] = 1;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (on[Math.max(0, Math.min(N - 1, y + j)) * N + Math.max(0, Math.min(N - 1, x + i))]) s += (2 - Math.abs(i)) * (2 - Math.abs(j)); out[y * N + x] = s / 16; }
    return out;
  }
  private at(f: Float32Array, x: number, y: number): number {
    const N = this.w.size, u = Math.max(0, Math.min(N - 1.001, x - 0.5)), v = Math.max(0, Math.min(N - 1.001, y - 0.5)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * N + i;
    return (f[o]! * (1 - a) + f[o + 1]! * a) * (1 - b) + (f[o + N]! * (1 - a) + f[o + N + 1]! * a) * b;
  }
  /** How deep in the mountains a tile lies, 0 to 1. */
  height(tile: number): number { return this.rock[tile]!; }
  private color(x: number, y: number): Color {
    const { a, b, w } = this, N = w.size, f = b(x * 2.5, y * 2.5), n = a(x / 7, y / 7) * 0.65 + a(x / 2, y / 2) * 0.35, wet = this.at(this.wet, x, y), ford = wet > 0.02 ? this.at(this.ford, x, y) / wet : 0, r = 2.4 + (0.5 - wet) * 3.2 + (wet > 0 ? (f - 0.5) * 0.4 : 0);
    let c = mix([118, 168, 96], [158, 190, 104], cl((n - 0.3) * 2)); const dry = b(x / 9, y / 9); if (dry > 0.62) c = mix(c, [205, 187, 122], cl((dry - 0.62) * 5) * 0.7);
    // Darker and cooler toward the north, sand in Africa.
    if (w.europe) { const south = (x + y) / (2 * N); c = mix(mix(c, [92, 142, 92], cl((0.52 - south) * 2.6) * 0.7), [219, 197, 142], cl((south - 0.735 + (n - 0.5) * 0.06) * 14) * 0.92); }
    const rock = this.at(this.rock, x, y); if (rock > 0.08) c = mix(c, mix([128, 121, 108], [156, 148, 130], f), cl((rock - 0.2 + (f - 0.5) * 0.35) * 3));
    if (r < 4) c = mix([228, 209, 160], c, cl((r - 2.7) / 1.3));
    if (r < 2.6) c = mix(mix([206, 210, 172], [140, 190, 190], cl((2.4 - r) / 2)), mix([92, 172, 200], [40, 104, 158], cl((2.6 - r) / 2)), cl((0.5 - ford) * 3 + 0.5 + (f - 0.5) * 0.5));
    // Nobody can walk on the outermost row in a town match, so it shows as dense scrub.
    if (!w.battle && r >= 2.6) { const rim = Math.min(x, y, N - x, N - y); if (rim < 1.3) c = mix(c, [58, 88, 66], cl((1.3 - rim + (f - 0.5) * 0.5) * 3) * 0.85); }
    const s = (f - 0.5) * 12; return [c[0] + s, c[1] + s, c[2] + s];
  }
  /** `side` tiles from (x0, y0) with `q` texels each, and `rim` texels more all around. */
  private texture(x0: number, y0: number, side: number, q: number, rim: number): HTMLCanvasElement {
    const c = document.createElement('canvas'), W = side * q + 2 * rim; c.width = c.height = W; const g = c.getContext('2d')!, im = g.createImageData(W, W), d = im.data, off = q === 1 ? 0.5 : 0;
    for (let j = 0, k = 0; j < W; j++) for (let i = 0; i < W; i++, k += 4) { const p = this.color(x0 + (i - rim + off) / q, y0 + (j - rim + off) / q); d[k] = p[0]; d[k + 1] = p[1]; d[k + 2] = p[2]; d[k + 3] = 255; }
    g.putImageData(im, 0, 0); return c;
  }
  private paint(px: number, py: number): HTMLCanvasElement {
    const { w } = this, N = w.size, x0 = px * PIECE, y0 = py * PIECE, rim = 2, tex = this.texture(x0, y0, PIECE, Q, rim), image = document.createElement('canvas'); image.width = PIECE * HX * 2 + 2 * ROOM; image.height = PIECE * HY * 2 + 2 * ROOM;
    const c = image.getContext('2d')!, p = new Pen(c), ox = PIECE * HX + ROOM; c.setTransform(HX / Q, HY / Q, -HX / Q, HY / Q, ox, ROOM); c.drawImage(tex, -rim, -rim); c.setTransform(1, 0, 0, 1, ox, ROOM);
    let s = Math.imul(w.seed + 1, 7919) ^ Math.imul(py * 64 + px + 1, 2654435761) | 1; const rnd = (): number => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5; return (s >>> 0) / 4294967296; };
    for (let i = 0; i < PIECE * PIECE * 1.22; i++) {
      const u = rnd() * PIECE, v = rnd() * PIECE, x = x0 + u, y = y0 + v, wet = this.at(this.wet, x, y), [q, r] = iso(u, v), k = rnd(), sand = w.europe !== null && (x + y) / (2 * N) > 0.76;
      if (this.at(this.rock, x, y) > 0.3) { p.dot(q, r, 4, '#6f685c', 2.6); p.dot(q - 1, r - 1.4, 2.6, '#aca391', 1.7); }
      else if (wet < 0.02) { if (sand && k < 0.9) continue; if (k < 0.8) { const col = k < 0.45 ? '#5f9a55' : '#c9d988'; p.line([[q - 2, r - 5], [q, r], [q + 3, r - 6]], col, 1.2); } else if (k < 0.93) p.dot(q, r, 1.7, ['#ffffff', '#f7b5c4', '#ffe08a'][i % 3]!); else { p.dot(q, r, 3, '#8f9092', 2); p.dot(q - 1, r - 1, 1.8, '#c0c1c2', 1.2); } }
      else if (wet > 0.15 && wet < 0.42 && this.at(this.ford, x, y) / wet < 0.1) { p.line([[q, r], [q - 1, r - 12]], '#7f9a50', 1.5); p.line([[q + 3, r], [q + 4, r - 15]], '#94a95b', 1.5); }
    }
    if (!w.battle) for (let k = 0; k < PIECE * PIECE; k++) {
      const u = k % PIECE, v = Math.floor(k / PIECE), x = x0 + u, y = y0 + v; if (x && y && x < N - 1 && y < N - 1) continue;
      for (let i = 0; i < 2; i++) { const a = u + rnd(), b = v + rnd(), size = 7 + rnd() * 5, [q, r] = iso(a, b); if (this.at(this.wet, x0 + a, y0 + b) > 0.1) continue; p.dot(q, r, size, '#1b233a40', size * 0.5); p.dot(q, r - size * 0.6, size, i ? '#3c6a4c' : '#476f48', size * 0.75); p.dot(q - 2, r - size * 0.9, size * 0.55, i ? '#588a5a' : '#6d8f58', size * 0.4); }
    }
    return image;
  }
  /** Draws what lies in the window. New pieces are painted a few at a time, so that scrolling never stops for them. */
  draw(g: Ctx, { l, t, r, b }: Window): void {
    const n = Math.ceil(this.w.size / PIECE), start = performance.now(); let shown = 0;
    for (let s = 0; s <= 2 * n - 2; s++) for (let px = Math.max(0, s - n + 1); px <= Math.min(n - 1, s); px++) {
      const py = s - px, [x, y] = iso(px * PIECE, py * PIECE), W = PIECE * HX; if (x + W < l || x - W > r || y + 2 * PIECE * HY < t || y > b + ROOM) continue;
      const key = py * n + px; let image = this.pieces.get(key); shown++;
      if (!image && performance.now() - start < TIME) image = this.paint(px, py);
      if (image) { this.pieces.delete(key); this.pieces.set(key, image); g.drawImage(image, x - W - ROOM, y - ROOM); }
      else { const k = this.flat.width / this.w.size; g.save(); g.transform(HX, HY, -HX, HY, x, y); g.drawImage(this.flat, px * PIECE * k, py * PIECE * k, PIECE * k, PIECE * k, -0.03, -0.03, PIECE + 0.06, PIECE + 0.06); g.restore(); }
    }
    for (const key of this.pieces.keys()) { if (this.pieces.size <= Math.max(KEPT, shown + 12)) break; this.pieces.delete(key); }
  }
}
