import type { BuildingType } from '../sim/types';
import { iso } from './camera';
import type { Pen, Tones } from './pen';
import { DARK, LIMESTONE, TIMBER, TUFA, WATTLE, band, courses, doorL, doorR, flag, frame, sack, stake, steed, type Team } from './sprites';

/**
 * The great buildings of Rome, all on 4 by 4 tiles. Each has a shape of its own, so that one knows it from far away: a tall hall, an oval track, a field,
 * a temple on a high vault, twin temples, a row of vaulted stores. `sprites.ts` paints with these, so its helpers are used only while painting, never while loading.
 */
type Paint = (p: Pen, t: Team, era: number) => void;
const GOLD = '#e6b95c', GOLD_DARK = '#8a5f12';
const paved = (p: Pen, c: string, line: string): void => { p.tile(0.05, 0.05, 3.9, 3.9, c); for (let i = 1; i < 8; i++) { p.line([iso(0.05 + i * 0.49, 0.05), iso(0.05 + i * 0.49, 3.95)], line, 1.1); p.line([iso(0.05, 0.05 + i * 0.49), iso(3.95, 0.05 + i * 0.49)], line, 1.1); } };
/** Painted clay on the corners and the top of a gable that looks along y. */
const crest = (p: Pen, y: number, points: readonly (readonly [x: number, z: number])[]): void => { for (const [x, z] of points) { const [q, r] = iso(x, y, z); p.poly([[q - 5, r + 1], [q - 6, r - 7], [q, r - 12], [q + 6, r - 7], [q + 5, r + 1]], GOLD, GOLD_DARK); p.dot(q, r - 5, 2, '#a3402c'); } };
const column = (p: Pen, x: number, y: number, z: number, h: number, w = 7): void => { p.post(x, y, z, h, '#fbf3df', '#b7a685', w); const [a, b] = iso(x, y, z + h); p.line([[a - w * 0.8, b], [a + w * 0.8, b]], '#fffaf0', 3); const [c, d] = iso(x, y, z); p.line([[c - w * 0.7, d], [c + w * 0.7, d]], '#d8cba9', 3); };
const roundel = (p: Pen, t: Team, x: number, y: number, z: number, r: number): void => { const [a, b] = iso(x, y, z); p.dot(a, b, r, t.base); p.dot(a, b, r * 0.66, t.light); p.dot(a, b, r * 0.26, t.dark); };
const wreath = (p: Pen, x: number, y: number, z: number): void => { const [a, b] = iso(x, y, z); for (let i = 0; i < 9; i++) { const k = -2.3 + i * 0.58 + Math.PI / 2; p.dot(a + Math.cos(k + 1.57) * 7, b + Math.sin(k + 1.57) * 7, 2.5, i % 2 ? '#5f8f3c' : '#7fae4f', 1.8); } };
const altar = (p: Pen, x: number, y: number): void => { p.box(x, y, 0.38, 0.36, 0, 11, LIMESTONE); const [q, r] = iso(x + 0.19, y + 0.18, 11); p.poly([[q - 5, r + 1], [q - 2, r - 12], [q + 1, r - 5], [q + 3, r - 9], [q + 5, r + 1]], '#ff8a3d'); p.poly([[q - 2, r + 1], [q, r - 6], [q + 2, r + 1]], '#ffe08a'); };
const jar = (p: Pen, x: number, y: number, z = 0): void => { const [a, b] = iso(x, y, z); p.poly([[a - 4, b - 14], [a - 5.4, b - 8], [a, b + 1], [a + 5.4, b - 8], [a + 4, b - 14]], '#c4714c', '#7e4229'); p.line([[a - 2.4, b - 17], [a + 2.4, b - 17]], '#d98a62', 3); };
/** A man with something in his hand, no taller than the people of the game. */
const man = (p: Pen, x: number, y: number, c: string, z = 0): void => { const [a, b] = iso(x, y, z); p.line([[a - 1.6, b], [a - 1.6, b - 5]], '#8a5a3c', 1.8); p.line([[a + 1.6, b], [a + 1.6, b - 5]], '#8a5a3c', 1.8); p.poly([[a - 3.4, b - 4], [a + 3.4, b - 4], [a + 2.6, b - 13], [a - 2.6, b - 13]], c); p.dot(a, b - 15.5, 2.9, '#e0aa80'); };

export const GREAT_PAINT: Record<Extract<BuildingType, 'curia' | 'circus' | 'campus' | 'saturn' | 'honos' | 'porticus'>, Paint> = {
  curia(p, t, e) { // One tall bare hall, and before it the round steps where the people met.
    const stone = e > 1; paved(p, stone ? '#cdbf9f' : '#b79a6a', '#8f7f5e44'); const h = stone ? 62 : 54, W: Tones = stone ? t.wall : WATTLE, base = 14;
    p.box(0.55, 0.25, 2.9, 2.2, 0, base, TUFA); courses(p, 0.55, 0.25, 2.9, 2.2, 0, base, 7); for (let k = 0; k < 4; k++) p.box(1.1, 2.45 + k * 0.11, 1.8, 0.11, 0, base - (k + 1) * 2.8, stone ? LIMESTONE : TUFA);
    p.box(0.75, 0.4, 2.5, 1.85, base, h, W); if (stone) { band(p, 0.75, 0.4, 2.5, 1.85, base, 10, t); for (const x of [0.75, 3.05]) p.box(x, 2.25, 0.2, 0.05, base, h, t.wall); } else frame(p, 0.75, 0.4, 2.5, 1.85, base, h);
    doorL(p, 1.68, 2.26, base, 0.64, 34, '#4b2f1c'); { const [a, b] = iso(2, 2.27, base); p.line([[a, b], [a, b - 34]], '#8a5f3a', 1.6); for (const d of [-8, 8]) for (const k of [8, 17, 26]) p.dot(a + d * 0.8, b - k + d * 0.4, 1.5, GOLD); } p.line([iso(1.6, 2.28, base + 36), iso(2.4, 2.28, base + 36)], t.base, 5);
    for (const x of [1.02, 1.84, 2.66]) doorL(p, x, 2.27, base + 42, 0.32, stone ? 13 : 8); for (const y of [0.65, 1.2, 1.75]) doorR(p, 3.25, y, base + 34, 0.28, 13);
    p.gable(0.58, 0.26, 2.84, 2.14, base + h, 32, t.roof, stone ? '#f7ecd2' : '#e3cda0', 'y'); p.line([iso(0.6, 2.42, base + h), iso(3.4, 2.42, base + h)], t.base, 5); roundel(p, t, 2, 2.42, base + h + 13, 7.5); crest(p, 2.42, [[0.62, base + h], [2, base + h + 31], [3.38, base + h]]);
    for (const [r, z] of [[0.62, 0], [0.45, 4]] as const) p.drum(2, 3.35, r, z, 4, stone ? LIMESTONE : TUFA); man(p, 2, 3.35, '#f4ead2', 8); for (const [x, y, c] of [[1.2, 3.35, '#f4ead2'], [1.45, 3.72, '#e5d3ac'], [2.75, 3.6, '#f4ead2'], [2.95, 3.25, '#d9c6a0']] as const) man(p, x, y, c);
    if (e > 2) for (const x of [0.35, 3.6]) { p.box(x - 0.15, 3.05, 0.3, 0.3, 0, 10, LIMESTONE); man(p, x, 3.2, '#c9923f', 10); } // Statues beside the steps.
    flag(p, t, 0.28, 3.7, 0, 58); flag(p, t, 3.72, 2.7, 0, 58);
  },
  circus(p, t, e) { // A long oval track between rows of seats, which were of wood for centuries, with a low wall down the middle.
    const stone = e > 1, seat = TIMBER; p.tile(0.05, 0.05, 3.9, 3.9, '#a98d5f');
    for (let k = 0; k < 4; k++) { const q = 0.1 + k * 0.2; p.box(q, q + 0.2, 0.2, 3.3 - q, 0, 34 - k * 8, seat); p.box(q, q, 3.9 - q, 0.2, 0, 34 - k * 8, seat); }
    for (let i = 0; i < 84; i++) { const k = i % 4, far = i % 3 !== 0, q = 0.25 + ((i * 17) % 61) / 17; if (q < 0.4 + k * 0.2 || (!far && q > 3.3)) continue; const [a, b] = far ? iso(q, 0.24 + k * 0.2, 34 - k * 8) : iso(0.22 + k * 0.2, q, 34 - k * 8); p.dot(a, b - 3, 2.4, ['#f4ead2', t.base, '#c9a25f', '#8fa9bd', '#e5d3ac'][i % 5]!, 3.4); p.dot(a, b - 7.5, 1.9, '#e0aa80'); }
    const sand = '#e2c68c', edge = '#b59459', oval = (w: number, c: string): void => { const at = (k: number): [number, number] => { const s = Math.sin(k), u = Math.cos(k); return iso(2.44 + (u > 0 ? 0.62 : -0.62) + u * w, 2.42 + s * w * 0.98); }; p.poly(Array.from({ length: 40 }, (_, i) => at((i / 40) * Math.PI * 2 + 0.01)), c); }; oval(0.92, edge); oval(0.86, sand);
    for (let i = 0; i < 12; i++) { const [a, b] = iso(1.2 + ((i * 7) % 24) / 10, 1.75 + ((i * 5) % 13) / 10); p.line([[a - 6, b - 3], [a + 6, b + 3]], '#cdae72', 1.4); }
    p.box(1.72, 2.34, 1.46, 0.16, 0, 7, stone ? LIMESTONE : TIMBER); for (const x of [1.62, 3.26]) for (const d of [-0.07, 0.05, 0.17]) { const [a, b] = iso(x, 2.38 + d, 0); p.poly([[a - 2.6, b], [a, b - 17], [a + 2.6, b]], GOLD, GOLD_DARK); } p.post(2.44, 2.42, 7, 24, '#f4efe0', '#a8a498', 5); { const [a, b] = iso(2.44, 2.42, 31); p.dot(a, b - 2, 3.6, t.base); }
    for (const [x, y, c, d] of [[1.95, 3.02, '#8f6a50', t.base], [3.05, 2.9, '#b08a68', '#3f7fb0']] as const) { const [a, b] = iso(x, y); steed(p, x, y, c); p.dot(a + 21, b + 4, 5.4, '#3f2d20'); p.dot(a + 21, b + 4, 3.8, GOLD); p.poly([[a + 14, b + 2], [a + 16, b - 7], [a + 27, b - 3], [a + 26, b + 4]], d); p.dot(a + 21, b - 15, 2.8, '#e0aa80'); p.line([[a + 21, b - 12], [a + 21, b - 4]], '#f4ead2', 5); p.line([[a + 18, b - 9], [a - 3, b - 13]], '#3f2e22', 1); }
    if (stone) { p.box(3.62, 1.5, 0.26, 2.1, 0, 20, t.wall); for (let i = 0; i < 4; i++) doorR(p, 3.88, 1.62 + i * 0.5, 0, 0.3, 14); p.line([iso(3.88, 1.5, 20), iso(3.88, 3.6, 20)], t.base, 4); } else for (let i = 0; i < 5; i++) stake(p, 3.78, 1.55 + i * 0.45, 12); // The starting gates.
    if (e > 2) { for (const x of [2, 2.28]) p.post(x, 2.42, 7, 13, '#f4efe0', '#a8a498', 3); p.line([iso(1.96, 2.42, 20), iso(2.32, 2.42, 20)], '#d8cba9', 2.4); for (let i = 0; i < 7; i++) { const [a, b] = iso(1.96 + i * 0.06, 2.42, 23); p.dot(a, b, 1.7, '#fffaf0', 2.3); } } // Seven eggs that count the laps.
    flag(p, t, 0.2, 3.72, 0, 56); flag(p, t, 3.75, 0.25, 34, 40); flag(p, t, 2, 0.2, 34, 34);
  },
  campus(p, t, e) { // The field of Mars: open ground where young men practise, with the altar of the god.
    p.tile(0.05, 0.05, 3.9, 3.9, '#8fa85c'); p.tile(0.95, 1.1, 2.75, 2.5, '#c3a46c'); for (let i = 0; i < 34; i++) { const [a, b] = iso(0.2 + ((i * 13) % 36) / 10, 0.2 + ((i * 23) % 37) / 10); p.line([[a - 1.5, b - 4], [a, b], [a + 1.8, b - 4.5]], i % 2 ? '#6f8c43' : '#a9c272', 1.4); }
    p.box(0.25, 0.25, 2.6, 0.62, 0, 24, t.wall); band(p, 0.25, 0.25, 2.6, 0.62, 0, 8, t); for (let i = 0; i < 6; i++) column(p, 0.38 + i * 0.48, 1.06, 0, 24, 5); p.gable(0.12, 0.12, 2.86, 1.06, 24, 16, t.roof, t.wall[0], 'x'); p.line([iso(0.14, 1.18, 24), iso(2.98, 1.18, 24)], t.base, 3.6);
    altar(p, 3.25, 0.4); { const [a, b] = iso(3.44, 0.34, 0); p.line([[a + 14, b + 6], [a + 14, b - 32]], '#6d4f36', 3); p.poly([[a + 10, b - 31], [a + 14, b - 44], [a + 18, b - 31]], '#d6dce2', '#7b858f'); } // The spear of Mars.
    for (const [x, y] of [[1.4, 1.75], [2, 1.75], [2.6, 1.75]] as const) { const [a, b] = iso(x, y); p.line([[a, b], [a, b - 27]], '#6d4f36', 4.4); p.line([[a - 9, b - 18], [a + 9, b - 18]], '#6d4f36', 3); p.dot(a, b - 29, 4.4, '#d8c08a'); p.dot(a + 7, b - 14, 4, t.dark, 7); p.dot(a + 7, b - 14, 2.8, t.base, 5.4); }
    for (const [x, y] of [[1.55, 2.2], [2.15, 2.2], [2.75, 2.2]] as const) { const [a, b] = iso(x, y); man(p, x, y, t.base); p.line([[a + 3, b - 10], [a + 9, b - 18]], '#aab4be', 2.2); p.dot(a - 4, b - 8, 3, '#d9c6a0', 4.6); }
    { const [a, b] = iso(1.35, 3.1); p.dot(a, b - 9, 12, '#7a4a2e'); p.dot(a, b - 9, 9.6, '#e8d6ab'); p.dot(a, b - 9, 6.4, t.base); p.dot(a, b - 9, 3, '#f0c14b'); p.line([[a - 1, b - 10], [a + 13, b - 20]], '#6d4f36', 2); } steed(p, 2.55, 3.05, '#8f6a50'); { const [a, b] = iso(2.55, 3.05); p.line([[a + 1, b - 20], [a + 1, b - 30]], t.base, 6); p.dot(a + 1, b - 34, 3, '#e0aa80'); p.line([[a - 6, b - 22], [a + 14, b - 38]], '#6d4f36', 1.8); }
    if (e > 2) { for (const y of [1.3, 1.95, 2.6]) { p.box(3.5, y, 0.36, 0.42, 0, 20, TUFA); } p.box(3.44, 1.25, 0.46, 1.85, 20, 5, LIMESTONE); } // Voting stands of the army.
    for (let i = 0; i < 12; i++) { if (i !== 5 && i !== 6) stake(p, 0.2 + i * 0.33, 3.88, 10); if (i > 1) stake(p, 3.88, 0.2 + i * 0.33, 10); } flag(p, t, 0.35, 3.6, 0, 62); flag(p, t, 0.35, 2.2, 0, 50); flag(p, t, 3.72, 1.05, 0, 54);
  },
  saturn(p, t, e) { // A temple on a high vault, and in the vault the treasury of the state.
    paved(p, '#cdbf9f', '#8f7f5e55'); const base = 30, H = 46, z = base + H;
    p.box(0.45, 0.15, 3.1, 2.75, 0, base, TUFA); courses(p, 0.45, 0.15, 3.1, 2.75, 0, base, 7); p.box(0.4, 0.1, 3.2, 2.85, base - 4, 4, LIMESTONE); for (let k = 0; k < 5; k++) p.box(2.05, 2.95 + k * 0.13, 1.4, 0.13, 0, base - 2 - (k + 1) * 5, LIMESTONE);
    doorL(p, 0.85, 2.96, 0, 0.72, 21, '#2f2018'); { const [a, b] = iso(1.21, 2.97, 0); for (const d of [-12, -6, 0, 6, 12]) p.line([[a + d, b + d / 2], [a + d, b + d / 2 - 20]], '#8f98a2', 1.8); for (const k of [6, 14]) p.line([[a - 15, b - 7.5 - k], [a + 15, b + 7.5 - k]], '#8f98a2', 1.8); p.dot(a, b - 10, 2.8, GOLD); } // Bars before the gold.
    p.box(0.68, 0.3, 2.64, 1.45, base, H, t.wall); band(p, 0.68, 0.3, 2.64, 1.45, base, 9, t); doorL(p, 1.7, 1.76, base, 0.6, 30, '#4a2c1c'); { const [a, b] = iso(2, 1.78, base + 11); p.dot(a, b, 7, '#ffcf6a55', 10); p.line([[a, b + 8], [a, b - 5]], '#e7d6ac', 4.6); p.dot(a, b - 8, 3, '#e7d6ac'); p.line([[a + 4, b + 6], [a + 5, b - 10]], GOLD, 1.8); }
    for (const y of [2.12, 2.72]) for (let i = 0; i < 6; i++) column(p, 0.68 + i * 0.528, y, base, H, 6.4); p.line([iso(0.5, 2.86, z + 1), iso(3.5, 2.86, z + 1)], t.base, 6); p.line([iso(0.5, 2.86, z + 4.4), iso(3.5, 2.86, z + 4.4)], t.light, 1.8);
    p.gable(0.4, 0.12, 3.2, 2.8, z + 3, 33, t.roof, '#f7ecd2', 'y'); roundel(p, t, 2, 2.92, z + 16, 8); crest(p, 2.92, [[0.44, z + 4], [2, z + 35], [3.56, z + 4]]); if (e > 2) for (const k of [0.6, 1.3, 2]) { const [q, r] = iso(2, k, z + 36); p.dot(q, r - 3, 3, GOLD); p.line([[q, r - 4], [q, r - 9]], GOLD, 2); }
    // Carriers bring sacks and a chest of coins.
    p.box(0.5, 3.35, 0.5, 0.32, 0, 9, TIMBER); { const [a, b] = iso(0.75, 3.5, 10); for (const [x, y] of [[-7, 0], [-2, -2], [3, 1], [7, 3], [1, 3]] as const) p.dot(a + x, b + y, 3, '#f0c14b', 2.2); } sack(p, 1.3, 3.55); sack(p, 1.55, 3.7); man(p, 1.75, 3.35, '#d9c6a0'); altar(p, 3.5, 3.5); flag(p, t, 0.25, 3.8, 0, 56); flag(p, t, 3.8, 2.9, 0, 56);
  },
  honos(p, t, e) { // Two temples side by side on one platform, for one may not serve two gods. Spoils of war hang on the walls.
    paved(p, '#d2c5a5', '#8f7f5e55'); const base = 18, H = 48, z = base + H; p.box(0.15, 0.2, 3.7, 2.55, 0, base, TUFA); courses(p, 0.15, 0.2, 3.7, 2.55, 0, base, 6); for (let k = 0; k < 4; k++) p.box(0.5, 2.75 + k * 0.12, 3, 0.12, 0, base - (k + 1) * 3.6, LIMESTONE);
    for (const [i, x] of [[0, 0.3], [1, 2.1]] as const) {
      p.box(x, 0.35, 1.6, 1.45, base, H, t.wall); band(p, x, 0.35, 1.6, 1.45, base, 9, t); doorL(p, x + 0.54, 1.81, base, 0.5, 29, '#4a2c1c'); { const [a, b] = iso(x + 0.79, 1.83, base + 10); p.dot(a, b, 6, '#ffcf6a55', 9); p.line([[a, b + 7], [a, b - 5]], '#e7d6ac', 4); p.dot(a, b - 8, 2.8, '#e7d6ac'); if (i) p.line([[a + 4, b + 7], [a + 4, b - 12]], '#d6dce2', 1.8); }
      for (let k = 0; k < 4; k++) column(p, x + 0.08 + k * 0.48, 2.45, base, H, 6.4); p.line([iso(x - 0.06, 2.6, z + 1), iso(x + 1.66, 2.6, z + 1)], t.base, 5); p.line([iso(x - 0.06, 2.6, z + 4), iso(x + 1.66, 2.6, z + 4)], t.light, 1.6);
      p.gable(x - 0.1, 0.22, 1.8, 2.42, z + 3, 25, t.roof, '#f7ecd2', 'y'); if (i) { const [a, b] = iso(x + 0.8, 2.64, z + 11); p.dot(a, b, 5, t.dark, 7.6); p.dot(a, b, 3.8, t.base, 6.2); p.line([[a - 7, b + 6], [a + 7, b - 8]], '#d6dce2', 2); } else wreath(p, x + 0.8, 2.64, z + 11); crest(p, 2.64, [[x - 0.06, z + 4], [x + 0.8, z + 26], [x + 1.66, z + 4]]);
    }
    for (const y of [0.65, 1.15, 1.6]) { const [a, b] = iso(3.71, y, base + 28); p.dot(a, b, 4.6, '#5c3b22', 7); p.dot(a, b, 3.4, ['#3f7fb0', '#c9923f', '#5f8f3c'][Math.round(y * 2) % 3]!, 5.6); p.dot(a, b, 1.4, GOLD); } // Shields of beaten peoples.
    for (const [x, y] of [[0.45, 3.55], [3.4, 3.5]] as const) { const [a, b] = iso(x, y); p.line([[a, b], [a, b - 30]], '#6d4f36', 4); p.line([[a - 9, b - 20], [a + 9, b - 20]], '#6d4f36', 3); p.poly([[a - 6, b - 22], [a + 6, b - 22], [a + 5, b - 9], [a - 5, b - 9]], '#c9923f', GOLD_DARK); p.dot(a, b - 29, 5, '#c9923f'); p.line([[a, b - 33], [a, b - 39]], t.base, 3.4); p.dot(a + 10, b - 15, 3.4, t.dark, 6); p.dot(a + 10, b - 15, 2.3, t.light, 4.6); } // Captured armor on a post.
    altar(p, 1.82, 3.45); if (e > 2) { flag(p, t, 1.1, 3.7, 0, 52); flag(p, t, 2.95, 3.75, 0, 52); }
  },
  porticus(p, t) { // Long vaults side by side, open toward the landing place, full of goods from overseas.
    paved(p, '#c2b697', '#8f7f5e55'); const base = 6, h = 32; p.box(0.15, 0.15, 3.7, 2.45, 0, base, TUFA);
    p.box(0.25, 0.25, 3.5, 2.2, base, h, TUFA); courses(p, 0.25, 0.25, 3.5, 2.2, base, h, 8); band(p, 0.25, 0.25, 3.5, 2.2, base, 5, t);
    for (let i = 0; i < 5; i++) { const x = 0.25 + i * 0.7; const arch = (u: number, k: number): ReturnType<typeof iso> => iso(x + 0.35 + Math.cos(u) * k, 2.46, base + 15 + Math.sin(u) * k * 36); p.poly([iso(x + 0.1, 2.46, base), ...Array.from({ length: 9 }, (_, n) => arch(Math.PI - (n / 8) * Math.PI, 0.25)), iso(x + 0.6, 2.46, base)], DARK); p.line(Array.from({ length: 9 }, (_, n) => arch(Math.PI - (n / 8) * Math.PI, 0.28)), LIMESTONE[2], 3); p.gable(x - 0.01, 0.16, 0.72, 2.4, base + h, 15, t.roof, t.wall[0], 'y'); if (i % 2 === 0) roundel(p, t, x + 0.35, 2.57, base + h + 6, 3.6); else sack(p, x + 0.3, 2.6); }
    for (const y of [0.55, 1.2, 1.85]) { const at = (u: number): ReturnType<typeof iso> => iso(3.76, y + 0.18 + Math.cos(u) * 0.18, base + 14 + Math.sin(u) * 7); p.poly([iso(3.76, y + 0.36, base), ...Array.from({ length: 9 }, (_, n) => at((n / 8) * Math.PI)), iso(3.76, y, base)], '#241812'); }
    for (const [x, y] of [[0.3, 3.15], [0.52, 3.25], [0.3, 3.45], [0.55, 3.55], [0.8, 3.42], [0.82, 3.72]] as const) jar(p, x, y); for (const [x, y, z] of [[1.25, 3.05, 0], [1.62, 3.05, 0], [1.25, 3.4, 0], [1.42, 3.1, 9]] as const) { p.box(x, y, 0.32, 0.3, z, 9, TIMBER); p.line([iso(x, y + 0.3, z + 4.5), iso(x + 0.32, y + 0.3, z + 4.5)], '#5e432e', 1.3); }
    { const [a, b] = iso(3.05, 3.3); p.line([[a - 11, b + 4], [a, b - 50]], '#7a583b', 4); p.line([[a + 11, b + 4], [a, b - 50]], '#5e432e', 4); p.line([[a, b - 48], [a - 24, b - 60]], '#7a583b', 3.6); p.line([[a - 23, b - 59], [a - 23, b - 30]], '#3f2e22', 1.4); p.poly([[a - 31, b - 30], [a - 15, b - 30], [a - 15, b - 18], [a - 31, b - 18]], '#b98d60', '#5e432e'); }
    man(p, 2.15, 3.45, '#d9c6a0'); man(p, 1.95, 3.75, '#c9a25f'); { const [a, b] = iso(1.95, 3.75, 16); p.dot(a + 4, b - 1, 5, '#d9c08c', 4); } for (const [x, y] of [[2.35, 3.86], [3.1, 3.86], [3.86, 3.86], [3.86, 3.1]] as const) p.post(x, y, 0, 11, '#8a6741', '#4d3726', 5.5); flag(p, t, 0.22, 3.86, 0, 56); flag(p, t, 3.75, 2.75, 0, 56);
  },
};
