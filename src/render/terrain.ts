import { valueNoise } from '../sim/math';
import { Terrain, type World } from '../sim/types';
import { HX, HY, iso } from './camera';
import { Pen, type Ctx } from './pen';
import { clamp, climate, cover, SUMMER, type Season } from './season';

type Color = readonly [number, number, number];
const cl = clamp, mix = (p: Color, q: Color, k: number): Color => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
/** Part of the screen on the plane of the ground. */
export interface Window { l: number; t: number; r: number; b: number }
/** Tiles along a piece of ground, texels along a tile, and room around a piece for grass that leans over its edge. */
const PIECE = 16, Q = 8, ROOM = 26;
/** Milliseconds a picture may spend on painting new ground, and how many pieces are kept. */
const RIM = 2, TIME = 10, KEPT = 72;
/** Milliseconds between two pieces that are painted for a new season, and rows of the small picture that follow in one picture. */
const PAUSE = 45, ROWS = 6;
/** Edge of the pattern of fine blades and grit. It fits into the distance from piece to piece, so that no seam shows. */
const GRAIN = 256;
let grain: HTMLCanvasElement | null = null, pad: HTMLCanvasElement | null = null;
function fine(): HTMLCanvasElement {
  if (grain) return grain; grain = document.createElement('canvas'); grain.width = grain.height = GRAIN; const g = grain.getContext('2d')!; let s = 91; const rnd = (): number => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5; return (s >>> 0) / 4294967296; }; g.lineCap = 'round';
  for (let i = 0; i < 2600; i++) { const x = rnd() * GRAIN, y = rnd() * GRAIN, l = 2 + rnd() * 3.5, k = rnd(), lean = (rnd() - 0.5) * 2.4; g.strokeStyle = k < 0.5 ? `rgba(36,58,30,${0.1 + rnd() * 0.16})` : `rgba(238,240,170,${0.08 + rnd() * 0.16})`; g.lineWidth = 0.7 + rnd() * 0.7; for (const dx of x < 6 ? [0, GRAIN] : x > GRAIN - 6 ? [0, -GRAIN] : [0]) for (const dy of y < 8 ? [0, GRAIN] : [0]) { g.beginPath(); g.moveTo(x + dx, y + dy); g.lineTo(x + dx + lean, y + dy - l); g.stroke(); } }
  for (let i = 0; i < 260; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(70,58,40,0.22)' : 'rgba(250,246,220,0.2)'; g.fillRect(rnd() * GRAIN, rnd() * GRAIN, 1.4, 1); }
  return grain;
}

interface Colors { tex: HTMLCanvasElement; mask: ImageData; season: Season }
interface Piece { image: HTMLCanvasElement; season: Season; /** The same place in the next season. */ next?: HTMLCanvasElement; to?: Season; /** Half done: only the colors so far. */ half?: Colors }
/** The ground, painted in pieces as they come into view. `flat` is all of it in a small picture without tilt, for the minimap and for places not painted yet. */
export class Ground {
  readonly flat: HTMLCanvasElement; private readonly pieces = new Map<number, Piece>(); private late = 0; /** The season that comes next. Its pieces are painted one by one and appear all at once, so that no edges show. */ private next: Season | null = null; private row = Infinity; /** How much grass shows at the point whose color was asked for last. */ private grass = 0;
  private readonly wet: Float32Array; private readonly ford: Float32Array; private readonly rock: Float32Array; private readonly a; private readonly b;
  constructor(private readonly w: World, private season: Season = SUMMER) {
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
  /** How cold a tile is. */
  cold(tile: number): number { const N = this.w.size; return climate(this.w, tile % N, Math.floor(tile / N), this.rock[tile]); }
  /** The land follows a new season a little at a time. */
  turn(s: Season): void { const o = this.season; if (!this.next && !(s.winter === o.winter && s.spring === o.spring && s.autumn === o.autumn)) this.next = s; }
  private begin(): void { this.season = this.next!; this.next = null; this.row = 0; }
  private color(x: number, y: number): Color {
    const { a, b, w } = this, N = w.size, f = b(x * 2.5, y * 2.5), n = a(x / 7, y / 7) * 0.65 + a(x / 2, y / 2) * 0.35, wet = this.at(this.wet, x, y), ford = wet > 0.02 ? this.at(this.ford, x, y) / wet : 0, r = 2.4 + (0.5 - wet) * 3.2 + (wet > 0 ? (f - 0.5) * 0.4 : 0);
    const { winter, spring, autumn } = this.season, south = (x + y) / (2 * N), mild = w.europe ? cl((south - 0.62) * 9) : 0, fade = cl(autumn * 0.75 + winter * 0.85) * (1 - mild * 0.7);
    let c = mix([104, 146, 78], [146, 170, 90], cl((n - 0.3) * 2)); if (spring) c = mix(c, [118, 172, 78], spring * 0.55); const dry = b(x / 9, y / 9), sere = 0.62 - fade * 0.16; if (dry > sere) c = mix(c, [196, 174, 112], cl((dry - sere) * 5) * 0.7);
    if (fade) c = mix(c, mix([139, 126, 78], [162, 146, 96], n), fade * 0.72);
    // Darker and cooler toward the north, sand in Africa.
    if (w.europe) { c = mix(mix(c, [82, 124, 80], cl((0.52 - south) * 2.6) * 0.7), [219, 197, 142], cl((south - 0.735 + (n - 0.5) * 0.06) * 14) * 0.92); }
    const rock = this.at(this.rock, x, y); if (rock > 0.08) c = mix(c, mix([128, 121, 108], [156, 148, 130], f), cl((rock - 0.2 + (f - 0.5) * 0.35) * 3));
    this.grass = cl(r - 2.8) * (1 - cl(rock * 2)) * (w.europe ? 1 - cl((south - 0.735) * 14) * 0.75 : 1); if (r < 4) c = mix([228, 209, 160], c, cl((r - 2.7) / 1.3));
    if (winter && w.europe && south < 0.62 && r > 3) c = mix(c, mix([110, 94, 68], [142, 124, 90], n), winter * cl((0.62 - south) * 4) * 0.6);
    // Snow lies in patches first, and closes up the colder it is.
    if (winter && r > 2.5) { const snow = cover(this.season, climate(w, x, y, rock)); if (snow) { const k = cl((snow * 0.96 - 0.08 - cl((b(x / 2.7 + 40, y / 2.7) * 0.6 + a(x * 0.9, y * 0.9) * 0.28 + f * 0.12 - 0.22) / 0.56)) * 5 + 0.35) * cl((r - 2.5) * 2.5); if (k) { c = mix(c, mix([206, 219, 236], [246, 249, 252], cl(n * 1.5 - 0.1 + (f - 0.5) * 0.4)), k * 0.94); this.grass *= 1 - k * 0.9; } } }
    if (r < 2.6) c = mix(mix([206, 210, 172], [140, 190, 190], cl((2.4 - r) / 2)), mix([92, 172, 200], [40, 104, 158], cl((2.6 - r) / 2)), cl((0.5 - ford) * 3 + 0.5 + (f - 0.5) * 0.5));
    // Nobody can walk on the outermost row in a town match, so it shows as dense scrub.
    if (!w.battle && r >= 2.6) { const rim = Math.min(x, y, N - x, N - y); if (rim < 1.3) c = mix(c, [58, 88, 66], cl((1.3 - rim + (f - 0.5) * 0.5) * 3) * 0.85); }
    if (winter && r < 2.6) c = mix(c, [96, 122, 146], winter * 0.22 * (1 - mild)); const s = (f - 0.5) * 12; return [c[0] + s, c[1] + s, c[2] + s];
  }
  /** `side` tiles from (x0, y0) with `q` texels each, and `rim` texels more all around. */
  private texture(x0: number, y0: number, side: number, q: number, rim: number, mask?: ImageData): HTMLCanvasElement {
    const c = document.createElement('canvas'), W = side * q + 2 * rim; c.width = c.height = W; const g = c.getContext('2d')!, im = g.createImageData(W, W), d = im.data, off = q === 1 ? 0.5 : 0;
    for (let j = 0, k = 0; j < W; j++) for (let i = 0; i < W; i++, k += 4) { const p = this.color(x0 + (i - rim + off) / q, y0 + (j - rim + off) / q); d[k] = p[0]; d[k + 1] = p[1]; d[k + 2] = p[2]; d[k + 3] = 255; if (mask) mask.data[k + 3] = this.grass * 255; }
    g.putImageData(im, 0, 0); return c;
  }
  private during<T>(season: Season, f: () => T): T { const now = this.season; this.season = season; try { return f(); } finally { this.season = now; } }
  /** Painting a piece takes two steps of about the same length, so that they can be taken in different pictures. */
  private colors(px: number, py: number, season: Season): Colors { const W = PIECE * Q + 2 * RIM, mask = new ImageData(W, W); return { tex: this.during(season, () => this.texture(px * PIECE, py * PIECE, PIECE, Q, RIM, mask)), mask, season }; }
  private paint(px: number, py: number, half: Colors): HTMLCanvasElement { return this.during(half.season, () => this.picture(px, py, half)); }
  private picture(px: number, py: number, { tex, mask }: Colors): HTMLCanvasElement {
    const { w } = this, N = w.size, x0 = px * PIECE, y0 = py * PIECE, rim = RIM, image = document.createElement('canvas'); image.width = PIECE * HX * 2 + 2 * ROOM; image.height = PIECE * HY * 2 + 2 * ROOM;
    const c = image.getContext('2d')!, p = new Pen(c), ox = PIECE * HX + ROOM; c.setTransform(HX / Q, HY / Q, -HX / Q, HY / Q, ox, ROOM); c.drawImage(tex, -rim, -rim); c.setTransform(1, 0, 0, 1, ox, ROOM); this.blades(c, mask, image, ox, rim); this.shade(c, x0, y0);
    let s = Math.imul(w.seed + 1, 7919) ^ Math.imul(py * 64 + px + 1, 2654435761) | 1; const rnd = (): number => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5; return (s >>> 0) / 4294967296; };
    const { winter, spring, autumn } = this.season, tufts = new Map<string, [number, number][]>(), tuft = (color: string, q: number, r: number): void => { const l = tufts.get(color); if (l) l.push([q, r]); else tufts.set(color, [[q, r]]); }, dull = Math.max(autumn, winter), green = dull > 0.5 ? ['#8f8a4c', '#c9b46c', '#a39a58'] : dull > 0.15 ? ['#6f8a48', '#c4c27a', '#88994e'] : ['#4f8242', '#b9c877', '#6a9a4c'];
    for (let i = 0; i < PIECE * PIECE * 3.2; i++) {
      const u = rnd() * PIECE, v = rnd() * PIECE, x = x0 + u, y = y0 + v, wet = this.at(this.wet, x, y), [q, r] = iso(u, v), k = rnd(), sand = w.europe !== null && (x + y) / (2 * N) > 0.76;
      if (this.at(this.rock, x, y) > 0.3) { p.dot(q, r, 4, '#6f685c', 2.6); p.dot(q - 1, r - 1.4, 2.6, '#aca391', 1.7); }
      else if (wet < 0.02) {
        if (sand && k < 0.96) continue; const white = winter ? cover(this.season, climate(w, x, y)) : 0; if (white > 0.25 && k < 0.94 && rnd() < white * 1.5) continue;
        if (k < 0.86) tuft(green[k < 0.4 ? 0 : k < 0.62 ? 1 : 2]!, q, r);
        else if (k < 0.94) { if (dull > 0.3 || (spring < 0.3 && i % 2)) continue; const color = ['#ffffff', '#f7b5c4', '#ffe08a', '#c9b3f0', '#e8574a'][Math.floor(this.b(x / 5, y / 5) * 9.99) % 5]!; for (let j = 0; j < 4; j++) p.dot(q + (rnd() - 0.5) * 15, r + (rnd() - 0.5) * 8, 1.3, color, 1.1); }
        else if (k < 0.985) { p.dot(q, r, 2.4, '#7d7a70', 1.6); p.dot(q - 0.7, r - 0.8, 1.5, '#b9b5a8', 1); } else { p.dot(q + 1, r + 1, 6, '#1b233a30', 3); p.poly([[q - 5, r], [q - 3, r - 5], [q + 1, r - 6], [q + 2, r + 1]], '#a5a193'); p.poly([[q + 1, r - 6], [q + 5, r - 2], [q + 5, r + 1], [q + 2, r + 1]], '#76736a'); }
      }
      else if (wet > 0.15 && wet < 0.42 && this.at(this.ford, x, y) / wet < 0.1) { p.line([[q, r], [q - 1, r - 12]], '#7f9a50', 1.5); p.line([[q + 3, r], [q + 4, r - 15]], '#94a95b', 1.5); }
    }
    // All tufts of one color are one stroke, which costs next to nothing.
    c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = 1.15; for (const [color, at] of tufts) { c.beginPath(); at.forEach(([q, r], i) => { const l = 3.5 + (i % 4); c.moveTo(q - 2.4, r - l * 0.8); c.lineTo(q - 0.4, r); c.lineTo(q + 0.4, r - l - 1); c.moveTo(q, r); c.lineTo(q + 3, r - l * 0.75); }); c.strokeStyle = color; c.stroke(); }
    if (!w.battle) for (let k = 0; k < PIECE * PIECE; k++) {
      const u = k % PIECE, v = Math.floor(k / PIECE), x = x0 + u, y = y0 + v; if (x && y && x < N - 1 && y < N - 1) continue;
      for (let i = 0; i < 2; i++) { const a = u + rnd(), b = v + rnd(), size = 7 + rnd() * 5, [q, r] = iso(a, b); if (this.at(this.wet, x0 + a, y0 + b) > 0.1) continue; p.dot(q, r, size, '#1b233a40', size * 0.5); p.dot(q, r - size * 0.6, size, i ? '#3c6a4c' : '#476f48', size * 0.75); p.dot(q - 2, r - size * 0.9, size * 0.55, i ? '#588a5a' : '#6d8f58', size * 0.4); }
    }
    return image;
  }
  /** Fine blades and grit wherever grass grows. */
  private blades(c: Ctx, mask: ImageData, image: HTMLCanvasElement, ox: number, rim: number): void {
    const m = document.createElement('canvas'); m.width = m.height = mask.width; m.getContext('2d')!.putImageData(mask, 0, 0);
    if (!pad) { pad = document.createElement('canvas'); pad.width = image.width; pad.height = image.height; } const g = pad.getContext('2d')!; g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'copy'; g.setTransform(HX / Q, HY / Q, -HX / Q, HY / Q, ox, ROOM); g.drawImage(m, -rim, -rim);
    g.globalCompositeOperation = 'source-in'; g.setTransform(1, 0, 0, 1, ox, ROOM); g.fillStyle = g.createPattern(fine(), 'repeat')!; g.fillRect(-ox, -ROOM, pad.width, pad.height); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(pad, 0, 0); c.restore();
  }
  /** Dark earth and fallen leaves under the trees, and grit around the mines. It clears again after they are gone. */
  private shade(c: Ctx, x0: number, y0: number): void {
    const { w } = this, N = w.size, p = new Pen(c), S = PIECE * HX, H = PIECE * HY, { autumn, winter } = this.season; c.save(); c.beginPath(); c.moveTo(0, -0.5); c.lineTo(S + 1, H); c.lineTo(0, 2 * H + 0.5); c.lineTo(-S - 1, H); c.closePath(); c.clip();
    for (let y = Math.max(0, y0 - 1); y < Math.min(N, y0 + PIECE + 1); y++) for (let x = Math.max(0, x0 - 1); x < Math.min(N, x0 + PIECE + 1); x++) {
      const id = w.occupancy[y * N + x]!, e = id ? w.entities.get(id) : undefined; if (e?.kind !== 'node' || e.type === 'berries' || e.type === 'grain') continue; const [q, r] = iso(x - x0 + 0.5, y - y0 + 0.5), tree = e.type === 'tree', snow = winter ? cover(this.season, this.cold(y * N + x)) : 0;
      const f = c.createRadialGradient(0, 0, 4, 0, 0, 44), [a, k] = tree ? ['62,66,34', 0.5 - snow * 0.36] : ['128,112,88', 0.6 - snow * 0.3]; f.addColorStop(0, `rgba(${a},${k})`); f.addColorStop(1, `rgba(${a},0)`); c.save(); c.translate(q, r); c.scale(1, 0.56); c.fillStyle = f; c.fillRect(-44, -44, 88, 88); c.restore();
      let s = Math.imul(e.id + 3, 2654435761) | 1; const rnd = (): number => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5; return (s >>> 0) / 4294967296; };
      if (tree && snow < 0.5) for (let i = 0; i < 3 + autumn * 11; i++) p.dot(q + (rnd() - 0.5) * 66, r + (rnd() - 0.5) * 36, 1.5, autumn > 0.2 || i > 1 ? ['#c9762c', '#d9a23a', '#a4502a', '#8a6a36'][i % 4]! : '#6d6a3a', 0.9);
      if (!tree) for (let i = 0; i < 9; i++) { const u = q + (rnd() - 0.5) * 74, v = r + (rnd() - 0.5) * 40; p.dot(u, v, 2.6, '#6f6a60', 1.7); p.dot(u - 0.7, v - 0.8, 1.6, e.type === 'goldVein' ? '#b7a684' : '#c3c6cc', 1); }
    }
    c.restore();
  }
  /** Draws what lies in the window. New pieces are painted a few at a time, so that scrolling never stops for them. */
  draw(g: Ctx, { l, t, r, b }: Window): void {
    const n = Math.ceil(this.w.size / PIECE), start = performance.now(), to = this.next ?? this.season; let shown = 0, waiting = 0, calm = start - this.late > PAUSE; this.rows();
    for (let s = 0; s <= 2 * n - 2; s++) for (let px = Math.max(0, s - n + 1); px <= Math.min(n - 1, s); px++) {
      const py = s - px, [x, y] = iso(px * PIECE, py * PIECE), W = PIECE * HX; if (x + W < l || x - W > r || y + 2 * PIECE * HY < t || y > b + ROOM) continue;
      const key = py * n + px; let piece = this.pieces.get(key); shown++; 
      if (!piece && performance.now() - start < TIME) { piece = { image: this.paint(px, py, this.colors(px, py, this.season)), season: this.season }; calm = false; }
      if (piece && piece.season !== to && piece.to !== to) { waiting++; if (calm) { calm = false; this.late = start; if (piece.half?.season !== to) piece.half = this.colors(px, py, to); else { piece.next = this.paint(px, py, piece.half); piece.to = to; piece.half = undefined; g.drawImage(piece.next, x - W - ROOM, y - ROOM); } } }
      if (piece) { this.pieces.delete(key); this.pieces.set(key, piece); g.drawImage(piece.image, x - W - ROOM, y - ROOM); }
      else { const k = this.flat.width / this.w.size; g.save(); g.transform(HX, HY, -HX, HY, x, y); g.drawImage(this.flat, px * PIECE * k, py * PIECE * k, PIECE * k, PIECE * k, -0.03, -0.03, PIECE + 0.06, PIECE + 0.06); g.restore(); }
    }
    // A browser really paints a canvas only when it is first shown. Each new piece was therefore drawn once above, hidden under the old one, or all of them would be due in the same picture.
    if (!waiting) { if (this.next) this.begin(); for (const q of this.pieces.values()) if (q.next && q.to === to) { q.image = q.next; q.season = to; q.next = q.to = undefined; } }
    for (const key of this.pieces.keys()) { if (this.pieces.size <= Math.max(KEPT, shown + 12)) break; this.pieces.delete(key); }
  }
  /** For the view of the empire, which shows only the small picture. */
  follow(): void { if (this.next) this.begin(); this.rows(); }
  /** The next few rows of the small picture in the colors of the season. */
  private rows(): void {
    if (this.row >= this.flat.height) return; const { flat, w } = this, W = flat.width, q = W / w.size, g = flat.getContext('2d')!, n = Math.min(ROWS, flat.height - this.row), im = g.createImageData(W, n), off = q === 1 ? 0.5 : 0;
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < W; i++, k += 4) { const p = this.color((i + off) / q, (this.row + j + off) / q); im.data[k] = p[0]; im.data[k + 1] = p[1]; im.data[k + 2] = p[2]; im.data[k + 3] = 255; } g.putImageData(im, 0, this.row); this.row += n;
  }
}
