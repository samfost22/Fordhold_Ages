import { NODES, TECHS, UNITS } from '../sim/data';
import type { BuildingType, NodeType, PlayerId, TechId, UnitType } from '../sim/types';
import { eraOf } from '../sim/upgrades';
import { Pen } from './pen';
import { buildingSprite, drawUnit, nodeSprite, TEAMS } from './sprites';

/** 40 x 36 picture of anything that can be trained, built, researched or placed. */
export function icon(t: UnitType | BuildingType | TechId | NodeType, era = 0, owner: PlayerId = 0): HTMLCanvasElement {
  if (t in TECHS) {
    const d = TECHS[t as TechId]; if (eraOf(t as TechId)) return icon('townCenter', eraOf(t as TechId) - 1); if (t === 'stoneWalls') return icon('wall', 1); if (t === 'strongWalls') return icon('wall', 2); if (t === 'strongTowers') return icon('tower', era);
    if (d.at !== 'barracks') { const c = icon(d.at, era), g = c.getContext('2d')!; new Pen(g).poly([[50, 34], [64, 14], [78, 34], [69, 34], [69, 50], [59, 50], [59, 34]], '#f0b92e', '#4a3608'); return c; }
    const c = document.createElement('canvas'); c.width = 80; c.height = 72; const p = new Pen(c.getContext('2d')!);
    if (t.startsWith('weapons')) { p.line([[20, 60], [62, 10]], t.endsWith('2') ? '#ffffff' : '#c2cad6', 9); p.line([[16, 40], [40, 60]], '#f0b92e', 7); } else p.poly([[16, 12], [40, 6], [64, 12], [62, 42], [40, 66], [18, 42]], t.endsWith('2') ? '#c2cad6' : '#b98d60', '#f0b92e'); return c;
  }
  const c = document.createElement('canvas'); c.width = 80; c.height = 72; const g = c.getContext('2d')!;
  if (t in UNITS) { const k = ({ ram: 1.35, lancer: 1.35, cannon: 1.35, glider: 1.25, strider: 1.05 } as Partial<Record<string, number>>)[t] ?? 2; g.translate(k < 2 ? 38 : 36, 66); g.scale(k, k); drawUnit(new Pen(g), t as UnitType, TEAMS[owner], 0, 0, null, era); }
  else { const s = t in NODES ? nodeSprite(t as NodeType, 0) : buildingSprite(t as BuildingType, owner, era), [x, y, w, h] = s.bounds, k = Math.min(80 / w, 72 / h); g.drawImage(s.canvas, x, y, w, h, 40 - (w * k) / 2, 36 - (h * k) / 2, w * k, h * k); }
  return c;
}
