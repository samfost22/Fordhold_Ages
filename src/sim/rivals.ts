import { PEOPLE } from './data';
import type { PlayerId, World } from './types';
import { buildings } from './world';

/**
 * Whom each side of the living Europe goes for: its nearest neighbor, but never more than `PEOPLE.foes` at the same one.
 * The closest pairs come first, so a neighbor has a better claim than someone from afar. When a side falls, the others look further.
 */
export function chooseRivals(w: World): void {
  const e = w.europe!, towns = [...buildings(w)].filter(b => b.type === 'townCenter' && !w.players[b.owner]!.out), pairs = new Map<number, { from: PlayerId; to: PlayerId; d: number }>(), n = w.players.length;
  for (const a of towns) if (w.players[a.owner]!.ai) for (const b of towns) if (a.owner !== b.owner) {
    const d = (a.tx - b.tx) * (a.tx - b.tx) + (a.ty - b.ty) * (a.ty - b.ty), k = a.owner * n + b.owner, was = pairs.get(k); if (!was || d < was.d) pairs.set(k, { from: a.owner, to: b.owner, d });
  }
  const after = w.players.map(() => 0); e.rivals = w.players.map((_, p) => (p === e.warband.side ? 0 : null));
  for (const { from, to } of [...pairs.values()].sort((a, b) => a.d - b.d || a.from - b.from || a.to - b.to)) if (e.rivals[from] === null && after[to]! < PEOPLE.foes) { e.rivals[from] = to; after[to]!++; }
}
