import { describe, expect, it } from 'vitest';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';

const run = (s: Sim, n: number): void => { for (let i = 0; i < n; i++) s.tick(); };

describe('saved matches', { timeout: 60000 }, () => {
  it('the quick index of units and buildings always matches the world, also after loading', () => {
    const s = new Sim({ seed: 6, ai: [true, true], startEra: 2 }), agree = (w: Sim['world']): void => expect([...w.actors.keys()]).toEqual([...w.entities.values()].filter(e => e.kind !== 'node').map(e => e.id));
    agree(s.world); for (let i = 0; i < 5; i++) { run(s, 1500); agree(s.world); } agree(readSnapshot(takeSnapshot(s.world, s.config, s.log))!.world);
  });
  it('a saved match resumes exactly where it stopped', () => {
    const a = new Sim({ seed: 4, ai: [true, true], startEra: 2 }); run(a, 5000);
    const r = readSnapshot(JSON.parse(JSON.stringify(takeSnapshot(a.world, a.config, a.log))))!, b = new Sim(r.config, r); expect(b.hash()).toBe(a.hash());
    run(a, 3000); run(b, 3000); expect(b.hash()).toBe(a.hash()); expect(readSnapshot({ version: 9 })).toBeNull(); expect(readSnapshot('x')).toBeNull();
  });
});
