import { BUILDINGS } from '../sim/data';
import type { BuildingType, PlayerId, ResourceKind } from '../sim/types';
import { iso, type Pt } from './camera';
import { GREAT_PAINT } from './great';
import { Pen, type Tones } from './pen';

/** `square` marks the Roman side: square banners and oblong shields against forked pennants and round shields. */
export interface Team { base: string; dark: string; light: string; square: boolean; roof: Tones; wall: Tones }
const TERRACOTTA: Tones = ['#cf7148', '#96492c', '#e39468'], SHAKE: Tones = ['#8d8172', '#5f574d', '#aba08f'], PLASTER: Tones = ['#f1e6cf', '#bfae92', '#e6d9bd'];
export const LIMESTONE: Tones = ['#d3d2c8', '#96968e', '#e6e5dc'];
const SLATE: Tones = ['#8d8172', '#5f574d', '#aba08f'], REED: Tones = ['#c39a58', '#8d6a37', '#dcbb7f'], CLAY: Tones = ['#b9684a', '#84452d', '#d58d6e'], CHALK: Tones = ['#e9e4d6', '#b5ad99', '#f6f2e8'], LOAM: Tones = ['#c2a27a', '#8c7050', '#d6bb97'];
const rival = (base: string, dark: string, light: string, roof: Tones = SHAKE, wall: Tones = LIMESTONE): Team => ({ base, dark, light, square: false, roof, wall });
/** By number of the side. In Europe that is Rome and then the peoples in the order of `PEOPLES`. */
export const TEAMS: readonly Team[] = [
  { base: '#b3242c', dark: '#741219', light: '#f0c14b', square: true, roof: TERRACOTTA, wall: PLASTER },
  rival('#4fb0e8', '#1f6ea6', '#dff3ff'),
  rival('#8e5bc4', '#5a3288', '#eadcff', CLAY, PLASTER), rival('#e8862e', '#a5530f', '#ffe3bf', SLATE, LIMESTONE), rival('#f4f1ea', '#8c8a84', '#3a68b0', CLAY, CHALK), rival('#3f9b57', '#1f6335', '#d8f5c9', REED, LOAM),
  rival('#2fb3a6', '#16746b', '#d2fbf5', SLATE, LIMESTONE), rival('#f2cf3a', '#a3830f', '#7a2f8f', CLAY, CHALK), rival('#d85c9b', '#8f2f61', '#ffdcec', CLAY, LOAM), rival('#6b7a34', '#414b1c', '#e6f0b0', REED, LOAM),
  rival('#4a5568', '#262d3b', '#d9e2f2', REED, LOAM), rival('#a0673a', '#643b1c', '#f7ddc3', REED, LOAM), rival('#5a7de0', '#2f4aa0', '#e0e8ff'), rival('#c44b3a', '#7e281b', '#ffe0d8'), rival('#7fbf3f', '#4b7a1e', '#efffd8'), rival('#9a9aa8', '#5e5e6c', '#ffffff'),
];
export const RESOURCE_COLOR: Record<ResourceKind, string> = { food: '#d8375f', wood: '#a87a4c', gold: '#f0b92e', stone: '#a9adb8' };
export const TIMBER: Tones = ['#b98d60', '#825f41', '#a37a52'], WATTLE: Tones = ['#cdb083', '#96784f', '#dcc49b'], THATCH: Tones = ['#cf9f55', '#9a713a', '#e8c37e'], TUFA: Tones = ['#cbb48a', '#8f7b57', '#dccaa4'];

export interface Sprite { canvas: HTMLCanvasElement; width: number; height: number; ox: number; oy: number; bounds: [number, number, number, number] }
const cache = new Map<string, Sprite>();
export function sprite(key: string, width: number, height: number, ox: number, oy: number, draw: (p: Pen) => void): Sprite {
  const hit = cache.get(key); if (hit) return hit;
  const canvas = document.createElement('canvas'); canvas.width = width * 2; canvas.height = height * 2;
  const g = canvas.getContext('2d', { willReadFrequently: true })!; g.scale(2, 2); g.translate(ox, oy); draw(new Pen(g));
  const d = g.getImageData(0, 0, canvas.width, canvas.height).data; let x0 = canvas.width, x1 = 0, y0 = canvas.height, y1 = 0;
  for (let y = 0; y < canvas.height; y += 2) for (let x = 0; x < canvas.width; x += 2) if (d[(y * canvas.width + x) * 4 + 3]! > 120) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const s: Sprite = { canvas, width, height, ox, oy, bounds: [x0, y0, x1 - x0 + 2, y1 - y0 + 2] }; cache.set(key, s); return s;
}
export const DARK = '#35251d';
export function frame(p: Pen, x: number, y: number, w: number, d: number, z: number, h: number): void { // timber framing on both visible walls
  for (let i = 0; i <= 3; i++) { p.line([iso(x + (w * i) / 3, y + d, z), iso(x + (w * i) / 3, y + d, z + h)], '#7a583b', 2.5); if (i % 3 === 0) p.line([iso(x + w, y + (d * i) / 3, z), iso(x + w, y + (d * i) / 3, z + h)], '#5e432e', 2.5); }
  p.line([iso(x, y + d, z + h / 2), iso(x + w, y + d, z + h / 2), iso(x + w, y, z + h / 2)], '#7a583b', 2);
}
export const stake = (p: Pen, x: number, y: number, h = 20): void => { const [a, b] = iso(x, y); p.poly([[a - 4, b], [a - 4, b - h], [a, b - h - 7], [a + 4, b - h], [a + 4, b]], '#a98058'); p.poly([[a, b], [a, b - h - 7], [a + 4, b - h], [a + 4, b]], '#7d5b3e'); };
/** Openings on the right-hand wall (`doorR`) and the left-hand wall (`doorL`). */
export const doorR = (p: Pen, x: number, y: number, z: number, w = 0.45, h = 20): void => p.poly([iso(x, y + w, z), iso(x, y, z), iso(x, y, z + h), iso(x, y + w, z + h)], DARK);
export const doorL = (p: Pen, x: number, y: number, z: number, w = 0.45, h = 20, c = DARK): void => p.poly([iso(x, y, z), iso(x + w, y, z), iso(x + w, y, z + h), iso(x, y, z + h)], c);
/** Block courses on a box's two visible faces. */
export function courses(p: Pen, x: number, y: number, w: number, d: number, z: number, h: number, step = 8): void {
  for (let k = step; k < h; k += step) p.line([iso(x, y + d, z + k), iso(x + w, y + d, z + k), iso(x + w, y, z + k)], '#6b583a55', 1.2);
  const n = Math.round(w * 3), m = Math.round(d * 3); for (let k = 0, row = 0; k < h; k += step, row++) { for (let i = 1; i < n; i++) { const q = x + (w * (i + (row % 2) / 2)) / n; if (q < x + w) p.line([iso(q, y + d, z + k), iso(q, y + d, z + Math.min(h, k + step))], '#6b583a45', 1); } for (let i = 1; i < m; i++) { const q = y + (d * (i + (row % 2) / 2)) / m; if (q < y + d) p.line([iso(x + w, q, z + k), iso(x + w, q, z + Math.min(h, k + step))], '#3f321e45', 1); } }
}
/** A colored band around the foot of a wall. */
export const band = (p: Pen, x: number, y: number, w: number, d: number, z: number, h: number, t: Team): void => { p.poly([iso(x, y + d, z), iso(x + w, y + d, z), iso(x + w, y + d, z + h), iso(x, y + d, z + h)], t.base); p.poly([iso(x + w, y + d, z), iso(x + w, y, z), iso(x + w, y, z + h), iso(x + w, y + d, z + h)], t.dark); };
export const flag = (p: Pen, t: Team, x: number, y: number, z: number, h: number): void => p.banner(x, y, z, h, t.base, t.light, t.square);
/** Wattle-and-daub hut with a deep thatched roof and a doorway toward the viewer. */
function hut(p: Pen, t: Team, x: number, y: number, r: number, h: number, roof: number): void {
  p.drum(x, y, r, 0, h, WATTLE); const [a, b] = iso(x, y), R = r * 45; for (let i = -3; i <= 3; i++) { const q = (i / 3.6) * R, s = Math.sqrt(1 - (q / R) * (q / R)) * R * 0.5; p.line([[a + q, b + s], [a + q, b + s - h]], '#7d623e66', 1.6); }
  p.poly([[a - R * 0.17, b + R * 0.49], [a - R * 0.17, b + R * 0.49 - h], [a + R * 0.17, b + R * 0.49 - h], [a + R * 0.17, b + R * 0.49]], DARK);
  p.cone(x, y, r * 1.24, h - 3, roof, THATCH[2], THATCH[1]); const top = b - h + 3 - roof; for (const d of [-0.7, -0.35, 0, 0.35, 0.7]) p.line([[a + d * 4, top + 6], [a + d * R * 1.15, b - h + 3 + Math.sqrt(1 - d * d) * R * 0.6]], '#7c572544', 1.6);
  p.line([[a - 6, top - 7], [a, top + 3], [a + 6, top - 7]], '#6d4f36', 2.6); p.line([[a - R * 0.62, b - h + 2 - roof * 0.42], [a - R * 0.2, b - h + 5 - roof * 0.32], [a + R * 0.24, b - h + 5 - roof * 0.32], [a + R * 0.62, b - h + 2 - roof * 0.42]], t.base, 3.5);
}
const fire = (p: Pen, x: number, y: number): void => { const [a, b] = iso(x, y); for (let i = 0; i < 7; i++) p.dot(a + Math.cos(i * 0.9) * 11, b + Math.sin(i * 0.9) * 6, 3.6, i % 2 ? '#a7a5a0' : '#85837f', 2.8); p.poly([[a - 6, b + 2], [a - 2, b - 16], [a + 2, b - 8], [a + 4, b - 13], [a + 7, b + 2]], '#ff8a3d'); p.poly([[a - 3, b + 2], [a, b - 8], [a + 3, b + 2]], '#ffe08a'); };
export const sack = (p: Pen, x: number, y: number): void => { const [a, b] = iso(x, y); p.dot(a, b - 5, 6, '#d9c08c', 7); p.dot(a - 2, b - 7, 3, '#efdcb0', 4); p.line([[a - 3, b - 12], [a + 3, b - 12]], '#8a6a3d', 2); };
/** The head and neck of a horse that looks to the left, and a whole one that stands. */
const muzzle = (p: Pen, a: number, b: number, c: string): void => { p.poly([[a + 6, b + 3], [a + 5, b - 8], [a, b - 13], [a - 8, b - 6], [a - 6, b - 3], [a - 1, b - 5], [a - 2, b + 3]], c); p.line([[a + 6, b + 2], [a + 5, b - 9], [a + 1, b - 14]], '#2f2624', 2); p.dot(a - 2, b - 8, 0.9, '#1c1412'); };
export const steed = (p: Pen, x: number, y: number, c: string): void => { const [a, b] = iso(x, y); p.dot(a + 1, b, 14, '#1b233a40', 4); for (const d of [-7, -4, 6, 9]) p.line([[a + d, b - 11], [a + d, b]], '#3b2b25', 2.6); p.dot(a + 1, b - 15, 11.5, c, 5.6); p.line([[a + 12, b - 17], [a + 15, b - 6]], '#2f2624', 2.4); muzzle(p, a - 9, b - 18, c); };
/** Everything here is painted for the playable eras: 0 Village, 1 Kingdom, 2 Early Republic, 3 Punic Wars, which adds a little to the look before it. */
const PAINT: Record<BuildingType, (p: Pen, t: Team, era: number) => void> = {
  townCenter(p, t, e) {
    if (e === 0) {
      p.poly([iso(0.15, 0.15), iso(3.85, 0.15), iso(3.85, 3.85), iso(0.15, 3.85)], '#b79a6a'); for (let i = 0; i < 9; i++) { stake(p, 0.2 + i * 0.4, 0.2, 14); stake(p, 0.2, 0.2 + i * 0.4, 14); }
      hut(p, t, 1.05, 1.05, 0.62, 18, 40); hut(p, t, 2.25, 1.75, 1.12, 26, 62); hut(p, t, 0.95, 2.95, 0.6, 18, 38); fire(p, 3.3, 3.25); flag(p, t, 3.55, 1.2, 0, 62); flag(p, t, 1.9, 3.7, 0, 52); return;
    }
    const base = e > 1 ? 14 : 8, W = e > 1 ? t.wall : WATTLE; p.box(0.1, 0.1, 3.8, 3.8, 0, base, TUFA); courses(p, 0.1, 0.1, 3.8, 3.8, 0, base, 7);
    const h = e > 1 ? 44 : 34, z = base + h; p.box(0.7, 0.45, 1.9, 2.1, base, h, W); if (e === 1) frame(p, 0.7, 0.45, 1.9, 2.1, base, h); else band(p, 0.7, 0.45, 1.9, 2.1, base, 9, t);
    doorL(p, 1.4, 2.55, base, 0.5, 26); if (e > 1) doorL(p, 1.36, 2.55, base + 26, 0.58, 4, '#f0c14b');
    for (let i = 0; i < 4; i++) p.post(0.76 + i * 0.59, 3.2, base, h, e > 1 ? '#fbf3df' : '#b98d60', e > 1 ? '#b7a685' : '#6d4f36', e > 1 ? 7 : 5.5);
    p.line([iso(0.6, 3.3, z), iso(2.7, 3.3, z)], t.base, 6); p.gable(0.52, 0.3, 2.26, 3.05, z + 1, e > 1 ? 34 : 28, t.roof, e > 1 ? t.wall[0] : WATTLE[0], 'y');
    const [a, b] = iso(1.65, 3.35, z + 12); p.dot(a, b, e > 1 ? 7 : 5, t.base); p.dot(a, b, e > 1 ? 3 : 2, t.light); if (e > 1) for (const [x, k] of [[0.52, 2], [1.65, 36], [2.78, 2]] as const) { const [c, d] = iso(x, 3.35, z + k); p.poly([[c - 4, d], [c, d - 9], [c + 4, d]], '#f0c14b'); }
    const r = e > 1 ? 24 : 18; p.box(2.95, 0.4, 0.8, 1.9, base, r, W); for (let i = 0; i < 3; i++) doorR(p, 3.75, 0.55 + i * 0.6, base, 0.36, r - 6); p.gable(2.84, 0.28, 1.04, 2.14, base + r, 14, t.roof, W[0], 'y');
    // From the Punic Wars on the column carries the rams of captured ships, as that of Duilius did.
    if (e > 1) { for (let k = 0; k < 3; k++) p.box(1.05 - k * 0.02, 3.86 + k * 0.08, 1.2, 0.1, 0, 11 - k * 4, TUFA); p.box(3.05, 2.95, 0.42, 0.42, base, 9, LIMESTONE); p.post(3.26, 3.16, base + 9, e > 2 ? 34 : 26, '#f4efe0', '#a8a498', 6); const [c, d] = iso(3.26, 3.16, base + (e > 2 ? 43 : 35)); if (e > 2 && t.square) for (const k of [8, 17, 26]) for (const m of [-1, 1]) p.poly([[c + m * 3, d + k - 2], [c + m * 12, d + k - 5], [c + m * 3, d + k + 4]], '#b07a35', '#6b4517'); p.dot(c, d - 9, 3.4, '#c08a3e'); p.line([[c, d - 7], [c, d]], '#c08a3e', 5); p.line([[c, d - 5], [c + 7, d - 11]], '#c08a3e', 2.4); }
    else fire(p, 3.3, 3.2);
    if (e > 2) { for (let i = 0; i < 3; i++) { const [c, d] = iso(3.86, 0.5 + i * 0.6, base + r - 3); p.poly([[c - 12, d + 2], [c + 12, d - 8], [c + 15, d + 1], [c - 6, d + 11]], i % 2 ? t.light : t.base, t.dark); } p.line([iso(0.7, 2.55, base + h * 0.62), iso(2.6, 2.55, base + h * 0.62)], t.base, 3); } // Shops with awnings along the side.
    flag(p, t, 0.35, 3.65, base, 66 + e * 8); flag(p, t, 3.7, 2.65, base, 58 + e * 8);
  },
  house(p, t, e) {
    if (e === 0) return hut(p, t, 1, 1, 0.68, 20, 44);
    if (e === 1) { p.box(0.2, 0.2, 1.6, 1.6, 0, 5, TUFA); p.box(0.32, 0.32, 1.36, 1.36, 5, 22, WATTLE); frame(p, 0.32, 0.32, 1.36, 1.36, 5, 22); doorL(p, 0.75, 1.68, 5, 0.4, 17); p.gable(0.16, 0.16, 1.68, 1.68, 26, 22, t.roof, WATTLE[0], 'x'); p.line([iso(0.6, 1.72, 24), iso(1.3, 1.72, 24)], t.base, 5); return; }
    p.box(0.12, 0.12, 1.76, 1.76, 0, 30, t.wall); band(p, 0.12, 0.12, 1.76, 1.76, 0, 10, t); doorL(p, 0.8, 1.88, 0, 0.42, 21); doorR(p, 1.88, 0.35, 15, 0.22, 8); doorR(p, 1.88, 1.2, 15, 0.22, 8);
    p.hip(0.02, 0.02, 1.96, 1.96, 29, 20, t.roof); p.poly([iso(0.78, 0.85, 45), iso(1.22, 0.85, 45), iso(1.22, 1.15, 45), iso(0.78, 1.15, 45)], '#4a3125', t.roof[2]);
    if (e > 2) { p.box(0.14, 0.14, 0.86, 0.8, 30, 24, t.wall); doorL(p, 0.28, 0.94, 40, 0.16, 8); doorL(p, 0.62, 0.94, 40, 0.16, 8); doorR(p, 1, 0.4, 40, 0.2, 8); p.hip(0.04, 0.04, 1.06, 1, 53, 14, t.roof); doorL(p, 0.24, 1.88, 0, 0.36, 18); doorL(p, 1.38, 1.88, 0, 0.36, 18); for (const x of [0.2, 1.34]) p.poly([iso(x, 1.88, 22), iso(x + 0.44, 1.88, 22), iso(x + 0.44, 2.06, 16), iso(x, 2.06, 16)], t.base, t.dark); } // An upper floor, and two shops toward the street.
  },
  wall(p, _t, e) {
    if (e) { p.box(0, 0, 1, 1, 0, 28, TUFA); courses(p, 0, 0, 1, 1, 0, 28, 7); p.box(-0.04, -0.04, 1.08, 1.08, 28, 4, TUFA); return; }
    for (let k = 0; k < 4; k++) for (const [x, y] of k < 3 ? [[0.12 + k * 0.25, 0.12], [0.12, 0.12 + k * 0.25]] as const : [] as [number, number][]) stake(p, x, y);
    for (let k = 0; k < 4; k++) { stake(p, 0.88, 0.12 + k * 0.25); stake(p, 0.12 + k * 0.25, 0.88); }
    p.line([iso(0, 1, 12), iso(1, 1, 12), iso(1, 0, 12)], '#6d4f36', 2.5);
  },
  gate(p, t, e) {
    p.box(0, 0, 1, 1, 0, 38, e ? TUFA : TIMBER); if (e) courses(p, 0, 0, 1, 1, 0, 38, 7);
    p.poly([iso(0.2, 1, 0), iso(0.8, 1, 0), iso(0.8, 1, 24), iso(0.5, 1, 29), iso(0.2, 1, 24)], DARK); p.poly([iso(1, 0.8, 0), iso(1, 0.2, 0), iso(1, 0.2, 24), iso(1, 0.5, 29), iso(1, 0.8, 24)], '#241812');
    p.box(-0.06, -0.06, 1.12, 1.12, 37, 4, [t.base, t.dark, t.light]); p.hip(-0.1, -0.1, 1.2, 1.2, 41, 14, e ? t.roof : THATCH);
  },
  tower(p, t, e) {
    const h = 58 + e * 6; if (e < 2) for (const [x, y] of [[0.45, 0.45], [1.55, 0.45], [0.45, 1.55], [1.55, 1.55]] as const) p.post(x, y, 0, h, '#b98d60', '#6d4f36', 6);
    if (e < 2) { for (const k of [0.1, 0.5]) { p.line([iso(0.45, 1.55, h * k), iso(1.55, 1.55, h * (k + 0.4))], '#7a583b', 3); p.line([iso(1.55, 1.55, h * k), iso(1.55, 0.45, h * (k + 0.4))], '#5e432e', 3); } p.box(0.3, 0.3, 1.4, 1.4, h, 14, TIMBER); }
    else { p.box(0.25, 0.25, 1.5, 1.5, 0, 12, TUFA); p.box(0.38, 0.38, 1.24, 1.24, 12, h - 12, TUFA); courses(p, 0.38, 0.38, 1.24, 1.24, 12, h - 12); doorL(p, 0.82, 1.62, 12, 0.34, 18); doorL(p, 0.9, 1.62, 44, 0.16, 11); doorR(p, 1.62, 0.9, 40, 0.16, 11); p.box(0.28, 0.28, 1.44, 1.44, h, 14, e > 2 ? TUFA : TIMBER); if (e > 2) courses(p, 0.28, 0.28, 1.44, 1.44, h, 14, 7); }
    for (const [x, y] of [[0.36, 1.64], [1.64, 1.64], [1.64, 0.36]] as const) p.post(x, y, h + 14, 13, '#b98d60', '#6d4f36', 4); band(p, 0.28, 0.28, 1.44, 1.44, h + 3, 7, t);
    p.hip(0.14, 0.14, 1.72, 1.72, h + 26, 20, e ? t.roof : THATCH); flag(p, t, 1, 1, h + 38, 28);
  },
  mill(p, t, e) {
    for (const [x, y] of [[0.4, 0.4], [1.6, 0.4], [0.4, 1.6], [1, 1.6], [1.6, 1.6], [1.6, 1]] as const) p.box(x - 0.13, y - 0.13, 0.26, 0.26, 0, 11, e ? TUFA : TIMBER);
    const W = e > 1 ? t.wall : e ? WATTLE : TIMBER, h = 24 + e * 5; p.box(0.22, 0.22, 1.56, 1.56, 11, 4, TIMBER); p.box(0.3, 0.3, 1.4, 1.4, 15, h, W); if (e === 1) frame(p, 0.3, 0.3, 1.4, 1.4, 15, h);
    if (e > 1) { band(p, 0.3, 0.3, 1.4, 1.4, 15, 7, t); for (const q of [0.5, 0.95, 1.4]) { doorL(p, q, 1.7, 27, 0.1, 12); doorR(p, 1.7, q - 0.1, 27, 0.1, 12); } } else p.line([iso(0.3, 1.7, 15 + h - 4), iso(1.7, 1.7, 15 + h - 4), iso(1.7, 0.3, 15 + h - 4)], t.base, 4.5);
    p.gable(0.12, 0.12, 1.76, 1.76, 15 + h, 22, e ? t.roof : THATCH, W[1], 'x'); const [a, b] = iso(1.05, 1.86); p.line([[a - 6, b - 1], [a + 3, b - 16]], '#7a583b', 2.5); p.line([[a, b + 2], [a + 9, b - 13]], '#7a583b', 2.5); sack(p, 0.3, 1.95); sack(p, 0.55, 2); if (e > 2) for (const y of [0.45, 0.85, 1.25]) { const [c, d] = iso(1.98, y); p.poly([[c - 5, d], [c - 8, d - 9], [c - 4, d - 15], [c + 4, d - 15], [c + 8, d - 9], [c + 5, d]], '#b8603a', '#7a3a20'); p.dot(c, d - 15, 4, '#7a3a20', 1.8); } // Big jars for grain and oil.
  },
  lumberCamp(p, t, e) {
    p.tile(0.05, 0.05, 1.9, 1.9, '#a98d5f'); if (e > 1) { p.box(0.2, 0.22, 1.45, 0.25, 0, 27, TUFA); courses(p, 0.2, 0.22, 1.45, 0.25, 0, 27); }
    for (const [x, y] of [[0.25, 0.3], [1.6, 0.3], [0.25, 1.1], [1.6, 1.1]] as const) p.post(x, y, 0, 28, '#b98d60', '#6d4f36', 5); p.line([iso(0.2, 1.15, 27), iso(1.65, 1.15, 27)], t.base, 5); p.gable(0.08, 0.12, 1.7, 1.14, 29, 17, e ? t.roof : THATCH, TIMBER[1], 'x');
    for (const [i, z] of [[0, 0], [1, 0], [2, 0], [0.5, 9], [1.5, 9]] as const) { const q = iso(0.25, 1.35 + i * 0.22, z + 5), r = iso(1.35, 1.35 + i * 0.22, z + 5); p.line([q, r], '#8d6642', 10); p.dot(r[0], r[1], 5, '#e8c998'); p.dot(r[0], r[1], 2, '#b98f5c'); }
  },
  miningCamp(p, t, e) {
    p.tile(0.05, 0.05, 1.9, 1.9, '#9c9383'); const W = e > 1 ? TUFA : e ? WATTLE : TIMBER; p.box(0.2, 0.2, 1.1, 1.1, 0, 24, W); if (e > 1) courses(p, 0.2, 0.2, 1.1, 1.1, 0, 24); doorR(p, 1.3, 0.5, 0, 0.4, 17); p.line([iso(0.2, 1.3, 21), iso(1.3, 1.3, 21), iso(1.3, 0.2, 21)], t.base, 5); p.gable(0.06, 0.06, 1.38, 1.38, 24, 16, e ? t.roof : THATCH, W[0], 'y');
    if (e) for (const [x, y, z] of [[0.3, 1.72, 0], [0.62, 1.72, 0], [0.46, 1.72, 9]] as const) p.box(x - 0.14, y - 0.14, 0.28, 0.26, z, 9, TUFA);
    p.box(0.95, 1.4, 0.7, 0.4, 5, 10, TIMBER); const [a, b] = iso(1.3, 1.6, 15); for (const [x, y, c] of [[-10, 2, '#a9adb8'], [0, -3, '#f0b92e'], [9, 1, '#c8ccd5'], [2, 5, '#f7d15f']] as const) p.poly([[a + x - 6, b + y + 3], [a + x - 2, b + y - 6], [a + x + 5, b + y - 3], [a + x + 6, b + y + 3]], c); for (const x of [1.05, 1.55]) { const [q, r] = iso(x, 1.8, 3); p.dot(q, r, 5, '#4a3626'); p.dot(q, r, 1.8, '#c6a172'); }
  },
  road(p, _t, e) { // the site and the icon; finished roads are drawn as ground
    p.tile(0.04, 0.04, 0.92, 0.92, e > 1 ? '#8c8475' : '#8f7650'); p.tile(0.1, 0.1, 0.8, 0.8, e > 1 ? '#c3bbaa' : '#c0a477');
    for (const [x, y] of [[0.3, 0.32], [0.62, 0.28], [0.45, 0.6], [0.72, 0.66]] as const) { const [a, b] = iso(x, y); if (e > 1) p.dot(a, b, 5.5, '#a79f8e', 2.8); else p.dot(a, b, 2.6, '#a08860', 1.5); }
  },
  farm(p, t, e) {
    p.tile(0.05, 0.05, 2.9, 2.9, '#80603f'); if (e) p.line([iso(0.05, 1.5), iso(2.95, 1.5)], '#5b8fa8', 4);
    // Shoots in spring, gold in summer, stubble with sheaves in autumn, bare furrows in winter. The harvest itself is the same all year.
    const { crop, snow } = p; for (let i = 0; i < 8; i++) {
      const y = 0.32 + i * 0.34, bean = i % 4 === 3; p.line([iso(0.2, y), iso(2.8, y)], '#694b30', 4); p.line([iso(0.2, y - 0.09), iso(2.8, y - 0.09)], '#9b7850', 1.4); if (crop === 3) { if (snow) for (let k = 0; k < (snow > 1 ? 13 : 7); k++) { const [a, b] = iso(0.3 + ((k * 7 + i * 3) % 13) * 0.2, y - 0.14); p.dot(a + ((k * 5 + i) % 4) * 1.6, b, 4 + ((k * 3 + i * 5) % 5) * 1.5, '#f1f5fa', 1.8 + ((k + i) % 3) * 0.6); } continue; }
      for (let k = 0; k < 17; k++) { const [a, b] = iso(0.26 + k * 0.155, y - 0.05), j = ((k * 5 + i * 3) % 4) - 1.5; if (crop === 0) { p.line([[a - 1.8, b - 4 - j * 0.6], [a, b], [a + 1.8, b - 4.4]], bean ? '#4f8f45' : '#86b84e', 1.6); continue; } if (crop === 2 && !bean) { p.line([[a, b], [a + j * 0.5, b - 3]], '#c7a55a', 1.7); continue; } p.line([[a, b], [a - 1 + j, b - 9 - j]], bean ? '#5f9a55' : '#c9a238', 1.8); p.line([[a - 1 + j, b - 8 - j], [a - 0.4 + j * 1.4, b - 13 - j]], bean ? '#a6cf6a' : '#f3d874', bean ? 3.4 : 2.7); }
    }
    if (crop === 2) for (const [x, y] of [[0.8, 0.75], [2.1, 1.05], [1.3, 1.9], [2.4, 2.35]] as const) { const [a, b] = iso(x, y); p.dot(a + 3, b + 1, 8, '#1b233a40', 3); p.poly([[a - 6, b + 1], [a - 2, b - 9], [a - 6, b - 17], [a + 6, b - 17], [a + 2, b - 9], [a + 6, b + 1]], '#e0b84e'); p.line([[a - 3, b - 9], [a + 3, b - 9]], '#8a6428', 2.4); p.line([[a - 3, b - 1], [a - 1, b - 8]], '#f6dc84', 1.5); }
    for (const [x, y] of [[0.1, 2.9], [2.9, 2.9], [2.9, 0.1]] as const) { const [a, b] = iso(x, y); p.line([[a, b], [a, b - 13]], e > 1 ? '#c2ad86' : '#6d4f36', e > 1 ? 4 : 3); p.dot(a, b - 14, 2.6, t.base); }
  },
  barracks(p, t, e) {
    p.tile(0.05, 0.05, 2.9, 2.9, e > 2 ? '#c8b792' : '#b79a6a'); const tent = (x: number, y: number): void => { p.gable(x, y, 0.8, 0.9, 0, 26, ['#efe3c8', '#b7a582', '#fff6df'], '#d8c7a2', 'y'); doorL(p, x + 0.32, y + 0.9, 0, 0.16, 14); };
    const shield = (x: number, y: number, z: number): void => { const [a, b] = iso(x, y, z); if (t.square) { p.dot(a, b, 4, t.dark, 7.5); p.dot(a, b, 3, t.base, 6); p.line([[a, b - 5], [a, b + 5]], t.light, 1.6); } else { p.dot(a, b, 6, t.dark); p.dot(a, b, 4.6, t.base); p.dot(a, b, 1.8, t.light); } };
    if (e === 0) { for (let i = 0; i < 9; i++) { stake(p, 0.1 + i * 0.33, 0.1); stake(p, 0.1, 0.1 + i * 0.33); } tent(0.4, 0.45); tent(1.4, 0.45); }
    else {
      const W = e > 1 ? t.wall : WATTLE, h = 26 + e * 4; p.box(0.15, 0.15, 2.7, 0.95, 0, h, e > 1 ? t.wall : W); if (e === 1) frame(p, 0.15, 0.15, 2.7, 0.95, 0, h); else band(p, 0.15, 0.15, 2.7, 0.95, 0, 9, t);
      for (let i = 0; i < 3; i++) doorL(p, 0.42 + i * 0.86, 1.1, 0, 0.3, 19); for (let i = 0; i < 3; i++) shield(0.94 + i * 0.86, 1.1, h - 9); p.gable(0.03, 0.03, 2.94, 1.19, h, 20, t.roof, W[1], 'x');
      if (e > 1) { p.box(0.15, 1.2, 0.75, 1.5, 0, 24, t.wall); band(p, 0.15, 1.2, 0.75, 1.5, 0, 8, t); doorR(p, 0.9, 1.6, 0, 0.3, 17); p.gable(0.05, 1.12, 0.95, 1.7, 24, 14, t.roof, t.wall[0], 'y'); }
    }
    for (let i = e > 1 ? 1 : 0; i < 3; i++) { const [a, b] = iso(0.85 + i * 0.7, 2.05); p.line([[a, b], [a, b - 25]], '#6d4f36', 4); p.line([[a - 9, b - 17], [a + 9, b - 17]], '#6d4f36', 3); p.dot(a, b - 27, 4.4, '#d8c08a'); shield(0.85 + i * 0.7 + 0.07, 2.12, 13); }
    if (e > 2) { p.box(2.8, 0.15, 0.14, 2.8, 0, 13, TUFA); courses(p, 2.8, 0.15, 0.14, 2.8, 0, 13, 6); for (const x of [0.15, 1.95]) { p.box(x, 2.8, 0.95, 0.14, 0, 13, TUFA); courses(p, x, 2.8, 0.95, 0.14, 0, 13, 6); } } // A low wall instead of stakes.
    else for (let i = 0; i < 9; i++) { if (i < 3 || i > 5) stake(p, 0.2 + i * 0.33, 2.9, 11); stake(p, 2.9, 0.2 + i * 0.33, 11); } flag(p, t, 2.6, 2.55, 0, 58);
  },
  harbor(p, t, e) { // Any side may face the sea, so the quay runs all around. The jetties are painted apart, where the water is.
    p.box(0.04, 0.04, 2.92, 2.92, 0, 6, TUFA); courses(p, 0.04, 0.04, 2.92, 2.92, 0, 6, 6); p.poly([iso(0.2, 0.2, 6), iso(2.8, 0.2, 6), iso(2.8, 2.8, 6), iso(0.2, 2.8, 6)], '#c9b58c');
    const W = e > 1 ? t.wall : WATTLE, h = 24 + e * 4; p.box(0.3, 0.3, 2.3, 0.95, 6, h, W); if (e > 1) band(p, 0.3, 0.3, 2.3, 0.95, 6, 8, t); else frame(p, 0.3, 0.3, 2.3, 0.95, 6, h);
    // Open sheds, wide enough for a hull, as ships were laid up on land.
    for (let i = 0; i < 3; i++) { const x = 0.46 + i * 0.72; p.poly([iso(x, 1.25, 6), iso(x + 0.52, 1.25, 6), iso(x + 0.52, 1.25, 24), iso(x + 0.26, 1.25, 30), iso(x, 1.25, 24)], DARK); const [a, b] = iso(x + 0.26, 1.25, 8); p.poly([[a - 7, b - 6], [a, b + 2], [a + 7, b - 2], [a, b - 11]], '#9a6b41'); p.line([[a, b + 2], [a, b - 13]], '#4b2f1c', 2.2); }
    p.gable(0.18, 0.18, 2.54, 1.19, 6 + h, 20, e ? t.roof : THATCH, W[1], 'x');
    // A crane with a load on its rope, jars, timber, and posts to tie ships to.
    const [cx, cy] = iso(2.2, 2.1, 6); p.line([[cx - 9, cy + 2], [cx, cy - 46]], '#7a583b', 4); p.line([[cx + 9, cy + 2], [cx, cy - 46]], '#5e432e', 4); p.line([[cx, cy - 44], [cx + 22, cy - 56]], '#7a583b', 3.6); p.line([[cx + 21, cy - 55], [cx + 21, cy - 26]], '#3f2e22', 1.4); p.poly([[cx + 14, cy - 26], [cx + 28, cy - 26], [cx + 28, cy - 15], [cx + 14, cy - 15]], '#b98d60', '#5e432e');
    for (const [x, y] of [[0.5, 2.1], [0.72, 2.2], [0.5, 2.36], [0.75, 2.44], [0.98, 2.32]] as const) { const [a, b] = iso(x, y, 6); p.poly([[a - 3.6, b], [a - 5.2, b - 8], [a - 1.8, b - 13], [a + 1.8, b - 13], [a + 5.2, b - 8], [a + 3.6, b]], '#b8603a'); p.line([[a - 2.6, b - 2], [a - 3.6, b - 8]], '#e09a70', 1.5); p.dot(a, b - 13, 2.2, '#7a3a20', 1.3); }
    for (const [x, z] of [[1.3, 5], [1.42, 5], [1.36, 11]] as const) { const q = iso(x, 1.75, 6 + z), r = iso(x, 2.65, 6 + z); p.line([q, r], '#8d6642', 7); p.dot(r[0], r[1], 3.4, '#e8c998'); }
    for (const [x, y] of [[0.14, 2.86], [1.5, 2.86], [2.86, 2.86], [2.86, 1.5], [2.86, 0.14]] as const) p.post(x, y, 6, 11, '#8a6741', '#4d3726', 5.5); flag(p, t, 0.32, 1.75, 6, 62);
  },
  stable(p, t, e) { // Open stalls along the back, a fenced yard before them.
    p.tile(0.05, 0.05, 2.9, 2.9, '#a98d5f'); p.tile(0.35, 1.5, 2.3, 1.15, '#9a7c50'); const W = e > 1 ? t.wall : e ? WATTLE : TIMBER, h = 25 + e * 3; p.box(0.15, 0.15, 2.7, 1, 0, h, W); if (e === 1) frame(p, 0.15, 0.15, 2.7, 1, 0, h); else if (e > 1) band(p, 0.15, 0.15, 2.7, 1, 0, 8, t);
    for (let i = 0; i < 4; i++) { const x = 0.26 + i * 0.65; doorL(p, x, 1.15, 0, 0.5, 21); const [a, b] = iso(x + 0.27, 1.17, 9); if (i !== 2) muzzle(p, a, b + 2, ['#8f6a50', '#6e4c38', '', '#b08a68'][i]!); p.line([iso(x, 1.17, 8), iso(x + 0.5, 1.17, 8)], '#8a6741', 3); }
    p.gable(0.03, 0.03, 2.94, 1.28, h, 21, e ? t.roof : THATCH, W[1], 'x'); p.line([iso(0.15, 1.2, h - 1), iso(2.85, 1.2, h - 1)], t.base, 4);
    if (e > 1) { p.box(0.15, 1.3, 0.62, 0.8, 0, 22, t.wall); doorR(p, 0.77, 1.55, 0, 0.26, 15); p.gable(0.06, 1.22, 0.8, 0.98, 22, 12, t.roof, t.wall[0], 'y'); }
    if (e > 2) { p.box(0.95, 0.3, 0.7, 0.55, h + 12, 14, t.wall); doorL(p, 1.18, 0.85, h + 14, 0.24, 9); p.hip(0.86, 0.22, 0.88, 0.72, h + 26, 10, t.roof); } // A loft for the hay.
    steed(p, 1.75, 1.75, '#8f6a50'); steed(p, 1.25, 2.3, '#c4a184');
    const [a, b] = iso(2.45, 1.55); p.dot(a, b - 5, 12, '#d8b45a', 9); p.dot(a - 3, b - 9, 7, '#efd483', 5); p.line([[a - 7, b - 3], [a - 3, b - 12]], '#a5822f', 1.4); p.line([[a + 4, b - 1], [a + 6, b - 11]], '#a5822f', 1.4);
    p.box(2.05, 2.35, 0.55, 0.2, 0, 7, e > 1 ? TUFA : TIMBER); p.poly([iso(2.09, 2.38, 7), iso(2.56, 2.38, 7), iso(2.56, 2.52, 7), iso(2.09, 2.52, 7)], '#6fb0c9');
    const rail = (x: number, y: number, u: number, v: number): void => { for (const z of [6, 12]) p.line([iso(x, y, z), iso(u, v, z)], '#8a6741', 2.4); }; rail(0.12, 2.88, 1.2, 2.88); rail(1.95, 2.88, 2.88, 2.88); rail(2.88, 2.88, 2.88, 1.3); for (const [x, y] of [[0.12, 2.88], [0.66, 2.88], [1.2, 2.88], [1.95, 2.88], [2.42, 2.88], [2.88, 2.88], [2.88, 2.1], [2.88, 1.3]] as const) p.post(x, y, 0, 15, '#a98058', '#6d4f36', 4); flag(p, t, 0.3, 2.55, 0, 56);
  },
  workshop(p, t, e) { // Carpenters at work: a ram under its frame, a crane, beams, wheels and shavings.
    p.tile(0.05, 0.05, 2.9, 2.9, '#b09468'); for (let i = 0; i < 26; i++) { const [a, b] = iso(0.4 + ((i * 7) % 23) / 10, 1.4 + ((i * 11) % 14) / 10); p.line([[a - 2, b], [a + 2, b - 1.4]], i % 2 ? '#e8cf9c' : '#d3b078', 1.8); }
    const W = e > 1 ? t.wall : WATTLE, h = 29 + e * 3; p.box(0.15, 0.15, 1.1, 1.15, 0, h, W); if (e > 1) band(p, 0.15, 0.15, 1.1, 1.15, 0, 9, t); else frame(p, 0.15, 0.15, 1.1, 1.15, 0, h); doorL(p, 0.48, 1.3, 0, 0.42, 20);
    p.poly([iso(1.25, 0.2, 0), iso(2.8, 0.2, 0), iso(2.8, 0.2, h - 2), iso(1.25, 0.2, h - 2)], '#6d5138'); for (const [x, y] of [[1.4, 0.3], [2.75, 0.3], [2.75, 1.2]] as const) p.post(x, y, 0, h, '#b98d60', '#6d4f36', 5);
    { const [a, b] = iso(2, 0.8); p.line([[a - 20, b - 2], [a + 20, b - 12]], '#8d6642', 9); p.line([[a - 20, b - 5], [a + 20, b - 15]], '#b98f5c', 3); p.dot(a - 21, b - 2, 6, '#9aa0a8', 5.4); p.dot(a - 22, b - 3, 3, '#d6dce2', 2.6); for (const d of [-9, 10]) { p.dot(a + d, b + 3 - d * 0.25, 7, '#3f2d20'); p.dot(a + d, b + 3 - d * 0.25, 5.4, '#a07a50'); p.dot(a + d, b + 3 - d * 0.25, 1.8, '#3f2d20'); } }
    p.post(1.4, 1.25, 0, h, '#b98d60', '#6d4f36', 5); p.post(2.08, 1.25, 0, h, '#b98d60', '#6d4f36', 5); p.gable(0.02, 0.02, 2.92, 1.4, h, 22, t.roof, W[1], 'x'); p.line([iso(0.05, 1.4, h), iso(2.9, 1.4, h)], t.base, 4.5);
    for (const [y, z] of [[1.62, 0], [1.82, 0], [2.02, 0], [1.72, 8], [1.92, 8]] as const) { const q = iso(0.3, y, z + 4), r = iso(1.35, y, z + 4); p.line([q, r], '#a97c4f', 8); p.line([[q[0], q[1] - 2.4], [r[0], r[1] - 2.4]], '#d0a673', 2); p.poly([[r[0] - 3, r[1] - 4], [r[0] + 3, r[1] - 4], [r[0] + 3, r[1] + 4], [r[0] - 3, r[1] + 4]], '#ecd0a0'); }
    for (const [x, y] of [[0.5, 2.6], [0.95, 2.72]] as const) { const [a, b] = iso(x, y, 11); p.dot(a, b, 10, '#3f2d20', 11); p.dot(a, b, 8, '#a07a50', 9); p.line([[a - 7, b], [a + 7, b]], '#6d4f36', 2); p.line([[a, b - 8], [a, b + 8]], '#6d4f36', 2); p.dot(a, b, 2.4, '#3f2d20'); }
    const [a, b] = iso(2.2, 2.15); p.line([[a - 13, b + 5], [a, b - 58]], '#7a583b', 4.4); p.line([[a + 13, b + 5], [a, b - 58]], '#5e432e', 4.4); p.line([[a - 8, b - 20], [a + 8, b - 20]], '#6d4f36', 3); p.line([[a, b - 56], [a, b - 30]], '#3f2e22', 1.6); p.dot(a, b - 55, 4, '#8a5f12');
    p.box(1.9, 1.86, 0.6, 0.5, 0, 3, TIMBER); { const [c, d] = [a, b - 24]; p.poly([[c - 17, d + 2], [c + 15, d - 6], [c + 17, d - 1], [c - 15, d + 7]], '#c19262', '#6d4f36'); }
    if (e > 2) { const [c, d] = iso(2.62, 2.75); p.line([[c - 13, d], [c + 11, d - 6]], '#7a583b', 5); p.line([[c - 11, d], [c - 8, d - 14]], '#8a6741', 4); p.line([[c + 8, d - 5], [c + 6, d - 18]], '#8a6741', 4); p.line([[c - 12, d - 14], [c + 10, d - 19]], '#b98d60', 4); p.line([[c - 2, d - 16], [c + 9, d - 36]], '#6d4f36', 3); p.dot(c + 9, d - 37, 4, '#c8ccd5', 3); } // A catapult nears completion.
    flag(p, t, 0.25, 1.5, 0, 62);
  },
  market(p, t, e) { // An open square with stalls. Later a hall with columns around it, and the scales in the middle.
    p.tile(0.05, 0.05, 2.9, 2.9, e > 1 ? '#cbbb98' : e ? '#b59a6c' : '#a98d5f'); if (e > 1) for (let i = 1; i < 6; i++) { p.line([iso(0.05 + i * 0.48, 0.05), iso(0.05 + i * 0.48, 2.95)], '#8f7f5e55', 1.2); p.line([iso(0.05, 0.05 + i * 0.48), iso(2.95, 0.05 + i * 0.48)], '#8f7f5e55', 1.2); }
    if (e > 1) { const h = 30; p.box(0.12, 0.12, 2.76, 0.16, 0, h, t.wall); p.box(0.12, 0.28, 0.16, 2.5, 0, h, t.wall); band(p, 0.28, 0.12, 2.6, 0.16, 0, 8, t); for (let i = 0; i < 5; i++) p.post(0.62 + i * 0.56, 0.74, 0, h, '#fbf3df', '#b7a685', 5.5); for (let i = 0; i < 4; i++) p.post(0.74, 1.24 + i * 0.5, 0, h, '#fbf3df', '#b7a685', 5.5); p.gable(0.04, 0.04, 2.92, 0.84, h, 13, t.roof, t.wall[0], 'x'); p.gable(0.04, 0.6, 0.84, 2.34, h, 13, t.roof, t.wall[0], 'y'); p.line([iso(0.88, 0.88, h), iso(2.94, 0.88, h)], t.base, 3.6); p.line([iso(0.88, 0.88, h), iso(0.88, 2.92, h)], t.base, 3.6); }
    else { p.box(0.18, 0.18, 1.5, 0.75, 0, 21 + e * 4, e ? WATTLE : TIMBER); doorL(p, 0.75, 0.93, 0, 0.4, 17); p.gable(0.06, 0.06, 1.74, 1, 21 + e * 4, 18, e ? t.roof : THATCH, WATTLE[1], 'x'); }
    /** A table with goods under a cloth on four poles. */
    const stall = (x: number, y: number, c: string, d: string, goods: readonly string[]): void => {
      for (const [a, b] of [[0, 0], [0.8, 0]] as const) p.line([iso(x + a, y + b), iso(x + a, y + b, 27)], '#6d4f36', 2.4); p.box(x + 0.04, y + 0.2, 0.74, 0.32, 0, 9, TIMBER); goods.forEach((g, i) => { const [a, b] = iso(x + 0.14 + i * 0.18, y + 0.36, 9); p.dot(a, b - 2, 4.4, g, 3.4); p.dot(a - 1.2, b - 3.4, 1.6, '#ffffff66'); });
      for (const [a, b] of [[0, 0.62], [0.8, 0.62]] as const) p.line([iso(x + a, y + b), iso(x + a, y + b, 20)], '#6d4f36', 2.4);
      for (let i = 0; i < 4; i++) p.poly([iso(x - 0.05 + i * 0.225, y - 0.05, 28), iso(x - 0.05 + (i + 1) * 0.225, y - 0.05, 28), iso(x - 0.05 + (i + 1) * 0.225, y + 0.72, 20), iso(x - 0.05 + i * 0.225, y + 0.72, 20)], i % 2 ? c : d); p.line([iso(x - 0.05, y + 0.72, 19), iso(x + 0.85, y + 0.72, 19)], c, 2.6);
    };
    stall(e > 1 ? 1.15 : 1.85, e > 1 ? 1.12 : 0.3, t.base, '#f4ead2', ['#d8375f', '#e0a53a', '#d8375f', '#7fa34a']); stall(e > 1 ? 2.02 : 0.25, e > 1 ? 1.5 : 1.35, e ? '#d9a53c' : t.base, e ? '#fbf3df' : '#d8c49a', ['#c08a4a', '#a87a4c', '#c08a4a', '#8d6642']);
    { const [a, b] = iso(1.62, 1.92); p.box(1.42, 1.78, 0.4, 0.34, 0, 6, e > 1 ? LIMESTONE : TIMBER); p.line([[a, b - 4], [a, b - 31]], e ? '#b8863b' : '#6d4f36', 2.6); p.line([[a - 13, b - 27], [a + 13, b - 31]], e ? '#e6b95c' : '#8a6741', 2.4); for (const [q, r] of [[-13, -27], [13, -31]] as const) { p.line([[a + q - 5, b + r + 12], [a + q, b + r], [a + q + 5, b + r + 12]], '#5a4632', 1.2); p.dot(a + q, b + r + 13, 5.6, e ? '#e6b95c' : '#a8824a', 2.4); } }
    sack(p, 0.75, 2.55); sack(p, 1.02, 2.68); sack(p, 0.98, 2.42); if (e) { for (const [x, y] of [[2.45, 2.5], [2.68, 2.36], [2.62, 2.7]] as const) { const [a, b] = iso(x, y); p.poly([[a - 4, b - 14], [a - 5.4, b - 8], [a, b + 1], [a + 5.4, b - 8], [a + 4, b - 14]], '#c4714c', '#7e4229'); p.line([[a - 2.4, b - 17], [a + 2.4, b - 17]], '#d98a62', 3); } } else { const [a, b] = iso(2.4, 2.5); p.dot(a, b - 3, 8, '#a5794a', 5); p.dot(a, b - 5, 6, '#e0b052', 3.6); }
    if (e > 2) for (const [x, y, c] of [[1.9, 2.5, '#7a3f9b'], [2.05, 2.66, '#c9414f']] as const) { const [a, b] = iso(x, y); p.poly([[a - 8, b - 1], [a - 8, b - 6], [a + 6, b - 9], [a + 8, b - 3]], c); p.dot(a + 7, b - 6, 3, '#f4ead2'); } // Rolls of cloth from overseas.
    flag(p, t, 0.32, 2.82, 0, 54);
  },
  ...GREAT_PAINT,
  temple(p, t, e) { // Built the Italian way: a high platform, steps and deep columns only in front, and a wide low roof with painted clay on top.
    p.tile(0.05, 0.05, 2.9, 2.9, e > 1 ? '#cdbf9f' : '#b79a6a'); const base = e > 1 ? 16 : 12, H = e > 1 ? 42 : 34, W = e > 1 ? t.wall : WATTLE, z = base + H;
    p.box(0.32, 0.12, 2.36, 2.3, 0, base, TUFA); courses(p, 0.32, 0.12, 2.36, 2.3, 0, base, 8); for (let k = 0; k < 4; k++) p.box(0.85, 2.42 + k * 0.11, 1.3, 0.11, 0, base - (k + 1) * (base / 5), e > 1 ? LIMESTONE : TUFA);
    p.box(0.48, 0.25, 2.04, 1.2, base, H, W); if (e > 1) band(p, 0.48, 0.25, 2.04, 1.2, base, 8, t); else frame(p, 0.48, 0.25, 2.04, 1.2, base, H);
    doorL(p, 1.24, 1.45, base, 0.52, 27, '#4a2c1c'); { const [a, b] = iso(1.5, 1.47, base + 11); p.dot(a, b, 6, '#ffcf6a55', 9); p.line([[a, b + 7], [a, b - 5]], '#e7d6ac', 4); p.dot(a, b - 8, 2.8, '#e7d6ac'); } // The god's figure glows inside.
    const [c, d] = e > 1 ? ['#fbf3df', '#b7a685'] as const : ['#c4574a', '#7e332a'] as const; for (const y of [1.78, 2.24]) for (let i = 0; i < 4; i++) { const x = 0.56 + i * 0.627; p.post(x, y, base, H, c, d, e > 1 ? 7 : 6); const [a, b] = iso(x, y, z); p.line([[a - 5.4, b], [a + 5.4, b]], e > 1 ? '#fffaf0' : '#e9d3a4', 3); }
    p.line([iso(0.4, 2.36, z + 1), iso(2.6, 2.36, z + 1)], t.base, 6); p.line([iso(0.4, 2.36, z + 4), iso(2.6, 2.36, z + 4)], t.light, 1.6); p.gable(0.24, 0.1, 2.52, 2.38, z + 3, e > 1 ? 30 : 26, t.roof, e > 1 ? '#f7ecd2' : '#e3cda0', 'y');
    const top = z + 3 + (e > 1 ? 30 : 26), [a, b] = iso(1.5, 2.48, z + 13); p.dot(a, b, 7, t.base); p.dot(a, b, 4.6, t.light); p.dot(a, b, 1.8, t.dark); for (const [x, k] of [[0.26, z + 4], [1.5, top], [2.74, z + 4]] as const) { const [q, r] = iso(x, 2.48, k); p.poly([[q - 5, r + 1], [q - 6, r - 7], [q, r - 12], [q + 6, r - 7], [q + 5, r + 1]], '#e6b95c', '#8a5f12'); p.dot(q, r - 5, 2, '#a3402c'); }
    if (e > 2) for (const k of [0.75, 1.5, 2.1]) { const [q, r] = iso(1.5, k, top); p.dot(q, r - 3, 3, '#e6b95c'); p.line([[q, r - 4], [q, r - 9]], '#e6b95c', 2); }
    // The altar stands in the open, before the steps.
    p.box(2.38, 2.5, 0.36, 0.34, 0, 10, e > 1 ? LIMESTONE : TUFA); { const [q, r] = iso(2.56, 2.67, 10); p.poly([[q - 5, r + 1], [q - 2, r - 11], [q + 1, r - 5], [q + 3, r - 9], [q + 5, r + 1]], '#ff8a3d'); p.poly([[q - 2, r + 1], [q, r - 6], [q + 2, r + 1]], '#ffe08a'); } flag(p, t, 0.3, 2.72, 0, 54);
  },
};
export const buildingSprite = (type: BuildingType, owner: PlayerId, era = 0, badges = 0, snow = 0, crop = 1): Sprite => { const s = BUILDINGS[type].size; return sprite(`${type}/${owner}/${era}/${badges}/${snow}/${type === 'farm' ? crop : ''}`, s * 64 + 80, s * 32 + 150, s * 32 + 16, 138, p => { p.snow = snow; p.crop = crop; if (s > 1 && type !== 'farm') p.poly([iso(0.2, s - 0.1), iso(s, s), iso(s + s * 0.22, s * 0.45), iso(s * 0.75 + 0.4, -0.2), iso(0.2, 0.2)], '#1b233a45'); PAINT[type](p, TEAMS[owner], era); for (let i = 0; i < badges; i++) { const [a, b] = iso(s - 0.1, s - 0.12 - i * 0.4); p.line([[a, b], [a, b - 26]], '#4d3b30', 2.2); p.dot(a, b - 28, 5.5, '#8a5f12'); p.dot(a, b - 28, 4.2, '#f0b92e'); p.dot(a - 1.2, b - 29.2, 1.4, '#ffe9b0'); }; }); };

/** A mountain top. `size` 0 is a boulder at the foot, 2 a peak in the middle of a range, and `snow` caps it. */
export const peakSprite = (size: number, variant: number, snow: number): Sprite => sprite(`peak${size}/${variant}/${snow}`, 170, 140, 80, 105, p => {
  const h = [17, 42, 72][size]! + variant * [2, 6, 9][size]!, w = [19, 46, 70][size]!, lean = [-0.16, 0.1, 0.24, -0.04][variant]! * w, foot = w * 0.42;
  p.dot(5, 3, w * 1.02, '#1b233a33', foot);
  const top: Pt = [lean, -h], left: Pt = [-w, 0], right: Pt = [w, 0], low: Pt = [w * 0.12, foot], mid: Pt = [lean * 0.4 + w * 0.05, -h * 0.42];
  p.poly([left, [-w * 0.55, -h * 0.5], top, mid, low], '#a39a8a'); p.poly([top, [w * 0.5 + lean * 0.5, -h * 0.55], right, low, mid], '#6f685e');
  p.poly([left, [-w * 0.55, -h * 0.5], [-w * 0.3, -h * 0.36], [-w * 0.42, foot * 0.4]], '#b8af9d'); p.poly([[w * 0.5 + lean * 0.5, -h * 0.55], right, [w * 0.45, foot * 0.35], [w * 0.36, -h * 0.25]], '#5b554d');
  if (size) { p.line([[-w * 0.2, -h * 0.3], [-w * 0.12, foot * 0.5]], '#8a8274', 1.6); p.line([[w * 0.3, -h * 0.3], [w * 0.28, foot * 0.2]], '#4f4a43', 1.6); }
  if (snow > 1) { p.poly([top, [lean * 0.2 - w * 0.52, -h * 0.42], [-w * 0.74, -h * 0.16], [-w * 0.44, -h * 0.26], [-w * 0.3, -h * 0.02], [-w * 0.14, -h * 0.3], [w * 0.04, -h * 0.08], mid], '#f3f7fb'); p.poly([top, mid, [w * 0.16, -h * 0.18], [w * 0.3, -h * 0.36], [w * 0.46, -h * 0.2], [w * 0.52 + lean * 0.4, -h * 0.5]], '#c3d1e2'); }
  else if (snow && size) { p.poly([top, [lean - w * 0.3, -h * 0.7], [lean - w * 0.16, -h * 0.63], [lean - w * 0.05, -h * 0.72], [lean * 0.7, -h * 0.6]], '#f7fafd'); p.poly([top, [lean * 0.7, -h * 0.6], [lean + w * 0.1, -h * 0.7], [lean + w * 0.22, -h * 0.72]], '#c9d6e6'); }
});
