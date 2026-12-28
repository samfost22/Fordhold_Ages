import { describe, expect, it } from 'vitest';
import type { BlockDef } from '../src/sim/battlefield';
import { BATTLES } from '../src/sim/battles';
import type { Command } from '../src/sim/commands';
import { BATTLE } from '../src/sim/data';
import { Sim } from '../src/sim/sim';
import { filesOf, holdup, middleOf, musters, postOf } from '../src/sim/systems/blocks';
import { hit } from '../src/sim/systems/combat';
import { strike, unitArmor } from '../src/sim/upgrades';
import { ONE, type Unit, type UnitType } from '../src/sim/types';
import { removeEntity } from '../src/sim/world';
import { run } from './helpers';

/** Battle lines: who fights, who waits, who gets past whom, and whether orders are followed. */
const block = (owner: 0 | 1, name: string, n: number, files: number, at: [number, number], o: Partial<BlockDef> & { type?: UnitType } = {}): BlockDef => { const { type = 'princeps', ...rest } = o; return { owner, name, ranks: [[type, n]], at, heading: owner ? 2 : 6, files, ...rest }; };
const fight = (seed: number, ...blocks: BlockDef[]): Sim => new Sim({ seed, ai: [false, false], battle: { id: 'test', ground: [], breaks: [100, 100], blocks } });
const charge = (from: number, target: number, player: 0 | 1 = 0): Command => ({ player, type: 'charge', blocks: [from], target });
const march = (i: number, x: number, y: number, mode: 'attack' | 'withdraw' = 'attack', player: 0 | 1 = 0): Command => ({ player, type: 'march', blocks: [i], x, y, heading: null, mode });
/** The same fight in a fraction of the time: everyone on both sides stands on his last legs. */
const frail = (s: Sim): Sim => { for (const us of musters(s.world)) for (const u of us) u.hp = Math.ceil(u.hp / 12); return s; };
const health = (us: readonly Unit[]): number => us.reduce((n, u) => n + u.hp, 0);
const striking = (us: readonly Unit[]): number => us.filter(u => u.state === 'attacking').length;
/** Two equal lines that have been at each other for a while. */
const locked = (seed = 3): Sim => { const s = fight(seed, block(0, 'A', 60, 15, [30, 36]), block(1, 'B', 60, 15, [30, 26])); s.tick([charge(0, 1), charge(1, 0, 1)]); for (let i = 0; i < 900 && striking(musters(s.world)[0]!) < 12; i++) s.tick(); run(s, 60); return s; };

describe('battle lines', () => {
  it('two lines meet and stop: nobody gets through to the other side, and nobody stands in an enemy', () => {
    const s = locked(), w = s.world; let near = Infinity;
    for (let i = 0; i < 40; i++) {
      run(s, 10); const [a, b] = musters(w); if (a!.length < 40 || b!.length < 40) break;
      const inside = (u: Unit, them: Unit[]): boolean => them.some(e => e.x > u.x - ONE && e.y > u.y + 600 && Math.abs(e.x - u.x) < ONE) && them.some(e => e.y < u.y - 600 && Math.abs(e.x - u.x) < ONE);
      // Only the ends of a line bend round, so what counts is everyone between them.
      expect(a!.filter(u => Math.abs(u.x - 30.5 * ONE) < 2.5 * ONE && inside(u, b!)).length).toBe(0); for (const u of a!) for (const e of b!) near = Math.min(near, Math.hypot(u.x - e.x, u.y - e.y));
    }
    expect(near).toBeGreaterThan(400);
  });
  it('nobody walks through an enemy, not even on the way to somewhere else', () => {
    const s = fight(3, block(0, 'A', 6, 6, [30, 34]), block(1, 'Wall', 60, 20, [30, 30])), w = s.world; s.tick([march(0, 30, 20, 'withdraw')]); for (let i = 0; i < 80; i++) { run(s, 10); const front = Math.max(...musters(w)[1]!.map(u => u.y)); for (const u of musters(w)[0]!) expect(u.y).toBeGreaterThan(front - ONE); }
  });
  it('only those in reach strike, three ranks of pikes and two of swords, and the rest stand ready', () => {
    for (const [type, deep] of [['princeps', 2], ['pikeman', 3]] as const) {
      const s = fight(3, block(0, 'A', 75, 15, [30, 36], { type }), block(1, 'B', 75, 15, [30, 26])), w = s.world; s.tick([charge(0, 1), charge(1, 0, 1)]); for (let i = 0; i < 900 && striking(musters(w)[0]!) < 12; i++) s.tick(); const ranks = [0, 0, 0, 0, 0]; let n = 0;
      for (let i = 0; i < 20; i++) { run(s, 10); for (const u of musters(w)[0]!) if (Math.abs(u.x - 30.5 * ONE) < 2 * ONE) { n++; if (u.state === 'attacking') ranks[Math.floor(u.slot! / 15)]!++; } }
      const share = ranks.map(r => (r * 5) / n); expect(share[deep - 1], `${type} ${share.join()}`).toBeGreaterThan(0.4); expect(share[deep], `${type} ${share.join()}`).toBeLessThan(0.2); expect(share[4]).toBeLessThan(0.05);
    }
  });
  it('the next man in the file steps up within two seconds', () => {
    const s = locked(), w = s.world, front = musters(w)[0]!.filter(u => u.slot! < 15 && u.slot! % 2); for (const u of front) removeEntity(w, u); expect(filesOf(w, 0)).toBeDefined(); run(s, 40);
    const slots = new Set(musters(w)[0]!.map(u => u.slot)); for (const u of front) expect(slots.has(u.slot), `place ${u.slot}`).toBe(true);
  });
  it('a stronger line pushes the fight forward', () => {
    const s = fight(3, block(0, 'A', 75, 15, [30, 36]), block(1, 'B', 45, 15, [30, 26], { type: 'veles' })), w = s.world; s.tick([charge(0, 1)]); for (let i = 0; i < 900 && !striking(musters(w)[0]!); i++) s.tick(); const y = w.battle!.blocks[0]!.y; for (let i = 0; i < 60 && musters(w)[1]!.length > 8; i++) run(s, 20);
    expect(y - w.battle!.blocks[0]!.y).toBeGreaterThan(ONE / 2);
  });
  it('the ends of a longer line go round the shorter one', () => {
    const s = fight(3, block(0, 'A', 80, 40, [30, 34]), block(1, 'B', 60, 12, [30, 28])), w = s.world; s.tick([charge(0, 1)]); let behind = 0;
    for (let i = 0; i < 40; i++) { run(s, 20); const [a, b] = musters(w); if (b!.length < 15) break; const [, y] = middleOf(b!); behind = Math.max(behind, a!.filter(u => u.state === 'attacking' && u.y < y).length); } expect(behind).toBeGreaterThan(4);
  });
});
describe('orders in a fight', () => {
  it('a block told to march breaks off within two seconds and gets away, and pays for it with its back', () => {
    const s = locked(), w = s.world, b = w.battle!.blocks[0]!, y = b.y; s.tick([march(0, 30, 56)]); run(s, 40);
    expect(striking(musters(w)[0]!)).toBeLessThan(3); expect(b.y - y).toBeGreaterThan(ONE / 2); run(s, 260); expect(middleOf(musters(w)[0]!)[1]).toBeGreaterThan(y + 5 * ONE);
    // The same time spent falling back, step by step with the shield up, costs less.
    const lost = (mode: 'attack' | 'withdraw'): number => { let n = 0; for (const seed of [1, 2, 3, 4, 5, 6]) { const t = locked(seed), before = health(musters(t.world)[0]!); t.tick([march(0, 30, 56, mode)]); run(t, 160); n += before - health(musters(t.world)[0]!); } return n; };
    const turned = lost('attack'), facing = lost('withdraw'); expect(turned, `${turned} against ${facing}`).toBeGreaterThan(facing);
  });
  it('archers on the march do not stop to shoot', () => {
    const s = fight(3, block(0, 'A', 24, 6, [20, 50], { type: 'archer' }), block(1, 'B', 40, 6, [25, 30])), w = s.world; s.tick([march(0, 20, 20)]); run(s, 700); expect(w.battle!.blocks[0]!.y).toBeLessThan(24 * ONE);
  });
  it('whoever stands in the way is fought, and the march goes on once he is gone', () => {
    const s = frail(fight(3, block(0, 'A', 75, 15, [30, 36]), block(1, 'B', 10, 10, [30, 28]), block(1, 'Far', 20, 10, [55, 55]))), w = s.world, b = w.battle!.blocks[0]!; s.tick([march(0, 30, 12)]); let fought = 0; for (let i = 0; i < 100 && b.goal; i++) { run(s, 20); fought += striking(musters(w)[0]!); } expect(fought).toBeGreaterThan(10); expect(musters(w)[1]!.length).toBe(0); expect(b.y).toBe(12 * ONE);
  });
  it('a charge held up on the way stays with its people instead of running ahead', () => {
    for (const difficulty of [1, 2] as const) { const s = new Sim({ seed: 3, ai: [true, true], difficulty, battle: BATTLES.find(b => b.field.id === 'heraclea')!.field }), w = s.world;
    for (let i = 0; i < 40; i++) { run(s, 60); musters(w).forEach((us, k) => { if (us.length < 6) return; const [x, y] = middleOf(us), at = us.map(u => postOf(w, k, u)), n = us.length; expect(Math.hypot(at.reduce((a, p) => a + p[0], 0) / n - x, at.reduce((a, p) => a + p[1], 0) / n - y), `${w.battle!.blocks[k]!.name} at ${w.tick}`).toBeLessThan(4 * ONE); }); } }
  }, 30000);
  it('a charge waits when a third of its people are far behind', () => {
    const s = fight(3, block(0, 'A', 30, 10, [30, 34]), block(1, 'Foe', 30, 10, [30, 14])), w = s.world; s.tick([charge(0, 1)]); run(s, 40); const us = musters(w)[0]!; expect(holdup(w, 0, us)).toBeNull();
    for (const u of us.slice(20)) u.y += 6 * ONE; s.tick(); expect(holdup(w, 0, musters(w)[0]!)).toBe('late');
  });
  it('a wall of people hemmed in from two sides takes every blow as if from behind', () => {
    const s = locked(), w = s.world; expect(filesOf(w, 0).hemmed).toBe(false); const t = fight(3, block(0, 'A', 60, 15, [30, 30]), block(1, 'Front', 30, 15, [30, 25]), block(1, 'Back', 30, 15, [30, 38], { heading: 6 })); t.tick([charge(1, 0, 1), charge(2, 0, 1)]); run(t, 300); expect(filesOf(t.world, 0).hemmed).toBe(true); expect(filesOf(t.world, 1).hemmed).toBe(false);
  });
  it('horse against horse is decided quickly, and whoever is hemmed in has no room to strike', () => {
    /** What a blow takes on average, before armor, in percent of a usual one, for the same two people over and over. */
    const share = (s: Sim, u: Unit, t: Unit): number => { let n = 0; for (let i = 0; i < 300; i++) { const hp = t.hp; u.cooldown = 0; hit(s.world, u, t); n += hp - t.hp + unitArmor(s.world, t); t.hp = hp; } return (n * 100) / (300 * strike(s.world, u, t)); };
    const s = fight(3, block(0, 'Horse', 6, 6, [30, 34], { type: 'rider' }), block(0, 'Foot', 6, 6, [40, 34]), block(1, 'Their horse', 6, 6, [30, 30], { type: 'rider' }), block(1, 'Their foot', 6, 6, [40, 30])), [horse, foot, theirs, others] = musters(s.world).map(us => us[0]!) as [Unit, Unit, Unit, Unit];
    expect(share(s, horse, theirs)).toBeGreaterThan(230); for (const [a, b] of [[horse, others], [foot, theirs], [foot, others]] as const) expect(Math.abs(share(s, a, b) - 100), `${a.type} against ${b.type}`).toBeLessThan(8);
    const t = fight(3, block(0, 'A', 60, 15, [30, 30]), block(1, 'Front', 30, 15, [30, 25]), block(1, 'Back', 30, 15, [30, 38], { heading: 6 })); t.tick([charge(1, 0, 1), charge(2, 0, 1)]); run(t, 300); const [inside, front] = musters(t.world); expect(filesOf(t.world, 0).hemmed).toBe(true);
    const cramped = share(t, inside![0]!, front![0]!); expect(cramped).toBeGreaterThan(50); expect(cramped).toBeLessThan(70);
  });
});
describe('friends', () => {
  const inside = (s: Sim): number => { const [a, b] = musters(s.world); return a!.filter(u => b!.some(e => Math.abs(e.x - u.x) < 400 && Math.abs(e.y - u.y) < 400)).length; };
  it('a march waits for friends once, a few seconds, and then goes all the way through', () => {
    // A friendly line from edge to edge, with no way round it.
    const s = fight(3, block(0, 'Leaving', 30, 10, [30, 40]), block(0, 'Wall', 770, 110, [31, 32]), block(1, 'Far', 1, 1, [5, 5])), w = s.world, b = w.battle!.blocks[0]!; s.tick([march(0, 30, 22)]);
    let stops = 0, still = 0, longest = 0, last = b.y; for (let i = 0; i < 120 && b.goal; i++) { run(s, 10); if (b.y === last) { if (!still) stops++; still++; longest = Math.max(longest, still); } else still = 0; last = b.y; }
    expect(b.goal).toBeNull(); expect(stops).toBe(1); expect(longest).toBeLessThanOrEqual(10);
  });
  it('a second line goes round the first, only people who throw or shoot slip through', () => {
    for (const [type, through] of [['princeps', false], ['veles', true]] as const) {
      const s = fight(3, block(0, 'Rear', 30, 10, [30, 44], { type }), block(0, 'Front', 30, 10, [30, 36]), block(1, 'Far', 1, 1, [5, 5])), w = s.world, b = w.battle!.blocks[0]!; s.tick([march(0, 30, 24)]); let most = 0, aside = 0; for (let i = 0; i < 120 && b.goal; i++) { run(s, 10); most = Math.max(most, inside(s)); aside = Math.max(aside, Math.abs(b.x - 30.5 * ONE)); }
      expect(b.goal, type).toBeNull(); if (through) { expect(most).toBeGreaterThan(5); expect(aside).toBeLessThan(ONE); } else { expect(most).toBeLessThan(4); expect(aside).toBeGreaterThan(3 * ONE); }
    }
  });
});
describe('a fair fight', () => {
  /** Who is left when one side is gone. */
  const winner = (s: Sim): 0 | 1 | null => { const w = s.world; for (let i = 0; i < 500; i++) { const all = musters(w), alive = ([0, 1] as const).filter(p => all.some((us, k) => us.length && w.battle!.blocks[k]!.owner === p)); if (alive.length < 2) return alive[0] ?? null; run(s, 20); } return null; };
  it('two equal blocks win equally often', () => {
    let rome = 0; const n = 40; for (let seed = 1; seed <= n; seed++) { const s = frail(fight(seed, block(0, 'A', 24, 8, [30, 34]), block(1, 'B', 24, 8, [30, 27]))); s.tick([charge(0, 1), charge(1, 0, 1)]); if (winner(s) === 0) rome++; } expect(rome).toBeGreaterThanOrEqual(12); expect(rome).toBeLessThanOrEqual(28);
  }, 60000);
  it('a block taken from the front and the back loses against two thirds of its number', () => {
    let held = 0; for (let seed = 1; seed <= 10; seed++) { const s = frail(fight(seed, block(0, 'A', 60, 15, [30, 30]), block(1, 'Front', 20, 15, [30, 25]), block(1, 'Back', 20, 15, [30, 38], { heading: 6 }))); s.tick([charge(1, 0, 1), charge(2, 0, 1)]); if (winner(s) === 0) held++; } expect(held).toBeLessThanOrEqual(3);
  }, 60000);
  it('the numbers behind it are the same for everyone', () => { expect(BATTLE.breaks).toBe(50); expect(BATTLE.behind).toBeGreaterThan(100); });
});
