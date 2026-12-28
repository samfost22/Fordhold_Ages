import { describe, expect, it } from 'vitest';
import { chances, battleConfig, outcome, sideOf } from '../src/client/battleScreen';
import { commandBattle, PATIENCE } from '../src/sim/battleAi';
import type { Battlefield, BlockDef } from '../src/sim/battlefield';
import { BATTLES, harder, men } from '../src/sim/battles';
import { UNITS } from '../src/sim/data';
import { Sim, type Replay } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { musters } from '../src/sim/systems/blocks';
import { maxUnitHp } from '../src/sim/upgrades';
import { TOWN_SIZE, ONE, Terrain, type World } from '../src/sim/types';
import { removeEntity, units } from '../src/sim/world';
import { run } from './helpers';

/** What the cards promise: men on each side, and elephants. */
const PROMISED: Record<string, [number, number, number]> = { sentinum: [40000, 38000, 0], heraclea: [25000, 25500, 20], cannae: [86000, 50000, 0], zama: [34500, 50000, 80] };
const block = (owner: 0 | 1, name: string, at: [number, number], o: Partial<BlockDef> = {}): BlockDef => ({ owner, name, ranks: [['princeps', 12]], at, heading: owner ? 2 : 6, files: 6, ...o });
const field = (...blocks: BlockDef[]): Battlefield => ({ id: 'test', ground: [], breaks: [90, 90], blocks });

describe('the famous battles', () => {
  it.each(BATTLES.map(b => [b.name, b] as const))('%s: the field holds exactly what the card says, on dry land', (_n, b) => {
    const w = new Sim(battleConfig(b, 0, 1, 1)).world, [rome, foe, beasts] = PROMISED[b.field.id]!; expect([men(b.field, 0), men(b.field, 1)]).toEqual([rome, foe]);
    const all = [...units(w)], herd = all.filter(u => u.type === 'elephant'); expect(all.filter(u => u.owner === 0).length * 100).toBe(rome); expect((all.filter(u => u.owner === 1).length - herd.length) * 100).toBe(foe); expect(herd.length * (UNITS.elephant.beasts ?? 0)).toBe(beasts);
    for (const u of all) expect(w.terrain[Math.floor(u.y / ONE) * TOWN_SIZE + Math.floor(u.x / ONE)], w.battle!.blocks[u.block!]!.name).not.toBe(Terrain.Water);
    expect(new Set(all.map(u => `${u.x},${u.y}`)).size).toBe(all.length);
  });
  it.each(BATTLES.map(b => [b.name, b] as const))('%s: names fit the buttons and every plan speaks of blocks that exist', (_n, b) => {
    const names = b.field.blocks.map(o => o.name), owner = (n: string): number => b.field.blocks.find(o => o.name === n)!.owner; expect(new Set(names).size).toBe(names.length);
    for (const p of [0, 1] as const) expect(b.field.blocks.filter(o => o.owner === p).length).toBeLessThanOrEqual(9);
    for (const o of b.field.blocks) { expect(o.name.length, o.name).toBeLessThanOrEqual(15); expect(o.plan?.length, o.name).toBeGreaterThan(0);
      for (const s of o.plan!) { if (s.target) { expect(names).toContain(s.target); expect(owner(s.target)).not.toBe(o.owner); } for (const n of [s.when?.lost?.[0], s.when?.fighting]) if (n) expect(names).toContain(n); if (s.to) expect(Math.min(...s.to, ...s.to.map(v => 63 - v)), o.name).toBeGreaterThan(0); if (s.do === 'march' || s.do === 'back') expect(s.to).toBeDefined(); } }
    for (const s of b.sources) expect(s.url).toMatch(/^https:/);
  });
  it('the page says openly which side is harder', () => {
    for (const b of BATTLES) { expect(b.odds[0] + b.odds[1], b.name).toBe(40); const hard = harder(b), text = chances(b); if (hard === null) expect(text).toContain('Either side can win'); else { expect(b.odds[hard]).toBeLessThan(b.odds[1 - hard]!); expect(text).toContain(`The harder side is ${b.sides[hard]}.`); } }
    const b = BATTLES[0]!; expect(harder({ ...b, odds: [20, 20] })).toBeNull(); expect(harder({ ...b, odds: [27, 13] })).toBe(1); expect(harder({ ...b, odds: [13, 27] })).toBe(0); expect(harder({ ...b, odds: [26, 14] })).toBeNull();
  });
  it.each(BATTLES.map(b => [b.name, b] as const))('%s: fought by two computers, it ends in time and every block carries out its plan', (_n, b) => {
    const s = new Sim({ seed: 4, ai: [true, true], battle: b.field }), w = s.world; while (w.winner === null && w.tick < 20 * 60 * 16) s.tick(); expect(w.winner).not.toBeNull(); expect(w.tick).toBeGreaterThan(20 * 60 * 3);
    const left = musters(w); b.field.blocks.forEach((o, i) => { if (left[i]!.length * 5 > w.battle!.blocks[i]!.start) expect(w.battle!.minds[i]!.step, o.name).toBeGreaterThan(0); });
  }, 90000);
});
it('Heraclea: the river can only be crossed at the fords, and they stay within the river', () => {
  const w = new Sim(battleConfig(BATTLES.find(b => b.field.id === 'heraclea')!, 0, 1, 1)).world, at = (right: number, up: number): number => w.terrain[Math.floor(31.5 - (right + up) * 0.7071) * TOWN_SIZE + Math.floor(31.5 + (right - up) * 0.7071)]!;
  for (const r of [-25, 0, 25]) expect(at(r, -13)).toBe(Terrain.Ford); for (const r of [-14, 14]) expect(at(r, -13)).toBe(Terrain.Water); for (const up of [-9, -17]) expect(at(0, up)).toBe(Terrain.Grass);
});
describe('the commander', () => {
  it('orders only blocks of the side it leads, and leaves the other alone', () => {
    const f = BATTLES[0]!.field, s = new Sim({ seed: 2, ai: [false, true], battle: f }), w = s.world; let given = 0;
    for (let i = 0; i < 1500; i++) { if (w.tick % 20 === 7) { const rng = w.rng, minds = JSON.stringify(w.battle!.minds); for (const c of commandBattle(w, f, 1)) { given++; expect(c.player).toBe(1); if ('blocks' in c) expect(c.blocks.every(b => w.battle!.blocks[b]!.owner === 1)).toBe(true); } w.rng = rng; w.battle!.minds = JSON.parse(minds); } s.tick(); }
    expect(given).toBeGreaterThan(4); w.battle!.blocks.forEach((b, i) => { if (b.owner === 0) { expect(b.goal).toBeNull(); expect(w.battle!.minds[i]).toEqual({ step: 0, due: null }); } });
  });
  it('waits for the moment in the plan, and takes a moment to react', () => {
    const f = field(block(0, 'A', [30, 45]), block(1, 'B', [30, 15], { plan: [{ when: { after: 20 }, do: 'charge', target: 'A' }] })), s = new Sim({ seed: 1, ai: [false, true], battle: f }), b = s.world.battle!.blocks[1]!;
    run(s, 22 * 20); expect(b.goal).toBeNull(); run(s, 12 * 20); expect(b.target).toBe(0);
  });
  it('sends a reserve in once the others have lost enough', () => {
    const f = field(block(0, 'Line', [20, 40]), block(0, 'Reserve', [40, 50], { plan: [{ when: { lost: ['Line', 50] }, do: 'charge', target: 'Foe' }] }), block(1, 'Foe', [50, 10])), s = new Sim({ seed: 1, ai: [true, false], battle: f }), w = s.world, b = w.battle!.blocks[1]!;
    run(s, 600); expect(b.goal).toBeNull(); for (const u of musters(w)[0]!.slice(0, 6)) { w.entities.delete(u.id); w.actors.delete(u.id); } run(s, 300); expect(b.target).toBe(2);
  });
  it('marches one leg after the other, then charges', () => {
    const f = field(block(0, 'A', [10, 55]), block(1, 'B', [30, 10], { plan: [{ when: { after: 0 }, do: 'march', to: [45, 12] }, { do: 'march', to: [50, 25] }, { do: 'charge', target: 'A' }] })), s = new Sim({ seed: 1, ai: [false, true], battle: f }), b = s.world.battle!.blocks[1]!, seen: string[] = [], stops: number[][] = [];
    for (let i = 0; i < 150; i++) { run(s, 20); const g = b.target !== null ? 'charge' : b.goal ? `${Math.floor(b.goal.x / ONE)},${Math.floor(b.goal.y / ONE)}` : ''; if (g && seen.at(-1) !== g) { seen.push(g); stops.push([Math.floor(b.x / ONE), Math.floor(b.y / ONE)]); } } expect(seen).toEqual(['45,12', '50,25', 'charge']); for (const [i, x, y] of [[1, 45, 12], [2, 50, 25]] as const) expect(Math.max(Math.abs(stops[i]![0]! - x), Math.abs(stops[i]![1]! - y))).toBeLessThan(3);
  });
  it('nobody waits forever for a moment that never comes', () => {
    const f = field(block(0, 'A', [30, 45]), block(1, 'B', [30, 15], { plan: [{ when: { lost: ['A', 99] }, do: 'charge', target: 'A' }] })), s = new Sim({ seed: 1, ai: [false, true], battle: f }); s.world.tick = PATIENCE * 20 - 200; run(s, 180); expect(s.world.battle!.blocks[1]!.goal).toBeNull(); run(s, 400); expect(s.world.battle!.blocks[1]!.target).toBe(0);
  });
  it('looks for the next enemy once the first is gone', () => {
    const f = field(block(0, 'A', [30, 45]), block(0, 'C', [10, 50]), block(1, 'B', [30, 15], { plan: [{ when: { after: 0 }, do: 'charge', target: 'A' }] })), s = new Sim({ seed: 1, ai: [false, true], battle: f }), w = s.world, b = w.battle!.blocks[2]!;
    run(s, 300); expect(b.target).toBe(0); for (const u of musters(w)[0]!) { w.entities.delete(u.id); w.actors.delete(u.id); } run(s, 400); expect(b.target).toBe(1);
  });
  it('nobody gets a bonus: not a side, not a unit, not the computer at any difficulty', () => {
    for (const b of BATTLES) { expect(Object.keys(b.field).sort()).toEqual(['blocks', 'ground', 'id']); for (const o of b.field.blocks) for (const k of Object.keys(o)) expect(['owner', 'name', 'ranks', 'at', 'heading', 'files', 'plan', 'gap']).toContain(k);
      for (const side of [0, 1] as const) for (const d of [0, 1, 2] as const) { const w = new Sim(battleConfig(b, side, d, 1)).world; expect(w.battle!.breaks).toEqual([50, 50]); for (const u of units(w)) expect(u.hp).toBe(maxUnitHp(w, { type: u.type, owner: 0 })); } }
  });
  it('a march goes past an enemy beside the way, a charge does not', () => {
    const go = (type: 'march' | 'charge', who: 'princeps' | 'archer'): number => { const s = new Sim({ seed: 1, ai: [false, false], battle: field(block(0, 'A', [30, 45], { files: 2, ranks: [[who, 12]] }), block(1, 'B', [33, 32], { files: 2 })) }), a = s.world.battle!.blocks[0]!; s.tick([type === 'march' ? { player: 0, type, blocks: [0], x: 30, y: 15, heading: null, mode: 'attack' } : { player: 0, type, blocks: [0], target: 1 }]); run(s, 900); return a.y / ONE; };
    for (const who of ['princeps', 'archer'] as const) { expect(go('march', who), who).toBeLessThan(17); expect(go('charge', who), who).toBeGreaterThan(28); }
  });
  it('a battle led by computers can be saved, continued and replayed to the same end', () => {
    const s = new Sim({ seed: 9, ai: [true, true], battle: BATTLES[0]!.field }); run(s, 900); const snap = readSnapshot(JSON.parse(JSON.stringify(takeSnapshot(s.world, s.config, s.log))))!, c = new Sim(snap.config, snap); expect(c.hash()).toBe(s.hash()); run(s, 900); run(c, 900); expect(c.hash()).toBe(s.hash()); expect(Sim.fromReplay(JSON.parse(JSON.stringify(s.replay())) as Replay).hash()).toBe(s.hash());
    const h = s.hash(), m = s.world.battle!.minds[0]!; m.step++; expect(s.hash()).not.toBe(h); m.step--; m.due = 5; expect(s.hash()).not.toBe(h);
  }, 30000);
});
const fell = (w: World, p: 0 | 1, n: number): void => { for (const u of [...units(w, p)].slice(0, n)) removeEntity(w, u); };
describe('playing either side', () => {
  it('counts elephants as animals, not as men', () => { const w = new Sim(battleConfig(BATTLES.find(b => b.field.id === 'zama')!, 0, 1, 1)).world; for (const u of [...units(w, 1)].filter(u => u.type === 'elephant').slice(0, 3)) removeEntity(w, u); w.winner = 0; expect(outcome(w, 0)!.rows[2]![1]).toBe('0 of 50,000, 15 of 80 elephants'); });
  it('the computer leads the other army, and a save knows whose side you are on', () => { for (const side of [0, 1] as const) { const c = battleConfig(BATTLES[0]!, side, 1, 1); expect(c.ai[side]).toBe(false); expect(c.ai[side ? 0 : 1]).toBe(true); expect(sideOf(c)).toBe(side); } expect(sideOf({ seed: 1, ai: [true, false] })).toBe(0); });
  it('the end compares your losses with the real ones', () => {
    const b = BATTLES[0]!, w = new Sim(battleConfig(b, 1, 1, 1)).world; expect(outcome(w, 1)).toBeNull(); fell(w, 0, 87); fell(w, 1, 190); w.winner = 0; const o = outcome(w, 1)!;
    expect(o.title).toBe('Defeat'); expect(o.lead).toContain('as it really happened'); expect(o.rows[1]).toEqual([b.sides[1], '19,000 of 38,000', b.losses[1]]); expect(o.rows[2]![1]).toBe('8,700 of 40,000'); w.winner = 1; expect(outcome(w, 1)!.title).toBe('Victory'); expect(outcome(w, 1)!.lead).toContain('another course');
  });
});
