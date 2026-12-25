import { describe, expect, it } from 'vitest';
import { Sim } from '../src/sim/sim';
import { buildings } from '../src/sim/world';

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
});
