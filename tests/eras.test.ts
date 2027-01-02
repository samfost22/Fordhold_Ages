import { describe, expect, it } from 'vitest';
import { harmless, think } from '../src/sim/ai';
import type { Command } from '../src/sim/commands';
import { AI_LEVELS, BUILDINGS, EARN, ERA_PRICE, TECHS, UNITS } from '../src/sim/data';
import { earned, eraNeeds, needsText, nextEra, unearned } from '../src/sim/eras';
import type { Sim } from '../src/sim/sim';
import type { BuildingType, Building, PlayerId, TechId, World } from '../src/sim/types';
import { setOrder } from '../src/sim/systems/orders';
import { startInEra, techCost } from '../src/sim/upgrades';
import { damage } from '../src/sim/systems/combat';
import { addBuilding, addUnit, canPlace, isBlocked, population, removeEntity, units } from '../src/sim/world';
import { crowd, europe, field, forum, goods, mid, put, run, second, store, townCenter } from './helpers';

const rich = goods(9000, 9000, 9000, 9000);
const order = (w: World, era: number, p: PlayerId = 0): Command => ({ player: p, type: 'research', building: forum(w, p).id, tech: `era${era}` as TechId });
/** Rome in an era, with full stores and nothing built. */
function rome(era: number): { s: Sim; w: World } { const s = europe(), w = s.world; if (era > 1) startInEra(w, 0, era); forum(w, 0).town!.store = { ...rich }; return { s, w }; }
const reasons = (w: World): string[] => w.events.flatMap(e => (e.type === 'rejected' && e.owner === 0 ? [e.reason] : []));
const begun = (w: World, p: PlayerId = 0): boolean => forum(w, p).queue.some(q => /^era/.test(q.type));

/** The Latins at Gentle with 12 villagers, 9 Domus and full stores, led by the computer. */
function latins(): { w: World; p: PlayerId; f: Building; brain: () => Command[] } { const { w } = rome(1), p = 1, f = forum(w, p); w.players[p]!.ai = { difficulty: 0, nextWave: 1e9, waves: 0, alarm: null, staging: null, recall: null } as NonNullable<World['players'][0]['ai']>; f.town!.store = { ...rich }; crowd(w, 12, p); for (let i = 0; i < 9; i++) put(w, 'house', p); return { w, p, f, brain: () => think(w, p) }; }
/** What the computer would build within the next seconds. */
function plans(w: World, p: PlayerId): BuildingType[] { const got = new Set<BuildingType>(); for (const u of units(w, p)) if (u.type === 'villager') setOrder(u, { kind: 'gather', target: 0, resource: 'wood' }); for (let i = 0; i < 12; i++) { w.tick = i * 120; for (const c of think(w, p)) if (c.type === 'build') got.add(c.building); } return [...got]; }

describe('Eras in the living Europe', () => {
  for (const era of [2, 3, 4]) it(`ask for every single building before era ${era}`, () => {
    const { buildings: list, growth } = EARN[era]!;
    for (const missing of [...list, null]) {
      const { s, w } = rome(era - 1); if (growth) crowd(w, growth.people); if (EARN[era]!.great) put(w, 'circus'); for (const t of list) if (t !== missing) put(w, t); if (missing) put(w, missing, 0, false);
      expect(nextEra(w, 0)).toBe(era); expect(earned(w, 0, era)).toBe(missing === null); s.tick([order(w, era)]); expect(begun(w)).toBe(missing === null);
      if (missing) { expect(reasons(w)[0]).toContain(BUILDINGS[missing].name); expect(store(forum(w, 0)).food).toBe(rich.food); }
    }
  });
  for (const era of [3, 4]) it(`ask for people or for towns before era ${era}, and one of the two is enough`, () => {
    const { buildings: list, growth } = EARN[era]!, base = (): ReturnType<typeof rome> => { const r = rome(era - 1); for (const t of list) put(r.w, t); if (EARN[era]!.great) put(r.w, 'saturn'); return r; };
    const a = base(); crowd(a.w, growth!.people - 1); a.s.tick([order(a.w, era)]); expect(begun(a.w)).toBe(false); expect(reasons(a.w)[0]).toContain(`${growth!.people} people or a`); crowd(a.w, growth!.people); a.s.tick([order(a.w, era)]); expect(begun(a.w)).toBe(true);
    const b = base(); for (let i = 2; i < growth!.towns; i++) second(b.w); expect(earned(b.w, 0, era)).toBe(false); const last = second(b.w); last.complete = false; expect(earned(b.w, 0, era)).toBe(false); last.complete = true; b.s.tick([order(b.w, era)]); expect(begun(b.w)).toBe(true);
  });
  it('cost a fifth less than elsewhere, and only eras do', () => {
    const { s, w } = rome(1), f = field().world; for (const t of EARN[2]!.buildings) put(w, t); for (const t of ['era2', 'era3', 'era4'] as const) for (const [r, n] of Object.entries(TECHS[t].cost)) { expect(techCost(w, 0, t)[r as 'food']).toBe((n * ERA_PRICE) / 100); expect(techCost(f, 0, t)[r as 'food']).toBe(n); } expect(techCost(w, 0, 'saws1')).toEqual(TECHS.saws1.cost);
    s.tick([order(w, 2)]); const c = techCost(w, 0, 'era2'), st = store(forum(w, 0)); expect([st.food, st.wood]).toEqual([rich.food - c.food!, rich.wood - c.wood!]); s.tick([{ player: 0, type: 'cancel', building: forum(w, 0).id, index: 0 }]); expect([st.food, st.wood]).toEqual([rich.food, rich.wood]);
  });
  it('are kept once reached, and a building lost on the way does not stop one that has begun', () => {
    const { s, w } = rome(1), all = EARN[2]!.buildings.map(t => put(w, t)); s.tick([order(w, 2)]); damage(w, all[0]!, 99999, 0); s.tick(); expect(earned(w, 0, 2)).toBe(false); run(s, TECHS.era2.ticks + 5); expect(w.players[0]!.level).toBe(2);
    for (const b of all) if (w.entities.has(b.id)) removeEntity(w, b); run(s, 50); expect(w.players[0]!.level).toBe(2); expect(nextEra(w, 0)).toBe(3);
  });
  it('ask for nothing in any other match', () => {
    const s = field(), w = s.world; expect(eraNeeds(w, 0, 2)).toEqual([]); expect(unearned(w, 0, 'era2')).toBeNull(); s.tick([{ player: 0, type: 'research', building: townCenter(w, 0).id, tech: 'era2' }]); expect(townCenter(w, 0).queue.length).toBe(1);
  });
  it('say in plain words what is missing', () => {
    const { w } = rome(1); expect(needsText(w, 0, 2)).toBe('a Castra, a Market and a Granary'); expect(unearned(w, 0, 'era2')).toBe('The Kingdom era still needs a Castra, a Market and a Granary'); put(w, 'barracks'); put(w, 'market'); expect(unearned(w, 0, 'era2')).toBe('The Kingdom era still needs a Granary'); put(w, 'mill'); expect(unearned(w, 0, 'era2')).toBeNull(); expect(unearned(w, 0, 'saws1')).toBeNull();
    expect(needsText(w, 0, 3)).toBe(`a Stable, a Temple and ${EARN[3]!.growth!.people} people or a second town`); expect(needsText(w, 0, 4)).toContain('a third town'); expect(nextEra(rome(4).w, 0)).toBeNull();
  });
  it('are saved for only when they are earned, or nobody would ever grow', () => {
    const { s, w } = rome(2), f = forum(w, 0), hall = put(w, 'barracks'), c = techCost(w, 0, 'era3'); for (let i = 0; i < 3; i++) put(w, 'house'); put(w, 'stable'); store(f).food = c.food! + 10; store(f).gold = c.gold! + 10; s.tick([{ player: 0, type: 'autoRules', villagers: 99, saving: true }, { player: 0, type: 'auto', unit: 'militia', on: true }]);
    run(s, 60); expect(hall.queue.length).toBe(1); s.tick([{ player: 0, type: 'cancel', building: hall.id, index: 0 }, { player: 0, type: 'auto', unit: 'militia', on: false }]); put(w, 'temple'); crowd(w, EARN[3]!.growth!.people); for (let i = 0; i < 4; i++) put(w, 'house'); store(f).food = c.food! + 10; store(f).gold = c.gold! + 10; s.tick([{ player: 0, type: 'auto', unit: 'militia', on: true }]); run(s, 60); expect(earned(w, 0, 3)).toBe(true); expect(UNITS.militia.cost.food).toBeGreaterThan(10); expect(hall.queue.length).toBe(0);
  });
  it('are earned by computer sides in the same way: what is missing comes first, people too', () => {
    const { w, p, f, brain } = latins(); put(w, 'barracks', p); for (let i = 0; i < 5; i++) put(w, 'farm', p);
    const built = (): BuildingType[] => plans(w, p), rises = (): boolean => brain().some(c => c.type === 'research' && /^era/.test(c.tech));
    for (let i = 0; i < 12; i++) addUnit(w, 'militia', p, mid(f.tx + i % 4), mid(f.ty + 6)); expect(rises()).toBe(false); put(w, 'market', p); expect(built()).toContain('mill'); put(w, 'mill', p); expect(rises()).toBe(true); const work = (): void => { for (const u of units(w, p)) if (u.type === 'villager') setOrder(u, { kind: 'gather', target: 0, resource: 'wood' }); };
    startInEra(w, p, 2); put(w, 'stable', p); put(w, 'temple', p); expect(population(w, p).used).toBeLessThan(EARN[3]!.growth!.people); w.tick = 0; expect(population(w, p).used).toBeGreaterThan(AI_LEVELS[0].villagers); expect(rises()).toBe(false); work(); expect(brain().some(c => c.type === 'train' && c.unit === 'villager')).toBe(true); crowd(w, EARN[3]!.growth!.people - 1, p); expect(brain().some(c => c.type === 'train' && c.unit === 'villager')).toBe(false); work(); expect(brain().some(c => c.type === 'train' && c.unit === 'villager')).toBe(true); crowd(w, EARN[3]!.growth!.people, p); expect(rises()).toBe(true); expect(brain().some(c => c.type === 'train' && c.unit === 'villager')).toBe(false);
  });
  it('do not wait for a spot with a gap on all sides, but no way is ever closed', () => {
    const { w } = rome(1), f = forum(w, 0), s = w.size; w.terrain.fill(0); for (const e of [...w.entities.values()]) if (e !== f) removeEntity(w, e); const x = f.tx + 20, y = f.ty + 20, near = (dx: number, dy: number): boolean => harmless(w, 0, x + dx, y + dy, 3);
    expect(near(0, 0)).toBe(true); const wall = Array.from({ length: 12 }, (_, i) => addBuilding(w, 'wall', 1, x - 1, y - 4 + i, true)); expect(near(0, 0)).toBe(true); const other = Array.from({ length: 12 }, (_, i) => addBuilding(w, 'wall', 1, x + 3, y - 4 + i, true)); expect(near(0, 0)).toBe(false);
    for (let i = 0; i < 3; i++) addBuilding(w, 'wall', 1, x + i, y + 3, true); expect(near(0, 0)).toBe(false); for (const b of [...wall, ...other]) removeEntity(w, b); expect(near(0, 0)).toBe(true); expect(isBlocked(w, (y + 3) * s + x, 0)).toBe(true);
  });
  it('come to computer sides on crammed land too', () => {
    const { w, p, f } = latins(); put(w, 'barracks', p); put(w, 'mill', p); for (let i = 0; i < 5; i++) put(w, 'farm', p); for (let y = f.ty - 40; y < f.ty + 40; y += 5) for (let x = f.tx - 40; x < f.tx + 40; x += 5) if (canPlace(w, 'wall', x, y, p)) addBuilding(w, 'wall', p, x, y, true);
    for (let y = f.ty - 30; y < f.ty + 30; y++) for (let x = f.tx - 30; x < f.tx + 30; x++) if (canPlace(w, 'market', x, y, p, 1)) addBuilding(w, 'wall', p, x + 1, y + 1, true); expect(plans(w, p)).toContain('market');
  });
  it('bring villagers to those who lack people, but no larger army', () => {
    const { w, p, f, brain } = latins(), trains = (): boolean => brain().some(c => c.type === 'train' && c.building !== f.id); put(w, 'barracks', p); put(w, 'market', p); put(w, 'mill', p); const soldiers = (n: number): void => { for (let i = 0; i < n; i++) addUnit(w, 'militia', p, mid(f.tx + i % 4), mid(f.ty + 6)); }; w.tick = 1;
    startInEra(w, p, w.maxEra); soldiers(AI_LEVELS[0].army - 1); expect(trains()).toBe(true); soldiers(1); expect(trains()).toBe(false); crowd(w, 50, p); expect(trains()).toBe(false);
  });
  it('never make a computer side build its only street shut', () => {
    const town = (wide: number): BuildingType[] => {
      const { w, p, f } = latins(); w.terrain.fill(0); for (const e of [...w.entities.values()]) if (e !== f && e.kind !== 'unit') removeEntity(w, e); const at = (t: BuildingType, x: number, y: number): Building => addBuilding(w, t, p, f.tx + x, f.ty + y, true);
      for (let i = 0; i < 9; i++) at('house', -4, 2 * i); at('barracks', -8, 0); at('mill', -8, 4); for (let i = 0; i < 5; i++) at('farm', -12, 3 * i);
      for (let y = f.ty - 34; y < f.ty + 34; y++) for (let x = f.tx - 34; x < f.tx + 34; x++) if (canPlace(w, 'wall', x, y, p) && !(x >= f.tx && x < f.tx + wide && y >= f.ty + 4)) addBuilding(w, 'wall', p, x, y, true); return plans(w, p);
    }; expect(town(3)).not.toContain('market'); expect(town(4)).toContain('market');
  });
});
