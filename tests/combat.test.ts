import { describe, expect, it } from 'vitest';
import { think } from '../src/sim/ai';
import type { Command } from '../src/sim/commands';
import { AI_LEVELS, UNITS } from '../src/sim/data';
import { DEFAULT_RULES, exportScenario, MAX_UNITS, parseScenario, scenarioProblems, type Scenario } from '../src/sim/scenario';
import { Sim } from '../src/sim/sim';
import { damage } from '../src/sim/systems/combat';
import { MAP_SIZE, ONE, type Building, type PlayerId, type Projectile, type World } from '../src/sim/types';
import { unitReload } from '../src/sim/upgrades';
import { addBuilding, addUnit, buildings, clearFootprint, nodes, removeEntity, tileOf } from '../src/sim/world';

const run = (s: Sim, n: number): void => { for (let i = 0; i < n; i++) s.tick(); };
const townCenter = (w: World, p: PlayerId): Building => [...buildings(w, p)].find(b => b.type === 'townCenter')!;

/** All grass, two Town Centers, nothing else, and the whole map explored. */
function field(startEra: 1 | 3 | 5 = 1): Sim {
  const s = new Sim({ seed: 7, ai: [false, false], startEra }), w = s.world;
  for (const e of [...w.entities.values()]) if (e.kind !== 'building') removeEntity(w, e);
  w.terrain.fill(0);
  for (const p of w.players) { p.vis.fill(1); p.stock = { food: 1000, wood: 1000, gold: 1000, stone: 1000 }; }
  return s;
}

describe('combat', () => {
  it('soldiers sent at a building kill the villagers beside it, then return to the building', () => {
    const s = field(3), w = s.world, tc = townCenter(w, 1); tc.hp = 99999; tc.cooldown = 99999;
    const v = [0, 1, 2].map(i => addUnit(w, 'villager', 1, (tc.tx + i) * ONE + 512, (tc.ty + 6) * ONE + 512).id);
    const f = [0, 1, 2].map(i => addUnit(w, 'footman', 0, (tc.tx + i) * ONE + 512, (tc.ty + 9) * ONE + 512)), ram = addUnit(w, 'ram', 0, (tc.tx + 4) * ONE + 512, (tc.ty + 9) * ONE + 512);
    s.tick([{ player: 0, type: 'attack', units: [...f.map(u => u.id), ram.id], target: tc.id }]); run(s, 600);
    expect(v.filter(id => w.entities.has(id))).toEqual([]);
    for (const u of [...f, ram]) expect(u.order).toMatchObject({ kind: 'attack', target: tc.id });
  });
  it('nothing loses health during prep time, whatever deals the damage', () => {
    const s = field(), w = s.world, u = addUnit(w, 'footman', 1, 30 * ONE, 30 * ONE);
    w.truceUntil = 5; damage(w, u, 10, 0); expect(u.hp).toBe(65);
    w.truceUntil = 0; damage(w, u, 10, 0); expect(u.hp).toBe(55);
  });
  it('armor takes points off every hit, but never all of them', () => {
    const s = field(), w = s.world, u = addUnit(w, 'footman', 1, 30 * ONE, 30 * ONE);
    w.players[1].techs.push('armor1', 'armor2'); damage(w, u, 10, 0); expect(u.hp).toBe(57);
    damage(w, u, 1, 0); expect(u.hp).toBe(56);
  });
  it('a cannon shell also hurts people beside its target, but not further away', () => {
    const s = field(5), w = s.world, gun = addUnit(w, 'cannon', 0, 26 * ONE, 30 * ONE);
    const target = addUnit(w, 'villager', 1, 32 * ONE, 30 * ONE), beside = addUnit(w, 'villager', 1, 32 * ONE + 700, 30 * ONE), away = addUnit(w, 'villager', 1, 36 * ONE, 30 * ONE), hp = away.hp;
    s.tick([{ player: 0, type: 'attack', units: [gun.id], target: target.id }]); run(s, 60);
    expect(beside.hp).toBe(hp - UNITS.cannon.attack / 2); expect(away.hp).toBe(hp);
  });
  it('a guard tower shoots enemies in range and leaves its own side alone', () => {
    const s = field(3), w = s.world; addBuilding(w, 'tower', 0, 30, 30, true);
    const foe = addUnit(w, 'villager', 1, 34 * ONE, 31 * ONE), friend = addUnit(w, 'villager', 0, 33 * ONE, 33 * ONE), far = addUnit(w, 'villager', 1, 44 * ONE, 31 * ONE), hp = foe.hp;
    run(s, 40); expect(foe.hp).toBeLessThan(hp); expect(friend.hp).toBe(hp); expect(far.hp).toBe(hp);
  });
  it('footmen with firearms reload more slowly than with blades', () => {
    const early = field(3).world, late = field(5).world;
    const reload = (w: World): number => unitReload(w, addUnit(w, 'footman', 0, 30 * ONE, 30 * ONE));
    expect(reload(late)).toBeGreaterThan(reload(early));
  });
});

describe('commands', () => {
  it('cancelling a queued unit or upgrade gives the whole price back', () => {
    const s = field(), w = s.world, me = w.players[0], tc = townCenter(w, 0), before = { ...me.stock };
    s.tick([{ player: 0, type: 'train', building: tc.id, unit: 'villager' }, { player: 0, type: 'research', building: tc.id, tech: 'era2' }]);
    expect(me.stock).toEqual({ ...before, food: 750, wood: 900 });
    s.tick([{ player: 0, type: 'cancel', building: tc.id, index: 1 }, { player: 0, type: 'cancel', building: tc.id, index: 0 }]);
    expect(tc.queue).toEqual([]); expect(me.stock).toEqual(before);
  });
  it('nobody can give orders to enemy buildings', () => {
    const s = field(), w = s.world, tc = townCenter(w, 1), house = addBuilding(w, 'house', 1, 30, 30, true);
    s.tick([{ player: 1, type: 'train', building: tc.id, unit: 'villager' }]);
    const orders: Command[] = [
      { player: 0, type: 'train', building: tc.id, unit: 'villager' }, { player: 0, type: 'research', building: tc.id, tech: 'era2' },
      { player: 0, type: 'cancel', building: tc.id, index: 0 }, { player: 0, type: 'rally', building: tc.id, x: 5, y: 5, target: null }, { player: 0, type: 'demolish', building: house.id }];
    s.tick(orders);
    expect(tc.queue.map(q => q.type)).toEqual(['villager']); expect(tc.rally).toBeNull(); expect(w.entities.has(house.id)).toBe(true);
    expect(w.players[0].stock).toEqual({ food: 1000, wood: 1000, gold: 1000, stone: 1000 });
  });
  it('people under a new Barracks step out of it and still take orders', () => {
    const s = field(), w = s.world, us = [0, 1, 2].map(() => addUnit(w, 'villager', 0, 30 * ONE + 512, 40 * ONE + 512)), foe = addUnit(w, 'villager', 1, 30 * ONE + 512, 40 * ONE + 512);
    s.tick([{ player: 0, type: 'build', units: [us[0]!.id], building: 'barracks', tx: 29, ty: 39 }]);
    for (const u of [...us, foe]) expect(w.occupancy[tileOf(u.y) * MAP_SIZE + tileOf(u.x)]).toBe(0);
    run(s, 600); expect([...buildings(w, 0)].some(b => b.type === 'barracks' && b.complete)).toBe(true);
    s.tick([{ player: 0, type: 'move', units: us.map(u => u.id), x: 20, y: 40, aggressive: false }]); run(s, 400);
    for (const u of us) expect(tileOf(u.x)).toBeLessThan(23);
  });
  it('a new building never pushes anyone through a wall', () => {
    const s = field(), w = s.world; for (let i = 20; i < 44; i++) addBuilding(w, 'wall', 1, 32, i, true);
    const u = addUnit(w, 'villager', 0, 31 * ONE + 900, 30 * ONE + 512); clearFootprint(w, addBuilding(w, 'barracks', 0, 29, 29, false));
    expect(tileOf(u.x)).toBeLessThan(32); expect(w.occupancy[tileOf(u.y) * MAP_SIZE + tileOf(u.x)]).toBe(0);
  });
});

describe('hash', () => {
  const changes: Record<string, (w: World) => void> = {
    terrain: w => { w.terrain[2000] = 1; },
    'a finished building': w => { townCenter(w, 0).complete = false; },
    techs: w => { w.players[0].techs.push('saws1'); },
    projectiles: w => { w.projectiles[0]!.damage++; },
    'projectile kind': w => { w.projectiles[0]!.look = 'shell'; },
  };
  for (const [name, change] of Object.entries(changes)) it(`notices ${name}`, () => {
    const s = field(), shot: Projectile = { x: 0, y: 0, tx: 0, ty: 0, target: 1, source: 2, damage: 5, look: 'arrow', age: 0, life: 9 };
    s.world.projectiles.push(shot); const h = s.hash(); change(s.world); expect(s.hash()).not.toBe(h);
  });
});

describe('AI raids', () => {
  it('a full army still raids after many raids, at every difficulty', () => {
    for (const difficulty of [0, 1, 2] as const) {
      const s = new Sim({ seed: 3, ai: [false, true], difficulty }), w = s.world, ai = w.players[1].ai!, tc = townCenter(w, 1);
      for (let i = 0; i < AI_LEVELS[difficulty].army; i++) addUnit(w, 'footman', 1, (tc.tx - 3) * ONE, (tc.ty + 6) * ONE);
      ai.waves = 50; ai.nextWave = 0; w.events = []; think(w, 1);
      expect(w.events, AI_LEVELS[difficulty].name).toContainEqual({ type: 'raid', owner: 1 });
    }
  });
});

describe('scenario codes', () => {
  const base = (): Scenario => exportScenario(new Sim({ seed: 5, ai: [false, false] }).world, DEFAULT_RULES);
  const load = (s: Scenario): World => new Sim({ seed: 1, ai: [false, false], scenario: s }).world;
  it('bad entries in a resource list are dropped and the rest survives a save', () => {
    const good = base(), trees = [...nodes(load(good))].filter(n => n.type === 'tree').length;
    for (const junk of ['..', '.zzzzzzzzzzzzzzzz', '.NaN.<b>', '.'.repeat(5000), '.0'.repeat(5000)]) {
      const w = load(parseScenario({ ...good, nodes: { ...good.nodes, tree: good.nodes.tree + junk } })!), found = [...nodes(w)];
      expect(found.every(n => Number.isInteger(n.tx) && Number.isInteger(n.ty) && n.tx < MAP_SIZE && n.ty < MAP_SIZE)).toBe(true);
      expect(found.filter(n => n.type === 'tree').length).toBe(trees);
      const again = parseScenario(JSON.parse(JSON.stringify(exportScenario(w, DEFAULT_RULES))))!;
      expect([...nodes(load(again))].filter(n => n.type === 'tree').length).toBe(trees);
    }
  });
  it('keeps every building of a crowded map', () => {
    const s = field(), w = s.world, a = townCenter(w, 0), b = townCenter(w, 1); removeEntity(w, a); removeEntity(w, b);
    for (let y = 20; y < 42; y++) for (let x = 2; x < 62; x++) addBuilding(w, 'wall', 0, x, y, true);
    addBuilding(w, 'townCenter', 0, 11, 49, true); addBuilding(w, 'townCenter', 1, 49, 11, true);
    const back = parseScenario(JSON.parse(JSON.stringify(exportScenario(w, DEFAULT_RULES))))!;
    expect(back.buildings.length).toBe(22 * 60 + 2); expect(back.buildings.filter(e => e[0] === 'townCenter').length).toBe(2);
  });
  it('still limits people, who could be stacked without end', () => {
    expect(parseScenario({ ...base(), units: Array.from({ length: 5000 }, () => ['villager', 0, 30, 30]) })!.units.length).toBe(MAX_UNITS);
  });
  it('a map without an enemy Town Center is reported as unplayable', () => {
    const s = base(); expect(scenarioProblems(s)).toEqual([]);
    expect(scenarioProblems({ ...s, buildings: s.buildings.filter(b => b[1] === 0) })).toContain('Place an enemy Town Center');
  });
});
