import { BUILDINGS } from '../sim/data';
import { HEADINGS } from '../sim/math';
import type { Building, PlayerId, ResourceKind, UnitType, World } from '../sim/types';
import { inMap, isSea } from '../sim/world';
import { iso, type Pt } from './camera';
import type { Pen, Tones } from './pen';
import { RESOURCE_COLOR, sprite, TEAMS, type Sprite, type Team } from './sprites';

/** Ships are painted from a simple model: a hull seen along its keel, turned into one of the 8 headings. */
export type ShipType = Extract<UnitType, 'transport' | 'trireme' | 'quinquereme'>;
export const isShip = (t: UnitType): t is ShipType => t in HULLS;
/** Half the length and half the width in tiles, and the height of the side amidships in pixels. */
interface Hull { long: number; wide: number; high: number; /** How much bow and stern rise. */ rise: number; /** 1 for a lens, larger for a fuller hull. */ full: number }
const HULLS: Record<ShipType, Hull> = { transport: { long: 1.12, wide: 0.36, high: 13, rise: 15, full: 3 }, trireme: { long: 1.32, wide: 0.19, high: 11, rise: 9, full: 2.4 }, quinquereme: { long: 1.55, wide: 0.27, high: 17, rise: 11, full: 2.8 } };
/** What a ship looks like at the moment. `people` 0 to 3 is how full the deck is. */
export interface Rig { heading: number; sail: boolean; people: number; goods: ResourceKind | null; /** Where the oars of a warship are in their stroke, 1 to 4, or 0 when they rest. */ oars?: number; /** Carries a boarding bridge at the bow. */ bridge?: boolean }

const PLANK: Tones = ['#b57f4e', '#7b4f2e', '#c99a66'], WALE = '#4b2f1c', PITCH = '#3a2a22', DECK = '#c8a06c', CANVAS: Tones = ['#f3e8cf', '#cdbd99', '#fff8e6'];

function paint(p: Pen, type: ShipType, t: Team, r: Rig): void {
  const big = type === 'quinquereme', war = big || type === 'trireme', h = HULLS[type], [hx, hy] = HEADINGS[r.heading]!, k = hx && hy ? Math.SQRT1_2 : 1, fx = hx * k, fy = hy * k;
  /** A point `a` tiles toward the bow, `b` tiles to the right of the keel and `z` pixels up. */
  const at = (a: number, b: number, z: number): Pt => iso(fx * a - fy * b, fy * a + fx * b, z);
  const N = 14, beam = (s: number): number => h.wide * (1 - Math.abs(s) ** h.full), top = (s: number): number => h.high + h.rise * Math.abs(s) ** 3 * (s < 0 ? 1.25 : 1), steps = Array.from({ length: N + 1 }, (_, i) => (i / N) * 2 - 1);
  const edge = (side: number, z: (s: number) => number, w = 1): Pt[] => steps.map(s => at(s * h.long, side * beam(s) * w, z(s)));
  // The right side of the ship looks at us when it points down the screen.
  const right = fx - fy >= 0 ? 1 : -1, lit = (side: number): boolean => (-fy * side) - (fx * side) < 0;
  p.poly([...edge(1, () => -2, 1.25), ...edge(-1, () => -2, 1.25).reverse()], '#12324a55');
  // Far side from within, deck, load, near side from without.
  /** A row of oars on one side. */
  const oars = (side: number): void => { if (!war) return; const go = [0, -0.12, 0, 0.12, 0][r.oars ?? 0]!, dip = r.oars === 2 ? 4 : r.oars ? -1 : 2, out = r.oars ? 0.42 : 0.26; for (const row of big ? [1, 0] : [0]) for (let i = 0; i < 13; i++) { const s = -0.72 + i * 0.105 + row * 0.05, root = at(s * h.long, side * beam(s), h.high * (row ? 0.85 : big ? 0.5 : 0.62)), tip = at(s * h.long + go * 1.5, side * (h.wide + out + row * 0.07), dip); p.line([root, tip], row ? '#c9a971' : '#e2c793', big ? 1.9 : 1.5); p.dot(tip[0], tip[1], big ? 2.1 : 1.7, '#f0dcb0', 0.9); } };
  const far = -right; oars(far); p.poly([...edge(far, top), ...edge(far, () => 0, 0.8).reverse()], lit(far) ? PLANK[0] : PLANK[1]);
  p.poly([...edge(1, s => top(s) - 5), ...edge(-1, s => top(s) - 5).reverse()], DECK); for (const s of [-0.55, -0.3, -0.05, 0.2, 0.45]) p.line([at(s * h.long, -beam(s) * 0.9, top(s) - 5), at(s * h.long, beam(s) * 0.9, top(s) - 5)], '#9c7545', 1.2);
  p.line(edge(far, top), WALE, 2.4);
  const deck = h.high - 5, spots: Pt[] = []; for (const a of big ? [0.5, 0.28, -0.22, -0.46] : [0.6, 0.38, -0.28, -0.5]) for (const b of war ? [big ? 0.12 : 0.07, 0, big ? -0.12 : -0.07] : [0.2, 0, -0.2]) spots.push(at(a * h.long + b * (war ? 1.6 : 0), b, deck)); spots.sort((x, y) => x[1] - y[1]);
  if (r.goods) for (const [i, [x, y]] of spots.entries()) if (i % 3 !== 1) { if (r.goods === 'wood') p.line([[x - 6, y - 3], [x + 6, y - 5]], i % 2 ? '#8d6642' : '#a87a4c', 5); else if (r.goods === 'food') { p.poly([[x - 3.4, y], [x - 4.6, y - 7], [x - 1.6, y - 11], [x + 1.6, y - 11], [x + 4.6, y - 7], [x + 3.4, y]], i % 2 ? '#c4693f' : '#a9552f'); p.dot(x, y - 11, 2, '#e9b08a', 1.2); } else p.poly([[x - 6, y], [x - 4, y - 7], [x + 3, y - 8], [x + 6, y]], RESOURCE_COLOR[r.goods], '#4a361a'); }
  const many = [0, 4, 8, 12][r.people]!; for (const [i, [x, y]] of spots.entries()) if ((i * 7) % 12 < many) { p.poly([[x - 3.4, y], [x + 3.4, y], [x + 2.8, y - 9], [x - 2.8, y - 9]], i % 2 ? t.base : t.dark); p.dot(x, y - 11.6, 3, '#e3ae86'); p.dot(x, y - 13, 3, '#8a6a3a', 1.8); }
  const near = right, side = lit(near) ? PLANK[0] : PLANK[1], low = lit(near) ? PLANK[1] : '#59371f'; p.poly([...edge(near, top), ...edge(near, () => 0, 0.8).reverse()], side); p.poly([...edge(near, s => top(s) * 0.45, 0.9), ...edge(near, () => 0, 0.8).reverse()], low);
  p.line(edge(near, s => top(s) * 0.7, 0.97), WALE, 1.8); p.line(edge(near, top), t.base, 3); p.line(edge(near, s => top(s) + 1.4), t.light, 1);
  oars(near);
  if (war) { // The bronze ram at the waterline, and an eye on the bow.
    p.poly([at(h.long * 0.9, 0, 9), at(h.long * 1.2, 0, 3), at(h.long * 1.2, 0, -1), at(h.long * 0.9, 0, -1)], '#b9822f', '#6b4417'); p.line([at(h.long * 0.95, 0, 6), at(h.long * 1.18, 0, 2)], '#f3cd7a', 1.6); const [ex, ey] = at(h.long * 0.8, near * beam(0.8), h.high * 0.85); p.dot(ex, ey, 2.7, '#fbf6e8'); p.dot(ex, ey, 1.2, '#1d2233');
  }
  // Stern post, curled forward over the helmsman, and the straight post at the bow.
  const [sx, sy] = at(-h.long, 0, top(-1)), [ix, iy] = at(-h.long * 0.8, 0, top(-1) + 13); p.line([at(-h.long, 0, 4), [sx, sy], [sx + (ix - sx) * 0.35, iy + 1], [ix, iy]], PITCH, 3.4); p.dot(ix, iy, 2.6, t.light); p.line([at(h.long, 0, 3), at(h.long, 0, top(1) + 5)], PITCH, 3.4);
  for (const b of [near]) p.line([at(-h.long * 0.72, b * h.wide * 0.75, top(-0.7) + 3), at(-h.long * 0.98, b * h.wide * 1.1, -3)], '#6d4f36', 2.6);
  if (big) { // A tower for the captain near the stern.
    const [ox, oy] = at(-h.long * 0.62, 0, h.high + 1); p.poly([[ox - 9, oy], [ox + 9, oy], [ox + 9, oy - 11], [ox - 9, oy - 11]], '#8d6642', '#3a2a22'); p.poly([[ox - 11, oy - 11], [ox + 11, oy - 11], [ox + 11, oy - 15], [ox - 11, oy - 15]], t.base, t.dark);
  }
  if (r.bridge) { // The boarding bridge: a pole at the bow, the bridge pulled up against it, and the spike on its end.
    const foot = at(h.long * 0.62, 0, top(0.62) - 4), up = at(h.long * 0.62, 0, top(0.62) + 44), end = at(h.long * 0.88, 0, top(0.7) + 42); p.line([foot, up], '#5e432e', 3.4); p.line([[foot[0] + (end[0] - foot[0]) * 0.1, foot[1] - 3], end], '#4d3726', 8); p.line([[foot[0] + (end[0] - foot[0]) * 0.1, foot[1] - 3], end], '#c49a64', 5.4); p.line([up, end], '#3f2e22', 1.3); const [ex, ey] = end; p.poly([[ex - 1, ey - 3], [ex + 5, ey + 1], [ex + 2, ey + 9]], '#9aa3ad', '#3c434b');
  }
  // Before a fight a warship takes down its mast and flies its colors at the stern.
  if (war && !r.sail) return p.banner(-fx * h.long * 0.72, -fy * h.long * 0.72, 40, 13, t.base, t.light, t.square);
  // Mast and yard. The sail hangs across the ship and bellies toward the bow.
  const foot = at(0.05, 0, deck), mast = at(0.05, 0, 66), yard = (b: number, a = 0.05): Pt => at(a, b, 58); p.line([foot, mast], '#6d4f36', 3.4);
  const w = 0.52; if (r.sail) {
    const belly = (b: number, z: number): Pt => at(0.05 + 0.3 * Math.sin(((58 - z) / 38) * Math.PI * 0.72) * (1 - 0.5 * (b / w) ** 2), b, z), rows = [58, 48, 38, 28, 20], cols = [-w, -w / 2, 0, w / 2, w];
    const front = fx + fy > 0; p.poly([...rows.map(z => belly(-w, z)), ...cols.slice(1).map(b => belly(b, 20)), ...rows.slice(0, -1).reverse().map(z => belly(w, z)), ...cols.slice(0, -1).reverse().map(b => belly(b, 58))], front ? CANVAS[0] : CANVAS[1]);
    for (const b of [-w / 2, 0, w / 2]) p.line(rows.map(z => belly(b, z)), '#a8946a88', 1.2); p.line(cols.map(b => belly(b, 38)), '#a8946a88', 1.2); p.poly([belly(-w * 0.98, 47), belly(0, 47), belly(w * 0.98, 47), belly(w * 0.98, 41), belly(0, 41), belly(-w * 0.98, 41)], t.base);
  } else for (let i = 0; i < 7; i++) { const [x, y] = yard(-w + (2 * w * i) / 6); p.dot(x, y + 3, 4, i % 2 ? CANVAS[1] : CANVAS[0]); }
  p.line([yard(-w * 1.06), yard(w * 1.06)], '#6d4f36', 3); for (const a of [-0.95, 0.95]) p.line([mast, at(a * h.long, 0, top(a))], '#5b463288', 1);
  p.banner(fx * 0.05, fy * 0.05, 58, 15, t.base, t.light, t.square);
}
export const shipSprite = (type: ShipType, owner: PlayerId, r: Rig): Sprite => sprite(`${type}/${owner}/${r.heading}/${r.sail ? 1 : 0}/${r.people}/${r.goods ?? ''}/${r.oars ?? 0}/${r.bridge ? 1 : 0}`, 220, 170, 110, 118, p => paint(p, type, TEAMS[owner], r));

/** Where a harbor reaches out over the water: for each side with open sea the first tile, and the way out. */
type Jetty = readonly [x: number, y: number, dx: number, dy: number];
const known = new WeakMap<World, Map<number, readonly Jetty[]>>();
export function jetties(w: World, b: Building): readonly Jetty[] {
  let all = known.get(w); if (!all) known.set(w, (all = new Map())); const old = all.get(b.id); if (old) return old;
  const s = BUILDINGS.harbor.size, wet = (x: number, y: number): boolean => inMap(w, x, y) && isSea(w, y * w.size + x), out: Jetty[] = [];
  for (const [ox, oy, sx, sy, dx, dy] of [[0, -1, 1, 0, 0, -1], [-1, 0, 0, 1, -1, 0], [s, 0, 0, 1, 1, 0], [0, s, 1, 0, 0, 1]] as const) { const i = [1, 0, 2].find(i => wet(b.tx + ox + sx * i, b.ty + oy + sy * i)); if (i !== undefined) out.push([b.tx + ox + sx * i, b.ty + oy + sy * i, dx, dy]); }
  all.set(b.id, out); return out;
}
/** Planks on posts, a tile and a half out to sea. */
export function jetty(p: Pen, [x, y, dx, dy]: Jetty): void {
  const far = 1.5, cx = x + 0.5 - dx * 0.5, cy = y + 0.5 - dy * 0.5, w = 0.24, at = (a: number, b: number, z: number): Pt => iso(cx + dx * a + dy * b, cy + dy * a + dx * b, z);
  for (const a of [0.5, 1, far]) for (const b of [-w, w]) p.line([at(a, b, -3), at(a, b, 9)], '#4d3726', 3.4);
  p.poly([at(0, -w, 3), at(far, -w, 3), at(far, w, 3), at(0, w, 3)], '#6b4c31'); p.poly([at(0, -w, 6), at(far, -w, 6), at(far, w, 6), at(0, w, 6)], '#b58d5c');
  for (let a = 0.15; a < far; a += 0.17) p.line([at(a, -w, 6), at(a, w, 6)], '#8a6741', 1.1);
}
