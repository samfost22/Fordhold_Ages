import type { LoggedCommand, SimConfig } from './sim';
import { MAX_SIDES, TOWN_SIZE, type Entity, type Player, type World } from './types';
import { occupy } from './world';

/** A match frozen between ticks, as plain JSON. Loading one is instant, unlike replaying its whole log. */
export interface Snapshot { version: 4; config: SimConfig; log: LoggedCommand[]; world: Omit<World, 'terrain' | 'roads' | 'paved' | 'occupancy' | 'fields' | 'entities' | 'actors' | 'sites' | 'players' | 'events'> & { terrain: string; roads: string; entities: Entity[]; players: (Omit<Player, 'vis' | 'supply'> & { vis: string; supply: string })[] } }
/** One character per tile, and base 36 so that the roads of every side fit. */
const digits = (a: Uint8Array): string => { let s = ''; for (const v of a) s += v.toString(36); return s; }, grid = (s: string): Uint8Array => Uint8Array.from(s, c => parseInt(c, 36));

export function takeSnapshot(w: World, config: SimConfig, log: LoggedCommand[]): Snapshot {
  const { terrain, roads, paved: _p, occupancy: _o, fields: _f, entities, actors: _a, sites: _s, players, events: _e, ...rest } = w;
  return { version: 4, config, log, world: { ...rest, terrain: digits(terrain), roads: digits(roads), entities: [...entities.values()], players: players.map(p => ({ ...p, vis: digits(p.vis), supply: digits(p.supply) })) } };
}
/** Null when the data is damaged or from another version, so a stale save can never crash the menu. */
export function readSnapshot(raw: unknown): { config: SimConfig; log: LoggedCommand[]; world: World } | null {
  try {
    const s = JSON.parse(JSON.stringify(raw)) as Snapshot; if (s?.version !== 4) return null;
    const size = s.world.size ?? TOWN_SIZE, tiles = size * size, sides = s.world.players.length;
    if (s.world.terrain.length !== tiles || s.world.roads.length !== tiles || sides < 2 || sides > MAX_SIDES) return null;
    const players: Player[] = s.world.players.map(p => ({ ...p, out: p.out ?? false, vis: grid(p.vis), supply: grid(p.supply) })), roads = grid(s.world.roads), paved = players.map(() => 0); for (const r of roads) if (r) paved[r - 1]!++;
    const w: World = { ...s.world, battle: s.world.battle ?? null, terrain: grid(s.world.terrain), roads, paved, size, occupancy: new Int32Array(tiles), fields: new Int32Array(tiles), entities: new Map(s.world.entities.map(e => [e.id, e])), actors: new Map(), sites: new Map(), players, events: [] };
    for (const e of w.entities.values()) { if (e.kind !== 'unit') occupy(w, e, e.id); if (e.kind !== 'node') w.actors.set(e.id, e); if (e.kind === 'building') w.sites.set(e.id, e); }
    return { config: s.config, log: s.log, world: w };
  } catch { return null; }
}
