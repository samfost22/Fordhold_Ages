import type { PlayerId, ResourceKind, UnitType } from '../sim/types';
import { Pen, type Ctx } from './pen';
import { drawUnit, GIRTH } from './people';
import { TEAMS } from './sprites';

/** Steps in one stride and in one blow. More look the same at the size people are drawn. */
const STRIDE = 12, BLOW = 10;
/** Room around the feet: to either side, above and below. */
const roomFor = (t: UnitType): [side: number, up: number, down: number] => (t === 'pikeman' || t === 'elephant' || t === 'chariot' || t === 'cart' || t === 'trader' ? [74, 84, 18] : [50, 64, 14]);
interface Pose { type: UnitType; owner: PlayerId; facing: number; /** Phase of the stride, or 0 when standing. */ walk: number; /** 0 to 1. */ swing: number; carry: ResourceKind | null; era: number; wall: boolean }

/** Paints every pose once, at the exact size on screen, and then copies it. An army in step costs no more than one man. */
export class Poses {
  private readonly cache = new Map<string, HTMLCanvasElement>(); private scale = 0;
  /** `g` is in device pixels here, `x` and `y` are where the feet go, `scale` is the zoom in device pixels. */
  draw(g: Ctx, p: Pose, x: number, y: number, scale: number): void {
    if (scale !== this.scale || this.cache.size > 4000) { this.cache.clear(); this.scale = scale; }
    const step = p.walk ? 1 + (Math.floor((p.walk / (2 * Math.PI)) * STRIDE) % STRIDE) : 0, [LEFT, UP, DOWN] = roomFor(p.type), blow = p.swing > 0 ? 1 + Math.min(BLOW - 1, Math.floor(p.swing * BLOW)) : 0;
    const key = `${p.type}${p.owner}${p.facing}/${step}/${blow}/${p.carry ?? ''}/${p.era}${p.wall ? 'w' : ''}`;
    let c = this.cache.get(key);
    if (!c) {
      c = document.createElement('canvas'); c.width = Math.ceil(2 * LEFT * scale); c.height = Math.ceil((UP + DOWN) * scale); const h = c.getContext('2d')!, pen = new Pen(h), wide = GIRTH[p.type] ?? 8;
      h.scale(scale, scale); h.translate(LEFT, UP); pen.dot(3, 1, wide, '#1b233a55', wide > 8 ? wide * 0.42 : 4); h.scale(p.facing * 1.15, 1.15);
      drawUnit(pen, p.type, TEAMS[p.owner], step ? ((step - 0.5) / STRIDE) * 2 * Math.PI : 0, blow ? (blow - 0.5) / BLOW : 0, p.carry, p.era, p.wall); this.cache.set(key, c);
    }
    g.drawImage(c, Math.round(x - LEFT * scale), Math.round(y - UP * scale));
  }
}
