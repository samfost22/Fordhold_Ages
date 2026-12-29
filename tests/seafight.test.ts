import { describe, expect, it } from 'vitest';
import { crossingTime, dangers, passage, waters } from '../src/client/realm';
import { seasonAt } from '../src/render/season';
import { dayOf, winterAt, WINTER_DAY, YEAR } from '../src/sim/calendar';
import type { Command } from '../src/sim/commands';
import { ABOARD, SEAFIGHT, TOWNSPEOPLE, UNITS, WINTER } from '../src/sim/data';
import { sortUnits } from '../src/sim/near';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { dockOf } from '../src/sim/systems/ships';
import { separate } from '../src/sim/systems/movement';
import { stepUnit } from '../src/sim/systems/orders';
import { boards, capture, defenders, wear } from '../src/sim/systems/seafight';
import { census } from '../src/sim/towns';
import { ONE, type SimEvent, type Unit, type UnitType, type World } from '../src/sim/types';
import { maxUnitHp, unitSpeed } from '../src/sim/upgrades';
import { addUnit, bears, isSea, offshore, population, removeEntity, stormy, units } from '../src/sim/world';
import { europe, forum, goods, mid, run } from './helpers';
import { ashoreOn, FULL, go, idle, island, people, port, riches, SICILY, until } from './port';

/** A wide open stretch of the sea west of Italy. */
const X = 364, Y = 226;
let calm: string | null = null;
function sea(): { s: Sim; w: World } { calm ??= JSON.stringify((s => takeSnapshot(s.world, s.config, []))(europe(1))); const d = readSnapshot(JSON.parse(calm))!, s = new Sim(d.config, d); return { s, w: s.world }; }
const ship = (w: World, type: UnitType, owner: number, dx: number, dy = 0, heading = 0): Unit => { const u = addUnit(w, type, owner, mid(X + dx), mid(Y + dy)); u.heading = heading; return u; };
/** People who are on board from the start. */
const crew = (w: World, s: Unit, n: number, type: UnitType): void => { s.aboard = [...(s.aboard ?? []), ...Array.from({ length: n }, () => { const u = addUnit(w, type, s.owner, s.x, s.y); removeEntity(w, u); return u; })]; };
const attack = (u: Unit, t: Unit): Command => ({ player: u.owner, type: 'attack', units: [u.id], target: t.id }), far = (a: Unit, b: Unit): number => Math.hypot(a.x - b.x, a.y - b.y) / ONE;
/** Runs until `done` and collects what happened. */
function watch(s: Sim, done: () => boolean, most = 4000): SimEvent[] { const all: SimEvent[] = []; for (let i = 0; i < most && !done(); i++) { s.tick(); all.push(...s.world.events); } expect(done()).toBe(true); return all; }
const winter = (w: World): void => { w.tick += WINTER_DAY - dayOf(w.tick) + 20; expect(winterAt(w.tick)).toBe(true); };

describe('a trireme', () => {
  it('is built at a harbor from the Early Republic on, needs no Domus and is no soldier', () => {
    const { s, w, harbor, rome } = port(0), order: Command = { player: 0, type: 'train', building: harbor.id, unit: 'trireme' }; s.tick([order]); expect(w.events).toContainEqual({ type: 'rejected', owner: 0, reason: 'Needs the Early Republic era' }); w.players[0]!.level = 3; w.players[0]!.techs.push('era2', 'era3');
    const before = population(w, 0).used; s.tick([order]); run(s, UNITS.trireme.trainTicks + 5); const [t] = [...units(w, 0)].filter(u => u.type === 'trireme'); expect(t).toBeDefined(); expect(t!.marines).toBe(UNITS.trireme.marines); expect(population(w, 0).used).toBe(before); expect(bears(t!)).toBe(false);
    const c = census(w, 0); expect([...c.towns.get(rome.id)!.guards, ...c.towns.get(rome.id)!.villagers, ...c.field].includes(t!)).toBe(false); expect(TOWNSPEOPLE.includes('trireme')).toBe(false);
  });
  it('takes nobody on board and fights only ships', () => {
    const { s, w, rome } = port(0), t = ship(w, 'trireme', 0, 0), us = people(w, rome, 3); s.tick([{ player: 0, type: 'board', units: us.map(u => u.id), ship: t.id }]); expect(w.events).toContainEqual({ type: 'rejected', owner: 0, reason: 'Only Transports take people on board' }); expect(us.every(u => !u.order)).toBe(true);
    s.tick([{ player: 0, type: 'attack', units: [t.id], target: forum(w, 1).id }]); expect(w.events).toContainEqual({ type: 'rejected', owner: 0, reason: 'Warships only fight ships' }); expect(t.order).toBeNull();
  });
  it('is built by no computer side on land and never shows up in a town match', () => { const s = new Sim({ seed: 3, ai: [true, true] }); run(s, 200); expect([...units(s.world)].some(u => u.type === 'trireme')).toBe(false); });
});

describe('ramming', () => {
  /** One ram at a ship that points along `heading`, from the west. */
  const blow = (heading: number, dy = 0): number => { const { s, w } = sea(), u = ship(w, 'trireme', 0, 0), t = ship(w, 'transport', 1, 1, dy, heading); u.tactic = 'ram'; t.x -= 100; const hp = t.hp; watch(s, () => t.hp < hp, 200); return hp - t.hp; };
  it('hurts three times as much from the side or behind as against the bow', () => {
    const base = UNITS.trireme.attack, within = (n: number, k: number): void => { expect(n).toBeGreaterThanOrEqual(Math.floor(base * k * 0.8)); expect(n).toBeLessThanOrEqual(Math.ceil(base * k * 1.2)); };
    const { s, w } = sea(); // Against the bow only once its patience is over, so set that aside.
    const u = ship(w, 'trireme', 0, 0), t = ship(w, 'transport', 1, 1, 0, 4); u.tactic = 'ram'; t.x -= 100; s.tick([attack(u, t)]); run(s, 1); const bow = maxUnitHp(w, t) - t.hp; within(bow, 1);
    for (const h of [0, 2, 6]) within(blow(h), SEAFIGHT.flank / 100);
  });
  it('is followed by a turn, not by blow after blow, and sinks a ship with everyone on it', () => {
    const { s, w } = sea(), u = ship(w, 'trireme', 0, 0), t = ship(w, 'transport', 1, 6); crew(w, t, 12, 'hastatus'); t.load = goods(300); u.tactic = 'ram'; s.tick([attack(u, t)]); const rams: number[] = []; let away = 0; for (let i = 0; i < 3000 && w.entities.has(t.id); i++) { s.tick(); for (const e of w.events) if (e.type === 'rammed') rams.push(w.tick); if (rams.length === 1) away = Math.max(away, far(u, t)); }
    expect(w.entities.has(t.id)).toBe(false); expect(rams.length).toBeGreaterThanOrEqual(2); for (let i = 1; i < rams.length; i++) expect(rams[i]! - rams[i - 1]!).toBeGreaterThanOrEqual(UNITS.trireme.reload); expect(away).toBeGreaterThan(2); expect(w.events).toContainEqual({ type: 'sunk', owner: 1, x: t.x, y: t.y, people: 12, goods: 300 }); expect(w.players[1]!.stats.lost).toBe(13);
  });
});

describe('boarding', () => {
  it('wins a transport with its goods and villagers, and a prize with goods sails to the closest harbor', () => {
    const { s, w, rome } = port(0), u = ship(w, 'trireme', 0, 0), t = ship(w, 'transport', 1, 5); crew(w, t, 4, 'villager'); t.load = goods(500, 200); const had = riches(w); s.tick([attack(u, t)]);
    const all = watch(s, () => t.owner === 0); expect(all).toContainEqual({ type: 'captured', owner: 1, by: 0, x: t.x, y: t.y, ship: 'transport', people: 4, goods: 700 }); expect(all.some(e => e.type === 'rammed')).toBe(false); expect(t.aboard!.every(p => p.owner === 0 && p.order === null)).toBe(true); expect(population(w, 1).used).toBe(0);
    const food = rome.town!.store.food; watch(s, () => !t.load, 6000); expect(rome.town!.store.food).toBe(food + 500); expect(riches(w)).toBe(had + 700); expect(dockOf(w, t)).not.toBeNull(); expect(u.order).toBeNull();
  });
  it('takes some time, and neither ship gets away meanwhile', () => {
    const { s, w } = sea(), u = ship(w, 'trireme', 0, 0), t = ship(w, 'transport', 1, 1), start = w.tick; t.order = { kind: 'move', x: X + 40, y: Y, aggressive: false }; s.tick([attack(u, t)]); watch(s, () => t.held !== undefined, 100); const at = [t.x, t.y]; run(s, 20); expect(Math.hypot(t.x - at[0]!, t.y - at[1]!)).toBeLessThan(ONE); expect(unitSpeed(w, t)).toBe(0);
    watch(s, () => t.owner === 0, 200); expect(w.tick - start).toBeGreaterThanOrEqual(SEAFIGHT.seize); expect(t.order).toBeNull();
    const v = ship(w, 'trireme', 1, 0, 6), q = ship(w, 'transport', 0, 1, 6); removeEntity(w, u); s.tick([attack(v, q)]); watch(s, () => q.held !== undefined, 100); removeEntity(w, v); s.tick([{ player: 0, type: 'move', units: [q.id], x: X + 9, y: Y + 6, aggressive: false }]); run(s, 60); expect(q.x).toBeGreaterThan(mid(X + 5)); // Free again as soon as nobody holds it.
  });
  it('is up to the men on both ships: soldiers on a transport can win the ship that attacks them', () => {
    const { s, w } = sea(), u = ship(w, 'trireme', 0, 0), t = ship(w, 'transport', 1, 2); crew(w, t, 30, 'hastatus'); expect(defenders(t)).toBe(30); u.tactic = 'board'; s.tick([attack(u, t)]); const all = watch(s, () => u.owner === 1); expect(all).toContainEqual(expect.objectContaining({ type: 'captured', owner: 0, by: 1, ship: 'trireme' })); expect(t.owner).toBe(1); expect(t.aboard!.length).toBeGreaterThan(15); expect(u.marines).toBe(0); expect(u.tactic).toBeUndefined(); expect(w.players[1]!.stats.lost).toBe(30 - t.aboard!.length);
  });
  it('leaves half of the marines on a captured warship', () => { const { w } = sea(), a = ship(w, 'trireme', 0, 0), b = ship(w, 'trireme', 1, 1); a.marines = 7; b.marines = 0; capture(w, a, b); expect([a.marines, b.marines, b.owner]).toEqual([4, 3, 0]); });
  it('is what a captain chooses against far fewer men, unless told otherwise', () => {
    const { w } = sea(), u = ship(w, 'trireme', 0, 0), t = ship(w, 'transport', 1, 1), e = ship(w, 'trireme', 1, 3); expect(boards(w, u, t)).toBe(true); expect(boards(w, u, e)).toBe(false); crew(w, t, 5, 'militia'); expect(boards(w, u, t)).toBe(true); crew(w, t, 1, 'militia'); expect(boards(w, u, t)).toBe(false);
    u.work = 5; expect(boards(w, u, t)).toBe(true); u.work = 0; u.tactic = 'board'; expect(boards(w, u, e)).toBe(true); u.marines = 0; expect(boards(w, u, e)).toBe(false); u.marines = 10; u.tactic = 'ram'; t.aboard = []; expect(boards(w, u, t)).toBe(false);
  });
  it('is chosen with an order, which can be taken back', () => {
    const { s, w } = sea(), u = ship(w, 'trireme', 0, 0), t = ship(w, 'transport', 0, 3), e = ship(w, 'trireme', 1, 30), say = (tactic: 'ram' | 'board' | null): Command => ({ player: 0, type: 'tactic', units: [u.id, t.id, e.id], tactic }); s.tick([say('ram')]); expect([u.tactic, t.tactic, e.tactic]).toEqual(['ram', undefined, undefined]); s.tick([say('board')]); expect(u.tactic).toBe('board'); s.tick([say(null)]); expect('tactic' in u).toBe(false);
  });
});

describe('two fleets', () => {
  /** Only ships move, so that many fights take a moment. */
  function fight(w: World, k: number): number {
    for (const u of [...units(w)]) removeEntity(w, u); w.rng = k * 977; w.nextId += (k * 5) % 16; const first = k % 2, a = ship(w, 'trireme', first, first ? 4 : -4, k % 3, first ? 4 : 0), b = ship(w, 'trireme', 1 - first, first ? -4 : 4, (k * 7) % 4, first ? 0 : 4); a.x += (k * 331) % 900; b.y += (k * 577) % 900;
    for (let i = 0; i < 5000; i++) { w.events = []; sortUnits(w); for (const e of [...units(w)]) if (w.entities.has(e.id)) stepUnit(w, e); separate(w); w.tick++; const l = [...units(w)]; if (l.every(u => u.owner === l[0]!.owner)) return l[0]!.owner; } return -1;
  }
  it('have the same chances with the same ships', () => { const { w } = sea(), won = [0, 0]; for (let k = 1; k <= 120; k++) { const p = fight(w, k); if (p >= 0) won[p]!++; } expect(won[0]! + won[1]!).toBeGreaterThan(110); expect(Math.min(...won)).toBeGreaterThan(38); });
});

describe('a warship on watch', () => {
  it('stands guard where it was sent, lets nobody close, and comes back', () => {
    const { s, w } = sea(), u = ship(w, 'trireme', 0, -5); s.tick([{ player: 0, type: 'move', units: [u.id], x: X, y: Y, aggressive: false }]); watch(s, () => !u.order, 200); run(s, 60); const t = ship(w, 'transport', 1, 7); watch(s, () => t.owner === 0, 400); watch(s, () => !u.order, 400); expect(Math.hypot(u.x - mid(X), u.y - mid(Y)) / ONE).toBeLessThan(3);
    const e = ship(w, 'transport', 1, SEAFIGHT.guard + 4); run(s, 100); expect(u.order).toBeNull(); expect(e.owner).toBe(1);
  });
  it('does not follow a ship all over the sea, but one it was told to attack', () => {
    const run2 = (told: boolean): number => { const { s, w } = sea(), u = ship(w, 'trireme', 0, 0), t = ship(w, 'trireme', 1, 9); t.order = { kind: 'move', x: X - 10, y: Y + 60, aggressive: false }; u.tactic = 'ram'; if (told) s.tick([attack(u, t)]); let most = 0; for (let i = 0; i < 260 && w.entities.has(t.id); i++) { s.tick(); most = Math.max(most, Math.hypot(u.x - mid(X), u.y - mid(Y)) / ONE); } return most; };
    expect(run2(false)).toBeLessThan(2 * SEAFIGHT.guard + 4); expect(run2(true)).toBeGreaterThan(2 * SEAFIGHT.guard + 4);
  });
  it('does not turn its back on an enemy close by, only on one that is far off', () => {
    const goesOn = (away: number, gap: number): boolean => { const { s, w } = sea(), u = ship(w, 'trireme', 0, away - gap), t = ship(w, 'trireme', 1, away); u.tactic = 'ram'; u.think = 0; t.order = { kind: 'attack', target: -1, resume: null }; u.order = { kind: 'attack', target: t.id, resume: { kind: 'move', x: X, y: Y, aggressive: false } }; run(s, 1); return u.order?.kind === 'attack'; }, R = SEAFIGHT.guard;
    expect(goesOn(R - 2, 12)).toBe(true); expect(goesOn(R + 4, 3)).toBe(true); expect(goesOn(R + 4, SEAFIGHT.close + 3)).toBe(false); expect(goesOn(-2 * R - 3, -3)).toBe(false);
  });
  it('escorts only Transports of its own side', () => { const { s, w } = sea(), a = ship(w, 'trireme', 0, 0), b = ship(w, 'trireme', 0, 4), e = ship(w, 'transport', 1, 40); s.tick([{ player: 0, type: 'escort', units: [a.id], ship: b.id }, { player: 0, type: 'escort', units: [a.id], ship: e.id }]); expect(a.order).toBeNull(); });
  it('patrols to and fro and fights whoever comes close', () => {
    const { s, w } = sea(), u = ship(w, 'trireme', 0, 0), p: Command = { player: 0, type: 'patrol', units: [u.id], x: X + 16, y: Y }; s.tick([p]); let turns = 0, back = false; for (let i = 0; i < 400; i++) { s.tick(); if (u.order?.kind === 'patrol' && u.order.back !== back) { back = u.order.back; turns++; expect(Math.min(Math.abs(u.x - mid(X)), Math.abs(u.x - mid(X + 16)))).toBeLessThan(2 * ONE); } } expect(turns).toBeGreaterThanOrEqual(3);
    const t = ship(w, 'transport', 1, 8, 5); watch(s, () => t.owner === 0, 600); run(s, 3); expect(u.order).toMatchObject({ kind: 'patrol', x: X + 16, ax: X }); const e = ship(w, 'transport', 1, 8, SEAFIGHT.guard + 6); run(s, 400); expect(e.owner).toBe(1);
  });
  it('escorts a transport and takes on whoever comes for it, until that ship is gone', () => {
    const { s, w } = sea(), a = ship(w, 'trireme', 0, 0, 2), t = ship(w, 'transport', 0, 0); s.tick([{ player: 0, type: 'escort', units: [a.id, t.id], ship: t.id }, { player: 0, type: 'move', units: [t.id], x: X, y: Y + 60, aggressive: false }]); expect(a.order).toEqual({ kind: 'escort', ship: t.id }); expect(t.order?.kind).toBe('move');
    for (let i = 0; i < 100; i++) { s.tick(); expect(far(a, t)).toBeLessThan(6); } const e = addUnit(w, 'transport', 1, t.x + 8 * ONE, t.y + 4 * ONE); watch(s, () => e.owner === 0, 400); watch(s, () => far(a, t) < 4 && a.order?.kind === 'escort', 900); removeEntity(w, t); run(s, 2); expect(a.order).toBeNull();
  });
  it('strikes back when it is rammed from outside of what it watches', () => { const { s, w } = sea(), u = ship(w, 'trireme', 0, 0), e = ship(w, 'trireme', 1, 1); u.tactic = e.tactic = 'ram'; u.order = { kind: 'move', x: X + 40, y: Y, aggressive: false }; s.tick([attack(e, u)]); watch(s, () => u.hp < 200, 400); u.order = null; watch(s, () => e.hp < maxUnitHp(w, e), 900); });
  it('fights every enemy ship on its way when told to, and then goes on', () => {
    const { s, w } = sea(), u = ship(w, 'trireme', 0, 0), t = ship(w, 'transport', 1, 12); s.tick([{ player: 0, type: 'move', units: [u.id], x: X + 30, y: Y, aggressive: true }]); watch(s, () => t.owner === 0, 600); watch(s, () => !u.order, 600); expect(Math.abs(u.x - mid(X + 30))).toBeLessThan(2 * ONE);
  });
});

describe('a ship that changes sides', () => {
  it('leaves nobody waiting for it: people at the shore are fetched by another one', () => {
    const { s, w, rome, ships: all } = port(2), us = people(w, rome, FULL), told: string[] = []; s.tick([go(us)]); watch(s, () => all.some(q => q.order?.kind === 'ferry'), 400); const prize = all.find(q => q.order?.kind === 'ferry')!, pirate = addUnit(w, 'trireme', 1, prize.x, prize.y); capture(w, pirate, prize); removeEntity(w, pirate); prize.x = mid(X); prize.y = mid(Y); expect(prize.owner).toBe(1);
    told.push(...until(s, () => us.length > 0 && ashoreOn(w, SICILY).length === FULL && idle(w)(), 9000)); expect(told.filter(r => /No Transport/.test(r))).toEqual([]);
  });
  it('tells people who were about to step aboard to stay', () => { const { s, w, rome, ships: [t] } = port(1), us = people(w, rome, 5); s.tick([{ player: 0, type: 'board', units: us.map(u => u.id), ship: t!.id }]); run(s, 20); const p = addUnit(w, 'trireme', 1, t!.x, t!.y); capture(w, p, t!); run(s, 5); expect(us.every(u => u.order === null && w.entities.has(u.id))).toBe(true); });
});

describe('winter at sea', () => {
  it('comes with the winter one sees, a quarter of the year long', () => { let n = 0; for (let t = 0; t < YEAR; t += 50) { expect(winterAt(t)).toBe(seasonAt(t).name === 'Winter'); if (winterAt(t)) n++; } expect(n * 50).toBe(YEAR / 4); });
  it('makes every ship a quarter slower and nobody else', () => {
    const { w } = sea(), all = [ship(w, 'trireme', 0, 0), ship(w, 'transport', 1, 3)], man = addUnit(w, 'militia', 0, mid(forum(w, 0).tx - 2), mid(forum(w, 0).ty)), before = [...all, man].map(u => unitSpeed(w, u)); winter(w); expect([...all, man].map(u => unitSpeed(w, u))).toEqual([Math.floor(before[0]! * 0.75), Math.floor(before[1]! * 0.75), before[2]]);
    const town = new Sim({ seed: 3, ai: [false, false] }).world, v = [...units(town)][0]!, pace = unitSpeed(town, v); town.tick = WINTER_DAY + 500; expect([winterAt(town.tick), stormy(town), stormy(w)]).toEqual([true, false, true]); expect(unitSpeed(town, v)).toBe(pace);
  });
  it('wears ships down away from the coast, whoever owns them, and never sinks one', () => {
    const { s, w, harbor } = port(1), own = ship(w, 'transport', 0, 0), foe = ship(w, 'trireme', 1, 0, 15), near = [...units(w, 0)].find(u => u.type === 'transport' && u !== own)!, hurt = ship(w, 'transport', 0, 5, 5); expect(dockOf(w, near)?.id).toBe(harbor.id); hurt.hp = 7; run(s, 40); expect(own.hp).toBe(maxUnitHp(w, own)); s.world.tick += WINTER_DAY - dayOf(w.tick) + 1;
    run(s, 200); expect(own.hp).toBe(maxUnitHp(w, own) - 10 * WINTER.wear); expect(foe.hp).toBe(maxUnitHp(w, foe) - 10 * WINTER.wear); expect(near.hp).toBe(maxUnitHp(w, near));
    for (let i = 0; i < 1000; i++) wear(w); for (const u of [own, foe]) expect(u.hp).toBe(Math.ceil((maxUnitHp(w, u) * WINTER.least) / 100)); expect(hurt.hp).toBe(7); w.tick += YEAR / 4; const hp = own.hp; wear(w); expect(own.hp).toBe(hp);
  });
  it('spares the water close to land', () => {
    const c = port(0), M = c.w.size, tile = (X0: number, Y0: number): number => { for (let r = 0; r < 60; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const q = (Y0 + j) * M + X0 + i; if (isSea(c.w, q) && !offshore(c.w)[q]) return q; } return -1; }, q = tile(X, Y), hugs = addUnit(c.w, 'transport', 0, mid(q % M), mid(Math.floor(q / M))); winter(c.w); run(c.s, 100); expect(dockOf(c.w, hugs)).toBeNull(); expect(hugs.hp).toBe(maxUnitHp(c.w, hugs));
    const { w } = sea(), N = w.size, open = offshore(w), land = (t: number): boolean => { for (let j = -WINTER.coast; j <= WINTER.coast; j++) for (let i = -WINTER.coast; i <= WINTER.coast; i++) { const x = (t % N) + i, y = Math.floor(t / N) + j; if (x >= 0 && y >= 0 && x < N && y < N && w.terrain[y * N + x] !== 1) return true; } return false; };
    let n = 0; for (let t = 0; t < N * N; t += 37) { expect(open[t] === 1).toBe(!land(t)); n += open[t]!; } expect(n).toBeGreaterThan(1000); expect(isSea(w, Y * N + X) && open[Y * N + X]).toBeTruthy();
  });
  it('is announced a minute ahead, when it comes and when it is over', () => { const { s, w } = sea(), told: string[] = []; w.tick = WINTER_DAY - 1632 - WINTER.warn - 5; const at = w.tick; for (let i = 0; i < WINTER.warn + 20; i++) { s.tick(); for (const e of w.events) if (e.type === 'winter') told.push(`${e.phase} ${w.tick - 1 - at}`); } expect(told).toEqual(['near 5', `here ${5 + WINTER.warn}`]); w.tick = YEAR - 1632 - 3; for (let i = 0; i < 9; i++) { s.tick(); for (const e of w.events) if (e.type === 'winter') told.push(e.phase); } expect(told.at(-1)).toBe('over'); });
  it('is not the end of crossing, it only takes longer, as one is told before', () => {
    const { s, w, rome, ships: [t] } = port(1), to = island(w, true), door = (x: number, y: number): number => (y + 2) * w.size + x + 2, a = door(rome.tx, rome.ty), b = door(to.tx, to.ty), yes = (): boolean => true, mild = crossingTime(passage(w, 0, a, b)!, { militia: 10 }).seconds; expect(dangers(w, 0, passage(w, 0, a, b)!, yes).bad).toBe(false); w.tick += WINTER_DAY - dayOf(w.tick) + 20;
    const p = passage(w, 0, a, b)!, told = crossingTime(p, { militia: 10 }).seconds; expect(told).toBeGreaterThan(mild * 1.1); expect(dangers(w, 0, p, yes)).toEqual({ bad: true, text: 'Winter at sea: slower, and ships wear down' }); const us = people(w, rome, 10), start = w.tick; s.tick([go(us, [to.tx + 2, to.ty + 7])]); until(s, idle(w)); expect((w.tick - start) / 20).toBeGreaterThan(told * 0.7); expect((w.tick - start) / 20).toBeLessThan(told * 1.5); expect(t!.hp).toBeLessThan(maxUnitHp(w, t!));
  });
});

describe('at the harbor', () => {
  it('ships are mended and get new marines', () => { const { s, w, ships: [a], harbor } = port(1), t = addUnit(w, 'trireme', 0, a!.x, a!.y + ONE); expect(dockOf(w, t)?.id).toBe(harbor.id); t.marines = 2; t.hp = 100; run(s, 100); expect(t.marines).toBe(7); expect(t.hp).toBe(100 + 5 * ABOARD.mend); run(s, 400); expect(t.marines).toBe(UNITS.trireme.marines); });
  it('worn transports come by themselves when nobody needs them, warships stay on watch', () => { const { s, w, ships: [a] } = port(1), t = ship(w, 'trireme', 0, 0); a!.x = mid(X); a!.y = mid(Y + 5); run(s, 40); expect(a!.order).toBeNull(); a!.hp = 120; t.hp = 90; watch(s, () => !a!.order && dockOf(w, a!) !== null, 3000); expect(t.order).toBeNull(); expect(far(t, a!)).toBeGreaterThan(20); run(s, 500); expect(a!.hp).toBe(maxUnitHp(w, a!)); });
});

describe('ways over the sea', () => {
  it('are called unsafe while an enemy warship is seen there', () => {
    const { w, rome } = port(1), to = island(w, true), N = w.size, way = passage(w, 0, (rome.ty + 2) * N + rome.tx + 2, (to.ty + 2) * N + to.tx + 2)!.parts[1], t = way[way.length >> 1]!, e = addUnit(w, 'trireme', 4, mid(t % N), mid(Math.floor(t / N))); expect(waters(w, 0, way, () => true)).toMatchObject({ bad: true, text: expect.stringMatching(/^Warships of the .+ are on the way$/) }); expect(waters(w, 0, way, u => u !== e).bad).toBe(false); expect(waters(w, 4, way, () => true).text).not.toMatch(/Warships/);
  });
});

describe('saving at sea', () => {
  it('goes on exactly the same from the middle of a boarding, a patrol and an escort', () => {
    const { s, w } = sea(), u = ship(w, 'trireme', 0, 0), e = ship(w, 'trireme', 1, 3), p = ship(w, 'trireme', 0, -14, 12), q = ship(w, 'trireme', 0, -20, 22), t = ship(w, 'transport', 0, -20, 20); u.tactic = 'board'; s.tick([attack(u, e), { player: 0, type: 'patrol', units: [p.id], x: X - 14, y: Y + 24 }, { player: 0, type: 'escort', units: [q.id], ship: t.id }]); watch(s, () => e.held !== undefined && u.work > 30, 400);
    const d = readSnapshot(JSON.parse(JSON.stringify(takeSnapshot(w, s.config, []))))!, o = new Sim(d.config, d); expect(o.hash()).toBe(s.hash()); run(s, 300); run(o, 300); expect(o.hash()).toBe(s.hash()); expect([p.order?.kind, q.order?.kind]).toEqual(['patrol', 'escort']);
    for (const change of [(m: Unit) => { m.marines = 11; }, (m: Unit) => { m.marines = -1; }, (m: Unit) => { delete m.marines; }, (m: Unit) => { m.tactic = 'burn' as never; }, (m: Unit) => { m.held = { by: 1.5, until: 3 }; }]) { const raw = JSON.parse(JSON.stringify(takeSnapshot(w, s.config, []))), m = raw.world.entities.find((x: Unit) => x.type === 'trireme'); change(m); expect(readSnapshot(raw)).toBeNull(); }
  });
  it('counts everything that decides a sea fight in the hash', () => { const { s, w } = sea(), u = ship(w, 'trireme', 0, 0), seen = new Set([s.hash()]); for (const f of [() => { u.marines = 3; }, () => { u.tactic = 'ram'; }, () => { u.held = { by: 1, until: 5 }; }, () => { u.held!.until = 6; }, () => { u.order = { kind: 'escort', ship: 4 }; }, () => { u.order = { kind: 'patrol', x: 1, y: 2, ax: 3, ay: 4, back: false }; }, () => { u.order = { kind: 'patrol', x: 1, y: 2, ax: 3, ay: 4, back: true }; }]) { f(); seen.add(s.hash()); } expect(seen.size).toBe(8); });
});
