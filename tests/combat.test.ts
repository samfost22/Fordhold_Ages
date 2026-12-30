import { describe, expect, it } from 'vitest';
import { think } from '../src/sim/ai';
import type { Command } from '../src/sim/commands';
import { price } from '../src/client/guide';
import { AI_LEVELS, TECHS, UNITS } from '../src/sim/data';
import { DEFAULT_RULES, exportScenario, MAX_UNITS, parseScenario, scenarioProblems, type Scenario } from '../src/sim/scenario';
import { Sim } from '../src/sim/sim';
import { damage } from '../src/sim/systems/combat';
import { maxHp, roomIn, strike, unitArmor } from '../src/sim/upgrades';
import { TOWN_SIZE, TOWN_SIZE as N, ONE, type Projectile, type UnitType, type World } from '../src/sim/types';
import { addBuilding, addNode, addUnit, buildings, clearFootprint, distanceTo, nodes, population, removeEntity, tileOf } from '../src/sim/world';
import { field, mid, run, townCenter } from './helpers';

describe('combat', () => {
  it('soldiers sent at a building kill the villagers beside it, then return to the building', () => {
    const s = field(3), w = s.world, tc = townCenter(w, 1); tc.hp = 99999; tc.cooldown = 99999;
    const v = [0, 1, 2].map(i => addUnit(w, 'villager', 1, (tc.tx + i) * ONE + 512, (tc.ty + 6) * ONE + 512).id);
    const f = [0, 1, 2].map(i => addUnit(w, 'militia', 0, (tc.tx + i) * ONE + 512, (tc.ty + 9) * ONE + 512)), ram = addUnit(w, 'ram', 0, (tc.tx + 4) * ONE + 512, (tc.ty + 9) * ONE + 512);
    s.tick([{ player: 0, type: 'attack', units: [...f.map(u => u.id), ram.id], target: tc.id }]); run(s, 600);
    expect(v.filter(id => w.entities.has(id))).toEqual([]);
    for (const u of [...f, ram]) expect(u.order).toMatchObject({ kind: 'attack', target: tc.id });
  });
  it('nothing loses health during prep time, whatever deals the damage', () => {
    const s = field(), w = s.world, u = addUnit(w, 'militia', 1, 30 * ONE, 30 * ONE);
    w.truceUntil = 5; damage(w, u, 10, 0); expect(u.hp).toBe(UNITS.militia.hp);
    w.truceUntil = 0; damage(w, u, 10, 0); expect(u.hp).toBe(UNITS.militia.hp - 10);
  });
  it('armor takes points off every hit, but never all of them', () => {
    const s = field(), w = s.world, u = addUnit(w, 'militia', 1, 30 * ONE, 30 * ONE);
    w.players[1].techs.push('armor1', 'armor2'); damage(w, u, 10, 0); expect(u.hp).toBe(UNITS.militia.hp - 8);
    damage(w, u, 1, 0); expect(u.hp).toBe(UNITS.militia.hp - 9);
  });
  it('soldiers who stop at the corner of a building can hit it', () => {
    for (const [dx, dy] of [[-1, -1], [4, -1], [4, 4], [-1, 4]] as const) for (const edge of [0, ONE - 1]) {
      const s = field(3), w = s.world, tc = townCenter(w, 1), full = tc.hp; tc.cooldown = 99999;
      const u = addUnit(w, 'princeps', 0, (tc.tx + dx) * ONE + (dx < 0 ? edge : ONE - 1 - edge), (tc.ty + dy) * ONE + (dy < 0 ? edge : ONE - 1 - edge));
      s.tick([{ player: 0, type: 'attack', units: [u.id], target: tc.id }]); run(s, 60); expect(tc.hp).toBeLessThan(full); expect(u.order).toMatchObject({ kind: 'attack', target: tc.id });
    }
  });
  describe('soldiers sent at a building', () => {
    /** Five soldiers at the enemy Forum, which holds its fire, and villagers standing around it. */
    const siege = (type: UnitType, spots: [number, number][]) => {
      const s = field(3), w = s.world, tc = townCenter(w, 1); tc.cooldown = 999999; tc.hp = 1e6;
      const us = [0, 1, 2, 3, 4].map(i => addUnit(w, type, 0, mid(tc.tx + i), mid(tc.ty + 5))), them = spots.map(([x, y]) => addUnit(w, 'villager', 1, mid(tc.tx + x), mid(tc.ty + y)));
      s.tick([{ player: 0, type: 'attack', units: us.map(u => u.id), target: tc.id }]); return { s, w, tc, us, them };
    };
    it('deal with the people around it first, then go back to the building', () => {
      for (const type of ['princeps', 'slinger', 'rider'] as const) {
        const { s, w, tc, us, them } = siege(type, [[-2, 4], [6, 4], [2, 7]]); run(s, 400);
        expect(them.filter(v => w.entities.has(v.id)), type).toEqual([]); for (const u of us) expect(u.order, type).toMatchObject({ kind: 'attack', target: tc.id, resume: null });
        const hp = tc.hp; run(s, 100); expect(tc.hp, type).toBeLessThan(hp);
      }
    });
    it('leave people alone who are far away, and people behind a wall', () => {
      const { s, w, tc, us, them } = siege('princeps', [[2, 12]]); const inside = addUnit(w, 'villager', 1, mid(tc.tx + 7), mid(tc.ty + 2));
      for (let x = 6; x <= 8; x++) for (let y = 1; y <= 3; y++) if (x !== 7 || y !== 2) addBuilding(w, 'wall', 1, tc.tx + x, tc.ty + y, true);
      const full = [inside.hp, them[0]!.hp];
      for (let i = 0; i < 300; i++) { s.tick(); for (const u of us) expect(u.order).toMatchObject({ target: tc.id }); }
      expect([inside.hp, them[0]!.hp]).toEqual(full);
    });
    it('march on when they pass people on the way to a building far off', () => {
      const s = field(3), w = s.world, tc = townCenter(w, 1), left = tc.tx > N / 2, x = left ? 8 : N - 9, y = tc.ty + 2, u = addUnit(w, 'princeps', 0, mid(x), mid(y)), v = addUnit(w, 'villager', 1, mid(x + (left ? 6 : -6)), mid(y + 2)); tc.cooldown = 999999;
      s.tick([{ player: 0, type: 'attack', units: [u.id], target: tc.id }]); for (let i = 0; i < 300; i++) { s.tick(); expect(u.order).toMatchObject({ target: tc.id }); }
      expect(w.entities.has(v.id)).toBe(true); expect(Math.abs(tileOf(u.x) - x)).toBeGreaterThan(15);
    });
    it('do not follow someone who runs away across the map', () => {
      const { s, tc, us, them } = siege('militia', [[2, 7]]), bait = them[0]!; bait.hp = 1e6; let far = 0, back = false;
      const away = tc.tx > N / 2 ? 4 : N - 5; s.tick([{ player: 1, type: 'move', units: [bait.id], x: away, y: tc.ty + 7, aggressive: false }]);
      for (let i = 0; i < 700; i++) { s.tick(); for (const u of us) far = Math.max(far, distanceTo(u.x, u.y, tc)); back ||= i > 60 && us.every(u => u.order?.kind === 'attack' && u.order.target === tc.id); }
      expect(back).toBe(true); expect(far).toBeLessThan(9.5 * ONE);
    });
    it('rams keep to the building', () => { const { s, tc, us } = siege('ram', [[2, 6]]); for (let i = 0; i < 100; i++) { s.tick(); for (const u of us) expect(u.order).toMatchObject({ target: tc.id }); } });
  });
  it('a watchtower hits enemies in range and leaves its own side alone', () => {
    const s = field(2), w = s.world; addBuilding(w, 'tower', 0, 30, 30, true);
    const foe = addUnit(w, 'villager', 1, 34 * ONE, 31 * ONE), friend = addUnit(w, 'villager', 0, 33 * ONE, 33 * ONE), far = addUnit(w, 'villager', 1, 44 * ONE, 31 * ONE), hp = foe.hp;
    run(s, 40); expect(foe.hp).toBeLessThan(hp); expect(friend.hp).toBe(hp); expect(far.hp).toBe(hp);
  });
});

describe('the three lines', () => {
  it('hastati throw one volley before contact, then fight with swords until it is replaced', () => {
    const s = field(3), w = s.world, u = addUnit(w, 'hastatus', 0, 30 * ONE, 30 * ONE), foe = addUnit(w, 'ram', 1, 37 * ONE, 30 * ONE); let thrown = 0, first = 0;
    s.tick([{ player: 0, type: 'attack', units: [u.id], target: townCenter(w, 1).id }]); u.order = { kind: 'attack', target: foe.id, resume: null };
    for (let i = 0; i < 300; i++) { const n = w.projectiles.length; s.tick(); if (w.projectiles.length > n) { thrown++; first = Math.abs(foe.x - u.x); } }
    expect(thrown).toBe(1); expect(first).toBeGreaterThan(2 * ONE); expect(first).toBeLessThanOrEqual(4 * ONE); expect(foe.hp).toBeLessThan(UNITS.ram.hp);
  });
  it('no volley is wasted on a building', () => {
    const s = field(3), w = s.world, house = addBuilding(w, 'house', 1, 34, 29, true), u = addUnit(w, 'hastatus', 0, 28 * ONE, 30 * ONE);
    s.tick([{ player: 0, type: 'attack', units: [u.id], target: house.id }]); run(s, 200); expect(house.hp).toBeLessThan(maxHp(w, house)); expect(u.volley).toBe(0);
  });
  it('triarii hit riders much harder than anyone else', () => {
    const s = field(3), w = s.world, u = addUnit(w, 'triarius', 0, 30 * ONE, 30 * ONE), horse = addUnit(w, 'rider', 1, 40 * ONE, 30 * ONE), foot = addUnit(w, 'princeps', 1, 40 * ONE, 32 * ONE);
    expect(strike(w, u, horse)).toBeGreaterThanOrEqual(2 * strike(w, u, foot));
  });
  it('triarii are better protected while holding ground than while marching', () => {
    const s = field(3), w = s.world, u = addUnit(w, 'triarius', 0, 30 * ONE, 30 * ONE), still = unitArmor(w, u);
    s.tick([{ player: 0, type: 'move', units: [u.id], x: 20, y: 30, aggressive: false }]); expect(unitArmor(w, u)).toBe(still - 2);
  });
});

describe('research', () => {
  it('soldiers\u2019 pay speeds up soldiers but not villagers', () => {
    const s = field(3), w = s.world, camp = addBuilding(w, 'barracks', 0, 30, 30, true), tc = townCenter(w, 0); for (let i = 0; i < 3; i++) addBuilding(w, 'house', 0, 40 + i * 3, 40, true);
    const time = (building: number, unit: 'militia' | 'villager'): number => { const n = w.players[0].stats.trained; s.tick([{ player: 0, type: 'train', building, unit }]); let k = 1; while (w.players[0].stats.trained === n && k < 999) { s.tick(); k++; } return k; };
    const before = [time(camp.id, 'militia'), time(tc.id, 'villager')]; w.players[0].techs.push('pay');
    expect(time(camp.id, 'militia')).toBe(Math.floor(before[0]! * 0.75)); expect(time(tc.id, 'villager')).toBe(before[1]);
  });
  it('an aqueduct makes room in every Domus, and only there', () => {
    const s = field(3), w = s.world, cap = population(w, 0).cap; addBuilding(w, 'house', 0, 30, 30, true); expect(population(w, 0).cap).toBe(cap + 15);
    w.players[0].techs.push('aqueduct'); expect(population(w, 0).cap).toBe(cap + 20); expect(roomIn(w, townCenter(w, 0))).toBe(10);
  });
});

describe('the guide', () => {
  it('quotes the prices that the town really asks', () => { const w = field().world; expect(price(w, 0, 'era2')).toBe('300 food and 150 wood'); for (const t of ['era2', 'era3'] as const) for (const n of Object.values(TECHS[t].cost)) expect(price(w, 0, t)).toContain(String(n)); });
});

describe('commands', () => {
  it('cancelling a queued unit or upgrade gives the whole price back', () => {
    const s = field(), w = s.world, me = w.players[0], tc = townCenter(w, 0), before = { ...me.stock };
    s.tick([{ player: 0, type: 'train', building: tc.id, unit: 'villager' }, { player: 0, type: 'research', building: tc.id, tech: 'era2' }]);
    expect(me.stock).toEqual({ ...before, food: before.food - UNITS.villager.cost.food! - TECHS.era2.cost.food!, wood: before.wood - TECHS.era2.cost.wood! });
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
  it('people under a new Castra step out of it and still take orders', () => {
    const s = field(), w = s.world, us = [0, 1, 2].map(() => addUnit(w, 'villager', 0, 30 * ONE + 512, 40 * ONE + 512)), foe = addUnit(w, 'villager', 1, 30 * ONE + 512, 40 * ONE + 512);
    s.tick([{ player: 0, type: 'build', units: [us[0]!.id], building: 'barracks', tx: 29, ty: 39 }]);
    for (const u of [...us, foe]) expect(w.occupancy[tileOf(u.y) * TOWN_SIZE + tileOf(u.x)]).toBe(0);
    run(s, 600); expect([...buildings(w, 0)].some(b => b.type === 'barracks' && b.complete)).toBe(true);
    s.tick([{ player: 0, type: 'move', units: us.map(u => u.id), x: 20, y: 40, aggressive: false }]); run(s, 400);
    for (const u of us) expect(tileOf(u.x)).toBeLessThan(23);
  });
  it('soldiers who cannot reach a building break the wall that is really in the way, however far off', () => {
    const s = field(2), w = s.world; for (let x = 0; x < N; x++) if (x !== 20) for (const y of [30, 31]) w.terrain[y * N + x] = 1; // A stream with one crossing, and that is walled up.
    const wall = addBuilding(w, 'wall', 1, 20, 29, true); for (const [x, y] of [[19, 29], [21, 29], [19, 28], [21, 28]] as const) addNode(w, 'stoneOutcrop', x, y);
    const camp = addBuilding(w, 'miningCamp', 1, 40, 27, true), team = [0, 1, 2].map(i => addUnit(w, 'princeps', 0, mid(39 + i), mid(33)));
    s.tick([{ player: 0, type: 'move', units: team.map(u => u.id), x: 40, y: 27, aggressive: true }]); run(s, 60 * 20); expect(w.entities.has(wall.id)).toBe(false); run(s, 60 * 20); expect(w.entities.has(camp.id)).toBe(false);
  });
  it('a target nobody can ever reach does not hold an army up', () => {
    const s = field(2), w = s.world; for (let y = 0; y < N; y++) for (let x = 36; x < N; x++) if (x < 38 || y > 44) w.terrain[y * N + x] = 1; for (const b of [...buildings(w, 1)]) removeEntity(w, b);
    addBuilding(w, 'house', 1, 40, 30, true); addBuilding(w, 'townCenter', 1, 50, 8, true); const u = addUnit(w, 'princeps', 0, mid(34), mid(40)); s.tick([{ player: 0, type: 'move', units: [u.id], x: 34, y: 10, aggressive: true }]); run(s, 60 * 20); expect(tileOf(u.y)).toBeLessThan(12);
  });
  it('a new building never pushes anyone through a wall', () => {
    const s = field(), w = s.world; for (let i = 20; i < 44; i++) addBuilding(w, 'wall', 1, 32, i, true);
    const u = addUnit(w, 'villager', 0, 31 * ONE + 900, 30 * ONE + 512); clearFootprint(w, addBuilding(w, 'barracks', 0, 29, 29, false));
    expect(tileOf(u.x)).toBeLessThan(32); expect(w.occupancy[tileOf(u.y) * TOWN_SIZE + tileOf(u.x)]).toBe(0);
  });
});

describe('hash', () => {
  const changes: Record<string, (w: World) => void> = {
    terrain: w => { w.terrain[2000] = 1; },
    'a finished building': w => { townCenter(w, 0).complete = false; },
    techs: w => { w.players[0].techs.push('saws1'); },
    'a spent volley': w => { addUnit(w, 'hastatus', 0, 9000, 9000).volley = 3; },
    projectiles: w => { w.projectiles[0]!.damage++; },
    'projectile kind': w => { w.projectiles[0]!.look = 'stone'; },
  };
  for (const [name, change] of Object.entries(changes)) it(`notices ${name}`, () => {
    const s = field(), shot: Projectile = { x: 0, y: 0, tx: 0, ty: 0, target: 1, source: 2, damage: 5, look: 'javelin', age: 0, life: 9 };
    s.world.projectiles.push(shot); const h = s.hash(); change(s.world); expect(s.hash()).not.toBe(h);
  });
});

describe('AI raids', () => {
  /** The rival with so many soldiers, late in a war. */
  const late = (difficulty: 0 | 1 | 2, soldiers: number, waves: number) => {
    const s = new Sim({ seed: 3, ai: [false, true], difficulty, startEra: 3 }), w = s.world, ai = w.players[1].ai!, tc = townCenter(w, 1), camp = addBuilding(w, 'barracks', 1, tc.tx - 8, tc.ty + 8, true);
    for (let i = 0; i < soldiers; i++) addUnit(w, 'militia', 1, (tc.tx - 3) * ONE, (tc.ty + 6) * ONE);
    for (let i = 0; i < 20; i++) addBuilding(w, 'house', 1, 2 + (i % 5) * 2, 40 + (i >> 2) * 2, true); ai.waves = waves; ai.nextWave = 0; w.players[1].stock = { food: 5000, wood: 5000, gold: 5000, stone: 5000 }; w.events = [];
    return { w, camp, raids: (): boolean => { think(w, 1); return w.events.some(e => e.type === 'raid'); } };
  };
  it('a full army still raids after many raids, at every difficulty, even if housing keeps it from growing', () => {
    for (const difficulty of [0, 1, 2] as const) {
      const { w, raids } = late(difficulty, AI_LEVELS[difficulty].army, 50); w.tick = AI_LEVELS[difficulty].waveGap + 1; expect(raids(), AI_LEVELS[difficulty].name).toBe(true);
    }
  });
  it('the army grows in a long war, so a rich town does not keep sending too few', () => {
    const trains = (waves: number): boolean => { const { w, camp } = late(1, AI_LEVELS[1].army, waves); w.players[1].ai!.nextWave = 1e9; return think(w, 1).some(c => c.type === 'train' && c.building === camp.id); };
    expect(trains(8)).toBe(false); expect(trains(12)).toBe(true);
    expect(late(1, AI_LEVELS[1].army, 50).raids()).toBe(false); expect(late(1, 60, 50).raids()).toBe(true); // Waits a while for the larger army first.
  });
});

describe('scenario codes', () => {
  const base = (): Scenario => exportScenario(new Sim({ seed: 5, ai: [false, false] }).world, DEFAULT_RULES);
  const load = (s: Scenario): World => new Sim({ seed: 1, ai: [false, false], scenario: s }).world;
  it('bad entries in a resource list are dropped and the rest survives a save', () => {
    const good = base(), trees = [...nodes(load(good))].filter(n => n.type === 'tree').length;
    for (const junk of ['..', '.zzzzzzzzzzzzzzzz', '.NaN.<b>', '.'.repeat(5000), '.0'.repeat(5000)]) {
      const w = load(parseScenario({ ...good, nodes: { ...good.nodes, tree: good.nodes.tree + junk } })!), found = [...nodes(w)];
      expect(found.every(n => Number.isInteger(n.tx) && Number.isInteger(n.ty) && n.tx < TOWN_SIZE && n.ty < TOWN_SIZE)).toBe(true);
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
  it('a map without an enemy Forum is reported as unplayable', () => {
    const s = base(); expect(scenarioProblems(s)).toEqual([]);
    expect(scenarioProblems({ ...s, buildings: s.buildings.filter(b => b[1] === 0) })).toContain('Place an enemy Forum');
  });
});
