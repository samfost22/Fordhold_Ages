import type { LoggedCommand, SimConfig } from './sim';
import { MAP_SIZE as N, type Entity, type Player, type World } from './types';

/** A match frozen between ticks, as plain JSON. Loading one is instant, unlike replaying its whole log. */
export interface Snapshot { version: 1; config: SimConfig; log: LoggedCommand[]; world: Omit<World, 'terrain' | 'occupancy' | 'fields' | 'entities' | 'players' | 'events'> & { terrain: string; entities: Entity[]; players: (Omit<Player, 'vis'> & { vis: string })[] } }
const digits = (a: Uint8Array): string => a.join(''), grid = (s: string): Uint8Array => Uint8Array.from(s, c => Number(c));

export function takeSnapshot(w: World, config: SimConfig, log: LoggedCommand[]): Snapshot {
  const { terrain, occupancy: _o, fields: _f, entities, players, events: _e, ...rest } = w;
  return { version: 1, config, log, world: { ...rest, terrain: digits(terrain), entities: [...entities.values()], players: players.map(p => ({ ...p, vis: digits(p.vis) })) } };
}
/** Null when the data is damaged or from another version, so a stale save can never crash the menu. */
export function readSnapshot(raw: unknown): { config: SimConfig; log: LoggedCommand[]; world: World } | null {
  try {
    const s = JSON.parse(JSON.stringify(raw)) as Snapshot; if (s?.version !== 1 || s.world.terrain.length !== N * N || s.world.players.length !== 2) return null;
    const [a, b] = s.world.players.map(p => ({ ...p, auto: p.auto ?? { units: [], villagers: 20, saving: true }, vis: grid(p.vis) })) as [Player, Player];
    const w: World = { ...s.world, terrain: grid(s.world.terrain), occupancy: new Int32Array(N * N), fields: new Int32Array(N * N), entities: new Map(s.world.entities.map(e => [e.id, e])), players: [a, b], events: [] };
    for (const e of w.entities.values()) if (e.kind !== 'unit') { const g = e.kind === 'building' && e.type === 'farm' ? w.fields : w.occupancy; for (let j = 0; j < e.size; j++) for (let i = 0; i < e.size; i++) g[(e.ty + j) * N + e.tx + i] = e.id; }
    return { config: s.config, log: s.log, world: w };
  } catch { return null; }
}
