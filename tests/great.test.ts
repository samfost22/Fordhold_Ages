import { describe, expect, it } from 'vitest';
import { think } from '../src/sim/ai';
import type { Command } from '../src/sim/commands';
import { BOUNTY, BUILDINGS, EARN, GREAT, MARKET, TECHS, TRADE, UNITS } from '../src/sim/data';
import { earned, eraNeeds, needsText } from '../src/sim/eras';
import { barredGreat, greatChoices, rivalOf } from '../src/sim/great';
import { deal, goldFor } from '../src/sim/market';
import { hashWorld } from '../src/sim/math';
import { exportScenario, parseScenario } from '../src/sim/scenario';
import { setOrder } from '../src/sim/systems/orders';
import type { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { damage } from '../src/sim/systems/combat';
import { fare } from '../src/sim/systems/trade';
import { ladenWith, roomOn } from '../src/sim/systems/ships';
import type { Building, BuildingType, TechId, UnitType, World } from '../src/sim/types';
import { holdOf, maxUnitHp, queueCost, queueTicks, spreadOf, startInEra, techCost } from '../src/sim/upgrades';
import { addBuilding, addUnit, canPlace, removeEntity, units } from '../src/sim/world';
import { crowd, europe, field, forum, goods, mid, put, run, second, store } from './helpers';
import { people, port } from './port';

const ALL = Object.values(GREAT).flat(), rich = goods(9000, 9000, 9000, 9000);
/** Rome in an era, with full stores and nothing built. */
function rome(era = 4): { s: Sim; w: World; f: Building } { const s = europe(), w = s.world; if (era > 1) startInEra(w, 0, era); const f = forum(w, 0); f.town!.store = { ...rich }; return { s, w, f }; }
const reasons = (w: World): string[] => w.events.flatMap(e => (e.type === 'rejected' && e.owner === 0 ? [e.reason] : []));
/** A free spot for a building, found without asking whether the choice allows it. */
function room(w: World, t: BuildingType): [number, number] { const f = forum(w, 0); for (let r = 6; r < 30; r++) for (let y = f.ty - r; y <= f.ty + r; y++) for (let x = f.tx - r; x <= f.tx + r; x++) if (Math.max(Math.abs(x - f.tx), Math.abs(y - f.ty)) === r && canPlace(w, t, x, y, 0)) return [x, y]; throw new Error('no room'); }
function order(w: World, building: BuildingType, [tx, ty] = room(w, building)): Command { const f = forum(w, 0), u = addUnit(w, 'villager', 0, mid(f.tx + 1), mid(f.ty + 5)); return { player: 0, type: 'build', units: [u.id], building, tx, ty }; }
const sites = (w: World, t: BuildingType): Building[] => [...w.sites.values()].filter(b => b.type === t);

describe('Great buildings', () => {
  it('come in pairs, one pair for each era from the Kingdom on', () => { expect(Object.keys(GREAT)).toEqual(['2', '3', '4']); for (const [era, pair] of Object.entries(GREAT)) for (const t of pair) { expect(BUILDINGS[t].level).toBe(Number(era)); expect(BUILDINGS[t].europe).toBe(true); expect(rivalOf(rivalOf(t))).toBe(t); expect(rivalOf(t)).not.toBe(t); } });
  it('stand only in the living Europe, and only Rome has them', () => {
    const { s, w } = rome(), f = field(3).world; for (const t of ALL) { expect(canPlace(f, t, 30, 30, 0)).toBe(false); expect(barredGreat(w, 0, t)).toBeNull(); expect(barredGreat(w, 1, t)).toContain('Only Rome'); }
    const sc = exportScenario(f, { name: 'Great', difficulty: 1, prepSeconds: 0, era: 2, maxEra: 3, stock: goods(1) }) as unknown as { buildings: unknown[] }; sc.buildings.push(...ALL.map((t, i) => [t, 0, 10 + i * 6, 40]), ['house', 0, 50, 50]); expect(parseScenario(JSON.parse(JSON.stringify(sc)))!.buildings.map(b => b[0]).filter(t => ALL.includes(t as BuildingType))).toEqual([]);
    startInEra(w, 1, 4); const g = forum(w, 1); g.town!.store = { ...rich }; const at = [...Array(40).keys()].flatMap(i => [...Array(40).keys()].map(k => [g.tx - 20 + i, g.ty - 20 + k] as const)).find(([x, y]) => canPlace(w, 'stable', x, y, 1))!, u = addUnit(w, 'villager', 1, mid(g.tx + 1), mid(g.ty + 5));
    s.tick([{ player: 1, type: 'build', units: [u.id], building: 'campus', tx: at[0], ty: at[1] }]); expect(sites(w, 'campus')).toEqual([]); expect(greatChoices(w, 1)).toEqual([]);
  });
  it('wait for their era', () => { const { s, w } = rome(1); expect(greatChoices(w, 0)).toEqual([]); const at = room(w, 'curia'); s.tick([order(w, 'curia', at)]); expect(sites(w, 'curia')).toEqual([]); startInEra(w, 0, 2); expect(greatChoices(w, 0)).toEqual(['curia', 'circus']); s.tick([order(w, 'curia', at)]); expect(sites(w, 'curia').length).toBe(1); });
  for (const [a, b] of Object.values(GREAT)) it(`offer ${BUILDINGS[a].name} or ${BUILDINGS[b].name}, and that is final`, () => {
    const { s, w } = rome(), far = room(w, b); s.tick([order(w, a)]); const site = sites(w, a)[0]!; expect(site.complete).toBe(false); expect(w.europe!.great).toEqual([]);
    for (const t of [a, b]) { expect(barredGreat(w, 0, t)).not.toBeNull(); s.tick([order(w, t, far)]); expect(reasons(w)[0]).toContain(BUILDINGS[a].name); } expect(sites(w, b)).toEqual([]);
    s.tick([{ player: 0, type: 'demolish', building: site.id }]); expect(greatChoices(w, 0)).toContain(b); expect(greatChoices(w, 0)).toContain(a); // A site that is taken down decides nothing.
    s.tick([order(w, b, far)]); const done = sites(w, b)[0]!; done.built = 1e6; run(s, 600); expect(done.complete).toBe(true); expect(w.europe!.great).toEqual([{ type: b, id: done.id }]); expect(barredGreat(w, 0, a)).toContain('final'); expect(barredGreat(w, 0, b)).toContain('already'); expect(() => room(w, a)).toThrow('no room');
    damage(w, done, 99999, 1); s.tick(); expect(w.europe!.great).toEqual([{ type: b, id: 0 }]); expect(barredGreat(w, 0, a)).toContain('final'); expect(barredGreat(w, 0, b)).toBeNull(); s.tick([order(w, a, far)]); expect(sites(w, a)).toEqual([]);
    const again = put(w, b); expect(w.europe!.great).toEqual([{ type: b, id: again.id }]);
  });
  it('say when they take effect and when they are lost', () => {
    const { s, w } = rome(); s.tick([order(w, 'circus')]); const b = sites(w, 'circus')[0]!; b.built = 1e6; const said: unknown[] = []; for (let i = 0; i < 600; i++) { s.tick(); said.push(...w.events.filter(e => e.type === 'great')); } expect(said).toEqual([{ type: 'great', owner: 0, building: 'circus', lost: false }]);
    removeEntity(w, b); expect(w.events).toContainEqual({ type: 'great', owner: 0, building: 'circus', lost: true });
  });
});

describe('What they do, for as long as they stand', () => {
  /** A number before, with and after the building. */
  function over(t: BuildingType, ask: (w: World) => number | object, world = rome().w): [unknown, unknown, unknown] { const a = ask(world), b = put(world, t), on = ask(world); removeEntity(world, b); return [a, on, ask(world)]; }
  const cut = (c: object, percent: number): object => Object.fromEntries(Object.entries(c).map(([r, n]) => [r, Math.floor(((n as number) * percent) / 100)]));
  it('the Senate House takes a quarter off all research, and a cancelled one gives nothing extra', () => {
    for (const t of ['saws1', 'era2', 'era4'] as TechId[]) { const [a, on, after] = over('curia', w => techCost(w, 0, t)); expect(on).toEqual(cut(a as object, BOUNTY.research)); expect(after).toEqual(a); }
    const { s, w, f } = rome(1); for (const t of EARN[2]!.buildings) put(w, t); const c = put(w, 'curia'), food = store(f).food, wood = store(f).wood; s.tick([{ player: 0, type: 'research', building: f.id, tech: 'era2' }]); expect(store(f).food).toBe(food - techCost(w, 0, 'era2').food!); expect(f.queue.length).toBe(1);
    removeEntity(w, c); s.tick([{ player: 0, type: 'cancel', building: f.id, index: 0 }]); expect(store(f)).toMatchObject({ food, wood });
  });
  it('the Circus Maximus trains villagers faster, and nobody else', () => { const [a, on, after] = over('circus', w => queueTicks(w, 0, 'villager')); expect(on).toBe(Math.floor((UNITS.villager.trainTicks * BOUNTY.villagers) / 100)); expect(after).toBe(a); for (const t of ['militia', 'trader', 'healer'] as UnitType[]) { const [x, y] = over('circus', w => queueTicks(w, 0, t)); expect(y).toBe(x); } });
  it('the Campus Martius trains soldiers faster, and nobody else', () => {
    for (const t of ['militia', 'archer', 'rider'] as UnitType[]) { const [a, on, after] = over('campus', w => queueTicks(w, 0, t)); expect(on).toBe(Math.floor((UNITS[t].trainTicks * BOUNTY.soldiers) / 100)); expect(after).toBe(a); } for (const t of ['villager', 'trader', 'healer', 'ram', 'transport', 'trireme'] as UnitType[]) { const [x, y] = over('campus', w => queueTicks(w, 0, t)); expect(y).toBe(x); }
  });
  it('the Temple of Saturn gives better prices and richer trade, and still nobody gets rich by swapping', () => {
    expect(over('saturn', w => spreadOf(w, 0))).toEqual([MARKET.spread, BOUNTY.spread, MARKET.spread]); const { w, f } = rome(), before = deal(w, 0, store(f), 'food', 2, false).gold; put(w, 'saturn'); expect(deal(w, 0, store(f), 'food', 2, false).gold).toBe(88 + 84); expect(before).toBe(80 + 76); expect(deal(w, 0, store(f), 'wood', 1, true).gold).toBe(112); expect(spreadOf(w, 1)).toBe(MARKET.spread);
    for (let p = MARKET.least; p <= MARKET.most; p++) { const k = BOUNTY.spread; expect(goldFor(Math.max(MARKET.least, p - MARKET.step), true, k)).toBeGreaterThan(goldFor(p, false, k)); expect(goldFor(p, true, k)).toBeGreaterThan(goldFor(Math.min(MARKET.most, p + MARKET.step), false, k)); }
    const t = rome(), g = second(t.w, 40), m = put(t.w, 'market'), n = addBuilding(t.w, 'market', 0, ...((): [number, number] => { for (let r = 5; r < 30; r++) for (let y = g.ty - r; y <= g.ty + r; y++) for (let x = g.tx - r; x <= g.tx + r; x++) if (Math.max(Math.abs(x - g.tx), Math.abs(y - g.ty)) === r && canPlace(t.w, 'market', x, y, 0, 1)) return [x, y]; throw new Error('no room'); })(), true), a = fare(t.w, m, n); expect(a).toBeGreaterThan(TRADE.gold / 10); put(t.w, 'saturn'); expect(Math.abs(fare(t.w, m, n) - (a * BOUNTY.trade) / 100)).toBeLessThanOrEqual(2); expect(fare(t.w, m, n)).toBe(fare(t.w, n, m));
  });
  it('the Temple of Honor and Virtue makes soldiers tougher at once, those on board too, and nobody dies when it falls', () => {
    const { w, rome: f, ships } = port(1), line = people(w, f, 3, 'militia'), v = people(w, f, 1, 'villager')[0]!, h = addUnit(w, 'healer', 0, v.x, v.y), ship = ships[0]!, [a, hurt, board] = line as [typeof v, typeof v, typeof v], full = a.hp; hurt.hp = 2; removeEntity(w, board); ship.aboard = [board]; const was = [v.hp, h.hp, ship.hp];
    const t = put(w, 'honos'), more = maxUnitHp(w, a) - full; expect(Math.abs(maxUnitHp(w, a) - (full * BOUNTY.health) / 100)).toBeLessThanOrEqual(1); expect(more).toBeGreaterThan(0); expect([a.hp, hurt.hp, board.hp]).toEqual([full + more, 2 + more, full + more]); expect([v.hp, h.hp, ship.hp]).toEqual(was); expect(addUnit(w, 'militia', 0, a.x, a.y).hp).toBe(full + more);
    hurt.hp = 1; removeEntity(w, t); expect([a.hp, hurt.hp, board.hp]).toEqual([full, 1, full]); const foe = addUnit(w, 'militia', 1, a.x, a.y), hp = foe.hp; put(w, 'honos'); expect(foe.hp).toBe(hp);
  });
  it('the Porticus Aemilia makes ships cheaper and Transports roomier, and a ship too full simply takes nothing more', () => {
    for (const t of ['transport', 'trireme'] as UnitType[]) { const [a, on, after] = over('porticus', w => queueCost(w, 0, t)); expect(on).toEqual(cut(a as object, BOUNTY.ships)); expect(after).toEqual(a); } { const [x, y] = over('porticus', w => queueCost(w, 0, 'militia')); expect(y).toEqual(x); }
    const { s, w, ships } = port(1), ship = ships[0]!, hold = UNITS.transport.hold!, t = put(w, 'porticus'); expect(roomOn(w, ship)).toBe((hold * BOUNTY.hold) / 100); expect(holdOf(w, { type: 'trireme', owner: 0 })).toBe(0); ship.load = goods((hold * BOUNTY.hold) / 100); ship.aboard = []; expect(roomOn(w, ship)).toBe(0); removeEntity(w, t); expect(ladenWith(ship)).toBeGreaterThan(hold); expect(roomOn(w, ship)).toBe(0);
    s.tick(); const back = readSnapshot(JSON.parse(JSON.stringify(takeSnapshot(w, s.config, [])))); expect(back).not.toBeNull();
  });
  it('pulling one down never makes goods: whoever ordered cheap gets back what it cost', () => {
    const { s, w, harbor } = port(0); startInEra(w, 0, 4); const f = forum(w, 0), t = put(w, 'porticus'); Object.assign(store(f), rich); const before = { ...store(f) }; s.tick([{ player: 0, type: 'train', building: harbor.id, unit: 'transport' }]); expect(harbor.queue.length).toBe(1); s.tick([{ player: 0, type: 'demolish', building: t.id }]); expect(w.europe!.great[0]!.id).toBe(0); s.tick([{ player: 0, type: 'cancel', building: harbor.id, index: 0 }]); expect(harbor.queue).toEqual([]); const full = { ...store(f) }; put(w, 'porticus'); s.tick([{ player: 0, type: 'train', building: harbor.id, unit: 'transport' }]); const shop = harbor.queue.length; removeEntity(w, w.sites.get(w.europe!.great[0]!.id)!); s.tick([{ player: 0, type: 'demolish', building: harbor.id }]); expect(shop).toBe(1); expect(w.entities.has(harbor.id)).toBe(false); expect(store(f)).toEqual(full);
    for (const r of ['wood', 'gold', 'stone'] as const) expect(store(f)[r]).toBe(before[r]);
  });
});

describe('Great buildings and the rest of the world', () => {
  it('the Punic Wars ask Rome for one, whichever it is, and it has to stand', () => {
    const { w } = rome(3); for (const t of EARN[4]!.buildings) put(w, t); crowd(w, EARN[4]!.growth!.people); expect(earned(w, 0, 4)).toBe(false); expect(needsText(w, 0, 4, true)).toBe('a great building'); const b = put(w, 'circus'); expect(earned(w, 0, 4)).toBe(true); removeEntity(w, b); expect(earned(w, 0, 4)).toBe(false); put(w, 'saturn'); expect(earned(w, 0, 4)).toBe(true);
    expect(eraNeeds(w, 1, 4).some(n => n.kind === 'great')).toBe(false); expect(eraNeeds(w, 0, 3).some(n => n.kind === 'great')).toBe(false);
  });
  it('they are part of the hash and of a save, and older worlds get an empty list', () => {
    const { s, w } = rome(), b = put(w, 'curia'); s.tick(); const a = hashWorld(w); w.europe!.great[0]!.id = 0; expect(hashWorld(w)).not.toBe(a); w.europe!.great = []; expect(hashWorld(w)).not.toBe(a); w.europe!.great = [{ type: 'circus', id: b.id }]; expect(hashWorld(w)).not.toBe(a); w.europe!.great = [{ type: 'curia', id: b.id }]; expect(hashWorld(w)).toBe(a);
    const copy = (change: (w: { europe: Record<string, unknown> }) => void = () => {}): ReturnType<typeof readSnapshot> => { const c = JSON.parse(JSON.stringify(takeSnapshot(w, s.config, []))) as { world: { europe: Record<string, unknown> } }; change(c.world); return readSnapshot(c); };
    expect(hashWorld(copy()!.world)).toBe(a); expect(copy(w => { delete w.europe.great; })!.world.europe!.great).toEqual([]);
    for (const bad of [5, [{}], [null], [{ type: 'house', id: 0 }], [{ type: 'curia', id: 999999 }], [{ type: 'circus', id: b.id }], [{ type: 'curia', id: b.id }, { type: 'circus', id: 0 }], [{ type: 'curia', id: b.id }, { type: 'curia', id: b.id }], [{ type: 'curia', id: '1' }]]) expect(copy(w => { w.europe.great = bad; }), JSON.stringify(bad)).toBeNull();
  });
  it('a computer that leads Rome chooses one in each era, in the next world the other', () => {
    const picks = [1, 2].map(seed => { const s = europe(seed), w = s.world, f = forum(w, 0); startInEra(w, 0, 4); w.players[0]!.ai = { difficulty: 1, nextWave: 1e9, waves: 0, alarm: null, staging: null, recall: null } as NonNullable<World['players'][0]['ai']>; f.town!.store = { ...rich }; crowd(w, 14); for (let i = 0; i < 9; i++) put(w, 'house'); for (let i = 0; i < 8; i++) put(w, 'farm'); for (const t of ['barracks', 'mill', 'market', 'stable', 'temple', 'workshop'] as const) put(w, t);
      const got: BuildingType[] = []; for (let i = 0; i < 40; i++) { w.tick = i * 120; for (const u of units(w, 0)) if (u.type === 'villager') setOrder(u, { kind: 'gather', target: 0, resource: 'wood' }); for (const c of think(w, 0)) if (c.type === 'build' && ALL.includes(c.building)) { got.push(c.building); put(w, c.building); } } return got; });
    for (const got of picks) expect(got.map(t => BUILDINGS[t].level).sort()).toEqual([2, 3, 4]); expect(picks[0]!.some(t => picks[1]!.includes(t))).toBe(false);
  });
  it('research still takes its usual time', () => { const { w } = rome(), t = queueTicks(w, 0, 'saws1'); put(w, 'curia'); expect(queueTicks(w, 0, 'saws1')).toBe(t); expect(t).toBe(TECHS.saws1.ticks); });
});
