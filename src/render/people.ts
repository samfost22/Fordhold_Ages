import type { ResourceKind, UnitType } from '../sim/types';
import type { Pen } from './pen';
import { isShip, type ShipType } from './ships';
import { RESOURCE_COLOR, type Team } from './sprites';

const BRONZE = '#c9923f', BRONZE_LIGHT = '#ecc675', IRON = '#d6dce2', WOOD = '#7b5a3c', SKIN = '#e3ae86', LEATHER = '#6d4f36';
type Helmet = 'bare' | 'cap' | 'pot' | 'feathers' | 'plumes' | 'crest' | 'wolf' | 'mane' | 'curl' | 'band' | 'veil';
type Weapon = 'staff' | 'spear' | 'long' | 'sword' | 'sling' | 'lance' | 'javelin' | 'slash' | 'curved' | 'pike' | 'bow';
interface Look { helmet: Helmet; weapon: Weapon; shield: 'none' | 'small' | 'large' | 'oval'; plate?: boolean; discs?: boolean; javelins?: boolean;
  /** What covers the body, if not a tunic in the team color. */ body?: 'skin' | 'linen' | 'white' | 'mail'; horse?: 'saddle' | 'bare' }
const GREY = '#8b8792', GREY_DARK = '#67636f', GREY_LIGHT = '#a7a3ad', HAIR = '#d9a441';
/** Riders and beasts: shadow on the ground, ring when chosen. Everyone else is one man wide. */
export const GIRTH: Partial<Record<UnitType, number>> = { ram: 17, rider: 17, numidian: 15, chariot: 26, elephant: 27, cart: 30, trader: 28 };
const LOOKS: Record<Exclude<UnitType, 'villager' | 'ram' | 'elephant' | 'cart' | 'trader' | ShipType>, (era: number) => Look> = {
  militia: era => ({ helmet: era ? 'pot' : 'cap', weapon: 'spear', shield: 'small' }),
  slinger: () => ({ helmet: 'bare', weapon: 'sling', shield: 'none' }),
  rider: () => ({ helmet: 'pot', weapon: 'lance', shield: 'small', horse: 'saddle' }),
  hastatus: () => ({ helmet: 'feathers', weapon: 'sword', shield: 'large', javelins: true }),
  princeps: () => ({ helmet: 'feathers', weapon: 'sword', shield: 'large', plate: true }),
  hillman: () => ({ helmet: 'plumes', weapon: 'spear', shield: 'large', discs: true }),
  javelineer: () => ({ helmet: 'bare', weapon: 'javelin', shield: 'none', javelins: true }),
  triarius: () => ({ helmet: 'crest', weapon: 'long', shield: 'large', plate: true }),
  veles: () => ({ helmet: 'wolf', weapon: 'javelin', shield: 'small', javelins: true }),
  gaul: () => ({ helmet: 'mane', weapon: 'slash', shield: 'oval', body: 'skin' }),
  chariot: () => ({ helmet: 'mane', weapon: 'javelin', shield: 'none', body: 'skin' }),
  pikeman: () => ({ helmet: 'curl', weapon: 'pike', shield: 'small', body: 'linen' }),
  archer: () => ({ helmet: 'band', weapon: 'bow', shield: 'none' }),
  libyan: () => ({ helmet: 'pot', weapon: 'spear', shield: 'large', body: 'mail' }),
  spaniard: () => ({ helmet: 'cap', weapon: 'curved', shield: 'oval', body: 'white' }),
  healer: () => ({ helmet: 'veil', weapon: 'staff', shield: 'none', body: 'white' }),
  numidian: () => ({ helmet: 'band', weapon: 'javelin', shield: 'small', horse: 'bare', body: 'white' }),
};

/** Units are drawn live, facing right, feet at the origin. `walk` is a phase, `swing` runs 0..1, `era` counts from 0. */
export function drawUnit(p: Pen, type: UnitType, t: Team, walk: number, swing: number, carry: ResourceKind | null, era = 0, wall = false): void {
  if (isShip(type)) return; // Painted in `ships.ts`.
  if (type === 'ram') return ram(p, t, swing);
  if (type === 'elephant') return elephant(p, t, walk, swing); if (type === 'cart') return cart(p, t, walk, carry); if (type === 'trader') return peddler(p, t, walk, carry !== null, era);
  const g = p.g, L = walk ? Math.sin(walk) * 4 : 0, bob = walk ? Math.abs(Math.cos(walk)) * 1.3 : 0, k = Math.sin(swing * Math.PI), look = type === 'villager' ? null : LOOKS[type](era), car = type === 'chariot', mounted = look?.horse !== undefined || car;
  if (car) chariot(p, t, walk); else if (mounted) horse(p, t, walk, look!.horse === 'saddle'); else { const legs = type === 'gaul' ? t.dark : SKIN; p.line([[-2.5, -8], [-2.5 + L, 0]], type === 'gaul' ? t.dark : '#a9714f', 3.2); p.line([[2.5, -8], [2.5 - L, 0]], legs, 3.2); p.line([[-2.5 + L, -1], [-1 + L, 0]], LEATHER, 3); p.line([[2.5 - L, -1], [4 - L, 0]], LEATHER, 3); }
  g.save(); g.translate(car ? -17 : 0, (car ? -11 : mounted ? -13 : 0) - bob);
  if (look?.javelins) for (const x of [-7.5, -5]) { p.line([[x, -4], [x - 3, -31]], WOOD, 1.6); p.poly([[x - 4.6, -30], [x - 3.4, -37], [x - 1.8, -30]], IRON); }
  // Tunic, team colored on every soldier; villagers wear undyed wool with a colored sash.
  const body = look?.body, cloth = !look ? '#e9dcc0' : body === 'skin' ? SKIN : body === 'linen' ? '#e6dcc4' : body === 'white' ? '#f1ece0' : t.base, shade = !look ? '#b9a884' : body === 'skin' ? '#c08a63' : body === 'linen' ? '#bfb291' : body === 'white' ? '#c9c2b4' : t.dark;
  p.poly([[-5.6, -5.5], [5.6, -5.5], [4.6, -18], [-4.6, -18]], cloth); p.poly([[1, -5.5], [5.6, -5.5], [4.6, -18], [1, -18]], shade); p.line([[-5, -10], [5, -10]], look ? '#36271f' : t.base, look ? 1.8 : 2.8);
  if (body === 'skin') p.poly([[-5.6, -5.5], [5.6, -5.5], [5, -10], [-5, -10]], t.base); if (body === 'white') p.line([[-5.4, -6.2], [5.4, -6.2]], t.base, 2.2); if (body === 'linen') { for (const x of [-4, -1.4, 1.4, 4]) p.line([[x, -9.6], [x * 1.15, -5]], t.base, 1.7); p.line([[-4.4, -17], [4.4, -17]], t.base, 1.8); }
  if (body === 'mail') { p.poly([[-5, -9], [5, -9], [4.6, -18], [-4.6, -18]], '#8d949c'); p.poly([[-5, -9], [0, -9], [0, -18], [-4.6, -18]], '#aab2ba'); }
  if (look?.plate) { p.poly([[-3.2, -17], [3.4, -17], [3.4, -11], [-3.2, -11]], BRONZE); p.poly([[-3.2, -17], [0, -17], [0, -11], [-3.2, -11]], BRONZE_LIGHT); }
  if (look?.discs || (look?.weapon === 'javelin' && !body)) p.line([[-5, -9.6], [5, -9.6]], BRONZE_LIGHT, 3.2);
  if (look?.discs) for (const [x, y] of [[-1.6, -16], [2.2, -16], [0.3, -12.8]] as const) { p.dot(x, y, 2.1, '#8a5f12'); p.dot(x, y, 1.6, BRONZE_LIGHT); }
  p.dot(0, -22, 4.6, SKIN); p.dot(2.2, -22.4, 0.9, '#2a1c16');
  if (!look) {
    p.poly([[-4.8, -21], [-4.4, -26.6], [0, -28], [4, -26], [3, -24.4], [-2, -24]], '#4a3122');
    if (era) { p.dot(0.2, -26, 4.4, '#d9b96a', 3.6); p.dot(0.2, -24.8, 7.6, '#c9a552', 1.7); }
    if (carry === 'wood') for (const [x, y] of [[0, 0], [1.6, -3.4], [-1.8, -3]] as const) { p.line([[-15 + x, -16.5 + y], [10 + x, -20.5 + y]], '#5f452f', 4.2); p.line([[-15 + x, -17.5 + y], [9 + x, -21.4 + y]], '#9a7650', 1.6); p.dot(-15 + x, -16.5 + y, 2, '#e8c998'); }
    else if (carry) { // A basket on the back, heaped with what they found.
      p.poly([[-14, -17], [-4.4, -17], [-5.4, -7.5], [-12.6, -7.5]], '#8a6238'); p.line([[-13.6, -14], [-4.8, -14]], '#b98d5a', 1.3); p.line([[-13, -10.8], [-5.2, -10.8]], '#b98d5a', 1.3); p.line([[-14.4, -17], [-4, -17]], '#c9a06a', 2);
      if (carry === 'food') for (const [x, y] of [[-12, -18.4], [-9.4, -19.6], [-6.6, -18.4], [-10.8, -20.6], [-7.8, -20.8]] as const) { p.dot(x, y, 1.9, '#d8375f'); p.dot(x - 0.6, y - 0.6, 0.6, '#ffd0da'); }
      else { const [dark, light] = carry === 'gold' ? ['#a5700f', '#ffd35a'] : ['#7f8592', '#d5d9e0']; for (const [x, y, r] of [[-11.4, -18.2, 3], [-6.6, -18, 2.8], [-9, -20.6, 3.1]] as const) { p.poly([[x - r, y + 1.6], [x - r * 0.5, y - r], [x + r * 0.7, y - r * 0.8], [x + r, y + 1.6]], dark); p.poly([[x - r, y + 1.6], [x - r * 0.5, y - r], [x + r * 0.2, y - r * 0.4], [x, y + 1.6]], light); } }
    }
    const a = -0.9 + k * 1.7, x = 4 + Math.cos(a) * 11, y = -14 + Math.sin(a) * 11; p.line([[3, -14], [x, y]], WOOD, 2.2); p.line([[x - 3, y - 3], [x + 4, y + 2]], era ? IRON : BRONZE, 3); g.restore(); return;
  }
  helmet(p, t, look.helmet);
  if (look.weapon === 'staff') { // A bag with bandages at the side. A stick to walk with, laid aside while he works.
    p.line([[-4, -17], [4.6, -9]], LEATHER, 1.8); p.poly([[2, -10], [8.4, -10], [8.8, -4], [2.4, -4]], '#8a6238', LEATHER); p.line([[2.2, -8.2], [8.5, -8.2]], '#c9a06a', 1.4); p.dot(5.4, -10.4, 1.9, '#f4ead2');
    if (swing) { p.line([[3, -15], [11 + k * 3, -12 + k * 3]], SKIN, 2.8); p.line([[9 + k * 3, -13 + k * 3], [13 + k * 3, -8 + k * 3]], '#fbf6ea', 3); } else { p.line([[3, -14], [9.4, -15]], SKIN, 2.6); p.line([[8.6, 0], [10.4, -31]], WOOD, 2.2); g.strokeStyle = '#5f8a3f'; g.lineWidth = 1.7; g.beginPath(); for (let i = 0; i <= 12; i++) { const y = -8 - i * 1.7, q = 9.2 - y * 0.03 + Math.sin(i * 1.15) * 2.6; if (i) g.lineTo(q, y); else g.moveTo(q, y); } g.stroke(); p.dot(11.6, -30, 1.7, '#5f8a3f'); }
  }
  if (look.weapon === 'lance') { p.line([[-8 + k * 9, -11], [24 + k * 9, -17]], WOOD, 2.2); p.poly([[24 + k * 9, -19.5], [31 + k * 9, -18], [24 + k * 9, -14.5]], IRON); }
  if (look.weapon === 'spear') { p.line([[-9 + k * 8, -11], [17 + k * 8, -18]], WOOD, 2); p.poly([[17 + k * 8, -20.5], [24 + k * 8, -19.6], [17 + k * 8, -15.6]], era ? IRON : BRONZE); }
  if (look.weapon === 'long') { if (swing || walk) { p.line([[-14 + k * 8, -10], [25 + k * 8, -19]], WOOD, 2.4); p.poly([[25 + k * 8, -22], [34 + k * 8, -21], [25 + k * 8, -16.6]], IRON); } else { p.line([[8, 0], [10, -38]], WOOD, 2.4); p.poly([[7.4, -37], [10.4, -47], [12.8, -37]], IRON); } }
  if (look.weapon === 'sword') { const a = -1.1 + k * 1.7, x = 5 + Math.cos(a) * 13, y = -14 + Math.sin(a) * 13; p.line([[4, -14], [x, y]], '#eef2f6', 3); p.line([[4, -14], [5.5, -15]], LEATHER, 4); }
  if (look.weapon === 'javelin') { const a = swing ? -9 + k * 22 : -6, y = swing ? -24 + k * 5 : -20; p.line([[3, -14], [a + 9, y + 1]], SKIN, 2.6); p.line([[a - 6, y + 2], [a + 18, y - 2]], WOOD, 1.8); p.poly([[a + 18, y - 4], [a + 24, y - 3], [a + 18, y]], IRON); }
  if (look.weapon === 'slash') { const a = -1.3 + k * 1.9, x = 5 + Math.cos(a) * 17, y = -14 + Math.sin(a) * 17; p.line([[4, -14], [x, y]], '#eef2f6', 3.2); p.line([[4, -14], [5.6, -15.4]], '#8a5f12', 4.4); }
  if (look.weapon === 'curved') { const a = -1.1 + k * 1.8, c = Math.cos(a), s = Math.sin(a), at = (l: number, off: number): [number, number] => [5 + c * l - s * off, -14 + s * l + c * off]; p.poly([at(0, -1), at(8, -2.6), at(14, 0.4), at(9, 2.4), at(0, 1)], '#eef2f6', '#7f8791'); p.line([at(-1, 0), at(1, 0)], LEATHER, 4); }
  if (look.weapon === 'pike') { if (swing || walk) { const y = -13; p.line([[-16 + k * 7, y + 3], [44 + k * 7, y - 7]], WOOD, 2.2); p.poly([[44 + k * 7, y - 9.6], [52 + k * 7, y - 8.4], [44 + k * 7, y - 4.6]], IRON); } else { p.line([[8, 0], [12, -58]], WOOD, 2.2); p.poly([[9.6, -57], [12.6, -66], [14.8, -57]], IRON); } }
  if (look.weapon === 'bow') { const d = swing ? k * 5 : 0; p.line([[3, -14], [11, -15]], SKIN, 2.6); g.strokeStyle = '#8a5a2b'; g.lineWidth = 2.2; g.beginPath(); g.arc(4, -15, 11, -1.15, 1.15); g.stroke(); g.strokeStyle = '#efe0bd'; g.lineWidth = 1; g.beginPath(); g.moveTo(8.5, -25); g.lineTo(8 - d, -15); g.lineTo(8.5, -5); g.stroke(); if (!swing || swing < 0.6) p.line([[7 - d, -15], [18 - d, -15]], IRON, 1.4); p.line([[-6, -8], [-3.6, -20]], LEATHER, 4.4); p.line([[-4, -20], [-3.2, -24]], IRON, 1.6); }
  if (look.weapon === 'sling') {
    p.dot(-5, -9, 3.4, LEATHER, 4); const a = swing ? swing * 9 : 1.9, x = 5 + Math.cos(a) * (swing ? 11 : 9), y = -25 + Math.sin(a) * (swing ? 5 : 11) + (swing ? 0 : 6);
    p.line([[3, -14], [6, swing ? -25 : -17]], SKIN, 2.4); g.strokeStyle = '#efe0bd'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(6, swing ? -25 : -17); g.lineTo(x, y); g.stroke(); p.dot(x, y, 2, '#d8d2c4');
  }
  if (look.shield === 'oval') { const x = mounted ? 0 : 1; p.dot(x + 2, -11, 5.8, t.dark, 9.4); p.dot(x + 2, -11, 4.5, t.base, 8); p.line([[x + 2, -18], [x + 2, -4]], t.light, 1.6); p.dot(x + 2, -11, 2, '#8d949c', 2.8); }
  else if (look.shield !== 'none') shield(p, t, look.shield === 'large', type, wall ? 5 : mounted ? -1 : 0, wall ? 1.3 : 1);
  g.restore();
}
/** Oblong for Rome, round for everyone else, so the sides differ in shape as well as color. */
function shield(p: Pen, t: Team, large: boolean, type: UnitType, x: number, k = 1): void {
  if (!large || !t.square) { const r = (large ? 7.6 : 6.2) * k; p.dot(x + 2, -11.5, r, t.dark); p.dot(x + 2, -11.5, r - 1.3, t.square ? BRONZE : t.base); p.dot(x + 2, -11.5, r * 0.36, t.square ? BRONZE_LIGHT : t.light); if (t.square) p.g.strokeStyle = t.base; return; }
  const rim = type === 'triarius' ? '#f4ead2' : type === 'princeps' ? BRONZE_LIGHT : t.dark, face = type === 'triarius' ? t.dark : t.base;
  p.dot(x + 2, -10.5, 6.2 * k, rim, 10.2 * k); p.dot(x + 2, -10.5, 4.8 * k, face, 8.7 * k); p.line([[x + 2, -10.5 - 7 * k], [x + 2, -10.5 + 7 * k]], t.light, 1.7); p.dot(x + 2, -10.5, 2.2, type === 'hastatus' ? t.light : BRONZE_LIGHT, 3);
}
function helmet(p: Pen, t: Team, kind: Helmet): void {
  if (kind === 'mane') { p.poly([[-5.6, -18], [-6.4, -25], [-5, -31], [-2.4, -28.4], [0, -32.6], [2, -28.6], [5, -30], [4.6, -25], [2.8, -24.6], [-2.4, -24]], HAIR); return p.line([[1, -19.6], [4.2, -18.4]], HAIR, 2); }
  if (kind === 'band') { p.poly([[-4.8, -21], [-4.6, -26.2], [0, -27.6], [4, -25.8], [3, -24.2], [-2, -23.8]], '#2f2320'); return p.line([[-4.8, -24.4], [4.4, -25.2]], t.base, 2); }
  if (kind === 'wolf') { p.poly([[-7.6, -13], [-6.6, -25], [-3, -30], [3, -29], [7.4, -24.4], [4, -23], [-2.6, -23], [-3.6, -15]], '#8c867e'); p.poly([[-4.4, -29], [-4.6, -34], [-1.4, -30.2]], '#6e6962'); p.poly([[-0.6, -30], [0.6, -34.6], [2.6, -29.6]], '#6e6962'); p.dot(3.4, -26.4, 0.9, '#2a1c16'); return p.line([[5.4, -24.2], [7.2, -24.2]], '#2a1c16', 1.4); }
  if (kind === 'veil') { p.poly([[-5.4, -12], [-5.8, -24], [-2.6, -28.4], [2, -28], [4.4, -25.4], [2, -24.4], [-1.6, -22], [-2, -14]], '#fbf6ea', '#c9c2b4'); return p.line([[-5.4, -23], [3.8, -25.6]], t.base, 1.8); }
  if (kind === 'curl') { p.poly([[-5.4, -20.6], [5.4, -22.6], [4.8, -27], [1, -31], [3.6, -34.4], [-1.4, -34], [-5, -28.6]], BRONZE); p.poly([[-4.6, -22.6], [-0.6, -23.4], [-0.6, -30.6], [-4.2, -28]], BRONZE_LIGHT); return p.line([[-4.6, -29], [-8, -23]], t.base, 2.4); }
  if (kind === 'bare') { p.poly([[-4.8, -21], [-4.4, -26.6], [0, -28], [4, -26], [3, -24.4], [-2, -24]], '#4a3122'); return p.line([[-4.6, -24.2], [4.4, -25]], t.light, 1.8); }
  const metal = kind === 'cap' ? '#8a6544' : BRONZE, light = kind === 'cap' ? '#a98058' : BRONZE_LIGHT;
  p.poly([[-5.4, -21], [5.4, -22.6], [4.6, -27], [0, -30], [-4.6, -27.4]], metal); p.poly([[-4.6, -23], [-0.5, -23.6], [-0.5, -29.6], [-4, -27]], light);
  if (kind === 'feathers') for (const [x, c] of [[-3, t.base], [0, '#2c2422'], [3, t.base]] as const) p.line([[x * 0.5, -29], [x, -38]], c, 2.2);
  if (kind === 'plumes') for (const s of [-1, 1]) p.line([[s * 4.4, -25], [s * 6.4, -34], [s * 5.4, -39]], t.light, 2.4);
  if (kind === 'crest') { p.poly([[-9, -23], [-7, -31], [-1, -35], [5, -33], [1, -30], [-5, -27]], t.square ? '#f4ead2' : t.light); p.line([[-7, -31], [-1, -35], [5, -33]], t.base, 1.6); }
}
function horse(p: Pen, t: Team, walk: number, saddle = true): void {
  const s = walk ? Math.sin(walk) * 5 : 0; for (const [x, d] of [[-9, s], [-6, -s], [7, -s], [10, s]] as const) p.line([[x, -9], [x + d * 0.8, 0]], '#4d3a33', 3);
  p.dot(0, -13, 13, '#7d5a42', 6.5); p.poly([[6, -17], [13, -29], [18, -27], [14, -10]], '#7d5a42'); p.poly([[13, -29], [17, -30], [26, -22], [24, -18.5], [16, -21.5]], '#8f6a50'); p.poly([[14, -28], [15, -33.5], [17.4, -29]], '#7d5a42'); p.dot(18.4, -25.8, 1, '#2a1c16'); p.line([[7, -19], [13, -29.5]], '#2f2624', 3); p.line([[-12, -15], [-17, -7]], '#2f2624', 3); if (saddle) p.poly([[-7, -19], [6, -19], [8, -9], [-8, -9]], t.base); p.line([[-8, -9], [8, -9]], t.light, 1.8);
}
/** Two small horses and a light, open car with a fighter in it. */
function chariot(p: Pen, t: Team, walk: number): void {
  const g = p.g; g.save(); g.translate(17, -5); g.scale(0.82, 0.82); horse(p, t, walk ? walk + 1.4 : 0, false); g.restore(); g.save(); g.translate(13, 1); g.scale(0.86, 0.86); horse(p, t, walk, true); g.restore();
  p.line([[-14, -9], [10, -13]], WOOD, 2.6); p.poly([[-28, -9], [-9, -11], [-8, -20], [-27, -18]], t.base, t.dark); p.line([[-27, -18.6], [-8, -20.6]], WOOD, 2.6);
  const r = 8.4, a = walk ? walk * 0.7 : 0.4; p.dot(-18, -8, r, '#4a3626'); p.dot(-18, -8, r - 2.2, '#8fae5a'); for (let i = 0; i < 3; i++) { const c = Math.cos(a + i * 1.047) * (r - 1.4), s = Math.sin(a + i * 1.047) * (r - 1.4); p.line([[-18 - c, -8 - s], [-18 + c, -8 + s]], '#4a3626', 1.8); } p.dot(-18, -8, 2, '#b48b5d');
}
/** An elephant with a driver on its neck and a cloth in the team color. */
function elephant(p: Pen, t: Team, walk: number, swing: number): void {
  const s = walk ? Math.sin(walk) * 4 : 0, k = Math.sin(swing * Math.PI), g = p.g;
  for (const [x, d, c] of [[-13, -s, GREY_DARK], [9, s, GREY_DARK], [-17, s, GREY], [13, -s, GREY]] as const) { p.line([[x, -20], [x + d, -3]], c, 8.6); p.line([[x + d - 3, -1], [x + d + 3.4, -1]], '#4d4a55', 3); }
  p.line([[-24, -34], [-28, -17]], GREY_DARK, 2.4); p.dot(-3, -31, 23, GREY, 14.5); p.dot(-6, -36, 17, GREY_LIGHT, 7);
  p.poly([[-16, -44.6], [6, -45], [9, -25], [-17, -24]], t.base, t.dark); p.line([[-17, -26], [9, -27]], t.light, 2.4);
  // Trunk swings up when it strikes.
  const lift = k * 17; p.line([[25, -36], [32, -27 - lift * 0.4], [33 + k * 5, -13 - lift]], GREY_DARK, 6.4); p.line([[32, -27 - lift * 0.4], [33 + k * 5, -13 - lift]], GREY, 4.4);
  p.dot(20, -39, 11.4, GREY, 12); p.dot(18, -45, 7, GREY_LIGHT, 4.6); p.line([[24, -29], [33, -25], [37, -28]], '#f3ead2', 3); p.dot(25.4, -41, 1.3, '#201a1c'); p.poly([[8, -48], [17, -49], [18, -38], [13, -27], [7, -33]], GREY_DARK); p.poly([[9.6, -46], [15.6, -47], [16.4, -38], [12.6, -30], [9, -34]], GREY_LIGHT);
  g.save(); g.translate(5, -39); p.poly([[-5, -4], [5.4, -4], [4.4, -15], [-4.4, -15]], '#f1ece0'); p.line([[-4.8, -7], [5, -7]], t.base, 2.4); p.dot(0, -19, 4.4, '#8a5a3c'); p.poly([[-4.8, -18.4], [-4.6, -23.4], [0, -25], [4.4, -23], [3, -21], [-2, -20.6]], t.light); p.line([[3, -12], [9, -14 + k * 5]], '#8a5a3c', 2.6); p.line([[8, -8 + k * 5], [13, -25 + k * 7]], WOOD, 2); p.poly([[11.6, -24.6 + k * 7], [14, -31 + k * 7], [15, -24 + k * 7]], IRON); g.restore();
}
/** One of the pale oxen of central Italy, with its head low. */
function ox(p: Pen, walk: number): void {
  const s = walk ? Math.sin(walk) * 3.4 : 0; for (const [x, d] of [[-9, s], [-6, -s], [7, -s], [10, s]] as const) p.line([[x, -8], [x + d, 0]], '#a89a86', 3.4);
  p.line([[-13, -16], [-15.5, -6]], '#8d7f6c', 1.8); p.dot(-1, -14, 13, '#d8ccb8', 6.8); p.dot(-3, -16.6, 9.4, '#ece3d3', 3.4); p.poly([[8, -20], [15, -21], [16, -13], [9, -10]], '#cfc2ac');
  p.poly([[13, -21.5], [18.6, -21], [23, -13.4], [20.4, -11.4], [14, -14]], '#e2d7c4'); p.dot(21.6, -12.8, 1.8, '#9c8573'); p.dot(18, -18, 0.9, '#2a1c16'); p.line([[14.4, -21], [13.4, -25], [16, -28]], '#7d6a55', 2); p.line([[17.6, -21], [19.4, -25], [22.4, -26]], '#7d6a55', 2);
}
/** Two oxen before a cart with solid wheels, heaped with whatever there is most of. */
function cart(p: Pen, t: Team, walk: number, load: ResourceKind | null): void {
  const g = p.g, disc = (x: number, y: number, r: number): void => { // Planks joined by two battens, as the Romans had them for heavy carts.
    const a = walk ? walk * 0.35 : 0.5, c = Math.cos(a), n = Math.sin(a), at = (u: number, v: number): [number, number] => [x + (u * c - v * n) * r, y + (u * n + v * c) * r]; p.dot(x, y, r, '#3f2d20'); p.dot(x, y, r - 1.5, '#a07a50');
    for (const v of [-0.28, 0.28]) p.line([at(-0.74, v), at(0.74, v)], '#6d4f36', 1); for (const u of [-0.42, 0.42]) p.line([at(u, -0.66), at(u, 0.66)], '#5b4029', 1.9); p.dot(x, y, 2.1, '#3f2d20');
  };
  disc(-14, -10, 7.4); g.save(); g.translate(19, -5); g.scale(0.92, 0.92); ox(p, walk ? walk + 1.6 : 0); g.restore();
  p.poly([[-35, -14], [-3, -18], [1, -27], [-31, -23]], '#6d4f36');
  if (load) {
    const c = RESOURCE_COLOR[load];
    if (load === 'wood') for (const [x, y] of [[-15, -28], [-17, -24.6], [-13, -31.4]] as const) { p.line([[x - 16, y + 2], [x + 14, y - 1.6]], '#6b4a2e', 5); p.line([[x - 16, y + 1], [x + 14, y - 2.6]], '#9a7048', 2.4); p.dot(x + 14, y - 1.6, 2.4, '#ecd0a2'); }
    else if (load === 'food') for (const [x, y] of [[-25, -27], [-8, -29], [-17, -29], [-13, -35], [-21, -34]] as const) { p.dot(x, y, 6.2, '#b89a68', 5.6); p.dot(x - 1, y - 1.2, 4.6, '#dcc08c', 3.8); p.line([[x - 1, y - 5], [x + 1.6, y - 6.6]], '#8a6a3e', 1.8); }
    else for (const [x, y, r] of [[-26, -26, 5], [-17, -28, 6.4], [-7, -28, 5.4], [-12, -33, 5], [-21, -32, 4.6]] as const) { p.poly([[x - r, y + 3], [x - r * 0.7, y - r * 0.8], [x + r * 0.3, y - r], [x + r, y - 1], [x + r * 0.8, y + 4]], c, '#00000040'); p.poly([[x - r * 0.7, y - r * 0.8], [x + r * 0.3, y - r], [x, y - 0.6]], '#ffffff55'); }
  }
  p.poly([[-35, -14], [-3, -18], [-1, -26], [-34, -22]], '#8a6544'); p.line([[-34.5, -18], [-2, -22]], '#5f442e', 1.4); p.poly([[-29, -22.6], [-12, -24.7], [-12.6, -17.4], [-28.6, -15.2]], t.base, t.dark); p.line([[-28.8, -16.6], [-12.6, -18.6]], t.light, 1.8);
  p.line([[-4, -15], [31, -12]], WOOD, 2.8); g.save(); g.translate(16, 1); ox(p, walk); g.restore(); p.line([[27, -22], [33, -27]], '#5f442e', 3.4); disc(-20, -7.6, 8.6);
}
/** A mule before a light cart with two wheels, and the Trader who leads it. Jars and cloth on the way out, a chest of coins on the way home. */
function peddler(p: Pen, t: Team, walk: number, gold: boolean, era: number): void {
  const g = p.g, s = walk ? Math.sin(walk) * 4 : 0, r = 8.6, a = walk ? walk * 0.5 : 0.4; g.save(); g.translate(-7, 0);
  for (const [x, d, c] of [[4, -s, '#5a5048'], [18, s, '#5a5048'], [7, s, '#75695f'], [21, -s, '#75695f']] as const) p.line([[x, -10], [x + d, -1]], c, 3);
  p.line([[1, -17], [-1, -8]], '#3d3531', 2); p.dot(12, -14.5, 12, '#857869', 6.4); p.dot(11, -17, 9, '#9a8c7b', 3.2); p.poly([[17, -19], [24, -29], [28, -27], [24, -11]], '#857869'); p.poly([[23, -29], [27, -30], [35, -23], [33.6, -19.6], [26, -22]], '#9a8c7b'); p.dot(34, -21, 1.9, '#e2d6c4');
  p.poly([[22.6, -28], [21.4, -34.4], [25.4, -29.4]], '#5a5048'); p.poly([[25, -29], [25.8, -35.6], [28.2, -29]], '#75695f'); p.dot(28.6, -25.8, 1, '#1f1815'); p.line([[17.6, -19.6], [24, -29.4]], '#3d3531', 2.2); p.poly([[6, -20.6], [16, -20.6], [17, -13], [5.4, -13]], t.base, t.dark);
  // The load lies behind the side of the cart, in front of the cloth.
  if (gold) { p.poly([[-29, -18], [-13, -20], [-13, -31], [-29, -29]], '#7a5231', '#4d3322'); p.poly([[-29, -29], [-13, -31], [-15, -35], [-27, -33.4]], '#93663f', '#4d3322'); for (const x of [-26, -16]) p.line([[x, -18.6], [x, -32.6]], '#c9923f', 1.8); for (const [x, y] of [[-24, -35], [-20, -36.6], [-17, -35.4], [-21.6, -34.4]] as const) { p.dot(x, y, 2.8, '#a5700f', 2); p.dot(x, y - 0.8, 2.5, '#ffd35a', 1.6); } }
  else { for (const [x, y] of [[-28, -27], [-22, -28.4], [-16, -28]] as const) { p.dot(x, y, 3.6, '#a65732', 6.4); p.dot(x - 1, y - 1, 1.7, '#cf7f52', 4.4); p.line([[x, y - 6], [x, y - 10.4]], '#a65732', 2.8); p.line([[x - 2.2, y - 10.4], [x + 2.2, y - 10.4]], '#cf7f52', 1.8); } for (const [y, c] of [[-23, '#5f7fa8'], [-26.6, '#e0c98c']] as const) { p.dot(-9, y, 3.4, c, 2.4); p.dot(-9, y, 1.5, '#ffffff80', 1); } }
  p.poly([[-32, -14], [-5, -17], [-3.6, -23], [-31.6, -20.4]], '#a07a50', '#5f442e'); p.line([[-31.6, -17.2], [-4.4, -20]], '#5f442e', 1.3); p.line([[-32, -20.4], [-3.4, -23.2]], t.base, 2.2); p.line([[-6, -14.6], [20, -13]], WOOD, 2.6);
  if (era > 1) { g.strokeStyle = '#8a6544'; g.lineWidth = 1.6; for (const x of [-30, -6]) { g.beginPath(); g.moveTo(x, -20); g.lineTo(x + 1, -45); g.stroke(); } p.poly([[-33, -45], [-4, -48], [-2, -43.4], [-7, -41.6], [-12, -44], [-17, -41.4], [-22, -43.6], [-27, -40.6], [-32, -41.6]], '#efe4cb', '#b9a884'); p.line([[-32.4, -44.4], [-3.4, -47.4]], t.base, 2); }
  p.dot(-19, -9, r, '#4a3626'); p.dot(-19, -9, r - 2, '#c4a57b'); for (let i = 0; i < 3; i++) { const c = Math.cos(a + i * 1.047) * (r - 1.2), n = Math.sin(a + i * 1.047) * (r - 1.2); p.line([[-19 - c, -9 - n], [-19 + c, -9 + n]], '#4a3626', 1.8); } p.dot(-19, -9, 2.2, '#b48b5d');
  // He walks at the mule's side with the rein in his hand.
  p.line([[33, -20], [40, -16]], LEATHER, 1.5); g.save(); g.translate(46, 2); p.line([[-2, -8], [-2 + s * 0.8, 0]], '#a9714f', 3); p.line([[2, -8], [2 - s * 0.8, 0]], SKIN, 3); p.poly([[-5.4, -5], [5.4, -5], [4.4, -18], [-4.4, -18]], '#e9dcc0'); p.poly([[-5.4, -5], [0.4, -5], [4.4, -18], [-4.4, -18]], t.base); p.line([[-5, -9.6], [5, -9.6]], '#36271f', 1.7); p.line([[-3, -15], [-6.4, -17.6]], SKIN, 2.6); p.dot(0, -22, 4.5, SKIN); p.dot(2.2, -22.4, 0.9, '#2a1c16');
  p.dot(0, -25, 7.6, '#a98a58', 2); p.dot(0, -27, 4.4, '#c9a86c', 3.2); g.restore(); g.restore();
}
function wheel(p: Pen, x: number, y: number, r: number): void { p.dot(x, y, r, '#4a3626'); p.dot(x, y, r * 0.38, '#b48b5d'); }
/** A hide-covered shed on wheels with an iron-shod beam. */
function ram(p: Pen, t: Team, swing: number): void {
  const k = Math.sin(swing * Math.PI) * 9; wheel(p, -14, -5, 5); wheel(p, 8, -9, 5); p.line([[-22 + k, -13], [24 + k, -19]], WOOD, 7); p.dot(25 + k, -19, 5.5, '#8f949c'); p.dot(24 + k, -20.5, 2.4, IRON);
  p.poly([[-20, -13], [10, -19], [14, -32], [-16, -27]], '#9b7a52'); p.poly([[-16, -27], [14, -32], [8, -38], [-20, -33]], '#b8966a'); p.line([[-18, -20], [12, -25.5]], t.base, 4); wheel(p, -8, -1, 5); wheel(p, 16, -6, 5);
}
