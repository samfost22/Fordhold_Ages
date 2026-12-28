import { describe, expect, it } from 'vitest';
import { commandBattle } from '../src/sim/battleAi';
import type { Battlefield, BlockDef } from '../src/sim/battlefield';
import { BATTLES } from '../src/sim/battles';
import type { Command } from '../src/sim/commands';
import { Sim } from '../src/sim/sim';
import { musters } from '../src/sim/systems/blocks';
import { ONE, type Difficulty, type UnitType } from '../src/sim/types';
import { units } from '../src/sim/world';
import { run } from './helpers';

/** The computer's general: what he does when the plan does not cover it. */
const block = (owner: 0 | 1, name: string, n: number, files: number, at: [number, number], o: Partial<BlockDef> & { type?: UnitType } = {}): BlockDef => { const { type = 'princeps', ...rest } = o; return { owner, name, ranks: [[type, n]], at, heading: owner ? 2 : 6, files, ...rest }; };
const field = (...blocks: BlockDef[]): Battlefield => ({ id: 'test', ground: [], breaks: [100, 100], blocks });
const led = (f: Battlefield, difficulty: Difficulty, seed = 3): Sim => new Sim({ seed, ai: [true, false], difficulty, battle: f });
const targets = (s: Sim): (number | null)[] => s.world.battle!.blocks.map(b => b.target);
/** Everything Rome's general orders during some seconds. */
const orders = (s: Sim, f: Battlefield, seconds: number): Command[] => { const out: Command[] = []; for (let i = 0; i < seconds * 20; i++) { if (s.world.tick % 20 === 0) { const w = s.world, rng = w.rng, minds = structuredClone(w.battle!.minds); out.push(...commandBattle(w, f, 0)); w.rng = rng; w.battle!.minds = minds; } s.tick(); } return out; };

describe('the general', () => {
  it('sends a waiting reserve against an enemy at a friend\'s back, a gentle one does not', () => {
    const f = field(block(0, 'Line', 40, 10, [30, 34], { plan: [{ when: { after: 0 }, do: 'charge', target: 'Front' }] }), block(0, 'Reserve', 30, 10, [20, 44], { plan: [{ when: { after: 400 }, do: 'charge', target: 'Front' }] }), block(1, 'Front', 60, 10, [30, 28]), block(1, 'Riders', 12, 6, [30, 39], { type: 'rider', heading: 6, gap: 800 }));
    for (const level of [0, 2] as const) { const s = led(f, level); run(s, 20 * 25); expect(targets(s)[1], `level ${level}`).toBe(level ? 3 : null); }
  });
  it('has a fresh block relieve a worn one', () => {
    const f = field(block(0, 'Worn', 40, 10, [30, 32]), block(0, 'Fresh', 40, 10, [30, 37]), block(1, 'Foe', 60, 12, [30, 26])), s = led(f, 2), w = s.world, [worn] = musters(w); for (const u of worn!.slice(18)) { w.entities.delete(u.id); w.actors.delete(u.id); }
    const given = orders(s, f, 40); expect(given.some(c => c.type === 'march' && c.blocks[0] === 0 && c.mode === 'withdraw')).toBe(true); expect(targets(s)[1]).toBe(2);
  });
  it('goes round an enemy who is held by others, and takes him in the side', () => {
    const f = field(block(0, 'Line', 60, 12, [30, 32], { plan: [{ when: { after: 0 }, do: 'charge', target: 'Foe' }] }), block(0, 'Horse', 12, 6, [30, 44], { type: 'rider', gap: 800 }), block(1, 'Foe', 90, 12, [30, 26])), s = led(f, 2), w = s.world;
    const given = orders(s, f, 40); expect(given.some(c => c.type === 'march' && c.blocks[0] === 1)).toBe(true); expect(targets(s)[1]).toBe(2);
    const mid = musters(w)[2]!, y = mid.reduce((n, u) => n + u.y, 0) / mid.length; expect(musters(w)[1]!.filter(u => u.y < y + ONE).length).toBeGreaterThan(5);
  });
  it('knows only what can be seen: orders of the other side change nothing', () => {
    const f = BATTLES[0]!.field, s = new Sim({ seed: 5, ai: [true, true], difficulty: 2, battle: f }), w = s.world, t = w.battle!; let said = 0;
    // Every block decides on the spot, half of the times with its plan and half without, and what it decides must not depend on what the enemy was told.
    const ask = (free: boolean): string => { const rng = w.rng, minds = structuredClone(t.minds); t.minds.forEach(m => { m.due = 0; if (free) m.step = 99; }); const out = commandBattle(w, f, 0); said += out.length; w.rng = rng; t.minds = minds; return JSON.stringify(out); };
    for (let i = 0; i < 24 && w.winner === null; i++) {
      run(s, 160); const free = i % 2 === 0, before = ask(free), keep = t.blocks.map(b => ({ ...b })), ours = t.blocks.flatMap((b, k) => (b.owner === 0 ? [k] : []));
      for (const told of ours) { for (const b of t.blocks) if (b.owner === 1) { b.target = told; b.goal = { x: 5 * ONE, y: 5 * ONE }; b.path = [7]; b.mode = 'withdraw'; b.wait = 3; } expect(ask(free), `at ${w.tick}`).toBe(before); }
      t.blocks.forEach((b, k) => Object.assign(b, keep[k]));
    }
    expect(said).toBeGreaterThan(50);
  }, 60000);
  it('leads better the harder he is set, with the very same army', () => {
    const army = (o: 0 | 1): BlockDef[] => { const d = o ? -1 : 1, at = (x: number, y: number): [number, number] => [31 + d * x, 31 + d * y]; return [block(o, `L${o}`, 40, 10, at(-13, 8)), block(o, `C${o}`, 40, 10, at(0, 8)), block(o, `R${o}`, 40, 10, at(13, 8)), block(o, `S${o}`, 30, 10, at(-6, 15)), block(o, `T${o}`, 30, 10, at(6, 15)), block(o, `H${o}`, 12, 6, at(-22, 8), { type: 'rider', gap: 800 }), block(o, `J${o}`, 12, 6, at(22, 8), { type: 'rider', gap: 800 })]; };
    const f: Battlefield = { id: 'mirror', ground: [], blocks: [...army(0), ...army(1)] }; let won = 0;
    for (let i = 0; i < 6; i++) { const s = new Sim({ seed: 50 + i, ai: [true, true], difficulty: 0, battle: f }), w = s.world, best = i % 2; w.players[best]!.ai!.difficulty = 2; for (const u of units(w)) u.hp = Math.ceil(u.hp / 3); while (w.winner === null && w.tick < 12000) s.tick(); if (w.winner === best) won++; } expect(won).toBeGreaterThanOrEqual(5);
  }, 90000);
});
