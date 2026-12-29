import { AI_LEVELS, RAID_AFTER_TRUCE, SIDE_OF } from './data';
import { randInt, nextRandom, valueNoise } from './math';
import { findPath } from './pathfind';
import { TOWN_SIZE as N, ONE, Terrain, TICK_RATE, type Difficulty, type Era, type NodeType, type Player, type PlayerId, type SideId, type World } from './types';
import type { Campaign } from './veterans';
import { startInEra } from './upgrades';
import { addBuilding, addNode, addUnit, blockedAt, isBlocked, nodes, pathGrid, removeEntity } from './world';

const BASE: readonly [number, number][] = [[11, 49], [49, 11]];
const FORDS = [13, 32, 51];

/** Distance to the river's middle, in tiles along the x-y axis. */
function riverDistance(river: Float64Array, x: number, y: number): number {
  const m = Math.max(0, Math.min(river.length - 2, x + y)), i = Math.floor(m);
  return Math.abs(x - y + river[i]! + (river[i + 1]! - river[i]!) * (m - i));
}
const fordDistance = (x: number, y: number): number => Math.min(...FORDS.map(f => Math.abs((x + y) / 2 - f)));

export interface WorldOptions { seed: number; ai: boolean[]; difficulty: Difficulty; prepSeconds: number; startEra: Era; maxEra: Era; campaign?: Campaign }

/** A side at the start. Computer sides on big maps know the land and need no `vis`. */
export const newPlayer = (side: SideId, size: number, sees: boolean): Player => ({ side, stock: { food: 200, wood: 200, gold: 40, stone: 0 }, vis: new Uint8Array(sees ? size * size : 0), supply: new Uint8Array(size * size), level: 1, techs: [], boons: [], known: [], lessons: [], auto: { units: [], villagers: 20, saving: true }, ai: null, out: false, stats: { trained: 0, lost: 0, killed: 0 } });
/** Bare map: all grass, no entities, clocks and stockpiles set. As many sides as `o.ai` has entries. */
export function emptyWorld(o: WorldOptions, rng: number, size = N): World {
  const truceUntil = o.prepSeconds * TICK_RATE;
  const nextWave = Math.max(AI_LEVELS[o.difficulty].firstWave, truceUntil ? truceUntil + RAID_AFTER_TRUCE : 0);
  const player = (id: PlayerId): Player => ({ ...newPlayer(SIDE_OF[Math.min(id, 1)]!, size, !(o.ai[id] && size > N)), boons: [...(id === 0 ? o.campaign?.boons ?? [] : [])], known: [...(id === 0 ? o.campaign?.known ?? [] : [])], lessons: [...(id === 0 ? o.campaign?.lessons ?? [] : [])], ai: o.ai[id] ? { difficulty: o.difficulty, nextWave, waves: 0, alarm: null, staging: null, recall: null } : null });
  return { seed: o.seed, rng, tick: 0, truceUntil, maxEra: Math.max(o.startEra, o.maxEra), nextId: 1, size, terrain: new Uint8Array(size * size), occupancy: new Int32Array(size * size), fields: new Int32Array(size * size), roads: new Uint8Array(size * size), paved: o.ai.map(() => 0), entities: new Map(), actors: new Map(), sites: new Map(), projectiles: [], stumps: [], felled: [], battle: null, europe: null, players: o.ai.map((_, id) => player(id)), winner: null, events: [] };
}
/** Mirrored across the river so both sides get the same start. Retries until the bases are connected. */
export function createWorld(o: WorldOptions): World {
  for (let attempt = 0; ; attempt++) {
    const w = build(o, attempt);
    if (attempt > 30 || findPath(pathGrid(w), 54 * N + 13, { x: 49, y: 11, size: 4 }).reached) return w;
  }
}
function build(o: WorldOptions, attempt: number): World {
  const w = emptyWorld(o, Math.imul(o.seed + attempt * 7919, 2654435761) | 0), river = new Float64Array(N * 2 + 2);
  let bend = 0, drift = 0;
  for (let i = 0; i < river.length; i++) { drift = drift * 0.86 + (randInt(w, 2001) - 1000) / 4200 - bend * 0.012; bend += drift; river[i] = bend; }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = riverDistance(river, x + 0.5, y + 0.5);
    w.terrain[y * N + x] = d < 2.4 ? (fordDistance(x + 0.5, y + 0.5) > 2.3 ? Terrain.Water : Terrain.Ford) : Terrain.Grass;
  }
  const put = (t: NodeType, x: number, y: number): void => {
    for (const [a, b] of [[x, y], [y, x]] as const)
      if (a > 0 && b > 0 && a < N - 1 && b < N - 1 && !blockedAt(w, a, b) && riverDistance(river, a + 0.5, b + 0.5) > 3.6) addNode(w, t, a, b);
  };
  const cluster = (t: NodeType, x: number, y: number, n: number): void => { for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1], [2, 1], [1, 2], [2, 0]].slice(0, n) as [number, number][]) put(t, x + a, y + b); };
  cluster('berries', 18, 55, 6); cluster('goldVein', 6, 43, 5); cluster('stoneOutcrop', 17, 42, 4);
  const noise = valueNoise(w.rng), near = (x: number, y: number): number => (x - 13) * (x - 13) + (y - 51) * (y - 51);
  for (let y = 1; y < N - 1; y++) for (let x = 1; x < y; x++) {
    const d = near(x, y), r = (nextRandom(w) % 1000) / 1000;
    if (d >= 72 && (noise(x / 5.2, y / 5.2) + (r - 0.5) * 0.16 > 0.665 || (d < 156 && x < 13 && y > 52 && r < 0.75))) put('tree', x, y);
  }
  const kinds: NodeType[] = ['berries', 'goldVein', 'stoneOutcrop'];
  for (let i = 0, k = 0; i < 300 && k < 9; i++) {
    const x = 3 + randInt(w, 40), y = x + 6 + randInt(w, Math.max(1, N - x - 10));
    if (y > N - 5 || near(x, y) < 200) continue;
    for (const [a, b] of [[x, y], [y, x]] as const) for (const n of [...nodes(w)]) if (n.tx >= a - 1 && n.tx <= a + 3 && n.ty >= b - 1 && n.ty <= b + 3 && n.type === 'tree') removeEntity(w, n);
    cluster(kinds[k++ % 3]!, x, y, 5);
  }
  for (const p of [0, 1]) {
    startInEra(w, p, o.startEra);
    const [x, y] = BASE[p]!; addBuilding(w, 'townCenter', p, x, y, true);
    for (let i = 0; i < 4; i++) if (!isBlocked(w, (y + 4) * N + x + i)) addUnit(w, 'villager', p, (x + i) * ONE + ONE / 2, (y + 4) * ONE + ONE / 2);
  }
  return w;
}
