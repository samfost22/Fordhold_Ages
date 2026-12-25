import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import type { Command } from '../src/sim/commands';
import { Sim } from '../src/sim/sim';
import { buildings, nodes, units } from '../src/sim/world';

const run = (s: Sim, n: number): void => { for (let i = 0; i < n; i++) s.tick(); };
const human = (seed = 7): Sim => new Sim({ seed, ai: [false, false] });

describe('determinism', { timeout: 60000 }, () => {
  it('two AI-driven games with one seed stay identical', () => {
    const a = new Sim({ seed: 42, ai: [true, true] }), b = new Sim({ seed: 42, ai: [true, true] });
    for (let i = 0; i < 8000; i++) { a.tick(); b.tick(); if (i % 250 === 0) expect(a.hash()).toBe(b.hash()); }
    expect(a.hash()).toBe(b.hash());
  });
  it('a JSON round-tripped replay reproduces the game', () => {
    const s = new Sim({ seed: 9, ai: [false, true] }), v = [...units(s.world, 0)], tc = [...buildings(s.world, 0)][0]!, tree = [...nodes(s.world)].find(n => n.type === 'tree')!;
    const script: Record<number, Command> = {
      5: { player: 0, type: 'gather', units: v.map(u => u.id), target: tree.id }, 30: { player: 0, type: 'train', building: tc.id, unit: 'villager' },
      400: { player: 0, type: 'move', units: [v[0]!.id], x: 32, y: 32, aggressive: true } };
    for (let i = 0; i < 7000; i++) s.tick(script[i] ? [script[i]!] : []);
    expect(Sim.fromReplay(JSON.parse(JSON.stringify(s.replay()))).hash()).toBe(s.hash());
  });
  it('runs a full AI game while random, clock and trig calls throw', () => {
    const names = ['random', 'sin', 'cos', 'atan2', 'hypot', 'pow'] as const, spies = [...names.map(n => vi.spyOn(Math, n)), vi.spyOn(Date, 'now'), vi.spyOn(performance, 'now')];
    const s = new Sim({ seed: 11, ai: [true, true], startEra: 3 }); let failure: unknown = null;
    for (const x of spies) x.mockImplementation(() => { throw new Error('nondeterministic call inside a tick'); });
    try { run(s, 6000); } catch (e) { failure = e; } finally { vi.restoreAllMocks(); }
    expect(failure).toBeNull(); expect(s.world.tick).toBeGreaterThan(5000);
  });
  it('the hash notices state that only matters later', () => {
    const s = human(), h = s.hash(), tc = [...buildings(s.world, 0)][0]!; tc.rally = { x: 1, y: 2, target: null }; expect(s.hash()).not.toBe(h);
  });
  it('different seeds diverge', () => expect(human(1).hash()).not.toBe(human(2).hash()));
  it('sim source avoids nondeterministic APIs and outer layers', () => {
    for (const f of readdirSync('src/sim', { recursive: true }) as string[]) if (f.endsWith('.ts')) {
      const code = readFileSync(`src/sim/${f}`, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
      expect(code, f).not.toMatch(/Math\.(random|sin|cos|tan|atan2?|hypot|pow|exp|log)\b|\bDate\b|performance|document|window|from '\.\.?\/.*(render|client)/);
    }
  });
});
