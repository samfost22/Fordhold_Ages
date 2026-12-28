import { describe, expect, it } from 'vitest';
import { findPath } from '../src/sim/pathfind';
import { DEFAULT_RULES, exportScenario, parseScenario, problems, readScenario } from '../src/sim/scenario';
import { Sim } from '../src/sim/sim';
import { TOWN_SIZE } from '../src/sim/types';
import { addBuilding, buildings, nodes, removeEntity, units } from '../src/sim/world';

const run = (s: Sim, n: number): void => { for (let i = 0; i < n; i++) s.tick(); };
const human = (seed = 7): Sim => new Sim({ seed, ai: [false, false] });

describe('scenarios', { timeout: 60000 }, () => {
  const rules = { ...DEFAULT_RULES, name: 'Test', era: 3 as const, prepSeconds: 30 };
  it('a map survives export, JSON and rebuild, and plays deterministically', () => {
    const src = human(5).world, sc = parseScenario(JSON.parse(JSON.stringify(exportScenario(src, rules))))!, a = new Sim({ seed: 1, ai: [false, true], scenario: sc }), b = new Sim({ seed: 1, ai: [false, true], scenario: sc });
    expect([...a.world.terrain]).toEqual([...src.terrain]); expect([...nodes(a.world)].length).toBe([...nodes(src)].length); expect([...units(a.world)].length).toBe(8);
    expect(a.world.players[1].level).toBe(3); expect([...buildings(a.world, 0)][0]!.hp).toBe(1900); expect(problems(a.world)).toEqual([]);
    run(a, 3000); run(b, 3000); expect(a.hash()).toBe(b.hash()); expect(Sim.fromReplay(JSON.parse(JSON.stringify(a.replay()))).hash()).toBe(a.hash());
  });
  it('rejects junk and drops bad entries', () => {
    expect(parseScenario(null)).toBeNull(); expect(parseScenario({ version: 9 })).toBeNull();
    const s = parseScenario({ version: 1, terrain: 'zzzzG', nodes: { tree: '<b>' }, buildings: [['townCenter', 0, 5, 5], ['castle', 0, 1, 1], ['constructor', 0, 3, 3], ['house', 7, 1, 1], ['house', 0, 1e9, 1]], units: [['villager', 0, 1.5, 2]], prepSeconds: 1e12 })!;
    expect(s.buildings).toEqual([['townCenter', 0, 5, 5]]); expect(s.units).toEqual([]); expect(s.nodes.tree).toBe(''); expect(s.prepSeconds).toBe(1800); expect(() => new Sim({ seed: 1, ai: [false, true], scenario: s })).not.toThrow();
  });
  it('people on the edge of an older map move in by a tile, and a way along the edge does not count', () => {
    const s = parseScenario(exportScenario(human(5).world, rules))!, w = new Sim({ seed: 1, ai: [false, false], scenario: { ...s, units: [['villager', 0, 0, 40], ['militia', 1, 63, 20]] } }).world;
    expect([...units(w)].map(u => [Math.floor(u.x / 1024), Math.floor(u.y / 1024)])).toEqual([[1, 40], [62, 20]]);
    const cut = human(5).world; for (const e of [...cut.entities.values()]) if (e.kind === 'node') removeEntity(cut, e); cut.terrain.fill(0); for (let i = 1; i < TOWN_SIZE - 1; i++) cut.terrain[i * TOWN_SIZE + i] = cut.terrain[i * TOWN_SIZE + i + 1] = 1;
    expect(problems(cut)).toEqual(['Water cuts the two towns apart. Add a ford']);
  });
  const old = (version: number, more: object = {}) => ({ ...JSON.parse(JSON.stringify(exportScenario(human(5).world, { ...rules, era: 1 }))), version, ...more });
  it('old codes open with their soldiers and eras converted', () => {
    const units = [['villager', 0, 20, 50], ['footman', 0, 21, 50], ['bowman', 0, 22, 50], ['lancer', 1, 23, 50]], names = ['villager', 'militia', 'slinger', 'rider'];
    const v2 = parseScenario(old(2, { units, era: 5, maxEra: 7 }))!; expect(v2.units.map(u => u[0])).toEqual(names); expect([v2.era, v2.maxEra, v2.version]).toEqual([3, 3, 3]);
    const v1 = parseScenario(old(1, { units, era: 1 }))!; expect(v1.units.map(u => u[0])).toEqual(names); expect(v1.era).toBe(2); expect(parseScenario(old(1, { era: 3 }))!.era).toBe(3);
    const a = new Sim({ seed: 1, ai: [true, true], scenario: v2 }); run(a, 500); expect(parseScenario(JSON.parse(JSON.stringify(v2)))).toEqual(v2);
  });
  it('old codes with machines are refused by name, as are codes from the future', () => {
    expect(readScenario(old(2, { units: [['glider', 0, 20, 50], ['cannon', 1, 20, 50]] })).refused).toBe('This scenario uses Cannons and Gliders, which are no longer in the game');
    expect(readScenario(old(9)).refused).toMatch(/newer version/); for (const junk of [null, 3, 'x', [], {}]) expect(readScenario(junk).refused).toBe('That is not a Fordhold scenario code');
  });
  it('explains what is missing', () => {
    const w = human(5).world; for (const e of [...w.entities.values()]) removeEntity(w, e); expect(problems(w)).toContain('Place your Forum');
    addBuilding(w, 'townCenter', 0, 11, 49, true); addBuilding(w, 'townCenter', 1, 49, 11, true); w.terrain.fill(0); for (let i = 0; i < TOWN_SIZE; i++) for (let k = 0; k < 2; k++) w.terrain[i * TOWN_SIZE + Math.min(63, i + k)] = 1;
    expect(problems(w)).toContain('Water cuts the two towns apart. Add a ford');
  });
});
describe('pathfinding', () => {
  const grid = (rows: string[]) => ({ size: rows.length, blocked: (t: number) => rows[Math.floor(t / rows.length)]![t % rows.length] === '#' });
  it('walks around a wall without cutting corners', () => {
    const r = findPath(grid(['.....', '.###.', '.#...', '.#.#.', '...#.']), 0, { x: 2, y: 2, size: 0 });
    expect(r.reached).toBe(true); expect(r.path.at(-1)).toBe(12); expect(r.path).not.toContain(6);
  });
  it('stops at the closest tile when the goal is sealed off', () => {
    const r = findPath(grid(['..#..', '..#..', '..#..', '..#..', '..#..']), 0, { x: 4, y: 0, size: 0 });
    expect(r.reached).toBe(false); expect(r.path.at(-1)).toBe(1);
  });
});
