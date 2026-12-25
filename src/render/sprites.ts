import { BUILDINGS } from '../sim/data';
import type { BuildingType, NodeType, PlayerId, ResourceKind, UnitType } from '../sim/types';
import { iso } from './camera';
import { Pen, type Tones } from './pen';

export interface Team { base: string; dark: string; light: string }
export const TEAMS: Record<PlayerId, Team> = { 0: { base: '#3f6fd1', dark: '#274a94', light: '#8fb4f5' }, 1: { base: '#d1553a', dark: '#8d3322', light: '#f59c7d' } };
export const RESOURCE_COLOR: Record<ResourceKind, string> = { food: '#d8375f', wood: '#a87a4c', gold: '#f0b92e', stone: '#a9adb8' };
const PLASTER: Tones = ['#f1e6cf', '#bfae92', '#e6d9bd'], TIMBER: Tones = ['#b98d60', '#825f41', '#a37a52'], STONE: Tones = ['#bcb8ae', '#87847d', '#d0ccc2'], SLATE: Tones = ['#7d7f92', '#585a6d', '#9c9eb0'];

export interface Sprite { canvas: HTMLCanvasElement; width: number; height: number; ox: number; oy: number; bounds: [number, number, number, number] }
const cache = new Map<string, Sprite>();
function sprite(key: string, width: number, height: number, ox: number, oy: number, draw: (p: Pen) => void): Sprite {
  const hit = cache.get(key); if (hit) return hit;
  const canvas = document.createElement('canvas'); canvas.width = width * 2; canvas.height = height * 2;
  const g = canvas.getContext('2d', { willReadFrequently: true })!; g.scale(2, 2); g.translate(ox, oy); draw(new Pen(g));
  const d = g.getImageData(0, 0, canvas.width, canvas.height).data; let x0 = canvas.width, x1 = 0, y0 = canvas.height, y1 = 0;
  for (let y = 0; y < canvas.height; y += 2) for (let x = 0; x < canvas.width; x += 2) if (d[(y * canvas.width + x) * 4 + 3]! > 120) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const s: Sprite = { canvas, width, height, ox, oy, bounds: [x0, y0, x1 - x0 + 2, y1 - y0 + 2] }; cache.set(key, s); return s;
}
const THATCH: Tones = ['#cf9f55', '#9a713a', '#e8c37e'], SHINGLE: Tones = ['#a8694a', '#784633', '#c98d6b'], HIDE: Tones = ['#c9a77c', '#92724f', '#dcc09a'], BRICK: Tones = ['#b56a52', '#7f4638', '#c98570'], CONCRETE: Tones = ['#b9bdc6', '#828793', '#d2d6dd'], PANEL: Tones = ['#eef2f7', '#aeb8c9', '#ffffff'], STEEL: Tones = ['#8b93a3', '#5c6373', '#a9b1c0'];
/** One material and one roof per era: Ember, Timber, Stone, Iron, Powder, Engine, Signal. */
const WALLS = [HIDE, TIMBER, PLASTER, STONE, BRICK, CONCRETE, PANEL] as const, COMMON = [THATCH, THATCH, SHINGLE, SLATE, SLATE, STEEL, PANEL] as const, GLOW = '#7df5e4';
const roof = (t: Team): Tones => [t.base, t.dark, t.light];
function frame(p: Pen, x: number, y: number, w: number, d: number, z: number, h: number): void { // timber framing on both visible walls
  for (let i = 0; i <= 3; i++) { p.line([iso(x + (w * i) / 3, y + d, z), iso(x + (w * i) / 3, y + d, z + h)], '#7a583b', 2.5); if (i % 3 === 0) p.line([iso(x + w, y + (d * i) / 3, z), iso(x + w, y + (d * i) / 3, z + h)], '#5e432e', 2.5); }
  p.line([iso(x, y + d, z + h / 2), iso(x + w, y + d, z + h / 2), iso(x + w, y, z + h / 2)], '#7a583b', 2);
}
const stake = (p: Pen, x: number, y: number): void => { const [a, b] = iso(x, y); p.poly([[a - 4, b], [a - 4, b - 20], [a, b - 27], [a + 4, b - 20], [a + 4, b]], '#a98058'); p.poly([[a, b], [a, b - 27], [a + 4, b - 20], [a + 4, b]], '#7d5b3e'); };
const door = (p: Pen, x: number, y: number, z: number, w = 0.45, h = 20): void => p.poly([iso(x, y + w, z), iso(x, y, z), iso(x, y, z + h), iso(x, y + w, z + h)], '#35251d');
const win = (p: Pen, x: number, y: number, z: number, w = 0.3, h = 10, lit = '#ffd98a'): void => p.poly([iso(x, y, z), iso(x + w, y, z), iso(x + w, y, z + h), iso(x, y, z + h)], lit, '#5b5148');
/** Roof for any era: pitched until Powder, then flat with a parapet, then a lit canopy. */
function cap(p: Pen, x: number, y: number, w: number, d: number, z: number, h: number, c: Tones, e: number, t: Team): void {
  if (e < 5) return p.hip(x, y, w, d, z, h, c);
  if (e === 5) { p.box(x, y, w, d, z, 6, roof(t)); p.tile(0, 0, 0, 0, null); p.poly([iso(x + 0.15, y + 0.15, z + 6), iso(x + w - 0.15, y + 0.15, z + 6), iso(x + w - 0.15, y + d - 0.15, z + 6), iso(x + 0.15, y + d - 0.15, z + 6)], '#6d7482'); p.box(x + w * 0.55, y + d * 0.3, w * 0.22, d * 0.22, z + 6, 9, STEEL); return; }
  p.box(x, y, w, d, z, 4, roof(t)); p.line([iso(x, y + d, z + 2), iso(x + w, y + d, z + 2), iso(x + w, y, z + 2)], GLOW, 2); p.hip(x + 0.12, y + 0.12, w - 0.24, d - 0.24, z + 4, h * 0.45, PANEL);
}
const chimney = (p: Pen, x: number, y: number, z: number, h: number): void => { p.drum(x, y, 0.13, z, h, BRICK); const [a, b] = iso(x, y, z + h); for (const [i, r] of [[1, 5], [2, 7], [3, 9]] as const) p.dot(a + i * 5, b - i * 9, r, `rgba(120,120,132,${0.5 - i * 0.12})`); };
const PAINT: Record<BuildingType, (p: Pen, t: Team, era: number) => void> = {
  townCenter(p, t, e) {
    if (e === 0) {
      p.poly([iso(0.2, 0.2), iso(3.8, 0.2), iso(3.8, 3.8), iso(0.2, 3.8)], '#b79a6a'); p.cone(1.7, 1.7, 1.5, 0, 84, HIDE[2], HIDE[1]); const [a, b] = iso(1.7, 1.7, 84); for (const d of [-9, -2, 7]) p.line([[a, b + 6], [a + d, b - 14]], '#6d4f36', 3);
      const [c, f] = iso(1.7, 1.7); p.poly([[c + 8, f + 32], [c + 22, f - 6], [c + 34, f + 27]], '#35251d'); p.line([[c - 56, f + 18], [c - 30, f - 16]], t.base, 5); p.line([[c + 32, f - 16], [c + 58, f + 14]], t.dark, 5);
      const [x, y] = iso(3.35, 3.35); for (let i = 0; i < 7; i++) p.dot(x + Math.cos(i * 0.9) * 13, y + Math.sin(i * 0.9) * 7, 4, i % 2 ? '#a7a5a0' : '#85837f', 3); p.poly([[x - 7, y + 2], [x - 2, y - 18], [x + 2, y - 9], [x + 5, y - 15], [x + 8, y + 2]], '#ff8a3d'); p.poly([[x - 3, y + 2], [x, y - 9], [x + 4, y + 2]], '#ffe08a'); p.banner(0.4, 3.5, 0, 56, t.base, t.light); return;
    }
    const k = Math.min(2, e - 1), W = WALLS[e]!, S = e > 3 ? W : STONE, turret = (x: number, y: number, h: number): void => { p.drum(x, y, 0.34, 0, h, S); if (e < 5) p.cone(x, y, 0.44, h, 26, t.light, t.dark); else { p.drum(x, y, 0.38, h, 5, roof(t)); if (e === 6) { const [a, b] = iso(x, y, h + 5); p.line([[a, b], [a, b - 24]], '#aeb8c9', 2); p.dot(a, b - 26, 3.5, GLOW); } } };
    p.box(0.1, 0.1, 3.8, 3.8, 0, 6, e > 4 ? CONCRETE : STONE); if (k > 1) turret(0.55, 0.55, 62);
    const lit = e === 6 ? GLOW : '#ffd98a'; p.box(0.5, 0.5, 3, 3, 6, 26, e === 2 ? STONE : W); door(p, 3.5, 1.7, 6, 0.6, 22); for (const x of [0.9, 1.7, 2.5]) win(p, x, 3.5, 14, 0.3, 12, lit); if (e > 3) for (const y of [0.7, 2.7]) p.poly([iso(3.5, y + 0.3, 14), iso(3.5, y, 14), iso(3.5, y, 26), iso(3.5, y + 0.3, 26)], lit);
    cap(p, 0.3, 0.3, 3.4, 3.4, 31, 26, e > 1 ? roof(t) : THATCH, e, t); if (e === 1) p.line([iso(0.3, 3.7, 31), iso(3.7, 3.7, 31), iso(3.7, 0.3, 31)], t.base, 5);
    const h = [26, 32, 38, 52, 60, 58][e - 1]!, z = e > 4 ? 36 : 44; p.box(1.35, 1.35, 1.3, 1.3, z, h, e === 1 || e === 2 ? PLASTER : W); if (e < 3) frame(p, 1.35, 1.35, 1.3, 1.3, z, h);
    if (e === 4) { const [a, b] = iso(1.95, 2.65, z + h - 14); p.dot(a, b, 8, '#f7f2e4', 9); p.line([[a, b - 6], [a, b], [a + 4, b + 2]], '#35251d', 1.8); } if (e > 4) for (let i = 0; i < 3; i++) for (const x of [1.5, 1.9, 2.3]) win(p, x, 2.65, z + 8 + i * 16, 0.2, 8, lit);
    cap(p, 1.15, 1.15, 1.7, 1.7, z + h - 1, 28, roof(t), e, t); if (e > 3 && e < 6) { chimney(p, 0.8, 2.9, 34, 34); if (e === 5) chimney(p, 1.2, 3.1, 34, 30); }
    if (e === 6) { const [a, b] = iso(2, 2, z + h + 12); p.line([[a, b], [a, b - 34]], '#dfe6f0', 3); p.dot(a, b - 36, 5, GLOW); p.g.strokeStyle = GLOW; p.g.lineWidth = 2; for (const q of [12, 19]) { p.g.beginPath(); p.g.ellipse(a, b - 20, q, q * 0.36, 0, 0, 7); p.g.stroke(); } }
    if (k) { turret(3.45, 0.55, 48 + k * 6); turret(0.55, 3.45, 48 + k * 6); } if (k > 1) turret(3.45, 3.45, 50); else { p.banner(0.5, 3.6, 6, 54 + k * 20, t.base, t.light); p.banner(3.6, 0.5, 6, 54 + k * 20, t.base, t.light); }
  },
  house(p, t, e) {
    if (e === 0) { p.cone(1, 1, 0.82, 0, 50, HIDE[2], HIDE[1]); const [a, b] = iso(1, 1); p.poly([[a + 4, b + 17], [a + 12, b - 6], [a + 20, b + 13]], '#35251d'); p.line([[a - 30, b + 10], [a - 15, b - 13]], t.base, 4); for (const d of [-6, 5]) p.line([[a, b - 46], [a + d, b - 60]], '#6d4f36', 2.5); return; }
    if (e === 6) { p.drum(1, 1, 0.74, 0, 14, PANEL); const [a, b] = iso(1, 1, 14), g = p.g, f = g.createLinearGradient(a - 33, 0, a + 33, 0); f.addColorStop(0, '#ffffff'); f.addColorStop(1, '#9fb0c8'); g.fillStyle = f; g.beginPath(); g.ellipse(a, b, 33, 30, 0, Math.PI, 0); g.ellipse(a, b, 33, 16.5, 0, 0, Math.PI); g.fill(); g.strokeStyle = GLOW; g.lineWidth = 2; g.beginPath(); g.ellipse(a, b + 2, 33, 16.5, 0, 0.1, 3.04); g.stroke(); p.dot(a + 12, b + 1, 6, '#2b3550', 8); p.dot(a, b - 30, 4, t.base); return; }
    const W = WALLS[e]!, h = [0, 20, 25, 30, 32, 42][e]!; if (e > 1) p.box(0.22, 0.22, 1.56, 1.56, 0, 4, STONE); p.box(0.3, 0.3, 1.4, 1.4, 0, h, W); if (e === 2) frame(p, 0.3, 0.3, 1.4, 1.4, 0, 25); door(p, 1.7, 0.75, 0, 0.35, 16); if (e > 1) win(p, 0.7, 1.7, 10, 0.35, 9); if (e > 3) win(p, 1.2, 1.7, 10, 0.3, 9); if (e === 5) { win(p, 0.6, 1.7, 26, 0.35, 9); win(p, 1.15, 1.7, 26, 0.35, 9); }
    cap(p, 0.12, 0.12, 1.76, 1.76, h - 1, 30, COMMON[e]!, e, t); if (e < 5) p.box(0.5, 0.55, 0.25, 0.25, h + 12, 20, [t.base, t.dark, t.light]); if (e === 4) chimney(p, 1.35, 0.6, h + 8, 22);
  },
  wall(p, _t, e) {
    if (e > 1) { p.box(0, 0, 1, 1, 0, 34, CONCRETE); p.box(-0.03, -0.03, 1.06, 1.06, 34, 5, STEEL); p.line([iso(0, 1, 18), iso(1, 1, 18), iso(1, 0, 18)], '#6d7482', 2.5); return; }
    if (e) { p.box(0, 0, 1, 1, 0, 26, STONE); for (const [x, y] of [[0, 0], [0.66, 0], [0, 0.66], [0.66, 0.66]] as const) p.box(x, y, 0.34, 0.34, 26, 7, STONE); p.line([iso(0, 1, 13), iso(1, 1, 13), iso(1, 0, 13)], '#8f8b82', 1.2); return; }
    for (let k = 0; k < 4; k++) for (const [x, y] of k < 3 ? [[0.12 + k * 0.25, 0.12], [0.12, 0.12 + k * 0.25]] as const : [] as [number, number][]) stake(p, x, y);
    for (let k = 0; k < 4; k++) { stake(p, 0.88, 0.12 + k * 0.25); stake(p, 0.12 + k * 0.25, 0.88); }
    p.line([iso(0, 1, 12), iso(1, 1, 12), iso(1, 0, 12)], '#6d4f36', 2.5);
  },
  gate(p, t, e) {
    const W = [TIMBER, STONE, CONCRETE][e]!; p.box(0, 0, 1, 1, 0, 36, W);
    p.poly([iso(0.2, 1, 0), iso(0.8, 1, 0), iso(0.8, 1, 22), iso(0.5, 1, 28), iso(0.2, 1, 22)], '#35251d'); p.poly([iso(1, 0.8, 0), iso(1, 0.2, 0), iso(1, 0.2, 22), iso(1, 0.5, 28), iso(1, 0.8, 22)], '#241812');
    p.box(-0.06, -0.06, 1.12, 1.12, 34, 6, [t.base, t.dark, t.light]); if (e) for (const [x, y] of [[0, 0], [0.66, 0], [0, 0.66], [0.66, 0.66]] as const) p.box(x, y, 0.34, 0.34, 40, 7, STONE);
  },
  tower(p, t, e) {
    const W = e < 4 ? STONE : WALLS[e]!, h = 62 + Math.max(0, e - 2) * 5, z = h + 4, [a, b] = iso(1, 1);
    p.drum(1, 1, 0.62, 0, 8, e > 4 ? CONCRETE : STONE); p.drum(1, 1, 0.46 + (e > 2 ? 0.05 : 0), 6, h, W); for (const [x, y] of [[-8, -28], [8, -46]] as const) { p.g.fillStyle = e === 6 ? GLOW : '#2b2830'; p.g.fillRect(a + x, b + y, 4, 11); }
    p.drum(1, 1, 0.64, z, 12, e < 3 ? TIMBER : W); if (e < 5) return p.cone(1, 1, 0.7, z + 12, 32, t.light, t.dark);
    p.drum(1, 1, 0.5, z + 12, 8, roof(t)); const top = b - z - 22; if (e === 5) { p.line([[a, top], [a + 30, top - 8]], '#3f4553', 6); p.line([[a - 4, top + 4], [a + 26, top - 3]], '#5c6373', 4); p.dot(a, top + 1, 8, '#5c6373'); } else { p.line([[a, top + 4], [a, top - 22]], '#dfe6f0', 4); p.dot(a, top - 26, 7, GLOW); p.dot(a - 2, top - 28, 2.5, '#ffffff'); }
  },
  mill(p, t, e) {
    if (e > 1) p.drum(1, 1, 0.66, 0, 6 + Math.min(e, 4) * 4, STONE); p.drum(1, 1, 0.55, 0, 44, WALLS[e]!); const [a, b] = iso(1, 1, 44), g = p.g, f = g.createLinearGradient(a - 28, 0, a + 28, 0); f.addColorStop(0, t.light); f.addColorStop(0.4, t.base); f.addColorStop(1, t.dark); g.fillStyle = f; g.beginPath(); g.moveTo(a - 29, b); g.quadraticCurveTo(a - 12, b - 24, a, b - 30); g.quadraticCurveTo(a + 12, b - 24, a + 29, b); g.ellipse(a, b, 29, 14, 0, 0, Math.PI); g.fill();
    if (e === 5) chimney(p, 1.5, 1.7, 0, 46); const h: [number, number] = [a - 10, b - 4]; for (const [x, y] of [[26, 14], [-14, 26], [-26, -14], [14, -26]] as const) { p.line([h, [h[0] + x, h[1] + y]], '#5e432e', 2.5); p.poly([[h[0] + x * 0.3, h[1] + y * 0.3], [h[0] + x, h[1] + y], [h[0] + x - y * 0.32, h[1] + y + x * 0.32], [h[0] + x * 0.3 - y * 0.32, h[1] + y * 0.3 + x * 0.32]], e === 6 ? '#dffcf7' : '#f7eeda', e === 6 ? GLOW : '#a08c6c'); } p.dot(h[0], h[1], 3.5, '#5e432e');
  },
  lumberCamp(p, t, e) {
    p.tile(0.05, 0.05, 1.9, 1.9, '#a98d5f'); for (const [x, y] of [[0.3, 0.3], [1.5, 0.3], [0.3, 1.1], [1.5, 1.1]] as const) p.line([iso(x, y), iso(x, y, 30)], '#6d4f36', 4); if (e > 1) p.box(0.25, 0.25, 1.35, 0.35, 0, 28, WALLS[e]!); cap(p, 0.1, 0.1, 1.65, 1.2, 29, 20, roof(t), e, t); if (e === 5) chimney(p, 0.4, 0.4, 30, 30);
    for (const [i, z] of [[0, 0], [1, 0], [2, 0], [0.5, 9], [1.5, 9]] as const) { const q = iso(0.25, 1.35 + i * 0.22, z + 5), r = iso(1.35, 1.35 + i * 0.22, z + 5); p.line([q, r], '#8d6642', 10); p.dot(r[0], r[1], 5, '#e8c998'); p.dot(r[0], r[1], 2, '#b98f5c'); }
  },
  miningCamp(p, t, e) {
    p.tile(0.05, 0.05, 1.9, 1.9, '#9c9383'); p.box(0.2, 0.2, 1.1, 1.1, 0, 24, WALLS[e]!); door(p, 1.3, 0.5, 0, 0.4, 17); cap(p, 0.05, 0.05, 1.4, 1.4, 23, 20, roof(t), e, t); if (e > 4) { const [x, y] = iso(0.6, 0.6, 30); p.line([[x - 12, y], [x, y - 40], [x + 12, y]], e === 6 ? '#dfe6f0' : '#5c6373', 3); p.line([[x - 7, y - 16], [x + 7, y - 16]], '#5c6373', 2); p.dot(x, y - 40, 5, e === 6 ? GLOW : '#a9b1c0'); }
    p.box(0.95, 1.4, 0.7, 0.4, 5, 10, TIMBER); const [a, b] = iso(1.3, 1.6, 15); for (const [x, y, c] of [[-10, 2, '#a9adb8'], [0, -3, '#f0b92e'], [9, 1, '#c8ccd5'], [2, 5, '#f7d15f']] as const) p.poly([[a + x - 6, b + y + 3], [a + x - 2, b + y - 6], [a + x + 5, b + y - 3], [a + x + 6, b + y + 3]], c); for (const x of [1.05, 1.55]) { const [q, r] = iso(x, 1.8, 3); p.dot(q, r, 5, '#4a3626'); p.dot(q, r, 1.8, '#c6a172'); }
  },
  farm(p, t, e) {
    p.tile(0.05, 0.05, 2.9, 2.9, '#8a6643');
    for (let i = 0; i < 8; i++) { const y = 0.32 + i * 0.34; p.line([iso(0.2, y), iso(2.8, y)], '#694b30', 4); for (let k = 0; k < 13; k++) { const [a, b] = iso(0.3 + k * 0.2, y - 0.05); p.line([[a, b], [a - 1, b - 8]], i % 4 === 3 ? '#5f9a55' : '#d6b545', 2); p.dot(a - 1, b - 9, 1.9, i % 4 === 3 ? '#a6cf6a' : '#f6de7c', 2.6); } }
    for (const [x, y] of [[0.1, 2.9], [2.9, 2.9], [2.9, 0.1]] as const) { const [a, b] = iso(x, y); p.line([[a, b], [a, b - 13]], e > 1 ? '#a9a59b' : '#6d4f36', e > 1 ? 4 : 3); p.dot(a, b - 14, 2.6, t.base); } if (e > 4) { const [a, b] = iso(1.5, 2.2); p.dot(a - 9, b - 3, 7, '#2f3440'); p.dot(a + 10, b - 1, 4.5, '#2f3440'); p.poly([[a - 12, b - 6], [a + 14, b - 4], [a + 12, b - 13], [a - 1, b - 14], [a - 2, b - 22], [a - 13, b - 23]], e === 6 ? '#eef2f7' : t.base); p.dot(a - 9, b - 3, 2.5, e === 6 ? GLOW : '#a9b1c0'); }
  },
  barracks(p, t, e) {
    p.box(0.1, 0.1, 2.8, 2.8, 0, 5, STONE); p.box(0.3, 0.3, 2.4, 1.3, 5, 30, e === 2 ? STONE : WALLS[e]!); if (e > 3) for (const x of [0.6, 1.2, 1.8]) win(p, x, 1.6, 16, 0.3, 9, e === 6 ? GLOW : '#ffd98a'); door(p, 2.7, 0.7, 5, 0.5, 22); cap(p, 0.15, 0.15, 2.7, 1.6, 34, 28, roof(t), e, t); if (e > 1) { const h = 16 + Math.min(3, e - 1) * 12; p.box(0.3, 0.3, 0.8, 0.8, 34, h, WALLS[e]!); cap(p, 0.18, 0.18, 1.04, 1.04, 33 + h, 22, SLATE, e, t); }
    for (let i = 0; i < 3; i++) { const [a, b] = iso(0.7 + i * 0.7, 2.3, 5); p.line([[a, b], [a, b - 24]], '#6d4f36', 3); p.line([[a - 9, b - 15], [a + 9, b - 15]], '#6d4f36', 3); p.dot(a, b - 26, 5, '#d8c08a'); } p.banner(2.7, 2.7, 5, 46, t.base, t.light);
  },
};
export const buildingSprite = (type: BuildingType, owner: PlayerId, era = 0, badges = 0): Sprite => { const s = BUILDINGS[type].size; return sprite(`${type}/${owner}/${era}/${badges}`, s * 64 + 80, s * 32 + 150, s * 32 + 16, 138, p => { if (s > 1 && type !== 'farm') p.poly([iso(0.2, s - 0.1), iso(s, s), iso(s + s * 0.22, s * 0.45), iso(s * 0.75 + 0.4, -0.2), iso(0.2, 0.2)], '#1b233a45'); PAINT[type](p, TEAMS[owner], era); for (let i = 0; i < badges; i++) p.banner(s - 0.1, s - 0.1 - i * 0.45, 0, 38, '#f0b92e', '#ffe39a'); }); };

export const nodeSprite = (type: NodeType, variant: number): Sprite => sprite(`${type}${variant}`, 90, 100, 40, 80, p => {
  p.dot(9, 2, 21, '#1b233a40', 9);
  if (type === 'tree') {
    p.line([[0, 3], [0, -24]], '#5d4330', 6);
    const c = [['#2f6e4e', '#439062', '#6bb377'], ['#3d7a3f', '#5c9b4b', '#8cbd62'], ['#2c6a5d', '#3f8c76', '#66b094']][variant % 3]!;
    if (variant < 2) for (const [x, y, r, k] of [[9, -30, 17, 0], [-9, -32, 17, 1], [2, -48, 16, 1], [-4, -53, 9, 2]] as const) p.dot(x, y, r, c[k]!);
    else for (const [y, r] of [[-8, 21], [-26, 16], [-42, 11]] as const) { p.poly([[-r, y], [0, y - 28], [r, y], [0, y + 7]], c[1]!); p.poly([[0, y - 28], [r, y], [0, y + 7]], c[0]!); }
  } else if (type === 'berries') {
    for (const [x, y, r, c] of [[8, -7, 13, '#356f45'], [-8, -7, 13, '#4d9450'], [0, -14, 12, '#69ae5c']] as const) p.dot(x, y, r, c);
    for (let i = 0; i < 11; i++) { const q = i * 2.4, x = Math.cos(q) * (4 + i * 1.2), y = -11 + Math.sin(q) * (3 + i * 0.7); p.dot(x, y, 2.8, '#d8375f'); p.dot(x - 0.9, y - 0.9, 0.9, '#ffc4d2'); }
  } else {
    const gold = type === 'goldVein', L = gold ? '#8f8576' : '#c3c7d0', D = gold ? '#5f584e' : '#8a8e9c';
    for (const [x, y, w, h] of [[8, -3, 15, 24], [-9, -1, 16, 18], [2, 4, 14, 13]] as const) { p.poly([[x - w, y], [x - w * 0.6, y - h * 0.8], [x, y - h], [x + w * 0.2, y + 3]], L); p.poly([[x, y - h], [x + w * 0.7, y - h * 0.6], [x + w, y], [x + w * 0.2, y + 3]], D); }
    if (gold) for (const [x, y] of [[-11, -7], [4, -17], [12, -9], [1, -1], [-3, -11]] as const) { p.poly([[x - 4, y], [x, y - 6], [x + 5, y - 1], [x + 1, y + 4]], '#f0b92e'); p.poly([[x - 4, y], [x, y - 6], [x, y]], '#ffe39a'); }
  }
});

/** Units are drawn live, facing right, feet at the origin. `walk` is a phase, `swing` runs 0..1, `era` is 0 to 6. */
export function drawUnit(p: Pen, type: UnitType, t: Team, walk: number, swing: number, carry: ResourceKind | null, era = 0): void {
  if (type === 'ram') return ram(p, t, swing, era); if (type === 'cannon') return cannon(p, t, swing, era); if (type === 'glider') return glider(p, t, walk, era); if (type === 'strider') return strider(p, t, walk, swing);
  const g = p.g, L = walk ? Math.sin(walk) * 4 : 0, bob = walk ? Math.abs(Math.cos(walk)) * 1.3 : 0, k = Math.sin(swing * Math.PI), mounted = type === 'lancer', signal = era === 6;
  if (mounted) mount(p, t, walk, era);
  else { p.line([[-2.5, -8], [-2.5 + L, 0]], signal ? '#8b96aa' : '#463834', 3.4); p.line([[2.5, -8], [2.5 - L, 0]], signal ? '#a9b4c6' : '#5b4a43', 3.4); }
  g.save(); g.translate(0, (mounted ? -13 : 0) - (mounted && era > 4 ? 0 : bob));
  const bow = type === 'bowman' && era < 4; if (bow && era) p.line([[-6, -8], [-3, -20]], '#6d4f36', 4.5);
  const bare = era === 0 && type !== 'villager', coat = bare ? '#a87f55' : t.base, shade = bare ? '#7d5b3b' : t.dark;
  p.poly([[-5.5, -7], [5.5, -7], [4.6, -18], [-4.6, -18]], coat); p.poly([[1, -7], [5.5, -7], [4.6, -18], [1, -18]], shade); p.line([[-5, -10], [5, -10]], bare ? t.base : '#36271f', bare ? 3 : 1.8);
  p.dot(0, -22, 4.6, '#eab98f'); p.dot(2.2, -22.4, 0.9, '#2a1c16');
  if (type === 'villager') {
    if (era === 0) { p.poly([[-5, -21], [-4.5, -27], [3, -27.5], [4, -24], [-2, -23]], '#5b3d2a'); p.line([[-4.6, -23.5], [4.6, -24.5]], t.base, 1.8); } else if (era < 5) { p.poly([[-4.8, -22], [-4, -27], [2, -28], [4.8, -24]], '#f3ead6'); p.line([[-4.6, -23], [4.8, -24]], t.base, 1.8); } else { p.poly([[-5, -23], [-4, -28], [3, -28.5], [5, -24], [8, -23]], signal ? '#eef2f7' : '#f0b92e'); if (signal) p.line([[0, -23], [5, -23]], GLOW, 2); }
    if (carry) { p.dot(-7, -14, 5, RESOURCE_COLOR[carry]); p.dot(-8, -15.5, 1.8, '#ffffff70'); }
    const a = -0.9 + k * 1.7, x = 4 + Math.cos(a) * 11, y = -14 + Math.sin(a) * 11; p.line([[3, -14], [x, y]], '#7b5a3c', 2.2); p.line([[x - 3, y - 3], [x + 4, y + 2]], era ? (signal ? GLOW : '#d0d6dc') : '#8f8b84', 3);
  } else {
    hat(p, t, type, era);
    if (era > 3) gun(p, t, era, type === 'bowman', swing); // everyone on foot or in the saddle carries one from Powder on
    else if (mounted) { p.line([[-8 + k * 9, -11], [24 + k * 9, -17]], '#7b5a3c', 2.4); p.poly([[24 + k * 9, -19.5], [31 + k * 9, -18], [24 + k * 9, -14.5]], '#eef2f6'); p.poly([[14 + k * 9, -16], [20 + k * 9, -17], [18 + k * 9, -10], [14 + k * 9, -12]], t.light); }
    else if (bow) { g.strokeStyle = '#7b5a3c'; g.lineWidth = 2; g.beginPath(); g.arc(4, -14, era === 3 ? 11 : 9, -1.2, 1.2); g.stroke(); const pull = swing > 0 ? 0 : 5; p.line([[7.3, -22.4], [7.3 - pull, -14], [7.3, -5.6]], '#efe6cf', 0.9); if (pull) p.line([[2, -14], [14, -14]], '#eef2f6', 1.4); }
    else if (era === 0) { const a = -1.2 + k * 2, x = 4 + Math.cos(a) * 14, y = -14 + Math.sin(a) * 14; p.line([[4, -14], [x, y]], '#7b5a3c', 3.5); p.dot(x, y, 4, '#8a6544'); }
    else if (era === 1) { p.line([[-7 + k * 8, -12], [17 + k * 8, -17]], '#7b5a3c', 2); p.poly([[17 + k * 8, -19.5], [24 + k * 8, -18], [17 + k * 8, -14.5]], '#d6dce2'); p.dot(3, -12, 6, '#b98d60'); p.dot(3, -12, 2.4, t.base); }
    else { const a = -1.2 + k * 1.8, x = 4 + Math.cos(a) * 15, y = -14 + Math.sin(a) * 15; p.line([[4, -14], [x, y]], '#eef2f6', 3); p.poly([[-4, -18], [5, -18], [5, -11], [0.5, -5], [-4, -11]], t.light, era > 2 ? '#f0b92e' : '#f7f2e4'); p.line([[0.5, -17], [0.5, -7]], t.dark, 2); }
  }
  g.restore();
}
function hat(p: Pen, t: Team, type: UnitType, era: number): void {
  if (era === 0) return p.poly([[-5.2, -20], [-5, -27], [0, -29], [4.6, -26], [3, -24], [-2, -23]], '#5b3d2a');
  if (era === 6) { p.dot(0, -22.5, 6, '#eef2f7'); p.poly([[0, -24.5], [6, -24], [5.6, -20.5], [0.5, -20.5]], '#24304a'); p.line([[1, -22.5], [5.6, -22.3]], GLOW, 1.8); if (type === 'bowman') p.line([[-3, -28], [-5, -34]], t.base, 2); return; }
  if (era === 5) { p.poly([[-6, -22], [6, -22], [5, -27], [0, -29], [-5, -27]], type === 'bowman' ? '#6f7a55' : '#7b8494'); return p.line([[-6, -22], [7, -22]], t.base, 2); }
  if (era === 4) { p.poly([[-8, -24], [8, -24], [3, -31], [-5, -30]], t.dark); p.line([[-8, -24], [8, -24]], '#f0b92e', 1.8); if (type === 'lancer') p.line([[-2, -30], [-8, -35]], '#f7f2e4', 3); return; }
  if (type === 'bowman') { p.poly([[-5.6, -18], [4.4, -26], [-1, -29.5], [-5.4, -25]], era > 1 ? t.dark : '#7d6a4c'); if (era > 2) p.line([[-5, -24], [4, -26]], '#f0b92e', 1.8); return; }
  p.poly([[-5.4, -21], [5.4, -21], [4.4, -27], [0, -29.5], [-4.4, -27]], era > 1 ? '#b9c1cc' : '#9a6b43'); if (era > 1) p.line([[0, -29], [era > 2 ? -6 : -1, -33]], era > 2 ? '#f0b92e' : t.light, 3);
}
function gun(p: Pen, t: Team, era: number, long: boolean, swing: number): void {
  const kick = swing > 0 && swing < 0.5 ? -2.5 : 0, n = long ? 22 : 17; p.line([[-3 + kick, -11], [4 + kick, -14]], era === 6 ? '#aeb8c9' : '#6d4a2f', 3.6); p.line([[3 + kick, -13.6], [n + kick, -16.4]], era === 6 ? '#eef2f7' : '#4b515e', 2.4);
  if (era === 6) p.line([[7 + kick, -14.6], [n - 2 + kick, -16.2]], GLOW, 1.4); else if (long) p.dot(8 + kick, -17.5, 1.8, '#2f3440'); if (swing > 0 && swing < 0.3) p.dot(n + 4, -17, 4.5, era === 6 ? GLOW : '#ffe08a'); p.dot(6 + kick, -13, 1.9, era === 6 ? t.light : '#eab98f');
}
function mount(p: Pen, t: Team, walk: number, era: number): void {
  if (era === 5) { for (const x of [-11, 12]) { p.dot(x, -5, 6, '#2b303b'); p.dot(x, -5, 2.6, '#a9b1c0'); } p.poly([[-14, -9], [-6, -13], [8, -13], [13, -7], [2, -5], [-9, -5]], t.base); p.line([[8, -12], [13, -20]], '#5c6373', 2.4); p.line([[-13, -6], [-19, -8]], '#a9b1c0', 2.6); return; }
  if (era === 6) { const f = Math.sin(walk || 0.6) * 1.2; p.dot(0, -1, 16, 'rgba(125,245,228,.35)', 4); p.poly([[-18, -9 + f], [-8, -14 + f], [10, -13 + f], [21, -7 + f], [8, -5 + f], [-12, -5 + f]], '#eef2f7'); p.poly([[-10, -13 + f], [8, -13 + f], [5, -9 + f], [-9, -9 + f]], t.base); p.line([[-14, -5 + f], [14, -5 + f]], GLOW, 2); return; }
  const s = walk ? Math.sin(walk) * 5 : 0; for (const [x, d] of [[-9, s], [-6, -s], [7, -s], [10, s]] as const) p.line([[x, -9], [x + d * 0.8, 0]], '#4d3a33', 3);
  p.dot(0, -13, 13, '#7d6a62', 6.5); p.poly([[8, -15], [15, -26], [22, -22], [19, -18], [12, -10]], '#7d6a62'); p.line([[8, -18], [14, -27]], '#2f2624', 3); p.line([[-12, -15], [-17, -7]], '#2f2624', 3); p.poly([[-8, -19], [7, -19], [10, -7], [-10, -7]], t.base); p.line([[-10, -7], [10, -7]], '#f0b92e', 1.8);
}
function wheel(p: Pen, x: number, y: number, r: number): void { p.dot(x, y, r, '#4a3626'); p.dot(x, y, r * 0.38, '#b48b5d'); }
function ram(p: Pen, t: Team, swing: number, era: number): void {
  const k = Math.sin(swing * Math.PI) * 9; wheel(p, -14, -5, 5); wheel(p, 8, -9, 5); p.line([[-22 + k, -13], [24 + k, -19]], '#7b5a3c', 7); p.dot(25 + k, -19, 5.5, era > 2 ? '#c9ced8' : '#6d6c75');
  p.poly([[-20, -13], [10, -19], [14, -32], [-16, -27]], t.base); p.poly([[-16, -27], [14, -32], [8, -38], [-20, -33]], t.light); wheel(p, -8, -1, 5); wheel(p, 16, -6, 5);
}
function cannon(p: Pen, t: Team, swing: number, era: number): void {
  const k = swing > 0 && swing < 0.5 ? -5 : 0, steel = era > 4; if (steel) { p.poly([[-20, -2], [16, -5], [18, -13], [-18, -12]], '#4b515e'); for (const x of [-14, -5, 4, 12]) p.dot(x, -4 - (x + 14) * 0.08, 4, '#2b303b'); p.poly([[-14, -12], [10, -14], [6, -24], [-10, -22]], era === 6 ? '#eef2f7' : t.base); } else { p.line([[-20, -2], [0, -12]], '#7b5a3c', 5); wheel(p, 3, -7, 8); }
  p.line([[-8 + k, -15], [23 + k, -26]], steel ? (era === 6 ? '#aeb8c9' : '#5c6373') : '#6b5a3a', 8); p.line([[-8 + k, -17], [22 + k, -27.5]], steel ? '#c9ced8' : '#c79a3f', 3); p.line([[12 + k, -20], [14 + k, -25]], t.light, 3); if (!steel) wheel(p, -2, -5, 8);
  if (swing > 0 && swing < 0.25) { p.dot(28, -28, 8, '#ffe08a'); p.dot(33, -31, 6, '#d8d8de'); }
}
function glider(p: Pen, t: Team, walk: number, era: number): void {
  const y = -34 + Math.sin(walk * 0.25) * 1.5, W = era === 6 ? '#eef2f7' : '#f1e6cf'; p.poly([[-4, y - 3], [6, y - 5], [-2, y - 27], [-12, y - 25]], W); p.poly([[-20, y - 1], [14, y - 5], [23, y - 2], [13, y + 3], [-19, y + 2]], t.base); p.poly([[-20, y], [-26, y - 11], [-20, y - 10], [-13, y - 1]], t.dark);
  p.poly([[-3, y + 1], [8, y], [4, y + 21], [-9, y + 20]], W); p.line([[-8, y + 17], [4, y + 18]], t.light, 3); p.dot(10, y - 4, 3.6, era === 6 ? GLOW : '#2b3550'); if (era < 6) { const s = Math.sin(walk * 5) * 10; p.line([[24, y - 2 - s], [24, y - 2 + s]], '#4b515e', 2.4); } else p.line([[-19, y + 1], [-29, y + 1]], GLOW, 3);
}
function strider(p: Pen, t: Team, walk: number, swing: number): void {
  const s = walk ? Math.sin(walk * 0.6) * 7 : 0, b = walk ? Math.abs(Math.cos(walk * 0.6)) * 2 : 0; for (const [o, c] of [[-s, '#7d879a'], [s, '#aeb8c9']] as const) { p.line([[-2, -27 + b], [-8 + o * 0.5, -15], [o - 1, -2]], c, 5); p.poly([[o - 6, 0], [o + 8, 0], [o + 4, -4], [o - 3, -4]], '#4b515e'); p.dot(-8 + o * 0.5, -15, 3, '#5c6373'); }
  p.poly([[-15, -29 + b], [-10, -46 + b], [9, -48 + b], [18, -37 + b], [11, -27 + b]], '#eef2f7'); p.poly([[-15, -29 + b], [11, -27 + b], [18, -37 + b], [2, -33 + b]], '#aeb8c9'); p.poly([[-10, -46 + b], [9, -48 + b], [6, -42 + b], [-11, -41 + b]], t.base); p.line([[8, -40 + b], [15, -38 + b]], GLOW, 4);
  const k = swing > 0 && swing < 0.5 ? -3 : 0; p.line([[-2 + k, -32 + b], [25 + k, -34 + b]], '#4b515e', 5); p.dot(26 + k, -34 + b, 2.6, GLOW); if (swing > 0 && swing < 0.3) p.dot(30, -34 + b, 6, GLOW); p.line([[-8, -46 + b], [-12, -58 + b]], '#7d879a', 2); p.dot(-12, -59 + b, 2.4, t.light);
}
