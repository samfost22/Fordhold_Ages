import { NODES, TECHS, UNITS } from '../sim/data';
import type { BuildingType, NodeType, PlayerId, TechId, UnitType } from '../sim/types';
import { eraOf } from '../sim/upgrades';
import { Pen } from './pen';
import { drawUnit } from './people';
import { nodeSprite } from './nature';
import { isShip, shipSprite, type ShipType } from './ships';
import { buildingSprite, TEAMS, type Sprite } from './sprites';

/** Fits a picture into the frame of an icon. */
function fit(s: Sprite): HTMLCanvasElement { const c = document.createElement('canvas'); c.width = 80; c.height = 72; const [x, y, w, h] = s.bounds, k = Math.min(80 / w, 72 / h); c.getContext('2d')!.drawImage(s.canvas, x, y, w, h, 40 - (w * k) / 2, 36 - (h * k) / 2, w * k, h * k); return c; }
/** 40 x 36 picture of anything that can be trained, built, researched or placed. */
export function icon(t: UnitType | BuildingType | TechId | NodeType | 'shieldWall', era = 0, owner: PlayerId = 0): HTMLCanvasElement {
  if (t === 'shieldWall') { const c = document.createElement('canvas'); c.width = 80; c.height = 72; const p = new Pen(c.getContext('2d')!), { base, dark, light } = TEAMS[owner]; for (const x of [18, 62, 40]) { p.dot(x, 36, 17, dark, 30); p.dot(x, 36, 13.5, base, 26); p.line([[x, 14], [x, 58]], light, 4); p.dot(x, 36, 6, light, 8); } return c; }
  if (t in TECHS) {
    if (t === 'pavedRoads') return icon('road', 2); if (t === 'latinAllies') return icon('rider', era, owner); if (t === 'heavyJavelins') return icon('hastatus', era, owner);
    const d = TECHS[t as TechId]; if (eraOf(t as TechId)) return icon('townCenter', eraOf(t as TechId) - 1); if (t === 'corvus') return fit(shipSprite('quinquereme', owner, { heading: 7, sail: false, people: 3, goods: null, oars: 1, bridge: true })); if (t === 'rowers') return fit(shipSprite('trireme', owner, { heading: 7, sail: false, people: 0, goods: null, oars: 3 })); if (t === 'stoneWalls') return icon('wall', 1); if (t === 'strongTowers') return icon('tower', era);
    if (d.at !== 'barracks' && t !== 'aqueduct' && t !== 'denarius') { const c = icon(d.at, era), g = c.getContext('2d')!; new Pen(g).poly([[50, 34], [64, 14], [78, 34], [69, 34], [69, 50], [59, 50], [59, 34]], '#f0b92e', '#4a3608'); return c; }
    const c = document.createElement('canvas'); c.width = 80; c.height = 72; const p = new Pen(c.getContext('2d')!);
    if (t === 'weapons1') { p.line([[14, 62], [58, 18]], '#7b5a3c', 6); p.poly([[52, 12], [74, 4], [62, 26]], '#d6dce2'); p.dot(26, 28, 17, '#741219'); p.dot(26, 28, 13, '#c9923f'); p.dot(26, 28, 5, '#ecc675'); }
    else if (t === 'weapons2') { p.line([[24, 54], [62, 10]], '#eef2f6', 9); p.line([[16, 44], [36, 62]], '#f0b92e', 7); p.line([[22, 56], [14, 65]], '#6d4f36', 8); }
    else if (t === 'armor1') { p.poly([[18, 8], [32, 14], [48, 14], [62, 8], [66, 30], [58, 64], [22, 64], [14, 30]], '#c9923f', '#8a5f12'); p.line([[40, 18], [40, 60]], '#8a5f12', 2.5); p.line([[22, 34], [40, 38], [58, 34]], '#ecc675', 4); }
    else if (t === 'armor2') { p.line([[14, 8], [30, 24]], '#6d4f36', 6); p.line([[66, 8], [50, 24]], '#6d4f36', 6); p.poly([[20, 20], [60, 20], [60, 58], [20, 58]], '#c9923f', '#8a5f12'); p.dot(40, 39, 13, '#ecc675'); p.dot(40, 39, 7, '#c9923f'); }
    else if (t === 'swords') { p.poly([[70, 4], [66, 20], [36, 48], [28, 40], [56, 10]], '#eef2f6', '#5c6670'); p.line([[64, 10], [34, 42]], '#aab4be', 2.4); p.line([[22, 36], [40, 54]], '#c9923f', 7); p.line([[28, 48], [16, 60]], '#8a5f3a', 8); p.dot(13, 63, 6.5, '#c9923f'); }
    else if (t === 'denarius') for (const [x, y, k] of [[27, 47, 1], [54, 26, 1]] as const) { p.dot(x, y, 20 * k, '#5d666f'); p.dot(x, y - 2, 18 * k, '#cfd6dd'); p.dot(x, y - 2, 14 * k, '#b3bcc5'); p.poly([[x - 5, y + 9], [x - 7, y - 4], [x - 2, y - 12], [x + 5, y - 9], [x + 8, y - 3], [x + 4, y + 2], [x + 5, y + 9]], '#eef2f6', '#7b858f'); }
    else if (t === 'pay') for (const [x, y] of [[28, 52], [52, 54], [40, 36], [30, 20], [54, 24]] as const) { p.dot(x, y, 13, '#8a5f12'); p.dot(x, y - 2, 11.5, '#d99b45'); p.dot(x - 3, y - 5, 4, '#f3cf8a'); }
    else { p.line([[4, 14], [76, 14]], '#cbb48a', 12); p.line([[4, 9], [76, 9]], '#5bb0d8', 4); for (const x of [10, 32, 54]) { p.line([[x, 20], [x, 66]], '#cbb48a', 9); p.line([[x + 3, 20], [x + 3, 66]], '#8f7b57', 3); } p.line([[72, 20], [72, 66]], '#cbb48a', 9); }
    return c;
  }
  if (!(t in UNITS) || isShip(t as UnitType)) return fit(isShip(t as UnitType) ? shipSprite(t as ShipType, owner, { heading: 0, sail: true, people: 0, goods: null }) : t in NODES ? nodeSprite(t as NodeType, 0) : buildingSprite(t as BuildingType, owner, era));
  const c = document.createElement('canvas'); c.width = 80; c.height = 72; const g = c.getContext('2d')!;
  const k = ({ ram: 1.35, rider: 1.35, triarius: 1.5, hastatus: 1.75, princeps: 1.75, hillman: 1.7, javelineer: 1.8, numidian: 1.35, chariot: 0.95, cart: 0.98, trader: 1.02, elephant: 0.95, pikeman: 1.02, veles: 1.8, gaul: 1.8, libyan: 1.8, spaniard: 1.8, archer: 1.9, healer: 1.8 } as Partial<Record<string, number>>)[t] ?? 2; g.translate(t === 'chariot' || t === 'cart' || t === 'trader' ? 39 : t === 'pikeman' ? 32 : k < 1.4 ? 38 : k < 1.6 ? 30 : 36, 66); g.scale(k, k); drawUnit(new Pen(g), t as UnitType, TEAMS[owner], 0, 0, null, era);
  return c;
}
