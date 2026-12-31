import { describe, expect, it } from 'vitest';
import { canFollow } from '../src/client/campaign';
import type { Battlefield, BlockDef } from '../src/sim/battlefield';
import { BUILDINGS, TOWNSPEOPLE, UNITS } from '../src/sim/data';
import { DEFAULT_RULES, exportScenario, parseScenario } from '../src/sim/scenario';
import { Sim } from '../src/sim/sim';
import { musters, slotOf } from '../src/sim/systems/blocks';
import { ONE, type Unit, type UnitType } from '../src/sim/types';
import { canTrain, knows, strike } from '../src/sim/upgrades';
import { addUnit } from '../src/sim/world';
import { field, run } from './helpers';

const FIGHTERS = (Object.keys(UNITS) as UnitType[]).filter(t => UNITS[t].battle && t !== 'healer' && t !== 'trader' && t !== 'cart' && !UNITS[t].sea);
const block = (owner: 0 | 1, t: UnitType, n: number, at: [number, number], o: Partial<BlockDef> = {}): BlockDef => ({ owner, name: t, ranks: [[t, n]], at, heading: owner ? 2 : 6, files: n, ...o });
const fight = (...blocks: BlockDef[]): Sim => new Sim({ seed: 5, ai: [false, false], battle: { id: 'test', ground: [], breaks: [100, 100], blocks } satisfies Battlefield });
/** Figures left on each side after a while of fighting head on. */
const duel = (a: UnitType, b: UnitType, n = 12): [number, number] => {
  const s = fight(block(0, a, n, [30, 33], { files: 6 }), block(1, b, n, [30, 28], { files: 6 })); s.tick([{ player: 0, type: 'charge', blocks: [0], target: 1 }, { player: 1, type: 'charge', blocks: [1], target: 0 }]);
  for (let i = 0; i < 400 && s.world.winner === null && musters(s.world).every(m => m.length); i++) run(s, 20); const m = musters(s.world); return [m[0]!.length, m[1]!.length];
};

describe('soldiers of the famous battles', () => {
  it('there are nine of them, and no town of Rome or Italy knows them', () => {
    expect(FIGHTERS.length).toBe(9); const w = field().world; for (const p of w.players) p.level = 3;
    for (const t of FIGHTERS) { for (const p of [0, 1] as const) expect(knows(w, p, t) || canTrain(w, p, t)).toBe(false); expect(Object.values(BUILDINGS).some(b => b.trains.includes(t))).toBe(UNITS[t].peoples !== undefined); expect(canFollow(t)).toBe(false); expect(TOWNSPEOPLE).not.toContain(t); }
    expect(canFollow('hastatus')).toBe(true); expect(TOWNSPEOPLE).toContain('villager');
  });
  it('an order to train one is refused', () => {
    const s = field(), w = s.world; w.players[0].stock = { food: 999, wood: 999, gold: 999, stone: 999 }; const b = [...w.entities.values()].find(e => e.kind === 'building' && e.owner === 0)!;
    for (const t of FIGHTERS) s.tick([{ player: 0, type: 'train', building: b.id, unit: t }, { player: 0, type: 'auto', unit: t, on: true } as never]); expect(b.kind === 'building' && b.queue.length).toBe(0); expect(w.players[0].auto.units.filter(t => FIGHTERS.includes(t))).toEqual([]);
  });
  it('a scenario code cannot bring one in', () => {
    const w = field().world, code = { ...exportScenario(w, DEFAULT_RULES), units: [['elephant', 0, 30, 30], ['villager', 0, 31, 30]] }; expect(parseScenario(code)?.units.map(u => u[0]) ?? []).not.toContain('elephant');
  });
  it('a pike strikes from the third rank, a sword does not', () => {
    const far = (t: UnitType): number => { const s = fight(block(0, t, 1, [30, 30]), block(1, 'libyan', 1, [30, 28])), w = s.world, [a, b] = [musters(w)[0]![0]!, musters(w)[1]![0]!]; b.y = a.y - 1500; const hp = b.hp; for (let i = 0; i < 40 && b.hp === hp; i++) { b.y = a.y - 1500; b.x = a.x; a.x = 30 * ONE; a.y = 30 * ONE; s.tick([]); } return hp - b.hp; };
    expect(far('pikeman')).toBeGreaterThan(0); expect(far('gaul')).toBe(0);
  });
  it('an elephant also hits everyone beside its target', () => {
    const s = fight(block(0, 'elephant', 1, [30, 30]), block(1, 'gaul', 5, [30, 29])), us = (): Unit[] => musters(s.world)[1]!, hp = us()[0]!.hp; let hurt: number[] = [];
    for (let i = 0; i < 60 && !hurt.length; i++) { s.tick([]); hurt = us().filter(u => u.hp < hp).map(u => hp - u.hp); }
    expect(hurt.length).toBeGreaterThan(1); const most = Math.max(...hurt); expect(hurt.filter(h => h === most).length).toBe(1); expect(Math.min(...hurt)).toBeLessThan(most * 0.7);
  });
  it('everyone has the enemy they are known for', () => {
    const w = fight(block(0, 'veles', 1, [30, 40]), block(1, 'gaul', 1, [30, 20])).world, hit = (a: UnitType, b: UnitType): number => strike(w, addUnit(w, a, 0, 10 * ONE, 10 * ONE), { ...addUnit(w, b, 1, 11 * ONE, 10 * ONE), heading: 4 });
    for (const [a, b, plain] of [['veles', 'elephant', 'gaul'], ['numidian', 'elephant', 'gaul'], ['triarius', 'chariot', 'gaul'], ['pikeman', 'rider', 'militia'], ['chariot', 'rider', 'militia']] as const) expect(hit(a, b), `${a} against ${b}`).toBeGreaterThan(hit(a, plain));
  });
  it('fights end as history has it: pikes hold horsemen, Principes beat Gauls', () => {
    const [p, r] = duel('pikeman', 'rider'); expect(p).toBeGreaterThan(r); const [h, g] = duel('princeps', 'gaul'); expect(h).toBeGreaterThan(g);
  });
  it('a wide block stands wider', () => {
    const s = fight(block(0, 'elephant', 4, [30, 40], { gap: 1500 }), block(1, 'gaul', 4, [30, 20])), w = s.world, x = (i: number): number[] => musters(w)[i]!.map(u => u.x).sort((a, b) => a - b); expect(x(0)[1]! - x(0)[0]!).toBe(1500); expect(x(1)[1]! - x(1)[0]!).toBe(512);
    const b = w.battle!.blocks[0]!; expect(slotOf(w, b, 3)[0] - slotOf(w, b, 0)[0]).toBe(4500);
  });
});
