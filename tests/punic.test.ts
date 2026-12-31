import { describe, expect, it } from 'vitest';
import { companions, readProgress } from '../src/client/campaign';
import { readCopy } from '../src/client/worldCopy';
import type { Command } from '../src/sim/commands';
import { BUILDINGS, CORVUS, DOMUS_ROOM, EUROPE_ERA, LAST_ERA, SEAFIGHT, TECHS, TOWNSPEOPLE, UNITS, WINTER } from '../src/sim/data';
import { dayOf, WINTER_DAY } from '../src/sim/calendar';
import { PEOPLES } from '../src/sim/europe';
import { DEFAULT_RULES } from '../src/sim/scenario';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { boards, wear } from '../src/sim/systems/seafight';
import type { TechId, Unit, UnitType, World } from '../src/sim/types';
import { eraOf, knows, maxHp, queueCost, techCost, techsAt, unitDamage, unitSpeed } from '../src/sim/upgrades';
import { addBuilding, addUnit, buildings, population, stormy, units } from '../src/sim/world';
import { earn, europe, field, forum, goods, mid, run, second, store } from './helpers';
import { port, reasons } from './port';

const NEW: TechId[] = ['swords', 'denarius', 'rowers', 'corvus'], X = 364, Y = 226, rich = goods(9000, 9000, 9000, 9000);
const ship = (w: World, type: UnitType, owner: number, dx: number, dy = 0): Unit => { const u = addUnit(w, type, owner, mid(X + dx), mid(Y + dy)); u.heading = 0; return u; };
const at = (level: number, s = europe(1)): { s: Sim; w: World } => { for (const p of s.world.players) p.level = level; return { s, w: s.world }; };
const winter = (w: World): void => { w.tick += WINTER_DAY - dayOf(w.tick) + 20; expect(stormy(w)).toBe(true); };

describe('the Punic Wars', () => {
  it('follow the Early Republic at a Forum of the living Europe, for goods and time', () => {
    const { s, w } = at(3), tc = forum(w, 0); w.players[0]!.techs.push('era2', 'era3'); tc.town!.store = goods(100); earn(w, 4); const go: Command = { player: 0, type: 'research', building: tc.id, tech: 'era4' };
    s.tick([go]); expect(reasons(w)).toEqual(['Not enough food']); tc.town!.store = { ...rich }; s.tick([go]); const c = techCost(w, 0, 'era4'); expect([store(tc).food, store(tc).gold, store(tc).stone]).toEqual([9000 - c.food!, 9000 - c.gold!, 9000 - c.stone!]);
    run(s, TECHS.era4.ticks - 5); expect(w.players[0]!.level).toBe(3); run(s, 10); expect(w.players[0]!.level).toBe(4); expect(w.maxEra).toBe(EUROPE_ERA); expect(techsAt(w, 0, 'townCenter').some(t => eraOf(t) > 0)).toBe(false);
  });
  it('do not come in towns, scenarios and the campaign', () => {
    const s = field(3), w = s.world, tc = [...buildings(w, 0)][0]!; expect(w.maxEra).toBe(3); expect(LAST_ERA).toBe(3); expect(DEFAULT_RULES.maxEra).toBe(3); for (const b of ['townCenter', 'barracks', 'harbor'] as const) expect(techsAt(w, 0, b).filter(t => TECHS[t].level > 3 || t === 'era4')).toEqual([]);
    const before = w.players[0]!.stock.gold; s.tick([{ player: 0, type: 'research', building: tc.id, tech: 'era4' }]); expect(w.players[0]!.stock.gold).toBe(before); expect(knows(w, 0, 'veles')).toBe(false); expect(TOWNSPEOPLE.includes('veles') || TOWNSPEOPLE.includes('quinquereme')).toBe(false);
  });
  it('are never brought in by a tampered campaign save', () => {
    const p = readProgress({ version: 1, won: ['latium'], known: [...Object.keys(TECHS)], veterans: [] })!; expect(p.known).toContain('weapons2'); expect(p.known.filter(t => TECHS[t].level > 3)).toEqual([]); expect(companions(p).campaign!.known).toEqual(p.known);
  });
  it('can be reached in a world that was saved before they existed', () => {
    const s = europe(1), old = JSON.parse(JSON.stringify(takeSnapshot(s.world, s.config, []))); old.world.maxEra = 3; const d = readSnapshot(old)!; expect(d.world.maxEra).toBe(4);
    const fixed = new Sim({ seed: 1, ai: [false, ...PEOPLES.map(() => false)], europe: true, maxEra: 3 }); expect(readSnapshot(JSON.parse(JSON.stringify(takeSnapshot(fixed.world, fixed.config, []))))!.world.maxEra).toBe(3);
  });
  it('are read back from a copy of the world', () => {
    const s = new Sim({ seed: 1, ai: [false, ...PEOPLES.map(() => true)], europe: true }); s.world.players[0]!.level = 4; const copy = JSON.stringify(takeSnapshot(s.world, s.config, [])), k = readCopy(copy); expect(k).toMatchObject({ era: 4 }); expect(readCopy(copy.replace('"level":4', '"level":5'))).toHaveProperty('refused');
  });
  it('give a Domus room for 20 and buildings more health', () => {
    const { w } = at(3), f = forum(w, 0); addBuilding(w, 'house', 0, f.tx + 12, f.ty, true); const before = population(w, 0).cap, hp = maxHp(w, { type: 'house', owner: 0 }); w.players[0]!.level = 4; expect(DOMUS_ROOM[3]).toBe(20); expect(population(w, 0).cap - before).toBe(5 * [...buildings(w, 0)].filter(b => b.type === 'house').length); expect(maxHp(w, { type: 'house', owner: 0 })).toBeGreaterThan(hp);
  });
  it('give research of their own to Rome alone', () => {
    const { w } = at(4); for (const p of w.players) p.techs.push('weapons1', 'weapons2', 'pay'); const all = (p: number): TechId[] => (['townCenter', 'barracks', 'harbor'] as const).flatMap(b => techsAt(w, p, b)); for (const t of NEW) { expect(TECHS[t].level).toBe(4); expect(all(0)).toContain(t); for (let p = 1; p <= PEOPLES.length; p++) expect(all(p)).not.toContain(t); }
  });
});

describe('Light Infantry', () => {
  it('is trained by Rome in a Castra once the era has come, and by nobody else', () => {
    const { s, w } = at(3), f = forum(w, 0), b = addBuilding(w, 'barracks', 0, f.tx + 12, f.ty, true); f.town!.store = { ...rich }; const go: Command = { player: 0, type: 'train', building: b.id, unit: 'veles' }; s.tick([go]); expect(reasons(w)).toEqual(['Needs the Punic Wars era']);
    w.players[0]!.level = 4; s.tick([go]); expect(store(f).food).toBe(9000 - UNITS.veles.cost.food!); run(s, UNITS.veles.trainTicks + 5); expect([...units(w, 0)].filter(u => u.type === 'veles')).toHaveLength(1); for (let p = 1; p <= PEOPLES.length; p++) expect(knows(w, p, 'veles')).toBe(false);
  });
  it('can be trained automatically', () => { const { s, w } = at(4), f = forum(w, 0); addBuilding(w, 'barracks', 0, f.tx + 12, f.ty, true); f.town!.store = { ...rich }; s.tick([{ player: 0, type: 'auto', unit: 'veles', on: true }]); run(s, UNITS.veles.trainTicks + 40); expect([...units(w, 0)].some(u => u.type === 'veles')).toBe(true); });
});

describe('research of the Punic Wars', () => {
  it('Spanish swords help everyone who fights hand to hand, but not those who throw', () => {
    const { w } = at(4), of = (t: UnitType): number => unitDamage(w, addUnit(w, t, 0, mid(X), mid(Y)), false), list: UnitType[] = ['hastatus', 'rider', 'militia', 'veles', 'slinger', 'villager', 'ram'], before = list.map(of); w.players[0]!.techs.push('swords'); expect(list.map((t, i) => of(t) - before[i]!)).toEqual([UNITS.hastatus.range ? 0 : 2, 2, 2, 0, 0, 0, 0]);
  });
  it('silver coins make soldiers 20% cheaper in gold and nothing else', () => {
    const { w } = at(4), types: UnitType[] = ['hastatus', 'veles', 'villager', 'ram', 'trireme', 'transport'], before = types.map(t => queueCost(w, 0, t)); w.players[0]!.techs.push('denarius');
    types.forEach((t, i) => { const c = queueCost(w, 0, t), b = before[i]!; expect(c).toEqual(t === 'hastatus' || t === 'veles' ? { ...b, gold: Math.floor(b.gold! * 0.8) } : b); }); w.players[0]!.boons.push('levy'); expect(queueCost(w, 0, 'hastatus').gold).toBe(Math.floor(UNITS.hastatus.cost.gold! * 0.85 * 0.8));
  });
  it('trained rowers make warships faster, not transports', () => {
    const { w } = at(4), [t, q, c] = [ship(w, 'trireme', 0, 0), ship(w, 'quinquereme', 0, 4), ship(w, 'transport', 0, 8)]; w.players[0]!.techs.push('rowers'); expect([t, q, c].map(u => unitSpeed(w, u))).toEqual([Math.floor(UNITS.trireme.speed * 1.15), Math.floor(UNITS.quinquereme.speed * 1.15), UNITS.transport.speed]);
  });
  it('the boarding bridge strikes down more and lets a captain dare more', () => {
    const lost = (bridge: boolean): number => { const { s, w } = at(4), a = ship(w, 'quinquereme', 0, 0), b = ship(w, 'quinquereme', 1, 1); if (bridge) w.players[0]!.techs.push('corvus'); a.tactic = 'board'; b.tactic = 'board'; s.tick([{ player: 0, type: 'attack', units: [a.id], target: b.id }]); for (let i = 0; i < 1500 && a.marines === 25; i++) s.tick(); run(s, 7 * SEAFIGHT.every); return b.owner === 0 ? 25 : 25 - b.marines!; };
    expect(lost(true)).toBeGreaterThan(lost(false)); const { w } = at(4), u = ship(w, 'quinquereme', 0, 0), t = ship(w, 'transport', 1, 2); t.aboard = Array.from({ length: 16 }, () => ({ ...u, type: 'militia' as const })); const e = ship(w, 'quinquereme', 1, 3); expect([boards(w, u, t), boards(w, u, e)]).toEqual([false, false]); w.players[0]!.techs.push('corvus'); expect([boards(w, u, t), boards(w, u, e), boards(w, e, u)]).toEqual([true, true, false]); e.marines = 27; expect(boards(w, u, e)).toBe(false);
  });
  it('the boarding bridge makes warships slower and wears them down in winter, and only then, and never sinks one', () => {
    const { w } = at(4), a = ship(w, 'quinquereme', 0, 0), c = ship(w, 'transport', 0, 4), e = ship(w, 'quinquereme', 1, 8); w.players[0]!.techs.push('corvus'); expect(unitSpeed(w, a)).toBe(unitSpeed(w, e)); winter(w);
    expect(unitSpeed(w, a)).toBe(Math.floor((UNITS.quinquereme.speed * CORVUS.pace) / 100)); expect(unitSpeed(w, e)).toBe(Math.floor((UNITS.quinquereme.speed * WINTER.pace) / 100)); expect(unitSpeed(w, c)).toBe(Math.floor((UNITS.transport.speed * WINTER.pace) / 100));
    const hp = [a, c, e].map(u => u.hp); wear(w); expect([a, c, e].map((u, i) => hp[i]! - u.hp)).toEqual([CORVUS.wear, WINTER.wear, WINTER.wear]); for (let i = 0; i < 1000; i++) wear(w); expect(a.hp).toBeGreaterThan(100);
  });
  it('is remembered in the hash and in a save', () => {
    const { s, w } = at(4); w.players[0]!.techs.push(...NEW); ship(w, 'quinquereme', 0, 0); const d = readSnapshot(JSON.parse(JSON.stringify(takeSnapshot(w, s.config, []))))!, b = new Sim(d.config, d); expect(b.hash()).toBe(s.hash()); run(s, 60); run(b, 60); expect(b.hash()).toBe(s.hash());
  });
});

describe('a quinquereme', () => {
  it('is built at a harbor of any side in the new era', () => {
    const { s, w, harbor, rome } = port(0); w.players[0]!.level = 3; const go: Command = { player: 0, type: 'train', building: harbor.id, unit: 'quinquereme' }; s.tick([go]); expect(reasons(w)).toEqual(['Needs the Punic Wars era']); w.players[0]!.level = 4; rome.town!.store = { ...rich }; s.tick([go]); run(s, UNITS.quinquereme.trainTicks + 5); const q = [...units(w, 0)].find(u => u.type === 'quinquereme')!; expect(q.marines).toBe(25); expect(knows(w, 3, 'quinquereme')).toBe(true);
  });
  it('is slower than a trireme, tougher, and carries more men', () => { const q = UNITS.quinquereme, t = UNITS.trireme; expect(q.speed).toBeLessThan(t.speed); expect(q.hp).toBeGreaterThan(t.hp); expect(q.marines!).toBeGreaterThan(2 * t.marines!); expect(BUILDINGS.harbor.trains).toContain('quinquereme'); });
  it('takes a lone trireme', () => { const { s, w } = at(4), q = ship(w, 'quinquereme', 0, 0), t = ship(w, 'trireme', 1, 4); s.tick([{ player: 0, type: 'attack', units: [q.id], target: t.id }]); for (let i = 0; i < 4000 && w.entities.has(t.id) && t.owner === 1; i++) s.tick(); expect(w.entities.has(q.id) && q.owner === 0).toBe(true); expect(w.entities.has(t.id) && t.owner === 1).toBe(false); });
});

describe('several towns', () => { it('advance together: the era belongs to the whole people', () => { const { s, w } = at(3), b = second(w); w.players[0]!.techs.push('era2', 'era3'); earn(w, 4); b.town!.store = { ...rich }; s.tick([{ player: 0, type: 'research', building: b.id, tech: 'era4' }]); run(s, TECHS.era4.ticks + 5); expect(w.players[0]!.level).toBe(4); }); });
