import { describe, expect, it } from 'vitest';
import { BATTLES } from '../src/sim/battles';
import { Sim } from '../src/sim/sim';
import { musters } from '../src/sim/systems/blocks';

/** Whole battles take a while, so two test files share them and run side by side. */
export const fought = (...ids: string[]): void => { describe('famous battles, fought out', () => {
  it.each(BATTLES.filter(b => ids.includes(b.field.id)).map(b => [b.name, b] as const))('%s: fought by two computers, it ends in time and every block carries out its plan', (_n, b) => {
    const s = new Sim({ seed: 4, ai: [true, true], battle: b.field }), w = s.world; while (w.winner === null && w.tick < 20 * 60 * 16) s.tick(); expect(w.winner).not.toBeNull(); expect(w.tick).toBeGreaterThan(20 * 60 * 3);
    const left = musters(w); b.field.blocks.forEach((o, i) => { if (left[i]!.length * 5 > w.battle!.blocks[i]!.start) expect(w.battle!.minds[i]!.step, o.name).toBeGreaterThan(0); });
  }, 90000);
}); };
