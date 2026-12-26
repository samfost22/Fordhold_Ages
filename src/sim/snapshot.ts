import type { LoggedCommand, SimConfig } from './sim';
import { MAP_SIZE as N, type Entity, type Player, type World } from './types';
import { occupy } from './world';

/** A match frozen between ticks, as plain JSON. Loading one is instant, unlike replaying its whole log. */
export interface Snapshot { version: 2; config: SimConfig; log: LoggedCommand[]; world: Omit<World, 'terrain' | 'roads' | 'occupancy' | 'fields' | 'entities' | 'actors' | 'players' | 'events'> & { terrain: string; roads: string; entities: Entity[]; players: (Omit<Player, 'vis' | 'supply'> & { vis: string; supply: string })[] } }
const digits = (a: Uint8Array): string => a.join(''), grid = (s: string): Uint8Array => Uint8Array.from(s, c => Number(c));

export function takeSnapshot(w: World, config: SimConfig, log: LoggedCommand[]): Snapshot {
  const { terrain, roads, occupancy: _o, fields: _f, entities, actors: _a, players, events: _e, ...rest } = w;
  return { version: 2, config, log, world: { ...rest, terrain: digits(terrain), roads: digits(roads), entities: [...entities.values()], players: players.map(p => ({ ...p, vis: digits(p.vis), supply: digits(p.supply) })) } };
}
/** Null when the data is damaged or from another version, so a stale save can never crash the menu. */
export function readSnapshot(raw: unknown): { config: SimConfig; log: LoggedCommand[]; world: World } | null {
  try {
    const s = JSON.parse(JSON.stringify(raw)) as Snapshot; if (s?.version !== 2 || s.world.terrain.length !== N * N || s.world.roads.length !== N * N || s.world.players.length !== 2) return null;
    const [a, b] = s.world.players.map(p => ({ ...p, vis: grid(p.vis), supply: grid(p.supply) })) as [Player, Player];
    const w: World = { ...s.world, battle: s.world.battle ?? null, terrain: grid(s.world.terrain), roads: grid(s.world.roads), occupancy: new Int32Array(N * N), fields: new Int32Array(N * N), entities: new Map(s.world.entities.map(e => [e.id, e])), actors: new Map(), players: [a, b], events: [] };
    for (const e of w.entities.values()) { if (e.kind !== 'unit') occupy(w, e, e.id); if (e.kind !== 'node') w.actors.set(e.id, e); }
    return { config: s.config, log: s.log, world: w };
  } catch { return null; }
}
