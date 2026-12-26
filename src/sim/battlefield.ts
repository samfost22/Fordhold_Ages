import { HEADINGS } from './math';
import { emptyWorld, type WorldOptions } from './mapgen';
import { ONE, Terrain, Vis, type Block, type PlayerId, type UnitType, type World } from './types';
import { startInEra } from './upgrades';
import { addNode, addUnit, blockedAt, inMap, removeEntity } from './world';
import { GAP, placeOf, slotOf } from './systems/blocks';

/** A strip of ground from one tile to another, `wide` tiles across. Later strips go over earlier ones. A ford only changes water. */
export interface Strip { kind: 'water' | 'ford' | 'grass' | 'trees'; from: [number, number]; to: [number, number]; wide: number }
/** When a commander gives an order. Any one of these is enough. Without any, he waits until the last march is done. */
export interface When { /** Seconds into the battle. */ after?: number; /** A block has lost this percent. */ lost?: [block: string, percent: number]; /** A block is in a fight. */ fighting?: string; /** The last march is done. */ arrived?: true }
/** One order in the plan of a block. Blocks go by name. Without a target, a charge goes for the nearest enemy. */
export interface Step { when?: When; do: 'charge' | 'march' | 'back' | 'hold'; target?: string; /** Tile for a march or a step back. */ to?: [number, number]; heading?: number; /** Raise or lower the shield wall. */ shield?: boolean }
export interface BlockDef {
  owner: PlayerId; name: string;
  /** Figures of each kind, front rank first. One figure is 100 men, or 5 elephants. */ ranks: [UnitType, number][];
  /** Tile where the middle of the front rank stands, the way it faces (an index into HEADINGS) and how many figures stand side by side. */
  at: [number, number]; heading: number; files: number;
  /** What the computer does with it, if it leads this side. */ plan?: Step[];
  /** Room for each in 1/1024 tiles, 512 if left out. Horses, elephants and skirmishers need more. */ gap?: number;
  /** Training and spirit, in percent of the usual: how hard they hit. */ skill?: number;
}
/** What the rules need to know about a battle. It is part of SimConfig, so replays and saves carry it. */
export interface Battlefield {
  id: string; ground: Strip[]; blocks: BlockDef[];
  /** Percent of each army that has to fall before the rest runs. */ breaks: [number, number];
}

/** Difficulty never changes how many stand on the field. It changes how much an army led by the computer bears before it runs, in percent of its people. */
export const NERVE: readonly [number, number, number] = [-15, 0, 12];
export function worldFromBattle(f: Battlefield, o: WorldOptions): World {
  const w = emptyWorld({ ...o, prepSeconds: 0, startEra: 3, maxEra: 3 }, Math.imul(o.seed + 1, 2654435761) | 0);
  for (const s of f.ground) paint(w, s);
  for (const p of [0, 1] as const) { startInEra(w, p, 3); w.players[p].vis.fill(Vis.Visible); w.players[p].supply.fill(1); }
  const blocks: Block[] = f.blocks.map(b => ({ owner: b.owner, name: b.name, lines: b.ranks.map(r => r[0]), files: b.files, start: b.ranks.reduce((n, r) => n + r[1], 0), x: b.at[0] * ONE + ONE / 2, y: b.at[1] * ONE + ONE / 2, heading: b.heading, gap: b.gap ?? GAP, skill: b.skill ?? 100, mode: 'hold', goal: null, target: null, path: [] }));
  w.battle = { id: f.id, blocks, minds: blocks.map(() => ({ step: 0, due: null })), breaks: ([0, 1] as const).map(p => f.breaks[p] + (o.ai[p] ? NERVE[o.difficulty] : 0)) as [number, number], start: [0, 0] };
  f.blocks.forEach((d, i) => {
    const b = blocks[i]!; let slot = 0;
    for (const [type, n] of d.ranks) for (let k = 0; k < n; k++, slot++) {
      const place = placeOf(b, slot, b.start), [x, y] = slotOf(w, b, place), u = addUnit(w, type, d.owner, x, y);
      u.block = i; u.slot = place; u.heading = d.heading; u.facing = HEADINGS[d.heading]![0] - HEADINGS[d.heading]![1] < 0 ? -1 : 1; u.order = { kind: 'rank' }; w.battle!.start[d.owner]++;
    }
  });
  return w;
}
function paint(w: World, s: Strip): void {
  const [x0, y0] = s.from, dx = s.to[0] - x0, dy = s.to[1] - y0, l2 = Math.max(1, dx * dx + dy * dy), N = Math.sqrt(w.terrain.length);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    // Nearest point on the line, scaled by l2 to stay with whole numbers.
    const k = Math.max(0, Math.min(l2, (x - x0) * dx + (y - y0) * dy)), ex = (x - x0) * l2 - k * dx, ey = (y - y0) * l2 - k * dy;
    if (4 * (ex * ex + ey * ey) > s.wide * s.wide * l2 * l2) continue;
    const t = y * N + x, old = w.entities.get(w.occupancy[t]!);
    if (s.kind === 'trees') { if (inMap(x, y) && !blockedAt(w, x, y) && (x * 7 + y * 13 + x * y) % 3 !== 0) addNode(w, 'tree', x, y); continue; }
    if (s.kind === 'ford' && w.terrain[t] !== Terrain.Water) continue;
    if (old) removeEntity(w, old); w.terrain[t] = s.kind === 'water' ? Terrain.Water : s.kind === 'ford' ? Terrain.Ford : Terrain.Grass;
  }
}
