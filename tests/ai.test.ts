import { describe, expect, it } from 'vitest';
import { think } from '../src/sim/ai';
import { Sim } from '../src/sim/sim';
import { ONE } from '../src/sim/types';
import { addBuilding, addUnit, buildings } from '../src/sim/world';

describe('computer opponent', { timeout: 60000 }, () => {
  it('a long truce holds the first raid back', () => {
    const s = new Sim({ seed: 3, ai: [false, true], prepSeconds: 600 }); let first = 0;
    for (let i = 0; i < 20 * 60 * 14 && !first; i++) { s.tick(); if (s.world.events.some(e => e.type === 'hit')) first = i; }
    expect(first).toBeGreaterThan(600 * 20);
  });
  it('the AI builds an army and attacks', () => {
    const s = new Sim({ seed: 3, ai: [false, true] }); let hit = false;
    for (let i = 0; i < 20 * 60 * 14 && !hit; i++) { s.tick(); hit = s.world.events.some(e => e.type === 'hit' && e.owner === 0); }
    expect([...buildings(s.world, 1)].some(b => b.type === 'barracks')).toBe(true); expect(hit).toBe(true);
  });
  it('raids go for something that can be broken, not for an unfinished road', () => {
    const s = new Sim({ seed: 7, ai: [false, true] }), w = s.world, tc = [...buildings(w, 1)][0]!, home = [...buildings(w, 0)][0]!; addBuilding(w, 'road', 0, 34, 28, false);
    for (let i = 0; i < 20; i++) addUnit(w, 'militia', 1, (tc.tx - 3) * ONE, (tc.ty + 6) * ONE); w.players[1].stock.food = 1000; w.players[1].ai!.nextWave = 0;
    expect(think(w, 1)).toContainEqual(expect.objectContaining({ type: 'move', x: home.tx, y: home.ty, aggressive: true }));
  });
});
