import { BUILDINGS, LAST_ERA, NODES, SIDE_OF, TOWNSPEOPLE, unitFor, UNITS } from './data';
import { emptyWorld, type WorldOptions } from './mapgen';
import { findPath } from './pathfind';
import { TOWN_SIZE as N, ONE, RESOURCES, Terrain, type BuildingType, type Difficulty, type Era, type TownNode, type PlayerId, type ResourceKind, type UnitType, type World } from './types';
import { startInEra } from './upgrades';
import { addBuilding, addNode, addUnit, blockedAt, buildings, isEdge, nodes, pathGrid, setRoad, tileOf, units } from './world';

export interface ScenarioRules { name: string; difficulty: Difficulty; prepSeconds: number; era: Era; maxEra: Era; stock: Record<ResourceKind, number> }
/** Plain JSON. Terrain is run-length text, resources are base-36 gaps between tile indices. */
export interface Scenario extends ScenarioRules {
  version: 3; terrain: string; nodes: Record<TownNode, string>;
  /** Finished roads laid by each side, packed like the resources. */
  roads: [string, string];
  buildings: [BuildingType, PlayerId, number, number][]; units: [UnitType, PlayerId, number, number][];
}
/** Only one building fits on a tile, so the map itself is the limit. People could be stacked up without end, so the builder stops at this many. */
const TOWN = Object.fromEntries(TOWNSPEOPLE.map(t => [t, UNITS[t]])) as Partial<typeof UNITS> as typeof UNITS;
export const MAX_BUILDINGS = N * N, MAX_UNITS = 200;
const CODE = 'GWF', NODE_TYPES = Object.keys(NODES).filter(t => t !== 'grain') as TownNode[];
export const DEFAULT_RULES: ScenarioRules = { name: 'My scenario', difficulty: 1, prepSeconds: 180, era: 1, maxEra: LAST_ERA, stock: { food: 200, wood: 200, gold: 40, stone: 0 } };

export function exportScenario(w: World, rules: ScenarioRules): Scenario {
  let terrain = '';
  for (let i = 0; i < N * N; ) { let n = 1; while (i + n < N * N && w.terrain[i + n] === w.terrain[i]) n++; terrain += n.toString(36) + CODE[w.terrain[i]!]; i += n; }
  const packed = {} as Record<TownNode, string>, pack = (tiles: number[]): string => { let last = 0; return tiles.sort((a, b) => a - b).map(i => { const d = (i - last).toString(36); last = i; return d; }).join('.'); };
  for (const t of NODE_TYPES) packed[t] = pack([...nodes(w)].filter(n => n.type === t).map(n => n.ty * N + n.tx));
  const roads = (p: PlayerId): string => pack([...w.roads.keys()].filter(i => w.roads[i] === p + 1));
  return { version: 3, ...rules, stock: { ...rules.stock }, terrain, nodes: packed, roads: [roads(0), roads(1)], buildings: [...buildings(w)].filter(b => b.type !== 'road').map(b => [b.type, b.owner, b.tx, b.ty]), units: [...units(w)].map(u => [u.type, u.owner, tileOf(u.x), tileOf(u.y)]) };
}
export function worldFromScenario(s: Scenario, o: WorldOptions): World {
  const w = emptyWorld({ ...o, difficulty: s.difficulty, prepSeconds: s.prepSeconds, startEra: s.era, maxEra: s.maxEra }, Math.imul(o.seed + 1, 2654435761) | 0);
  let at = 0;
  for (const m of s.terrain.matchAll(/([0-9a-z]+)([GWF])/g)) { const n = Math.min(N * N - at, parseInt(m[1]!, 36)); w.terrain.fill(CODE.indexOf(m[2]!), at, at + n); at += n; }
  for (const p of [0, 1] as const) { w.players[p].stock = { ...s.stock }; startInEra(w, p, s.era); }
  for (const [t, p, x, y] of s.buildings) if (fits(w, x, y, BUILDINGS[t].size, true)) addBuilding(w, t, p, x, y, true);
  const each = (gaps: string, f: (i: number) => void): void => { let i = 0; if (gaps) for (const d of gaps.split('.')) f((i += parseInt(d, 36))); };
  for (const t of NODE_TYPES) each(s.nodes[t], i => { if (fits(w, i % N, Math.floor(i / N), 1, false)) addNode(w, t, i % N, Math.floor(i / N)); });
  for (const p of [0, 1] as const) each(s.roads[p], i => { if (canPave(w, i)) setRoad(w, i, p); });
  // Older scenarios may have people on the edge, where nobody can stand any more. They move in by a tile.
  for (const [t, p, a, b] of s.units) { const x = Math.max(1, Math.min(N - 2, a)), y = Math.max(1, Math.min(N - 2, b)); if (!blockedAt(w, x, y)) addUnit(w, t, p, x * ONE + ONE / 2, y * ONE + ONE / 2); }
  return w;
}
/** Where a finished road can lie: dry or shallow ground with nothing on it but a wall or gate. */
export function canPave(w: World, i: number): boolean {
  const x = i % N, y = Math.floor(i / N), on = w.entities.get(w.occupancy[i]!);
  return x > 0 && y > 0 && x < N - 1 && y < N - 1 && w.terrain[i] !== Terrain.Water && w.fields[i] === 0 && (!on || (on.kind === 'building' && (on.type === 'wall' || on.type === 'gate')));
}
/** Dry, inside the border and not already taken. */
export function fits(w: World, tx: number, ty: number, size: number, grassOnly: boolean): boolean {
  for (let y = ty; y < ty + size; y++) for (let x = tx; x < tx + size; x++) {
    if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1) return false;
    const t = y * N + x; if (w.occupancy[t] !== 0 || w.fields[t] !== 0 || (grassOnly ? w.terrain[t] !== Terrain.Grass : w.terrain[t] === Terrain.Water)) return false;
  }
  return true;
}
/** Keeps the gaps that lead to a new tile on the map, and drops everything else. */
function cleanGaps(list: string): string {
  const out: string[] = []; let at = 0;
  for (const gap of list.split('.')) {
    if (!/^[0-9a-z]{1,3}$/.test(gap)) continue;
    const step = parseInt(gap, 36); if (step === 0 && out.length) continue;
    at += step; if (at >= N * N) break;
    out.push(gap);
  }
  return out.join('.');
}
/** Units from before the Roman game. The machines have no counterpart, so a scenario with them is refused. */
const RENAMED: Record<string, UnitType> = { footman: 'militia', bowman: 'slinger', lancer: 'rider' }, MACHINES: Record<string, string> = { cannon: 'Cannons', glider: 'Gliders', strider: 'Striders' };
/** Either a scenario or the reason it cannot be opened, in words for the player. */
export type Parsed = { scenario: Scenario; refused: null } | { scenario: null; refused: string };
const refuse = (refused: string): Parsed => ({ scenario: null, refused });
export const parseScenario = (raw: unknown): Scenario | null => readScenario(raw).scenario;
/** Rebuilds a scenario from untrusted input, keeping only known fields in range. Older versions are converted. */
export function readScenario(raw: unknown): Parsed {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>, version = r['version'];
  if (typeof version === 'number' && version > 3) return refuse('This scenario was made with a newer version of the game');
  if ((version !== 1 && version !== 2 && version !== 3) || typeof r['terrain'] !== 'string' || !Array.isArray(r['buildings']) || !Array.isArray(r['units'])) return refuse('That is not a Fordhold scenario code');
  let people = r['units'] as unknown[];
  if (version < 3) {
    const gone = Object.keys(MACHINES).filter(m => people.some(e => Array.isArray(e) && e[0] === m)).map(m => MACHINES[m]!);
    if (gone.length) return refuse(`This scenario uses ${gone.join(' and ')}, which are no longer in the game`);
    people = people.map(e => (Array.isArray(e) && typeof e[0] === 'string' && Object.hasOwn(RENAMED, e[0]) ? [RENAMED[e[0]], ...e.slice(1)] : e));
  }
  const int = (v: unknown, lo: number, hi: number, or: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.floor(v))) : or);
  const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {});
  const list = <T extends string>(v: unknown[], known: Record<T, unknown>, max: number): [T, PlayerId, number, number][] => v.filter((e): e is [T, PlayerId, number, number] => Array.isArray(e) && typeof e[0] === 'string' && Object.hasOwn(known, e[0]) && (e[1] === 0 || e[1] === 1) && Number.isInteger(e[2]) && Number.isInteger(e[3]) && (e[2] as number) >= 0 && (e[3] as number) >= 0 && (e[2] as number) < N && (e[3] as number) < N).slice(0, max).map(e => [e[0], e[1], e[2], e[3]]);
  const gaps = (v: unknown): string => (typeof v === 'string' ? cleanGaps(v.slice(0, 20000)) : ''), placeable = Object.fromEntries(Object.entries(BUILDINGS).filter(([t, d]) => t !== 'road' && !d.europe)) as typeof BUILDINGS, laid = Array.isArray(r['roads']) ? (r['roads'] as unknown[]) : [];
  const stock = obj(r['stock']), n = obj(r['nodes']), packed = {} as Record<TownNode, string>;
  for (const t of NODE_TYPES) packed[t] = gaps(n[t]);
  // Version 1 had three eras that version 2 counted from 2. Anything past the last playable era becomes that era.
  const era = Math.min(LAST_ERA, version === 1 ? int(r['era'], 1, 3, 1) + 1 : int(r['era'], 1, 7, 1)) as Era;
  return { refused: null, scenario: {
    version: 3, name: typeof r['name'] === 'string' ? r['name'].slice(0, 40) : 'Scenario', difficulty: int(r['difficulty'], 0, 2, 1) as Difficulty, prepSeconds: int(r['prepSeconds'], 0, 1800, 0), era, maxEra: Math.max(era, int(r['maxEra'], 1, LAST_ERA, LAST_ERA)) as Era,
    stock: Object.fromEntries(RESOURCES.map(k => [k, int(stock[k], 0, 9999, 200)])) as Record<ResourceKind, number>, terrain: r['terrain'].slice(0, 20000), nodes: packed, roads: [gaps(laid[0]), gaps(laid[1])], buildings: list(r['buildings'], placeable, MAX_BUILDINGS), units: list(people, TOWN, MAX_UNITS).map(([t, p, x, y]) => [unitFor(t, SIDE_OF[p]), p, x, y]),
  } };
}
/** `problems` for a scenario that has not been opened yet. */
export const scenarioProblems = (s: Scenario): string[] => problems(worldFromScenario(s, { seed: 1, ai: [false, false], difficulty: s.difficulty, prepSeconds: s.prepSeconds, startEra: s.era, maxEra: s.maxEra }));
/** What stops this from being playable, in words for the builder. */
export function problems(w: World): string[] {
  const out: string[] = [], tc = ([0, 1] as const).map(p => [...buildings(w, p)].find(b => b.type === 'townCenter'));
  if (!tc[0]) out.push('Place your Forum'); if (!tc[1]) out.push('Place an enemy Forum');
  if (![...units(w, 0)].some(u => u.type === 'villager')) out.push('Give yourself at least 1 villager');
  if (tc[0] && tc[1]) {
    // Fences do not count as a barrier: they can be broken. Water does.
    const land = { size: N, blocked: (t: number) => w.terrain[t] === Terrain.Water || isEdge(w, t) };
    if (!findPath(land, (tc[0].ty + 2) * N + tc[0].tx + 2, { x: tc[1].tx + 2, y: tc[1].ty + 2, size: 0 }).reached) out.push('Water cuts the two towns apart. Add a ford');
    else if (!findPath(pathGrid(w, 0), Math.min(N - 2, tc[0].ty + 4) * N + tc[0].tx + 2, { x: tc[1].tx, y: tc[1].ty, size: 4 }).reached && ![...buildings(w)].some(b => b.type === 'wall')) out.push('Trees or rocks block every route between the towns');
  }
  return out;
}
