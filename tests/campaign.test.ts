import { beforeEach, describe, expect, it, vi } from 'vitest';
import { afterWin, available, boonsOf, byWorth, clearCampaign, configFor, earlierCampaign, fresh, fromProgressCode, lessonsOf, loadCampaign, progressCode, readProgress, restoreCampaign, saveCampaign, survivors, type Progress } from '../src/client/campaign';
import { clearMatch, loadMatch, saveMatch, staleMatch } from '../src/client/library';
import { BUILDINGS, MAX_VETERANS, TECHS, UNITS } from '../src/sim/data';
import { hashWorld } from '../src/sim/math';
import { findPath } from '../src/sim/pathfind';
import { callUp, defended, ITALY, type ProvinceDef } from '../src/sim/provinces';
import { parseScenario, scenarioProblems } from '../src/sim/scenario';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { TOWN_SIZE as N, type BoonId, type TechId, type UnitType } from '../src/sim/types';
import { buildTicks, completeTech, eraOf, hasTech, maxHp, queueCost, queueTicks, techsAt, volleyDamage } from '../src/sim/upgrades';
import { addBuilding, addUnit, pathGrid, units } from '../src/sim/world';
import { field, mid, run, townCenter } from './helpers';

const start = (id: string, more: Partial<{ boons: BoonId[]; known: TechId[]; lessons: TechId[]; veterans: UnitType[] }> = {}, ai = true): Sim => new Sim({ seed: 3, ai: [ai, ai], scenario: ITALY.find(p => p.id === id)!.map(), campaign: { province: id, boons: [], known: [], lessons: [], veterans: [], ...more } });
const won = (...ids: string[]): Progress => ({ ...fresh(), won: ids });

describe('provinces', () => {
  it('every province is a sound map in which Rome can reach the enemy, through a fence at most', () => {
    for (const p of ITALY) for (const held of [0, 2]) {
      const sc = defended(p, held), w = new Sim({ seed: 1, ai: [false, false], scenario: sc }).world, a = townCenter(w, 0), b = townCenter(w, 1);
      expect(scenarioProblems(sc)).toEqual([]); expect(parseScenario(JSON.parse(JSON.stringify(sc)))).toEqual(sc); expect(w.maxEra).toBe(3); expect([w.players[0].level, w.players[1].level]).toEqual(p.id === 'latium' ? [1, 1] : [2, 2]);
      const from = (a.ty + a.size) * N + a.tx + 1, goal = { x: b.tx, y: b.ty, size: b.size }; if (p.id === 'etruria') expect(findPath(pathGrid(w, 0), from, goal).reached).toBe(false);
      for (const e of [...w.entities.values()]) if (e.kind === 'building' && (e.type === 'wall' || e.type === 'gate')) w.occupancy[e.ty * N + e.tx] = 0; expect(findPath(pathGrid(w, 0), from, goal).reached).toBe(true);
    }
  });
  it('the same province is the same map every time', () => { for (const p of ITALY) expect(p.map()).toEqual(p.map()); });
  it('the map opens outward: Latium first, then a choice', () => {
    const ids = (p: Progress): string[] => available(p).map(d => d.id);
    expect(ids(fresh())).toEqual(['latium']); expect(ids(won('latium'))).toEqual(['etruria', 'samnium']); expect(ids(won('latium', 'samnium'))).toEqual(['etruria']); expect(ids(won('latium', 'samnium', 'etruria'))).toEqual([]);
    expect(configFor(fresh(), 'samnium', 1, 1)).toBeNull(); expect(configFor(won('latium'), 'latium', 1, 1)).toBeNull(); expect(configFor(won('latium'), 'nowhere', 1, 1)).toBeNull();
  });
  it('a province added later becomes playable next to land you hold, and an Italy save survives it', () => {
    const extra: ProvinceDef = { ...ITALY[0]!, id: 'beyond', chapter: 'next', name: 'Beyond', borders: ['samnium'], at: [95, 80] }, bigger = [...ITALY, extra], done = afterWin(won('latium', 'etruria'), 'samnium', start('samnium').world, ['princeps']);
    expect(available(done)).toEqual([]); const later = readProgress(JSON.parse(JSON.stringify(done)), bigger)!; expect(later).toEqual({ ...done, won: ['latium', 'etruria', 'samnium'] }); expect(available(later, bigger)).toEqual([extra]);
    const s = new Sim(configFor(later, 'beyond', 5, 1, bigger)!); run(s, 100); expect(s.world.players[0].boons).toEqual(['stores', 'builders', 'levy']); expect(units(s.world, 0).next().value).toBeDefined();
    expect(readProgress({ ...later, won: [...later.won, 'beyond'] })!.won).toEqual(['latium', 'etruria', 'samnium']);
  });
  it('the rival calls up more fighters the more provinces you hold, however many soldiers you bring', () => {
    expect([0, 1, 2, 9].map(callUp)).toEqual([0, 8, 20, 20]);
    const rivals = (held: string[], soldiers: number): number => [...units(new Sim(configFor({ ...won(...held), veterans: Array<UnitType>(soldiers).fill('princeps') }, 'samnium', 1, 1)!).world, 1)].length, garrison = ITALY[2]!.map().units.filter(u => u[1] === 1).length;
    for (const n of [0, 4, 10]) { expect(rivals(['latium'], n) - garrison).toBe(8); expect(rivals(['latium', 'etruria'], n) - garrison).toBe(20); }
  });
});

describe('rewards and lessons', () => {
  it('Latium feeds later matches', () => { const plain = start('etruria').world, fed = start('etruria', { boons: ['stores'] }).world; expect(fed.players[0].stock.food).toBe(plain.players[0].stock.food + 200); expect(fed.players[1].stock).toEqual(plain.players[1].stock); });
  it('Etruria sends builders and Samnium levies, for Rome alone', () => {
    const w = field(3).world; w.players[0].boons = ['builders', 'levy'];
    expect(buildTicks(w, 0, 'house')).toBe(Math.floor((BUILDINGS.house.buildTicks * 100) / 125)); expect(buildTicks(w, 1, 'house')).toBe(BUILDINGS.house.buildTicks);
    expect(queueCost(w, 0, 'princeps').food).toBe(Math.floor((UNITS.princeps.cost.food! * 85) / 100)); expect(queueCost(w, 1, 'princeps')).toEqual(UNITS.princeps.cost); expect(queueCost(w, 0, 'villager')).toEqual(UNITS.villager.cost);
  });
  it('each lesson does what its card says', () => {
    const w = field(3).world, wall = addBuilding(w, 'wall', 0, 30, 30, true), hut = addBuilding(w, 'house', 0, 34, 30, true), thrower = addUnit(w, 'hastatus', 0, mid(32), mid(33)), rider = queueCost(w, 0, 'rider').food!, slow = queueTicks(w, 0, 'rider'), volley = volleyDamage(w, thrower), hp = maxHp(w, wall), hutHp = maxHp(w, hut);
    for (const t of ['latinAllies', 'grottaOscura', 'heavyJavelins'] as const) completeTech(w, 0, t);
    expect(queueCost(w, 0, 'rider').food).toBe(Math.floor((rider * 75) / 100)); expect(queueTicks(w, 0, 'rider')).toBeLessThan(slow); expect(volleyDamage(w, thrower)).toBe(volley + 8); expect(maxHp(w, wall)).toBe(Math.floor((hp * 150) / 100)); expect(wall.hp).toBe(maxHp(w, wall)); expect(maxHp(w, hut)).toBe(hutHp);
  });
  it('a lesson is offered only after its province, and never to the enemy or in a single match', () => {
    const all = ITALY.map(p => p.lesson); expect((Object.keys(TECHS) as TechId[]).filter(t => TECHS[t].lesson).sort()).toEqual([...all].sort());
    const offered = (s: Sim, p: 0 | 1): TechId[] => { const w = s.world; w.players[p].level = 3; w.players[p].techs.push('era2', 'era3', 'stoneWalls'); return (['barracks', 'townCenter'] as const).flatMap(b => techsAt(w, p, b)).filter(t => TECHS[t].lesson).sort(); };
    expect(offered(start('etruria'), 0)).toEqual([]); expect(offered(start('etruria', { lessons: all }), 0)).toEqual([...all].sort()); expect(offered(start('etruria', { lessons: all }), 1)).toEqual([]); expect(offered(new Sim({ seed: 1, ai: [false, false] }), 0)).toEqual([]);
    const s = start('etruria', {}, false), w = s.world, camp = addBuilding(w, 'barracks', 0, 40, 53, true); w.players[0].stock = { food: 9999, wood: 9999, gold: 9999, stone: 9999 }; s.tick([{ player: 0, type: 'research', building: camp.id, tech: 'latinAllies' }]); expect(camp.queue).toEqual([]);
  });
  it('remembered research wakes with its era, not before, and is not sold twice', () => {
    const s = start('etruria', { known: ['ploughs1', 'weapons1', 'weapons2'] }, false), w = s.world, camp = addBuilding(w, 'barracks', 0, 40, 53, true);
    expect(['ploughs1', 'weapons1', 'weapons2'].map(t => hasTech(w, 0, t as TechId))).toEqual([true, true, false]); expect(w.players[0].known).toEqual(['weapons2']); expect(techsAt(w, 0, 'barracks')).not.toContain('weapons2');
    w.players[0].stock = { food: 9999, wood: 9999, gold: 9999, stone: 9999 }; s.tick([{ player: 0, type: 'research', building: camp.id, tech: 'weapons2' }]); expect(camp.queue).toEqual([]);
    completeTech(w, 0, 'era3'); expect(hasTech(w, 0, 'weapons2')).toBe(true); expect(w.players[0].known).toEqual([]); expect(w.players[0].techs.filter(t => t === 'weapons2')).toHaveLength(1);
  });
});

describe('carrying on', { timeout: 60000 }, () => {
  const team: UnitType[] = ['triarius', 'princeps', 'princeps', 'rider', 'hastatus', 'slinger', 'militia', 'militia', 'hastatus', 'hastatus', 'princeps', 'princeps'];
  it('veterans arrive beside the Forum in every province, ten at most, free to move', () => {
    for (const p of ITALY) {
      const plain = [...units(start(p.id).world, 0)].length, s = start(p.id, { veterans: team }), w = s.world, mine = [...units(w, 0)]; expect(mine.length - plain).toBe(MAX_VETERANS);
      const spots = mine.map(u => `${u.x},${u.y}`); expect(new Set(spots).size).toBe(spots.length); const tc = townCenter(w, 0); for (const u of mine.slice(plain)) expect(Math.abs(u.x - mid(tc.tx + 1)) + Math.abs(u.y - mid(tc.ty + 1))).toBeLessThan(mid(12));
    }
  });
  it('after a win, research and the chosen soldiers carry over; eras, villagers and rams do not', () => {
    const w = start('latium', { known: ['weapons2'] }).world; w.players[0].techs.push('era2', 'ploughs1', 'weapons1'); for (const [i, t] of ['ram', 'militia', 'triarius', 'slinger', 'princeps'].entries()) addUnit(w, t as UnitType, 0, mid(20 + i), mid(44)); addUnit(w, 'princeps', 1, mid(30), mid(44));
    expect(survivors(w)).toEqual(byWorth(['militia', 'triarius', 'slinger', 'princeps'])); expect(survivors(w)[0]).toBe('triarius');
    const p = afterWin(fresh(), 'latium', w, ['princeps', 'ram', 'villager', 'militia']); expect(p.won).toEqual(['latium']); expect(p.veterans).toEqual(['princeps', 'militia']); expect([...p.known].sort()).toEqual(['ploughs1', 'weapons1', 'weapons2']); expect(p.known.some(eraOf)).toBe(false);
    expect(afterWin(p, 'etruria', w, team).veterans).toHaveLength(MAX_VETERANS); expect(boonsOf(p)).toEqual(['stores']); expect(lessonsOf(p)).toEqual(['latinAllies']);
    const next = configFor(p, 'etruria', 9, 2)!; expect(next.campaign).toEqual({ province: 'etruria', boons: ['stores'], known: p.known, lessons: ['latinAllies'], veterans: p.veterans }); expect(next.scenario!.difficulty).toBe(2); expect(next.ai).toEqual([false, true]);
  });
  it('a province replays to the same hash and continues from a save, with everything carried', () => {
    const s = start('samnium', { boons: ['stores', 'builders', 'levy'], known: ['weapons2', 'pay'], lessons: ['latinAllies', 'heavyJavelins'], veterans: team }); run(s, 5000);
    const r = readSnapshot(JSON.parse(JSON.stringify(takeSnapshot(s.world, s.config, s.log))))!, b = new Sim(r.config, r); expect(b.hash()).toBe(s.hash()); expect(b.world.players[0].boons).toEqual(['stores', 'builders', 'levy']);
    const again = start('samnium', { boons: ['stores', 'builders', 'levy'], known: ['weapons2', 'pay'], lessons: ['latinAllies', 'heavyJavelins'], veterans: team }); run(again, 7000); run(s, 2000); run(b, 2000); expect(b.hash()).toBe(s.hash()); expect(again.hash()).toBe(s.hash());
  });
  it('rewards, lessons and remembered research are part of the hash', () => {
    const w = start('etruria').world, before = hashWorld(w), me = w.players[0]; me.boons = ['levy']; const a = hashWorld(w); me.boons = []; me.known = ['pay']; const b = hashWorld(w); me.known = []; me.lessons = ['latinAllies']; const c = hashWorld(w); me.lessons = []; expect(new Set([before, a, b, c]).size).toBe(4); expect(hashWorld(w)).toBe(before);
  });
});

describe('campaign saves', () => {
  const box = new Map<string, string>(); beforeEach(() => { box.clear(); vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) }); });
  const good: Progress = { version: 1, won: ['latium'], known: ['ploughs1', 'weapons1'], veterans: ['princeps', 'militia'] };
  it('progress survives a reload, and starting over clears it', () => { expect(loadCampaign()).toEqual({ progress: fresh(), lost: false }); expect(saveCampaign(good)).toBe(true); expect(loadCampaign()).toEqual({ progress: good, lost: false }); clearCampaign(); expect(loadCampaign()).toEqual({ progress: fresh(), lost: false }); });
  it('damaged or newer data starts fresh, says so, and is set aside when overwritten', () => {
    for (const bad of ['{"won":', '[]', '7', '"x"', '{"version":2,"won":["latium"]}', '{}']) { box.clear(); box.set('fordhold.campaign', bad); expect(loadCampaign()).toEqual({ progress: fresh(), lost: true }); saveCampaign(good); expect(box.get('fordhold.campaign.old')).toBe(bad); expect(loadCampaign()).toEqual({ progress: good, lost: false }); }
  });
  it('a tampered save cannot bring in anything the rules do not allow', () => {
    const p = readProgress({ version: 1, won: ['latium', 'latium', 'atlantis', 7, '__proto__'], known: ['weapons2', 'era3', 'heavyJavelins', 'latinAllies', 'nonsense', 'ploughs1', null, 'toString'], veterans: ['princeps', 'hillman', 'villager', 'ram', 'cannon', 'constructor', 3, ...Array(30).fill('militia')] })!;
    expect(p.won).toEqual(['latium']); expect([...p.known].sort()).toEqual(['latinAllies', 'ploughs1']); expect(p.veterans).toEqual(['princeps', ...Array(9).fill('militia')]);
    expect(readProgress({ version: 1, won: 'latium', known: {}, veterans: 5 })).toEqual(fresh()); expect(readProgress({ version: 1, won: [], known: [], veterans: ['princeps'] })!.veterans).toEqual([]);
  });
  it('the campaign match and the single match are saved apart', () => {
    const snap = (id: string) => { const s = start(id); return takeSnapshot(s.world, s.config, s.log); }; saveMatch(snap('etruria'), 'campaign'); expect(loadMatch('menu')).toBeNull(); saveMatch(takeSnapshot(new Sim({ seed: 1, ai: [false, true] }).world, { seed: 1, ai: [false, true] }, []), 'menu');
    expect(loadMatch('campaign')!.config.campaign!.province).toBe('etruria'); expect(loadMatch('menu')!.config.campaign).toBeUndefined(); clearMatch('menu'); expect(loadMatch('campaign')).not.toBeNull(); box.set('fordhold.campaign.match', '{"version":1}'); expect(staleMatch('campaign')).toBe(true); expect(staleMatch('menu')).toBe(false);
  });
  it('a copy of the progress brings it back on another device', () => {
    saveCampaign(good); const text = progressCode(loadCampaign().progress); box.clear(); expect(loadCampaign().progress).toEqual(fresh()); const back = fromProgressCode(` ${text.slice(0, 30)}\n${text.slice(30)} \n`)!; expect(back).toEqual(good); expect(restoreCampaign(back)).toBe(true); expect(loadCampaign()).toEqual({ progress: good, lost: false });
  });
  it('a wrong or damaged copy changes nothing, and a copy that replaces progress sets the old one aside', () => {
    const code = (v: unknown): string => 'FHC1.' + btoa(JSON.stringify(v)); for (const bad of ['', 'hello', 'FH1.abc', 'FHC1.', 'FHC1.%%%', code(7), code({ version: 9 }), 'FHC1.' + btoa(' '.repeat(30000) + JSON.stringify(good))]) expect(fromProgressCode(bad), bad.slice(0, 20)).toBeNull();
    expect(fromProgressCode(code({ version: 1, won: ['atlantis', 'latium'], known: ['nonsense'], veterans: ['elephant', 'princeps'] }))).toEqual({ ...fresh(), won: ['latium'], veterans: ['princeps'] });
    saveCampaign(good); restoreCampaign(fresh()); expect(earlierCampaign()).toEqual(good);
  });
  it('starting over can be undone, and an empty campaign never replaces the earlier one', () => { expect(earlierCampaign()).toBeNull(); saveCampaign(good); clearCampaign(); clearCampaign(); saveCampaign(fresh()); clearCampaign(); expect(earlierCampaign()).toEqual(good); restoreCampaign(earlierCampaign()!); expect(loadCampaign().progress).toEqual(good); });
  it('blocked storage never throws', () => { vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); } }); expect(loadCampaign().progress).toEqual(fresh()); expect(saveCampaign(good)).toBe(false); clearCampaign(); expect(loadMatch('campaign')).toBeNull(); });
});
