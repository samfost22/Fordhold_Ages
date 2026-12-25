import type { ResourceKind, UnitType } from '../sim/types';
import type { Pen } from './pen';
import { RESOURCE_COLOR, type Team } from './sprites';

const BRONZE = '#c9923f', BRONZE_LIGHT = '#ecc675', IRON = '#d6dce2', WOOD = '#7b5a3c', SKIN = '#e3ae86', LEATHER = '#6d4f36';
type Helmet = 'bare' | 'cap' | 'pot' | 'feathers' | 'plumes' | 'crest';
type Weapon = 'spear' | 'long' | 'sword' | 'sling' | 'lance' | 'javelin';
interface Look { helmet: Helmet; weapon: Weapon; shield: 'none' | 'small' | 'large'; plate?: boolean; discs?: boolean; javelins?: boolean }
const LOOKS: Record<Exclude<UnitType, 'villager' | 'ram'>, (era: number) => Look> = {
  militia: era => ({ helmet: era ? 'pot' : 'cap', weapon: 'spear', shield: 'small' }),
  slinger: () => ({ helmet: 'bare', weapon: 'sling', shield: 'none' }),
  rider: () => ({ helmet: 'pot', weapon: 'lance', shield: 'small' }),
  hastatus: () => ({ helmet: 'feathers', weapon: 'sword', shield: 'large', javelins: true }),
  princeps: () => ({ helmet: 'feathers', weapon: 'sword', shield: 'large', plate: true }),
  hillman: () => ({ helmet: 'plumes', weapon: 'spear', shield: 'large', discs: true }),
  javelineer: () => ({ helmet: 'bare', weapon: 'javelin', shield: 'none', javelins: true }),
  triarius: () => ({ helmet: 'crest', weapon: 'long', shield: 'large', plate: true }),
};

/** Units are drawn live, facing right, feet at the origin. `walk` is a phase, `swing` runs 0..1, `era` counts from 0. */
export function drawUnit(p: Pen, type: UnitType, t: Team, walk: number, swing: number, carry: ResourceKind | null, era = 0, wall = false): void {
  if (type === 'ram') return ram(p, t, swing);
  const g = p.g, L = walk ? Math.sin(walk) * 4 : 0, bob = walk ? Math.abs(Math.cos(walk)) * 1.3 : 0, k = Math.sin(swing * Math.PI), look = type === 'villager' ? null : LOOKS[type](era), mounted = look?.weapon === 'lance';
  if (mounted) horse(p, t, walk); else { p.line([[-2.5, -8], [-2.5 + L, 0]], '#a9714f', 3.2); p.line([[2.5, -8], [2.5 - L, 0]], SKIN, 3.2); p.line([[-2.5 + L, -1], [-1 + L, 0]], LEATHER, 3); p.line([[2.5 - L, -1], [4 - L, 0]], LEATHER, 3); }
  g.save(); g.translate(0, (mounted ? -13 : 0) - bob);
  if (look?.javelins) for (const x of [-7.5, -5]) { p.line([[x, -4], [x - 3, -31]], WOOD, 1.6); p.poly([[x - 4.6, -30], [x - 3.4, -37], [x - 1.8, -30]], IRON); }
  // Tunic, team colored on every soldier; villagers wear undyed wool with a colored sash.
  const cloth = look ? t.base : '#e9dcc0', shade = look ? t.dark : '#b9a884';
  p.poly([[-5.6, -5.5], [5.6, -5.5], [4.6, -18], [-4.6, -18]], cloth); p.poly([[1, -5.5], [5.6, -5.5], [4.6, -18], [1, -18]], shade); p.line([[-5, -10], [5, -10]], look ? '#36271f' : t.base, look ? 1.8 : 2.8);
  if (look?.plate) { p.poly([[-3.2, -17], [3.4, -17], [3.4, -11], [-3.2, -11]], BRONZE); p.poly([[-3.2, -17], [0, -17], [0, -11], [-3.2, -11]], BRONZE_LIGHT); }
  if (look?.discs || look?.weapon === 'javelin') p.line([[-5, -9.6], [5, -9.6]], BRONZE_LIGHT, 3.2);
  if (look?.discs) for (const [x, y] of [[-1.6, -16], [2.2, -16], [0.3, -12.8]] as const) { p.dot(x, y, 2.1, '#8a5f12'); p.dot(x, y, 1.6, BRONZE_LIGHT); }
  p.dot(0, -22, 4.6, SKIN); p.dot(2.2, -22.4, 0.9, '#2a1c16');
  if (!look) {
    p.poly([[-4.8, -21], [-4.4, -26.6], [0, -28], [4, -26], [3, -24.4], [-2, -24]], '#4a3122');
    if (era) { p.dot(0.2, -26, 4.4, '#d9b96a', 3.6); p.dot(0.2, -24.8, 7.6, '#c9a552', 1.7); }
    if (carry) { p.dot(-7, -14, 5, RESOURCE_COLOR[carry]); p.dot(-8, -15.5, 1.8, '#ffffff70'); }
    const a = -0.9 + k * 1.7, x = 4 + Math.cos(a) * 11, y = -14 + Math.sin(a) * 11; p.line([[3, -14], [x, y]], WOOD, 2.2); p.line([[x - 3, y - 3], [x + 4, y + 2]], era ? IRON : BRONZE, 3); g.restore(); return;
  }
  helmet(p, t, look.helmet);
  if (look.weapon === 'lance') { p.line([[-8 + k * 9, -11], [24 + k * 9, -17]], WOOD, 2.2); p.poly([[24 + k * 9, -19.5], [31 + k * 9, -18], [24 + k * 9, -14.5]], IRON); }
  if (look.weapon === 'spear') { p.line([[-9 + k * 8, -11], [17 + k * 8, -18]], WOOD, 2); p.poly([[17 + k * 8, -20.5], [24 + k * 8, -19.6], [17 + k * 8, -15.6]], era ? IRON : BRONZE); }
  if (look.weapon === 'long') { if (swing || walk) { p.line([[-14 + k * 8, -10], [25 + k * 8, -19]], WOOD, 2.4); p.poly([[25 + k * 8, -22], [34 + k * 8, -21], [25 + k * 8, -16.6]], IRON); } else { p.line([[8, 0], [10, -38]], WOOD, 2.4); p.poly([[7.4, -37], [10.4, -47], [12.8, -37]], IRON); } }
  if (look.weapon === 'sword') { const a = -1.1 + k * 1.7, x = 5 + Math.cos(a) * 13, y = -14 + Math.sin(a) * 13; p.line([[4, -14], [x, y]], '#eef2f6', 3); p.line([[4, -14], [5.5, -15]], LEATHER, 4); }
  if (look.weapon === 'javelin') { const a = swing ? -9 + k * 22 : -6, y = swing ? -24 + k * 5 : -20; p.line([[3, -14], [a + 9, y + 1]], SKIN, 2.6); p.line([[a - 6, y + 2], [a + 18, y - 2]], WOOD, 1.8); p.poly([[a + 18, y - 4], [a + 24, y - 3], [a + 18, y]], IRON); }
  if (look.weapon === 'sling') {
    p.dot(-5, -9, 3.4, LEATHER, 4); const a = swing ? swing * 9 : 1.9, x = 5 + Math.cos(a) * (swing ? 11 : 9), y = -25 + Math.sin(a) * (swing ? 5 : 11) + (swing ? 0 : 6);
    p.line([[3, -14], [6, swing ? -25 : -17]], SKIN, 2.4); g.strokeStyle = '#efe0bd'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(6, swing ? -25 : -17); g.lineTo(x, y); g.stroke(); p.dot(x, y, 2, '#d8d2c4');
  }
  if (look.shield !== 'none') shield(p, t, look.shield === 'large', type, wall ? 5 : mounted ? -1 : 0, wall ? 1.3 : 1);
  g.restore();
}
/** Oblong for Rome, round for everyone else, so the sides differ in shape as well as color. */
function shield(p: Pen, t: Team, large: boolean, type: UnitType, x: number, k = 1): void {
  if (!large || !t.square) { const r = (large ? 7.6 : 6.2) * k; p.dot(x + 2, -11.5, r, t.dark); p.dot(x + 2, -11.5, r - 1.3, t.square ? BRONZE : t.base); p.dot(x + 2, -11.5, r * 0.36, t.square ? BRONZE_LIGHT : t.light); if (t.square) p.g.strokeStyle = t.base; return; }
  const rim = type === 'triarius' ? '#f4ead2' : type === 'princeps' ? BRONZE_LIGHT : t.dark, face = type === 'triarius' ? t.dark : t.base;
  p.dot(x + 2, -10.5, 6.2 * k, rim, 10.2 * k); p.dot(x + 2, -10.5, 4.8 * k, face, 8.7 * k); p.line([[x + 2, -10.5 - 7 * k], [x + 2, -10.5 + 7 * k]], t.light, 1.7); p.dot(x + 2, -10.5, 2.2, type === 'hastatus' ? t.light : BRONZE_LIGHT, 3);
}
function helmet(p: Pen, t: Team, kind: Helmet): void {
  if (kind === 'bare') { p.poly([[-4.8, -21], [-4.4, -26.6], [0, -28], [4, -26], [3, -24.4], [-2, -24]], '#4a3122'); return p.line([[-4.6, -24.2], [4.4, -25]], t.light, 1.8); }
  const metal = kind === 'cap' ? '#8a6544' : BRONZE, light = kind === 'cap' ? '#a98058' : BRONZE_LIGHT;
  p.poly([[-5.4, -21], [5.4, -22.6], [4.6, -27], [0, -30], [-4.6, -27.4]], metal); p.poly([[-4.6, -23], [-0.5, -23.6], [-0.5, -29.6], [-4, -27]], light);
  if (kind === 'feathers') for (const [x, c] of [[-3, t.base], [0, '#2c2422'], [3, t.base]] as const) p.line([[x * 0.5, -29], [x, -38]], c, 2.2);
  if (kind === 'plumes') for (const s of [-1, 1]) p.line([[s * 4.4, -25], [s * 6.4, -34], [s * 5.4, -39]], t.light, 2.4);
  if (kind === 'crest') { p.poly([[-9, -23], [-7, -31], [-1, -35], [5, -33], [1, -30], [-5, -27]], t.square ? '#f4ead2' : t.light); p.line([[-7, -31], [-1, -35], [5, -33]], t.base, 1.6); }
}
function horse(p: Pen, t: Team, walk: number): void {
  const s = walk ? Math.sin(walk) * 5 : 0; for (const [x, d] of [[-9, s], [-6, -s], [7, -s], [10, s]] as const) p.line([[x, -9], [x + d * 0.8, 0]], '#4d3a33', 3);
  p.dot(0, -13, 13, '#7d5a42', 6.5); p.poly([[6, -17], [13, -29], [18, -27], [14, -10]], '#7d5a42'); p.poly([[13, -29], [17, -30], [26, -22], [24, -18.5], [16, -21.5]], '#8f6a50'); p.poly([[14, -28], [15, -33.5], [17.4, -29]], '#7d5a42'); p.dot(18.4, -25.8, 1, '#2a1c16'); p.line([[7, -19], [13, -29.5]], '#2f2624', 3); p.line([[-12, -15], [-17, -7]], '#2f2624', 3); p.poly([[-7, -19], [6, -19], [8, -9], [-8, -9]], t.base); p.line([[-8, -9], [8, -9]], t.light, 1.8);
}
function wheel(p: Pen, x: number, y: number, r: number): void { p.dot(x, y, r, '#4a3626'); p.dot(x, y, r * 0.38, '#b48b5d'); }
/** A hide-covered shed on wheels with an iron-shod beam. */
function ram(p: Pen, t: Team, swing: number): void {
  const k = Math.sin(swing * Math.PI) * 9; wheel(p, -14, -5, 5); wheel(p, 8, -9, 5); p.line([[-22 + k, -13], [24 + k, -19]], WOOD, 7); p.dot(25 + k, -19, 5.5, '#8f949c'); p.dot(24 + k, -20.5, 2.4, IRON);
  p.poly([[-20, -13], [10, -19], [14, -32], [-16, -27]], '#9b7a52'); p.poly([[-16, -27], [14, -32], [8, -38], [-20, -33]], '#b8966a'); p.line([[-18, -20], [12, -25.5]], t.base, 4); wheel(p, -8, -1, 5); wheel(p, 16, -6, 5);
}
