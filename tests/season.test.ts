import { describe, expect, it } from 'vitest';
import { climate, cover, cropStage, leafStage, seasonAt, seasonOf, snowStage, STEPS, SUMMER, weatherAt, YEAR, type Season } from '../src/render/season';
import { SHAPES, treeAt, TREES } from '../src/render/nature';
import { NODES } from '../src/sim/data';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import type { ResourceNode, World } from '../src/sim/types';
import { nodes, units } from '../src/sim/world';

const year = Array.from({ length: STEPS }, (_, i) => seasonAt(Math.ceil((i * YEAR) / STEPS))), deep = year.reduce((a, b) => (b.winter > a.winter ? b : a));
const land = (size: number, europe: boolean): World => ({ size, europe: europe ? {} : null, battle: null, seed: 5, tick: 0 }) as unknown as World;

describe('seasons', () => {
  it('begin in spring, come in order and start over', () => {
    const names: string[] = []; for (const s of year) if (names.at(-1) !== s.name) names.push(s.name); expect(names).toEqual(['Spring', 'Summer', 'Autumn', 'Winter', 'Spring']);
    expect(seasonAt(YEAR + 5)).toBe(seasonAt(5)); expect(seasonAt(3 * YEAR + 9000)).toBe(seasonAt(9000)); expect(seasonAt(0).winter).toBe(0); expect(cropStage(seasonAt(0))).toBe(0);
  });
  it('change a little at a time, so that no step jumps to the eye', () => { year.forEach((s, i) => { const n = year[(i + 1) % STEPS]!; for (const k of ['winter', 'spring', 'autumn'] as const) expect(Math.abs(s[k] - n[k])).toBeLessThan(0.26); }); });
  it('show summer in battles, in the builder and when someone wants no seasons', () => {
    const w = land(512, true); w.tick = 16000; expect(seasonOf(w, 'all').name).toBe('Winter'); expect(seasonOf(w, 'calm').name).toBe('Winter'); expect(seasonOf(w, 'summer')).toBe(SUMMER); expect(seasonOf(w, 'all', true)).toBe(SUMMER); expect(seasonOf({ ...w, battle: {} } as World, 'all')).toBe(SUMMER);
    expect([SUMMER.winter, SUMMER.spring, SUMMER.autumn]).toEqual([0, 0, 0]);
  });
  it('bring snow from the north and the heights, patches to Rome and none to Africa', () => {
    const w = land(512, true), at = (south: number, rock = 0): number => cover(deep, climate(w, south * 512, south * 512, rock)); expect(at(0.3)).toBeGreaterThan(0.9); expect(at(0.8)).toBe(0); expect(at(0.8, 1)).toBe(0);
    const rome = at(0.565); expect(rome).toBeGreaterThan(0.15); expect(rome).toBeLessThan(0.6); expect(at(0.565, 1)).toBeGreaterThan(rome + 0.3); for (let i = 0; i < 100; i++) expect(at(i / 100)).toBeGreaterThanOrEqual(at((i + 1) / 100));
    expect(snowStage(SUMMER, 1.5)).toBe(0); expect(snowStage(deep, 1)).toBe(2); expect(snowStage(deep, 0)).toBe(0);
  });
  it('lead leaves and fields through the year', () => {
    const run = (f: (s: Season) => number): number[] => year.map(f).filter((v, i, a) => v !== a[i - 1]), from = (s: string): Season => year.filter(y => y.name === s).at(6)!;
    expect(run(s => leafStage(s))).toEqual([0, 1, 2, 3, 4, 0]); expect(run(cropStage)).toEqual([0, 1, 2, 3, 0]); expect(cropStage(from('Summer'))).toBe(1); expect(cropStage(from('Winter'))).toBe(3); expect(leafStage(from('Winter'))).toBe(4);
  });
});
describe('weather', () => {
  const w = land(512, true), look = (cold: number, name: string): { wet: number; rain: number; snow: number } => { let wet = 0, rain = 0, snow = 0, n = 0; for (w.tick = 0; w.tick < YEAR * 12; w.tick += 400) { if (seasonAt(w.tick).name !== name) continue; n++; const v = weatherAt(w, 'all', 260, 260, cold); expect(v.rain + v.snow).toBeLessThanOrEqual(1); if (v.rain + v.snow > 0.05) wet++; if (v.rain > 0.05) rain++; if (v.snow > 0.05) snow++; } return { wet: wet / n, rain, snow }; };
  it('is dry most of the time, wetter in autumn, and never snows in summer', () => { const summer = look(0.4, 'Summer'), autumn = look(0.4, 'Autumn'); expect(summer.wet).toBeGreaterThan(0.02); expect(summer.wet).toBeLessThan(0.4); expect(autumn.wet).toBeGreaterThan(summer.wet); expect(autumn.wet).toBeLessThan(0.7); expect(summer.snow).toBe(0); });
  it('snows in the north in winter and rains in the south', () => { const north = look(1, 'Winter'), south = look(0, 'Winter'); expect(north.snow).toBeGreaterThan(north.rain); expect(south.snow).toBe(0); expect(south.rain).toBeGreaterThan(0); });
  it('can be turned off', () => { for (w.tick = 0; w.tick < YEAR * 2; w.tick += 200) for (const k of ['calm', 'summer'] as const) expect(weatherAt(w, k, 260, 260, 0.4)).toEqual({ rain: 0, snow: 0 }); });
});
describe('woods', () => {
  it('fit the climate', () => {
    const kinds = (cold: number): Set<string> => { const s = new Set<string>(); for (let g = 0; g < 20; g++) for (let l = 0; l < 20; l++) s.add(treeAt(cold, g / 20, l / 20)); return s; }, north = kinds(1), south = kinds(0);
    expect(north.has('spruce') && north.has('birch')).toBe(true); expect(north.has('olive') || north.has('cypress') || north.has('pine')).toBe(false); expect(south.has('olive') && south.has('pine')).toBe(true); expect(south.has('spruce') || south.has('birch')).toBe(false); expect(new Set([...kinds(0), ...kinds(0.3), ...kinds(0.6), ...kinds(1)]).size).toBe(TREES.length); expect(SHAPES).toBeGreaterThan(1);
  });
  it('leave a stump where a tree was felled, which a save keeps and no rule of a match reads', () => {
    const sim = new Sim({ seed: 11, ai: [false, false] }), w = sim.world, u = [...units(w, 0)].find(u => u.type === 'villager')!, near = (type: string): ResourceNode => [...nodes(w)].filter(n => n.type === type).sort((a, b) => Math.hypot(a.tx * 1024 - u.x, a.ty * 1024 - u.y) - Math.hypot(b.tx * 1024 - u.x, b.ty * 1024 - u.y) || a.id - b.id)[0]!, tree = near('tree'), t = tree.ty * w.size + tree.tx;
    expect(NODES.tree.amount).toBeGreaterThan(1); tree.amount = 1; sim.tick([{ type: 'gather', player: 0, units: [u.id], target: tree.id }]); for (let i = 0; i < 1500 && w.entities.has(tree.id); i++) sim.tick([]); expect(w.entities.has(tree.id)).toBe(false); expect(w.stumps).toEqual([t]);
    const bush = near('berries'); bush.amount = 1; sim.tick([{ type: 'gather', player: 0, units: [u.id], target: bush.id }]); for (let i = 0; i < 1500 && w.entities.has(bush.id); i++) sim.tick([]); expect(w.entities.has(bush.id)).toBe(false); expect(w.stumps).toEqual([t]);
    const save = takeSnapshot(w, sim.config, []), hash = sim.hash(); expect(readSnapshot(save)!.world.stumps).toEqual([t]); w.stumps = []; expect(sim.hash()).toBe(hash);
    const old = JSON.parse(JSON.stringify(save)) as { world: { stumps?: unknown; felled?: unknown } }; delete old.world.stumps; delete old.world.felled; expect(readSnapshot(old)!.world.stumps).toEqual([]); for (const bad of [[-1], [1.5], [w.size * w.size], ['x']]) { old.world.stumps = bad; expect(readSnapshot(old)).toBeNull(); }
  });
});
