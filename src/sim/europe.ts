import { EUROPE_GROUND, EUROPE_SIZE, GATHERINGS, OVERSEAS, TOWNS } from './europeMap';
import { emptyWorld, newPlayer, type WorldOptions } from './mapgen';
import { AI_LEVELS, PEOPLE, FLEET, WARBAND } from './data';
import { clamp, nextRandom, randInt, valueNoise } from './math';
import { findPath, type PathGrid } from './pathfind';
import { freshPrices } from './market';
import { chooseRivals } from './rivals';
import { ashore, landOf } from './routes';
import { ONE, Terrain, type Difficulty, type NodeType, type SideId, type World } from './types';
import { chartTowns } from './towns';
import { startInEra } from './upgrades';
import { addBuilding, addNode, addUnit, closed, isBlocked, isEdge, removeEntity } from './world';

/** The living world. Coasts, rivers and mountains are those of Europe. Woods, mines and the exact places of the towns differ in every world. */
export interface People { id: keyof typeof TOWNS; name: string; side: SideId;
  /** How well it is led, compared with the difficulty you chose. The neighbors of Rome are the easy ones. */ skill: -1 | 0 | 1; /** Triremes that keep watch near its harbor. */ ships?: number }
/** Side 0 is Rome, side i + 1 is `PEOPLES[i]`. */
export const PEOPLES: readonly People[] = [
  { id: 'latins', name: 'Latins', side: 'italic', skill: -1 }, { id: 'etruscans', name: 'Etruscans', side: 'italic', skill: 0, ships: 2 }, { id: 'samnites', name: 'Samnites', side: 'italic', skill: 0 }, { id: 'greeks', name: 'Greeks', side: 'greek', skill: 0, ships: 3 }, { id: 'gauls', name: 'Gauls', side: 'gallic', skill: 1 },
  { id: 'illyrians', name: 'Illyrians', side: 'italic', skill: 0, ships: 2 }, { id: 'macedonians', name: 'Macedonians', side: 'macedonian', skill: 1, ships: 3 }, { id: 'iberians', name: 'Iberians', side: 'iberian', skill: 1 }, { id: 'thracians', name: 'Thracians', side: 'italic', skill: 1 }, { id: 'germans', name: 'Germans', side: 'italic', skill: 1 },
  { id: 'carthaginians', name: 'Carthaginians', side: 'punic', skill: 1 },
];
/** Those of a world with so many sides. Worlds from before Carthage came have ten peoples. */
const peopling = (sides: number): readonly People[] => PEOPLES.slice(0, sides - 1);
export const nameOfPeople = (id: string): string => PEOPLES.find(p => p.id === id)?.name ?? 'Strangers';

/** What to call a side other than one's own. */
export const sideName = (w: World, p: number): string => (w.europe ? (p === 0 ? 'Rome' : p === w.europe.warband.side ? 'Gallic raiders' : nameOfPeople(w.europe.peoples[p - 1] ?? '')) : 'Enemy');

type P = [number, number];
/** Reasons to cross the sea: what lies near a place there, and how many heaps of it. */
const FINDS: readonly (readonly [NodeType, (typeof OVERSEAS)[number][0], number])[] = [
  ['grain', 'Henna', 2], ['grain', 'Catana', 2], ['grain', 'Agrigentum', 2], ['grain', 'Lilybaeum', 1], ['stoneOutcrop', 'Syracusae', 1], ['goldVein', 'Panormus', 1], ['tree', 'Catana', 4],
  ['goldVein', 'Sulci', 3], ['goldVein', 'Tharros', 2], ['stoneOutcrop', 'Caralis', 2], ['stoneOutcrop', 'Olbia', 2], ['grain', 'Tharros', 1], ['berries', 'Caralis', 1], ['goldVein', 'Aleria', 1], ['stoneOutcrop', 'Aleria', 1],
  ['grain', 'Carthago', 2], ['grain', 'Hadrumetum', 2], ['grain', 'Hippo Regius', 2], ['grain', 'Cirta', 2], ['grain', 'Leptis Magna', 1], ['grain', 'Cyrene', 2], ['stoneOutcrop', 'Hippo Regius', 2], ['stoneOutcrop', 'Utica', 1], ['stoneOutcrop', 'Hadrumetum', 1], ['stoneOutcrop', 'Leptis Magna', 2], ['stoneOutcrop', 'Cyrene', 1],
  ['goldVein', 'Carthago', 1], ['goldVein', 'Cirta', 2], ['goldVein', 'Hadrumetum', 1], ['goldVein', 'Tingis', 2], ['grain', 'Caesarea', 1], ['stoneOutcrop', 'Caesarea', 2], ['goldVein', 'Icosium', 1], ['grain', 'Icosium', 1],
  ['goldVein', 'Isca Silurum', 2], ['goldVein', 'Deva', 1], ['grain', 'Londinium', 1], ['grain', 'Camulodunum', 1], ['stoneOutcrop', 'Glevum', 1], ['grain', 'Gortyna', 1], ['stoneOutcrop', 'Cnossus', 1],
];
/** The ground as the map script wrote it down: a letter, then how many more tiles of the same kind follow. */
function readGround(terrain: Uint8Array): void {
  let at = 0; for (const [, kind, more] of EUROPE_GROUND.matchAll(/([GWFR])([0-9a-z]*)/g)) { const n = 1 + (more ? parseInt(more, 36) : 0); terrain.fill('GWFR'.indexOf(kind!), at, at + n); at += n; }
}
export function createEurope(o: WorldOptions): World {
  const w = emptyWorld(o, Math.imul(o.seed + 1, 2654435761) | 0, EUROPE_SIZE), N = w.size; readGround(w.terrain);
  const grass = (x: number, y: number): boolean => x > 0 && y > 0 && x < N - 1 && y < N - 1 && w.terrain[y * N + x] === Terrain.Grass, open = (x: number, y: number): boolean => grass(x, y) && w.occupancy[y * N + x] === 0;
  // Passes, fords and the feet of mountains stay free of trees and rocks.
  const kept = new Uint8Array(N * N), keep = (x: number, y: number, r: number): void => { for (let j = Math.max(0, y - r); j <= Math.min(N - 1, y + r); j++) for (let i = Math.max(0, x - r); i <= Math.min(N - 1, x + r); i++) kept[j * N + i] = 1; };
  for (let t = 0; t < N * N; t++) if (w.terrain[t] === Terrain.Rock) keep(t % N, Math.floor(t / N), 2); else if (w.terrain[t] === Terrain.Ford) keep(t % N, Math.floor(t / N), 3);
  for (const [x, y] of GATHERINGS) keep(x, y, 8);
  const cluster = (t: NodeType, [x, y]: P, n: number): void => { for (const [a, b] of HEAP.slice(0, n)) if (open(x + a, y + b)) addNode(w, t, x + a, y + b); };

  const towns = [TOWNS.rome, ...peopling(w.players.length).map(p => TOWNS[p.id])].map(at => site(w, kept, at[0] + randInt(w, 7) - 3, at[1] + randInt(w, 7) - 3));
  towns.forEach(([x, y], p) => {
    startInEra(w, p, o.startEra); addBuilding(w, 'townCenter', p, x, y, true);
    for (let i = 0; i < 4; i++) addUnit(w, 'villager', p, (x + i) * ONE + ONE / 2, (y + 4) * ONE + ONE / 2);
  });
  /** Picks spots by their distance on foot from the gate of the town at (x, y), as things stand now. */
  const around = ([x, y]: P): ((lo: number, hi: number, room?: number) => P | null) => {
    const walk = onFoot(w, (y + 4) * N + x + 1, 17); return (lo, hi, room = 4) => {
      const all: P[] = []; for (const [t, d] of walk) { const q: P = [t % N, Math.floor(t / N)]; if (d >= lo && d <= hi && !kept[t] && HEAP.slice(0, room).every(([a, b]) => open(q[0] + a, q[1] + b)) && apart(q, [x + 2, y + 2]) >= 30) all.push(q); }
      return all.length ? all[randInt(w, all.length)]! : null;
    };
  };
  // What every town needs lies within a short walk, measured on foot so that no river comes between.
  for (const [x, y] of towns) {
    const pick = around([x, y]);
    for (const [t, n, lo, hi] of [['berries', 6, 6, 9], ['goldVein', 5, 7, 11], ['stoneOutcrop', 4, 8, 13], ['goldVein', 5, 12, 17], ['berries', 5, 11, 17], ['stoneOutcrop', 5, 12, 17]] as const) { const q = pick(lo, hi) ?? pick(5, 17); if (q) cluster(t, q, n); }
    for (let i = 0; i < 3; i++) { const q = pick(7, 13); if (q) for (let j = -3; j <= 3; j++) for (let k = -3; k <= 3; k++) if (j * j + k * k < 11 && open(q[0] + k, q[1] + j) && apart([q[0] + k, q[1] + j], [x + 2, y + 2]) >= 30 && nextRandom(w) % 100 < 82) addNode(w, 'tree', q[0] + k, q[1] + j); }
  }
  const punic = peopling(w.players.length).findIndex(p => p.id === 'carthaginians') + 1, wide = valueNoise(w.rng), fine = valueNoise(w.rng + 1);
  for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
    // North is at the corner (0, 0). Woods grow thinner toward the south, and Africa has hardly any, except around Carthage: its ships had to come from somewhere.
    const south = (x + y) / (2 * N), r = (nextRandom(w) % 1000) / 1000, least = punic && apart([x, y], towns[punic]!) < 1600 ? 0.58 : south < 0.5 ? 0.6 + south * 0.06 : south < 0.68 ? 0.63 + (south - 0.5) * 0.3 : 0.8;
    if (!open(x, y) || kept[y * N + x] || towns.some(t => apart([x, y], [t[0] + 2, t[1] + 2]) < 90)) continue;
    if (wide(x / 7, y / 7) * 0.65 + fine(x / 2.6, y / 2.6) * 0.35 + (r - 0.5) * 0.12 > least) addNode(w, 'tree', x, y);
  }
  // Something worth settling for, all over the land.
  const kinds: readonly NodeType[] = ['goldVein', 'berries', 'stoneOutcrop'];
  for (let cy = 0; cy < N; cy += 14) for (let cx = 0; cx < N; cx += 14) {
    const x = cx + 2 + randInt(w, 10), y = cy + 2 + randInt(w, 10), kind = kinds[randInt(w, 3)]!, n = 4 + randInt(w, 4);
    if ((x + y) / (2 * N) > 0.74 || HEAP.some(([a, b]) => !grass(x + a, y + b) || kept[(y + b) * N + x + a]) || towns.some(t => apart([x, y], [t[0] + 2, t[1] + 2]) < 260)) continue;
    for (let j = -1; j <= 3; j++) for (let i = -1; i <= 3; i++) fell(w, x + i, y + j); cluster(kind, [x, y], n);
  }
  const over = new Map(OVERSEAS.map(([name, x, y]) => [name, ashore(w, null, x, y, 12)]));
  for (const [kind, name, heaps] of FINDS) for (let i = 0; i < heaps; i++) {
    const at = over.get(name); if (at === null || at === undefined) continue; const land = landOf(w, at), all: P[] = [];
    for (let y = Math.floor(at / N) - 12; y <= Math.floor(at / N) + 12; y++) for (let x = (at % N) - 12; x <= (at % N) + 12; x++) if (apart([x, y], [at % N, Math.floor(at / N)]) <= 144 && (!punic || apart([x, y], [towns[punic]![0] + 1, towns[punic]![1] + 1]) > 49) && HEAP.every(([a, b]) => { const e = grass(x + a, y + b) && !kept[(y + b) * N + x + a] ? w.entities.get(w.occupancy[(y + b) * N + x + a]!) : null; return e === undefined || (e?.kind === 'node' && e.type === 'tree'); }) && landOf(w, y * N + x) === land) all.push([x, y]);
    if (!all.length) continue; const [x, y] = all[randInt(w, all.length)]!; for (let j = -1; j <= 3; j++) for (let k = -1; k <= 3; k++) fell(w, x + k, y + j); cluster(kind, [x, y], 7);
  }
  const rome = landOf(w, (towns[0]![1] + 4) * N + towns[0]![0] + 1); trails(w, towns.filter(([x, y]) => landOf(w, (y + 4) * N + x + 1) === rome), punic > 0); clearings(w, (towns[0]![1] + 4) * N + towns[0]![0] + 1);
  const cleared = new Set([landOf(w, (towns[0]![1] + 4) * N + towns[0]![0] + 1)]);
  // Carthage has woods of its own, so it needs its own ways out of them: along the coast in both directions, and to every mine in Africa.
  if (punic) { const at = towns[punic]!, gate = (at[1] + 4) * N + at[0] + 1; trails(w, [at, ...(['Utica', 'Hadrumetum'] as const).flatMap((n): P[] => { const t = over.get(n); return t ? [[(t % N) - 1, Math.floor(t / N) - 4]] : []; })], true); clearings(w, gate); cleared.add(landOf(w, gate)); }
  for (const at of over.values()) if (at !== null && !cleared.has(landOf(w, at))) { cleared.add(landOf(w, at)); clearings(w, at); }
  // Where trees made the way to something too long after all, there is more of it on the near side.
  // What is added can stand in the way of something else, hence the second look.
  const gates = towns.map(([x, y]) => (y + 4) * N + x + 1), joined = (): boolean => { const all = onFoot(w, gates[0]!, Infinity); return gates.every(g => landOf(w, g) !== rome || all.has(g)); };
  for (const at of [...towns, ...towns]) {
    const seen = new Set<NodeType>(); for (const t of onFoot(w, (at[1] + 4) * N + at[0] + 1, 20).keys()) for (const to of [t + 1, t - 1, t + N, t - N]) { const e = w.entities.get(w.occupancy[to]!); if (e?.kind === 'node') seen.add(e.type); }
    for (const t of kinds) if (!seen.has(t)) { const near = around(at), q = near(5, 17) ?? near(4, 20, 1); if (!q) continue; const first = w.nextId; cluster(t, q, 5);
      // In a narrow place even this can close the only way to a town. Then it has to go again. Worlds with ten peoples stay as they were.
      if (punic && !joined()) for (let id = first; id < w.nextId; id++) removeEntity(w, w.entities.get(id)!); }
  }
  peoplesOf(w, o.difficulty); return w;
}
/** Turns the sides of a new world into its peoples and adds the Gauls from beyond the Alps. Worlds saved before there were any get them here too. */
export function peoplesOf(w: World, difficulty: Difficulty): void {
  const own = peopling(w.players.length), at = own.findIndex(p => p.id === 'carthaginians') + 1;
  own.forEach((d, i) => { const p = w.players[i + 1]!; p.side = d.side; if (p.ai) { p.ai.difficulty = clamp(difficulty + d.skill, 0, 2) as Difficulty; p.ai.recall = null; p.ai.nextWave = Math.max(p.ai.nextWave, AI_LEVELS[p.ai.difficulty].firstWave + PEOPLE.later + (i % 3) * AI_LEVELS[p.ai.difficulty].waveGap); } });
  const side = w.players.length, level = AI_LEVELS[difficulty]; w.players.push(newPlayer('gallic', w.size, false)); w.paved.push(0);
  w.europe = { peoples: own.map(p => p.id), rivals: [], prices: freshPrices(w.players.length), great: [], warband: { side, gap: level.waveGap * WARBAND.gap, next: Math.max(level.firstWave * WARBAND.first, w.tick + level.waveGap), band: null }, ...(at && { punic: { side: at, war: null, gap: level.waveGap * FLEET.gap, next: 0, gone: 0, most: 0, venture: null } }) }; chartTowns(w); chooseRivals(w);
}
/** Opens every clearing that trees shut off from the rest of the land, so that nobody sets out for gold they can never reach. */
export function clearings(w: World, start: number): void {
  const N = w.size, from = new Int32Array(N * N).fill(-1), ground = (t: number): boolean => !closed(w, t) && !isEdge(w, t); let now = [start]; from[start] = start;
  // First everything open, then through one more tree at a time.
  while (now.length) {
    const trees: number[] = [];
    for (const t of now) for (const to of [t + 1, t - 1, t + N, t - N]) if (from[to]! < 0 && ground(to)) { from[to] = t; (w.occupancy[to] ? trees : now).push(to); }
    now = trees;
  }
  for (const n of [...w.entities.values()]) if (n.kind === 'node' && n.type !== 'tree') {
    const t = n.ty * N + n.tx; for (let at = from[t]!; at >= 0 && from[at] !== at && from[at]! >= 0; at = from[at]!) if (w.occupancy[at]) { const e = w.entities.get(w.occupancy[at]!); if (e?.kind !== 'node') break; if (e.type === 'tree') removeEntity(w, e); }
  }
}
const HEAP: readonly P[] = [[0, 0], [1, 0], [0, 1], [1, 1], [2, 1], [1, 2], [2, 0]];
const apart = (a: P, b: P): number => (a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]);
function fell(w: World, x: number, y: number): void { const e = w.entities.get(w.occupancy[y * w.size + x] ?? 0); if (e?.kind === 'node' && e.type === 'tree') removeEntity(w, e); }

/** Where a Forum fits closest to (x, y), with as much land for woods and mines around it as can be had. */
function site(w: World, kept: Uint8Array, x: number, y: number): P {
  const N = w.size, grass = (a: number, b: number): boolean => a > 1 && b > 1 && a < N - 2 && b < N - 2 && w.terrain[b * N + a] === Terrain.Grass; let best: P = [x, y], most = -Infinity;
  for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) {
    const a = x + i, b = y + j; let fits = true, land = 0;
    for (let k = -2; k < 6 && fits; k++) for (let l = -2; l < 6; l++) if (!grass(a + l, b + k)) { fits = false; break; }
    if (!fits) continue;
    for (let k = -9; k <= 12; k += 3) for (let l = -9; l <= 12; l += 3) if (grass(a + l, b + k) && !kept[(b + k) * N + a + l]) land++;
    const score = land * 6 - 2 * (i * i + j * j); if (score > most) { most = score; best = [a, b]; }
  }
  return best;
}
/** Steps from `start` to every tile at most `far` away. */
function onFoot(w: World, start: number, far: number): Map<number, number> {
  const N = w.size, d = new Map([[start, 0]]); for (const [t, k] of d) if (k < far) for (const to of [t + 1, t - 1, t + N, t - N]) if (!d.has(to) && !isBlocked(w, to)) d.set(to, k + 1); return d;
}
/** Cuts a way through the woods wherever they would close the land between one town and the next. With `past` it goes around mines, which nobody can clear away. Worlds with ten peoples stay as they were. */
export function trails(w: World, towns: readonly P[], past = false): void {
  const N = w.size, mine = (t: number): boolean => { const e = w.entities.get(w.occupancy[t]!); return e?.kind === 'node' && e.type !== 'tree'; }, gate = ([x, y]: P): number => (y + 4) * N + x + 1, grid: PathGrid = { size: N, blocked: t => closed(w, t) || isEdge(w, t) || (past && !!w.occupancy[t] && mine(t)), least: 1000, cost: t => (w.occupancy[t] ? 5000 : 1000) }, joined: P[] = [towns[0]!], left = towns.slice(1);
  while (left.length) {
    let a = joined[0]!, k = 0, bd = Infinity; for (const q of joined) left.forEach((t, i) => { const d = apart(q, t); if (d < bd) { bd = d; a = q; k = i; } });
    const b = left.splice(k, 1)[0]!, to = gate(b); joined.push(b);
    for (const t of findPath(grid, gate(a), { x: to % N, y: Math.floor(to / N), size: 0 }).path) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) fell(w, (t % N) + dx, Math.floor(t / N) + dy);
  }
}
