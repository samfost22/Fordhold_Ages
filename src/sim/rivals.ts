import { AI_LEVELS, PEOPLE } from './data';
import { landOf } from './routes';
import type { Building, PlayerId, World } from './types';
import { bears, buildings, units } from './world';

/**
 * Whom each side of the living Europe goes for: its nearest neighbor, but never more than `PEOPLE.foes` at the same one.
 * The closest pairs come first, so a neighbor has a better claim than someone from afar. When a side falls, the others look further.
 * They also leave one alone that is worn down, until it has an army again. Otherwise it would rebuild and burn until its land holds no more wood, and then stand idle for good.
 * Whoever never lost anybody is not worn down, only young.
 * Rome gets no such mercy.
 * Nobody goes for a town across the sea. Carthage alone does, once it is at war with Rome (`sim/fleets.ts`), and that counts for nobody else.
 */
export function chooseRivals(w: World): void {
  const e = w.europe!, towns = [...buildings(w)].filter(b => b.type === 'townCenter' && !w.players[b.owner]!.out), pairs = new Map<number, { from: PlayerId; to: PlayerId; d: number }>(), n = w.players.length, punic = e.punic?.side, land = new Map(towns.map(b => [b.id, landOf(w, (b.ty + 2) * w.size + b.tx + 2)])), near = (a: Building, b: Building): boolean => land.get(a.id) === land.get(b.id);
  for (const a of towns) if (w.players[a.owner]!.ai && a.owner !== punic) for (const b of towns) if (a.owner !== b.owner && near(a, b)) {
    const d = (a.tx - b.tx) * (a.tx - b.tx) + (a.ty - b.ty) * (a.ty - b.ty), k = a.owner * n + b.owner, was = pairs.get(k); if (!was || d < was.d) pairs.set(k, { from: a.owner, to: b.owner, d });
  }
  const armed = w.players.map(() => 0), built = w.players.map(() => 0); for (const u of units(w)) if (bears(u)) armed[u.owner]!++; for (const b of buildings(w)) built[b.owner]!++;
  const was = e.rivals, worth = (from: PlayerId, to: PlayerId): boolean => { const { ai, stats } = w.players[to]!; return to === 0 || !ai || !stats.lost || 2 * armed[to]! >= AI_LEVELS[ai.difficulty].army || (was[from] === to && built[to]! >= PEOPLE.worn); };
  const after = w.players.map(() => 0); e.rivals = w.players.map((_, p) => (p === e.warband.side ? 0 : null));
  for (const { from, to } of [...pairs.values()].sort((a, b) => a.d - b.d || a.from - b.from || a.to - b.to)) if (e.rivals[from] === null && after[to]! < PEOPLE.foes && worth(from, to)) { e.rivals[from] = to; after[to]!++; }
  if (e.punic && e.punic.war !== null && !w.players[0]!.out && !w.players[e.punic.side]!.out) e.rivals[e.punic.side] = 0;
}
