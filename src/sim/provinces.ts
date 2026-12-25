import { MAX_VETERANS } from './data';
import { nextRandom } from './math';
import { emptyWorld } from './mapgen';
import { exportScenario, fits, type Scenario } from './scenario';
import { MAP_SIZE as N, ONE, Terrain, type BoonId, type BuildingType, type Era, type NodeType, type PlayerId, type ResourceKind, type TechId, type UnitType, type World } from './types';
import { addBuilding, addNode, addUnit, blockedAt, lineTiles, nodes, removeEntity } from './world';

/**
 * One match of the campaign. Provinces form a graph: any province that borders land you hold can be attacked,
 * so a later chapter adds entries here and nothing else in the engine changes.
 */
export interface ProvinceDef {
  id: string; chapter: string; name: string; people: string; blurb: string;
  /** Place on the campaign map, in its own units. Only distances between provinces matter. */ at: readonly [number, number];
  /** Ids of neighbors. HOME is held from the start. */ borders: readonly string[];
  reward: BoonId; lesson: TechId;
  map(): Scenario;
}
export const HOME = 'rome', HOME_AT: readonly [number, number] = [40, 50.6];
export const ITALY: readonly ProvinceDef[] = [
  { id: 'latium', chapter: 'italy', name: 'Latium', people: 'The Latin towns', blurb: 'Open farmland south of the Tiber. A smaller river lies between you and the Latin towns, and there are 3 fords.', at: [49, 58], borders: [HOME, 'etruria', 'samnium'], reward: 'stores', lesson: 'latinAllies', map: () => latium() },
  { id: 'etruria', chapter: 'italy', name: 'Etruria', people: 'The Etruscan cities', blurb: 'A walled town on a plateau between 2 streams, with rich gold and stone. Bring Rams for the gates.', at: [24, 31], borders: ['latium'], reward: 'builders', lesson: 'grottaOscura', map: () => etruria() },
  { id: 'samnium', chapter: 'italy', name: 'Samnium', people: 'The Samnite hill people', blurb: 'Dense forest with 3 narrow passes. Hill fighters are at their best here, so fight in the clearings.', at: [73, 57], borders: ['latium'], reward: 'levy', lesson: 'heavyJavelins', map: () => samnium() },
];

/** Fighters the rival calls up on top of its garrison: 1 per province held for every soldier who marches with Rome. A weak army meets fewer, so a costly win never leaves the player stuck. Shown before the player commits. */
export const callUp = (held: number, veterans: number): number => Math.min(20, held * Math.min(MAX_VETERANS, veterans));
/** The province's map with the call-up standing around the rival Forum. */
export function defended(p: ProvinceDef, held: number, veterans: number): Scenario {
  const s = p.map(), tc = s.buildings.find(b => b[0] === 'townCenter' && b[1] === 1); if (!tc) return s;
  const ring: P[] = []; for (let y = tc[3] - 1; y <= tc[3] + 4; y++) for (let x = tc[2] - 1; x <= tc[2] + 4; x++) if (y < tc[3] || y > tc[3] + 3 || x < tc[2] || x > tc[2] + 3) ring.push([x, y]);
  return { ...s, units: [...s.units, ...ring.slice(0, callUp(held, veterans)).map(([x, y], i): Scenario['units'][number] => [i % 3 === 2 ? 'javelineer' : 'hillman', 1, x, y])] };
}

type P = readonly [number, number];
const NONE = { seed: 1, ai: [false, false] as [boolean, boolean], difficulty: 1 as const, prepSeconds: 0, startEra: 1 as Era, maxEra: 3 as Era };
/** Distance in tiles from the middle of a tile to a line through the points. */
function lineDistance(line: readonly P[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1]!, [bx, by] = line[i]!, dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))), ex = x - ax - dx * t, ey = y - ay - dy * t;
    best = Math.min(best, ex * ex + ey * ey);
  }
  return Math.sqrt(best);
}
const near = (x: number, y: number, [a, b]: P, r: number): boolean => (x - a) * (x - a) + (y - b) * (y - b) < r * r;
const each = (f: (x: number, y: number) => void): void => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) f(x, y); };
function river(w: World, line: readonly P[], half: number, fords: readonly P[]): void {
  each((x, y) => { if (lineDistance(line, x, y) < half) w.terrain[y * N + x] = fords.some(f => near(x, y, f, half + 1.4)) ? Terrain.Ford : Terrain.Water; });
}
const cluster = (w: World, t: NodeType, x: number, y: number, n: number): void => { for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1], [2, 1], [1, 2], [2, 0], [0, 2]].slice(0, n) as [number, number][]) { clear(w, x + a, y + b); if (fits(w, x + a, y + b, 1, true)) addNode(w, t, x + a, y + b); } };
/** Takes away a tree so that something else can stand there. */
function clear(w: World, x: number, y: number): void { const e = w.entities.get(w.occupancy[y * N + x]!); if (e?.kind === 'node' && e.type === 'tree') removeEntity(w, e); }
/** Trees in a rough circle, thinner toward the edge. */
const wood = (w: World, at: P, r: number): void => { each((x, y) => { const d = lineDistance([at, [at[0] + 0.01, at[1]]], x, y); if (d < r && nextRandom(w) % 100 < 95 - (60 * d) / r && fits(w, x, y, 1, true)) addNode(w, 'tree', x, y); }); };
const put = (w: World, t: BuildingType, p: PlayerId, x: number, y: number): void => { for (const n of [...nodes(w)]) if (n.tx >= x && n.tx < x + 4 && n.ty >= y && n.ty < y + 4) clear(w, n.tx, n.ty); if (fits(w, x, y, t === 'townCenter' ? 4 : t === 'wall' || t === 'gate' ? 1 : t === 'farm' || t === 'barracks' ? 3 : 2, true)) addBuilding(w, t, p, x, y, true); };
const people = (w: World, t: UnitType, p: PlayerId, x: number, y: number, n: number): void => { for (let i = 0; i < n; i++) if (!blockedAt(w, x + (i % 4), y + (i >> 2))) addUnit(w, t, p, (x + (i % 4)) * ONE + ONE / 2, (y + (i >> 2)) * ONE + ONE / 2); };
/** Fence along the points with a gate at each of `gates`. */
function fence(w: World, p: PlayerId, line: readonly P[], gates: readonly P[]): void {
  for (let i = 1; i < line.length; i++) for (const [x, y] of lineTiles(line[i - 1]![0], line[i - 1]![1], line[i]![0], line[i]![1])) put(w, gates.some(g => g[0] === x && g[1] === y) ? 'gate' : 'wall', p, x, y);
}
const stock = (food: number, wood: number, gold: number, stone: number): Record<ResourceKind, number> => ({ food, wood, gold, stone });

function latium(): Scenario {
  const w = emptyWorld(NONE, 509);
  river(w, [[27, -1], [22, 9], [14, 18], [11, 27], [4, 34], [2, 44], [6, 54], [4, 64]], 2.3, []);
  river(w, [[64, 27], [54, 24], [44, 27], [34, 23], [24, 26], [14, 19]], 1.9, [[24, 26], [40, 25], [57, 25]]);
  put(w, 'townCenter', 0, 12, 42); people(w, 'villager', 0, 12, 46, 4); put(w, 'townCenter', 1, 47, 8); people(w, 'villager', 1, 47, 12, 4);
  for (const [p, at] of [[0, [[19, 48], [7, 48], [20, 38], [11, 34]]], [1, [[54, 14], [42, 14], [55, 4], [46, 2]]]] as const) { cluster(w, 'berries', at[0]![0], at[0]![1], 7); cluster(w, 'goldVein', at[1]![0], at[1]![1], 5); cluster(w, 'stoneOutcrop', at[2]![0], at[2]![1], 4); put(w, 'farm', p, at[3]![0], at[3]![1]); }
  for (const at of [[13, 57], [24, 50], [26, 33], [59, 10], [36, 6], [33, 15]] as const) wood(w, at, 5);
  for (const at of [[44, 44], [56, 38], [36, 57], [58, 56]] as const) wood(w, at, 3);
  for (const [t, x, y] of [['berries', 34, 32], ['berries', 48, 50], ['berries', 29, 10], ['goldVein', 38, 40], ['goldVein', 52, 33], ['goldVein', 38, 17], ['stoneOutcrop', 30, 44], ['stoneOutcrop', 60, 32], ['stoneOutcrop', 30, 18], ['berries', 59, 18]] as const) cluster(w, t, x, y, 5);
  return exportScenario(w, { name: 'Latium', difficulty: 1, prepSeconds: 120, era: 1, maxEra: 3, stock: stock(200, 200, 40, 0) });
}
function etruria(): Scenario {
  const w = emptyWorld(NONE, 396), west: P = [13, 33], east: P = [33, 13];
  river(w, [[-1, 30], [7, 34], [18, 32], [27, 34], [33, 33]], 2, [west]); river(w, [[30, -1], [34, 7], [32, 18], [35, 26], [33, 33]], 2, [east]); river(w, [[33, 33], [41, 30], [48, 33], [56, 28], [64, 30]], 2.2, [[45, 32], [60, 29]]);
  put(w, 'townCenter', 1, 12, 12); people(w, 'villager', 1, 12, 16, 10); put(w, 'townCenter', 0, 47, 49); people(w, 'villager', 0, 47, 53, 4);
  fence(w, 1, [[8, 31], [8, 28], [18, 28], [18, 30]], [[13, 28]]); fence(w, 1, [[31, 8], [28, 8], [28, 18], [30, 18]], [[28, 13]]);
  put(w, 'tower', 1, 15, 25); put(w, 'tower', 1, 25, 15); put(w, 'house', 1, 6, 12); put(w, 'house', 1, 12, 6); put(w, 'house', 1, 6, 16); put(w, 'house', 1, 13, 20); put(w, 'house', 1, 17, 22); put(w, 'house', 1, 8, 8); put(w, 'farm', 1, 8, 19); put(w, 'farm', 1, 17, 8); put(w, 'house', 0, 42, 47);
  people(w, 'hillman', 1, 19, 19, 8); people(w, 'javelineer', 1, 19, 16, 5);
  for (const at of [[[20, 5], [4, 20], [22, 22]], [[55, 47], [47, 58], [40, 57]]] as const) { cluster(w, 'berries', at[0][0], at[0][1], 7); cluster(w, 'goldVein', at[1][0], at[1][1], 7); cluster(w, 'stoneOutcrop', at[2][0], at[2][1], 6); }
  for (const at of [[4, 5], [23, 27], [5, 26], [26, 3], [57, 57], [34, 50], [57, 38], [40, 40]] as const) wood(w, at, 5);
  for (const at of [[42, 8], [54, 14], [8, 44], [16, 54], [26, 42]] as const) wood(w, at, 6);
  for (const [t, x, y] of [['goldVein', 40, 18], ['goldVein', 18, 40], ['goldVein', 50, 22], ['goldVein', 27, 54], ['stoneOutcrop', 44, 24], ['stoneOutcrop', 24, 47], ['berries', 51, 7], ['berries', 7, 52], ['stoneOutcrop', 58, 20], ['berries', 33, 43]] as const) cluster(w, t, x, y, 6);
  return exportScenario(w, { name: 'Etruria', difficulty: 1, prepSeconds: 120, era: 2, maxEra: 3, stock: stock(300, 300, 120, 100) });
}
function samnium(): Scenario {
  const w = emptyWorld(NONE, 343), home: P = [10, 25], foe: P = [53, 39], clearings: readonly (readonly [P, number])[] = [[home, 11.5], [foe, 11.5], [[30, 9], 6.5], [[32, 32], 7], [[33, 54], 6.5], [[54, 13], 6], [[10, 52], 6]];
  const passes: readonly (readonly P[])[] = [[home, [20, 13], [30, 9], [42, 14], [47, 26], foe], [home, [22, 29], [32, 32], [43, 32], foe], [home, [14, 40], [23, 49], [33, 54], [45, 51], foe], [[42, 14], [54, 13]], [[14, 40], [10, 52]]];
  each((x, y) => {
    const ragged = (nextRandom(w) % 100) / 100, open = clearings.some(([at, r]) => near(x + 0.5, y + 0.5, at, r + ragged)) || passes.some(l => lineDistance(l, x, y) < 1.7 + ragged * 0.8);
    if (!open && fits(w, x, y, 1, true)) addNode(w, 'tree', x, y);
  });
  put(w, 'townCenter', 0, 8, 22); people(w, 'villager', 0, 8, 26, 5); put(w, 'townCenter', 1, 51, 37); people(w, 'villager', 1, 51, 41, 6);
  put(w, 'house', 0, 5, 17); put(w, 'house', 0, 9, 16); put(w, 'tower', 0, 14, 27); put(w, 'tower', 0, 17, 20); put(w, 'house', 1, 56, 45); put(w, 'house', 1, 52, 46); put(w, 'house', 1, 47, 44); put(w, 'house', 1, 59, 36); for (const [x, y] of [[44, 34], [50, 27], [46, 50], [49, 33]] as const) put(w, 'tower', 1, x, y);
  fence(w, 1, [[45, 24], [51, 24]], [[48, 24]]); fence(w, 1, [[41, 26], [41, 36]], [[41, 32]]); fence(w, 1, [[43, 47], [43, 54]], [[43, 51]]);
  people(w, 'hillman', 1, 48, 41, 6); people(w, 'militia', 0, 13, 28, 4);
  for (const at of [[[13, 18], [3, 29], [16, 23]], [[58, 40], [46, 42], [56, 33]]] as const) { cluster(w, 'berries', at[0][0], at[0][1], 7); cluster(w, 'goldVein', at[1][0], at[1][1], 5); cluster(w, 'stoneOutcrop', at[2][0], at[2][1], 5); }
  for (const [t, x, y] of [['goldVein', 28, 6], ['berries', 32, 10], ['stoneOutcrop', 34, 34], ['goldVein', 29, 29], ['goldVein', 34, 56], ['berries', 30, 51], ['goldVein', 55, 10], ['stoneOutcrop', 52, 14], ['goldVein', 7, 54], ['stoneOutcrop', 11, 50]] as const) cluster(w, t, x, y, 5);
  return exportScenario(w, { name: 'Samnium', difficulty: 1, prepSeconds: 120, era: 2, maxEra: 3, stock: stock(300, 300, 120, 100) });
}
