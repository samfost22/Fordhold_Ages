import { describe, expect, it } from 'vitest';
import type { Battlefield } from '../src/sim/battlefield';
import type { Command } from '../src/sim/commands';
import { BATTLE } from '../src/sim/data';
import { HEADINGS } from '../src/sim/math';
import { Sim, type Replay } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { broken, middleOf, musters, slotOf, strayed } from '../src/sim/systems/blocks';
import { MAP_SIZE, ONE, Terrain, type Unit } from '../src/sim/types';
import { fromBehind, missileDamage, strike } from '../src/sim/upgrades';
import { removeEntity, units } from '../src/sim/world';
import { run } from './helpers';

/** Two small lines facing each other along the y axis, with riders on Rome's left. */
const FIELD: Battlefield = { id: 'test', ground: [], breaks: [50, 50], blocks: [
  { owner: 0, name: 'Legion', ranks: [['hastatus', 20], ['princeps', 20], ['triarius', 5]], at: [30, 40], heading: 6, files: 10 },
  { owner: 0, name: 'Horse', ranks: [['rider', 12]], at: [15, 40], heading: 6, files: 6 },
  { owner: 1, name: 'Warriors', ranks: [['hillman', 40]], at: [30, 20], heading: 2, files: 10 },
] };
const fight = (f: Partial<Battlefield> = {}): Sim => new Sim({ seed: 3, ai: [false, false], battle: { ...FIELD, ...f } });
const go = (s: Sim, ...c: Command[]): void => s.tick(c);
const march = (blocks: number[], x: number, y: number, o: Partial<Extract<Command, { type: 'march' }>> = {}): Command => ({ player: 0, type: 'march', blocks, x, y, heading: null, mode: 'attack', ...o });
const late = (s: Sim, i: number): number => Math.max(...musters(s.world)[i]!.map(u => { const [x, y] = slotOf(s.world, s.world.battle!.blocks[i]!, u.slot!); return Math.max(Math.abs(x - u.x), Math.abs(y - u.y)); }));

describe('famous battles', () => {
  it('put the ordered figures on the field in ranks, front rank first, with nothing hidden and no towns', () => {
    const s = fight(), w = s.world, [legion] = musters(w); expect([...units(w)].length).toBe(97); expect(w.battle!.start).toEqual([57, 40]);
    expect([...w.actors.values()].every(e => e.kind === 'unit')).toBe(true); expect(w.players.every(p => p.vis.every(v => v === 2))).toBe(true);
    const row = (u: Unit): number => (u.y - 40 * ONE - ONE / 2) / (ONE / 2); expect(legion!.map(row)).toEqual([...Array(20).fill(0).map((_, i) => Math.floor(i / 10)), ...Array(20).fill(0).map((_, i) => 2 + Math.floor(i / 10)), 4, 4, 4, 4, 4]);
    const last = legion!.filter(u => u.type === 'triarius'), [x] = middleOf(last); expect(Math.abs(x - 30 * ONE - ONE / 2)).toBeLessThan(ONE / 2);
  });
  it('blocks keep their shape on the march and arrive where they were sent', () => {
    for (const heading of [null, 0, 1, 2, 5]) {
      const s = fight({ blocks: FIELD.blocks.slice(0, 1).concat(FIELD.blocks.slice(2)) }), b = s.world.battle!.blocks[0]!; go(s, march([0], 45, 45, { heading })); if (heading !== null) run(s, 200);
      for (let i = 0; i < 60 && b.goal; i++) { run(s, 10); expect(late(s, 0), `heading ${heading}`).toBeLessThan(1.5 * ONE); }
      run(s, 60); expect(b.goal).toBeNull(); expect([b.x, b.y]).toEqual([45 * ONE, 45 * ONE]); expect(b.heading).toBe(heading ?? 6); expect(late(s, 0)).toBeLessThan(ONE / 3);
      expect(new Set(musters(s.world)[0]!.map(u => u.slot)).size).toBe(45); expect(musters(s.world)[0]!.every(u => u.heading === b.heading)).toBe(true);
    }
  });
  it('blocks go round water, and nobody ends up in it', () => {
    const s = fight({ ground: [{ kind: 'water', from: [0, 32], to: [63, 32], wide: 3 }, { kind: 'ford', from: [50, 32], to: [54, 32], wide: 4 }] }), w = s.world; expect(w.terrain[32 * MAP_SIZE + 52]).toBe(Terrain.Ford);
    for (const u of [...units(w, 1)]) removeEntity(w, u); go(s, march([0], 30, 24));
    for (let i = 0; i < 130; i++) { run(s, 10); for (const u of units(w)) expect(w.terrain[Math.floor(u.y / ONE) * MAP_SIZE + Math.floor(u.x / ONE)]).not.toBe(Terrain.Water); if (w.battle!.blocks[0]!.goal === null) break; }
    run(s, 200); expect(late(s, 0)).toBeLessThan(ONE);
  });
  it('a flank that would stand in the water moves in toward the middle', () => {
    const s = fight({ ground: [{ kind: 'water', from: [32, 0], to: [32, 63], wide: 2 }] }), w = s.world; expect(musters(w)[0]!.length).toBe(45);
    for (const u of units(w)) expect(w.terrain[Math.floor(u.y / ONE) * MAP_SIZE + Math.floor(u.x / ONE)]).not.toBe(Terrain.Water);
  });
  it('waits for people who fell behind', () => {
    const s = fight(), w = s.world, b = w.battle!.blocks[0]!, us = musters(w)[0]!; go(s, march([0], 30, 30)); const at = b.y; us.slice(0, 25).forEach(u => { u.y += 12 * ONE; }); run(s, 40); expect(b.y).toBe(at); run(s, 400); expect(b.y).toBeLessThan(at - 4 * ONE);
  });
  it('several blocks keep their places toward each other', () => {
    const s = fight(), [a, b] = s.world.battle!.blocks, gap = [a!.x - b!.x, a!.y - b!.y]; go(s, march([0, 1], 25, 35)); run(s, 500); expect(a!.goal ?? b!.goal).toBeNull(); expect([a!.x - b!.x, a!.y - b!.y]).toEqual(gap);
  });
  it('the next man in the file steps up for one who fell', () => {
    const s = fight(), w = s.world, us = musters(w)[0]!, front = us.find(u => u.slot === 3)!, second = us.find(u => u.slot === 13)!, beside = us.find(u => u.slot === 4)!;
    removeEntity(w, front); run(s, 90); expect([second.slot, beside.slot]).toEqual([3, 4]);
  });
  it('a blow from behind does half as much again, only in a battle', () => {
    const s = fight(), w = s.world, a = musters(w)[0]![0]!, t = musters(w)[2]![0]!;
    HEADINGS.forEach(([hx, hy], h) => { t.heading = h; expect(fromBehind(t, t.x - hx * 900, t.y - hy * 900)).toBe(true); expect(fromBehind(t, t.x + hx * 900, t.y + hy * 900)).toBe(false); expect(fromBehind(t, t.x - hy * 900, t.y + hx * 900)).toBe(false); });
    t.heading = 2; a.x = t.x; a.y = t.y + 900; const front = strike(w, a, t); a.y = t.y - 900; expect(strike(w, a, t)).toBe(Math.floor(front * 1.5));
    expect([missileDamage(w, t, 100, t.x, t.y - 3000), missileDamage(w, t, 100, t.x, t.y + 3000)]).toEqual([150, 100]); w.battle = null; expect([strike(w, a, t), missileDamage(w, t, 100, t.x, t.y - 3000)]).toEqual([front, 100]);
  });
  it('a charge follows its enemy block, and stops once that is gone', () => {
    const s = fight(), w = s.world, b = w.battle!.blocks[1]!; go(s, { player: 0, type: 'charge', blocks: [1], target: 2 }, { player: 1, type: 'march', blocks: [2], x: 50, y: 12, heading: null, mode: 'attack' });
    run(s, 300); const [x, y] = middleOf(musters(w)[2]!); expect(Math.max(Math.abs(b.goal!.x - x), Math.abs(b.goal!.y - y))).toBeLessThan(3 * ONE);
    for (const u of musters(w)[2]!) removeEntity(w, u); run(s, 40); expect([b.target, b.goal]).toEqual([null, null]);
  });
  it('a block that falls back keeps facing the enemy and is not drawn into the fight', () => {
    const s = fight(), w = s.world; go(s, { player: 0, type: 'charge', blocks: [0], target: 2 }); for (let i = 0; i < 1500 && !musters(w)[2]!.some(u => u.state === 'attacking'); i++) s.tick();
    const y = middleOf(musters(w)[2]!)[1]; expect(musters(w)[2]!.some(u => u.state === 'chasing')).toBe(true); go(s, { ...march([2], 30, 8, { mode: 'withdraw' }), player: 1 }); expect(strayed(w, musters(w)[2]![0]!, false)).toBe(true); run(s, 40); let after = 0;
    for (let i = 0; i < 360; i++) { s.tick(); after += musters(w)[2]!.filter(u => u.state === 'chasing').length; } expect(after / 360).toBeLessThan(1);
    expect(musters(w)[2]!.every(u => { const [x, z] = slotOf(w, w.battle!.blocks[2]!, u.slot!); return Math.max(Math.abs(x - u.x), Math.abs(z - u.y)) < 3.5 * ONE; })).toBe(true);
    expect(w.battle!.blocks[2]!.heading).toBe(2); expect(y - middleOf(musters(w)[2]!)[1]).toBeGreaterThan(4 * ONE); expect(musters(w)[2]!.filter(u => u.heading >= 1 && u.heading <= 3).length).toBeGreaterThan(musters(w)[2]!.length * 0.7);
  });
  it('steps back without turning round when nobody is near', () => {
    const s = fight(), w = s.world; go(s, march([0], 30, 50, { mode: 'withdraw' })); for (let i = 0; i < 100; i++) { s.tick(); expect(musters(w)[0]!.every(u => u.heading === 6)).toBe(true); } expect(w.battle!.blocks[0]!.y).toBeGreaterThan(42 * ONE);
  });
  it('when both armies break at once, the one that lost less of its men wins', () => {
    const { world: w } = fight(); for (const [a, b, winner] of [[57, 20, 1], [29, 40, 0], [10, 10, null], [57, 40, 0]] as const) { w.players[0].stats.lost = a; w.players[1].stats.lost = b; expect(broken(w)).toBe(winner); }
  });
  it('an army breaks at its share of losses, and the other side wins', () => {
    for (const [share, winner] of [[49, null], [50, 0]] as const) { const s = fight(), w = s.world, us = musters(w)[2]!; w.players[1].stats.lost = Math.ceil((us.length * share) / 100) - (share === 49 ? 1 : 0); run(s, 21); expect(w.winner).toBe(winner); }
    const s = fight(), w = s.world; go(s, { player: 0, type: 'charge', blocks: [0, 1], target: 2 }, { player: 1, type: 'charge', blocks: [2], target: 0 });
    for (let i = 0; i < 20000 && w.winner === null; i++) s.tick(); expect(w.winner).not.toBeNull(); const loser = w.winner === 0 ? 1 : 0; expect(w.players[loser].stats.lost * 100).toBeGreaterThanOrEqual(w.battle!.start[loser] * 50);
  });
  it('javelins are thrown once', () => {
    const s = fight(), w = s.world; go(s, { player: 0, type: 'charge', blocks: [0], target: 2 }, { player: 1, type: 'charge', blocks: [2], target: 0 }); let thrown = 0; const seen = new Set<object>();
    for (let i = 0; i < 2500; i++) { s.tick(); for (const p of w.projectiles) if (!seen.has(p)) { seen.add(p); thrown++; } } expect(thrown).toBeGreaterThan(8); expect(thrown).toBeLessThanOrEqual(20); expect(BATTLE.volley).toBeGreaterThan(100);
  });
  it('refuses orders for the other side, nonsense and anything about towns', () => {
    const s = fight(), w = s.world, before = JSON.stringify(w.battle), us = musters(w)[0]!.map(u => u.id);
    go(s, march([2], 5, 5), march([9, -1, 0.5], 5, 5), march([0], NaN, 5), { player: 0, type: 'charge', blocks: [0], target: 1 }, { player: 0, type: 'charge', blocks: [0], target: 77 }, { player: 0, type: 'halt', blocks: [2] }, { player: 0, type: 'move', units: us, x: 5, y: 5, aggressive: true }, { player: 0, type: 'stop', units: us }, { player: 0, type: 'endTruce' });
    expect(JSON.stringify(w.battle)).toBe(before); expect(musters(w)[0]!.every(u => u.order?.kind === 'rank')).toBe(true); go(s, march([0], 5000, -9, { heading: 99 })); run(s, 5); expect(w.battle!.blocks[0]!.heading).toBe(6); expect(w.battle!.blocks[0]!.goal!.x).toBeLessThan(MAP_SIZE * ONE);
  });
  it('replays and saved battles go on exactly the same', () => {
    const s = fight({ ground: [{ kind: 'trees', from: [20, 30], to: [40, 30], wide: 2 }] }); go(s, march([0, 1], 28, 26), { player: 1, type: 'charge', blocks: [2], target: 1 }); run(s, 700); go(s, march([1], 10, 10, { heading: 4, mode: 'withdraw' }));
    const m = readSnapshot(JSON.parse(JSON.stringify(takeSnapshot(s.world, s.config, s.log))))!, t = new Sim(m.config, m); expect(t.hash()).toBe(s.hash()); run(s, 900); run(t, 900); expect(t.hash()).toBe(s.hash());
    expect(Sim.fromReplay(JSON.parse(JSON.stringify(s.replay())) as Replay).hash()).toBe(s.hash());
  });
  it('every part of a block that a later tick reads is in the hash', () => {
    const s = fight(), w = s.world, h = s.hash(), b = w.battle!.blocks[0]!, u = musters(w)[0]![0]!;
    for (const [o, k, v] of [[b, 'x', 1], [b, 'y', 1], [b, 'skill', 90], [b, 'heading', 3], [b, 'mode', 'attack'], [b, 'goal', { x: 1, y: 2 }], [b, 'target', 2], [b, 'path', [5]], [b, 'files', 4], [b, 'gap', 600], [u, 'slot', 40], [u, 'block', 1], [w.battle!, 'breaks', [1, 2]], [w.battle!, 'start', [1, 2]]] as unknown as [Record<string, unknown>, string, unknown][]) { const old = o[k]; o[k] = v; expect(s.hash(), k).not.toBe(h); o[k] = old; expect(s.hash()).toBe(h); }
  });
});
