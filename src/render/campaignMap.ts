import { HOME_AT, type ProvinceDef } from '../sim/provinces';
import type { Pt } from './camera';
import { Pen } from './pen';
import { TEAMS } from './sprites';

export type Standing = 'held' | 'open' | 'locked';
/** Central Italy, a rough outline drawn by hand. 1 unit east is about 5 km, and y grows to the south. */
const LAND: Pt[] = [[-60, -8], [5, -2], [6, 11], [5, 15], [9, 28], [13, 33], [18, 40], [23, 42], [29, 46], [36, 54], [42, 60], [49, 66], [57, 66], [62, 70], [65, 74], [69, 78], [75, 77], [80, 84], [88, 92], [96, 104], [112, 128], [170, 120], [128, 80], [108, 69], [97, 62], [95, 57], [99, 51], [88, 49], [80, 48], [74, 45], [67, 38], [63, 29], [60, 20], [56, 12], [48, 8], [41, 3], [30, -30], [-60, -40]];
const REGIONS: Record<string, Pt[]> = {
  etruria: [[6, 11], [5, 15], [9, 28], [13, 33], [18, 40], [23, 42], [29, 46], [36, 54], [40, 50.6], [41, 46], [38, 38], [35, 33], [38, 24], [34, 12], [20, 9]],
  latium: [[36, 54], [42, 60], [49, 66], [57, 66], [61, 60], [58, 54], [50, 49], [45, 46], [41, 46], [40, 50.6]],
  samnium: [[61, 60], [58, 54], [62, 48], [68, 46], [74, 45], [80, 48], [85, 54], [87, 62], [81, 68], [74, 69], [67, 66], [62, 65]],
};
const TIBER: Pt[] = [[36, 54], [40, 50.6], [41, 46], [38, 38], [35, 33], [38, 24], [35, 12], [36, 5]];
const HILLS: Pt[] = [[12, 3], [22, 4], [30, 8], [40, 13], [44, 20], [46, 28], [50, 34], [54, 40], [56, 47], [66, 52], [80, 56], [76, 63], [84, 72], [92, 82], [64, 57], [47, 40], [98, 90]];

/** Fits every province into the canvas, so a bigger map needs no new layout. */
export function framing(map: readonly ProvinceDef[], width: number, height: number): (p: readonly [number, number]) => Pt {
  const at = [HOME_AT, ...map.map(p => p.at)], xs = at.map(p => p[0]), ys = at.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min(width / (x1 - x0 + 34), height / (y1 - y0 + 34));
  return ([x, y]) => [width / 2 + (x - (x0 + x1) / 2) * k, height / 2 + (y - (y0 + y1) / 2) * k];
}
export function drawCampaignMap(canvas: HTMLCanvasElement, map: readonly ProvinceDef[], standing: (p: ProvinceDef) => Standing, picked: string): void {
  const r = canvas.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); canvas.width = r.width * d; canvas.height = r.height * d;
  const g = canvas.getContext('2d')!, p = new Pen(g), at = framing(map, r.width, r.height), k = at([1, 0])[0] - at([0, 0])[0], line = (l: Pt[]): Pt[] => l.map(at); g.scale(d, d); g.lineJoin = 'round';
  g.fillStyle = '#28587f'; g.fillRect(0, 0, r.width, r.height);
  for (let y = 14; y < r.height; y += 34) for (let x = (y % 68) + 6; x < r.width; x += 92) p.line([[x, y], [x + 7, y - 3], [x + 14, y], [x + 21, y - 3]], '#3b6f97', 1.6);
  g.lineWidth = 16; p.poly(line(LAND), null, '#3f7da3'); g.lineWidth = 7; p.poly(line(LAND), '#8fae69', '#e3cf9b');
  for (const def of map) {
    const area = REGIONS[def.id], s = standing(def); if (!area) continue; const on = def.id === picked;
    g.lineWidth = on ? 4.5 : 2.2; p.poly(line(area), s === 'held' ? '#b9483c' : s === 'open' ? '#e0b45c' : '#a9a78c', on ? '#fff4d2' : '#5b4a2e');
    if (s === 'locked') { g.save(); g.beginPath(); line(area).forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.clip(); for (let x = -r.height; x < r.width; x += 13) p.line([[x, r.height], [x + r.height, 0]], '#8d8b73', 2); g.restore(); }
  }
  p.line(line(TIBER), '#28587f', Math.max(3, k * 0.75)); p.line(line(TIBER), '#5aa3cc', Math.max(1.6, k * 0.4));
  for (const h of HILLS) { const [x, y] = at(h), s = k * 1.5; p.poly([[x - s, y + s * 0.6], [x, y - s * 0.8], [x + s, y + s * 0.6]], '#7d7a62'); p.poly([[x, y - s * 0.8], [x + s, y + s * 0.6], [x + s * 0.1, y + s * 0.6]], '#5f5d4b'); p.poly([[x - s * 0.3, y - s * 0.38], [x, y - s * 0.8], [x + s * 0.32, y - s * 0.36]], '#eef0e6'); }
  const [x, y] = at(HOME_AT), t = TEAMS[0]; p.dot(x, y + 9, 17, '#0000002e', 7); p.poly([[x - 15, y - 4], [x + 15, y - 4], [x + 15, y + 9], [x - 15, y + 9]], '#efe3cb', '#5b4a2e'); p.poly([[x - 19, y - 4], [x, y - 15], [x + 19, y - 4]], '#c9622f', '#5b4a2e');
  for (const c of [-9, 0, 9]) p.line([[x + c, y - 2], [x + c, y + 8]], '#b9a684', 3); p.line([[x, y - 14], [x, y - 34]], '#4d3b30', 2.5); p.poly([[x - 8, y - 33], [x + 8, y - 33], [x + 8, y - 20], [x - 8, y - 20]], t.base, '#5b1117');
}
