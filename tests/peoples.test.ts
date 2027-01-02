import { sum, wealth } from '../src/sim/towns';
import { describe, expect, it } from 'vitest';
import { companions, fresh } from '../src/client/campaign';
import { think } from '../src/sim/ai';
import { AI_LEVELS, PEOPLE, UNITS } from '../src/sim/data';
import { PEOPLES, sideName } from '../src/sim/europe';
import { nearestFoe } from '../src/sim/near';
import { chooseRivals, fullArmy } from '../src/sim/rivals';
import { close, landOf } from '../src/sim/routes';
import { Sim } from '../src/sim/sim';
import { damage } from '../src/sim/systems/combat';
import { ONE, type Building, type PlayerId, type SideId, type Unit, type UnitType, type World } from '../src/sim/types';
import { canTrain, knows } from '../src/sim/upgrades';
import { abroad, addBuilding, addUnit, bears, buildings, defeat, prey, removeEntity, tileOf, units } from '../src/sim/world';
import { field } from './helpers';

const europe = (seed: number, more = {}): Sim => new Sim({ seed, ai: [false, ...PEOPLES.map(() => true)], europe: true, ...more });
const forum = (w: World, p: PlayerId): Building => [...buildings(w, p)].find(b => b.type === 'townCenter')!;
const side = (id: string): PlayerId => PEOPLES.findIndex(p => p.id === id) + 1;
const far = (a: Building, b: Building): number => (a.tx - b.tx) ** 2 + (a.ty - b.ty) ** 2;
const put = (w: World, t: UnitType, p: PlayerId, tx: number, ty: number): Unit => addUnit(w, t, p, tx * ONE + 512, ty * ONE + 512);
const FIGHTERS = (Object.keys(UNITS) as UnitType[]).filter(t => UNITS[t].battle && t !== 'healer' && t !== 'trader' && t !== 'cart' && !UNITS[t].sea);

describe('the peoples of Europe', { timeout: 60000 }, () => {
  it('train the soldiers of their own people and nobody else\'s', () => {
    const w = europe(1).world, own: Partial<Record<SideId, UnitType[]>> = { rome: ['veles'], gallic: ['gaul', 'chariot'], greek: ['pikeman', 'archer'], macedonian: ['pikeman', 'archer', 'elephant'], iberian: ['spaniard'], punic: ['elephant', 'libyan', 'numidian', 'spaniard'] };
    for (const [p, { side: s }] of w.players.entries()) expect(FIGHTERS.filter(t => knows(w, p, t)).sort(), sideName(w, p)).toEqual([...(own[s] ?? [])].sort());
    for (const p of w.players) p.level = 1; expect(canTrain(w, side('macedonians'), 'elephant')).toBe(false); w.players[side('macedonians')]!.level = 3; expect(canTrain(w, side('macedonians'), 'elephant')).toBe(true);
    const f = field().world; f.players[1]!.side = 'italic'; expect(FIGHTERS.some(t => knows(f, 0, t) || knows(f, 1, t))).toBe(false);
  });
  it('pay for them like everyone else, and an order for foreign soldiers is refused', () => {
    const s = europe(1), w = s.world, p = side('greeks'), f = forum(w, p); w.players[p]!.ai = null; w.players[p]!.level = 3; const stock = f.town!.store = { food: 500, wood: 500, gold: 500, stone: 500 };
    const b = addBuilding(w, 'barracks', p, f.tx + 6, f.ty, true); s.tick([{ player: p, type: 'train', building: b.id, unit: 'elephant' }, { player: p, type: 'train', building: b.id, unit: 'gaul' }]); expect(b.queue.length).toBe(0); expect(stock.gold).toBe(500);
    s.tick([{ player: p, type: 'train', building: b.id, unit: 'pikeman' }]); expect(b.queue.length).toBe(1); expect(stock.gold).toBe(500 - UNITS.pikeman.cost.gold!); expect(stock.food).toBe(500 - UNITS.pikeman.cost.food!);
  });
  it('go for their nearest rival, and at most two for the same one', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const w = europe(seed).world, check = (): void => {
        const r = w.europe!.rivals, alive = [...w.players.keys()].filter(p => p < 11 && !w.players[p]!.out), after = (t: PlayerId): PlayerId[] => alive.filter(p => r[p] === t); expect(r[0]).toBeNull(); expect(r[w.europe!.warband.side]).toBe(0);
        for (const p of alive) expect(after(p).length).toBeLessThanOrEqual(PEOPLE.foes); expect(r.slice(0, 11).every(t => t === null || !w.players[t]!.out)).toBe(true);
        // Whoever lies closer than the chosen rival was already taken by two who live closer still.
        for (const p of alive) if (p) for (const t of alive) if (t !== p && t !== r[p]) { const d = far(forum(w, p), forum(w, t)); if (r[p] === null || d < far(forum(w, p), forum(w, r[p]!))) { expect(after(t).length, `${sideName(w, p)} at ${sideName(w, t)}`).toBe(PEOPLE.foes); for (const q of after(t)) expect(far(forum(w, q), forum(w, t))).toBeLessThanOrEqual(d); } }
      };
      check(); for (const p of [side('latins'), side('gauls')]) { defeat(w, p); chooseRivals(w); check(); }
    }
  });
  it('a third neighbor of Rome has to look elsewhere', () => {
    const w = europe(1).world, a = forum(w, 0), set: Building[] = []; [side('latins'), side('greeks'), side('gauls')].forEach(p => { const f = forum(w, p), land = landOf(w, (a.ty + 2) * w.size + a.tx + 2); let bd = Infinity; for (let y = a.ty - 40; y < a.ty + 40; y++) for (let x = a.tx - 40; x < a.tx + 40; x++) { const d = (x - a.tx) ** 2 + (y - a.ty) ** 2; if (d >= 18 ** 2 && d < bd && set.every(b => (x - b.tx) ** 2 + (y - b.ty) ** 2 > d * 1.3) && landOf(w, (y + 2) * w.size + x + 2) === land) { bd = d; f.tx = x; f.ty = y; } } set.push(f); });
    chooseRivals(w); const r = w.europe!.rivals, all = [...w.players.keys()].slice(0, 11), nearest = (p: PlayerId): PlayerId => all.filter(t => t !== p).sort((x, y) => far(forum(w, p), forum(w, x)) - far(forum(w, p), forum(w, y)))[0]!;
    expect(all.filter(p => p && nearest(p) === 0).length).toBeGreaterThan(PEOPLE.foes); expect(all.filter(p => r[p] === 0).length).toBe(PEOPLE.foes); expect(r[side('latins')]).toBe(0); for (const p of all) if (p) expect(r[p]).not.toBeNull();
  });
  it('a people that is worn down has peace until it has an army again, but Rome does not', () => {
    const w = europe(1).world, r = (): (PlayerId | null)[] => { chooseRivals(w); return w.europe!.rivals; }, from = side('samnites'), to = r()[from]!, f = forum(w, to); expect(to).toBeGreaterThan(0);
    w.players[to]!.stats.lost = 5; w.europe!.rivals[from] = to; expect(r()).not.toContain(to);
    // Half an army brings the rivals back. Then they stay until most of the town lies in ruins.
    for (const u of [...units(w, to)]) if (bears(u)) removeEntity(w, u); // Some start with guards.
    const need = Math.ceil(AI_LEVELS[w.players[to]!.ai!.difficulty].army / 2), men = Array.from({ length: need }, (_, i) => put(w, 'militia', to, f.tx - 6 + (i % 12), f.ty + 6 + Math.floor(i / 12))); removeEntity(w, men[0]!); expect(r()).not.toContain(to); put(w, 'militia', to, f.tx, f.ty + 9); expect(r()[from]).toBe(to);
    const homes = Array.from({ length: PEOPLE.worn }, (_, i) => addBuilding(w, 'house', to, f.tx - 14 + 2 * (i % 14), f.ty - 9 - 2 * Math.floor(i / 14), true)); for (const u of [...units(w, to)]) removeEntity(w, u); expect(r()[from]).toBe(to);
    for (const h of homes) removeEntity(w, h); expect(r()).not.toContain(to); w.players[0]!.stats.lost = 5; expect(r().slice(0, 11)).toContain(0); w.players[0]!.ai = structuredClone(w.players[to]!.ai); for (const u of [...units(w, 0)]) if (bears(u)) removeEntity(w, u); w.europe!.rivals.fill(null); expect(r().slice(0, 11)).toContain(0);
  });
  it('raids on Rome begin later than in other matches and small, however large the army is', () => {
    const s = europe(1), w = s.world, p = side('latins'), f = forum(w, p), ai = w.players[p]!.ai!, { firstWave, waveSize, waveGrowth } = AI_LEVELS[ai.difficulty]; for (const q of w.players) if (q.ai) expect(q.ai.nextWave).toBeGreaterThanOrEqual(AI_LEVELS[q.ai.difficulty].firstWave + PEOPLE.later); expect(PEOPLE.later + firstWave).toBeGreaterThan(firstWave);
    for (let i = 0; i < 60; i++) put(w, 'militia', p, f.tx - 6 + (i % 12), f.ty + 6 + Math.floor(i / 12)); w.europe!.rivals[p] = 0; const sent = (waves: number, on: PlayerId): number => { for (const u of units(w, p)) u.order = null; w.europe!.rivals[p] = on; Object.assign(ai, { nextWave: 0, waves, staging: null, recall: null, alarm: null }); f.town!.store.food = 9000; return Math.max(0, ...think(w, p).map(c => (c.type === 'move' && c.aggressive ? c.units.length : 0))); };
    expect(sent(0, 0)).toBe(waveSize + PEOPLE.extra); expect(sent(3, 0)).toBe(waveSize + 3 * waveGrowth + PEOPLE.extra + 3); const all = [...units(w, p)].filter(u => bears(u) && !u.order).length; expect(sent(40, 0)).toBeGreaterThanOrEqual(Math.ceil(all / 2)); const o = forum(w, side('samnites')); addBuilding(w, 'house', o.owner, o.tx + 6, o.ty + 6, true); expect(sent(0, o.owner), 'against a neighbor half of the army sets out').toBe(Math.ceil(all / 2));
  });
  it('a large people that is worn down has peace for longer, because half of its army is more', () => {
    const w = europe(1).world, r = (): (PlayerId | null)[] => { chooseRivals(w); return w.europe!.rivals; }, from = side('samnites'), to = r()[from]!, f = forum(w, to), d = w.players[to]!.ai!.difficulty, old = Math.ceil(AI_LEVELS[d].army / 2); w.tick = 48000; w.players[to]!.stats.lost = 5;
    for (const u of [...units(w, to)]) removeEntity(w, u); for (let i = 0; i < AI_LEVELS[d].villagers + 20; i++) put(w, 'villager', to, f.tx - 6 + (i % 12), f.ty + 6 + Math.floor(i / 12)); const need = Math.ceil(fullArmy(w, d, AI_LEVELS[d].villagers + 20) / 2); expect(need).toBeGreaterThan(old + 5);
    const men = (n: number): void => { while ([...units(w, to)].filter(bears).length < n) put(w, 'militia', to, f.tx, f.ty + 9); w.europe!.rivals.fill(null); }; men(old); expect(r()).not.toContain(to); men(need - 1); expect(r()).not.toContain(to); men(need); expect(r()[from]).toBe(to);
  });
  it('nobody strikes back at the Forum of another people, or cuts a way through it', () => {
    const s = europe(2), w = s.world, e = side('etruscans'), l = side('latins'), f = forum(w, l); w.europe!.rivals[e] = l; const u = put(w, 'militia', e, f.tx + 1, f.ty + 6), hp = f.hp;
    damage(w, u, 1, f.id); expect(u.order).toBeNull(); w.europe!.rivals[e] = 0; const r = forum(w, 0), v = put(w, 'militia', e, r.tx + 1, r.ty + 6); damage(w, v, 1, r.id); expect(v.order).toMatchObject({ kind: 'attack', target: r.id }); expect(f.hp).toBe(hp);
  });
  it('a side falls only once', () => { const w = europe(1).world; w.events = []; defeat(w, 4); defeat(w, 4); expect(w.events.filter(e => e.type === 'fallen')).toEqual([{ type: 'fallen', owner: 4 }]); });
  it('leave the villagers and the Forum of another people alone, but not those of Rome', () => {
    const w = europe(2).world, e = side('etruscans'), l = side('latins'), f = forum(w, e), x = f.tx - 8, y = f.ty, scout = put(w, 'militia', e, x, y); for (const u of [...units(w)]) if (u !== scout) { w.entities.delete(u.id); w.actors.delete(u.id); }
    const v = put(w, 'villager', l, x + 1, y); expect(nearestFoe(w, scout, 6)).toBeNull(); const m = put(w, 'militia', l, x + 3, y); expect(nearestFoe(w, scout, 6)).toBe(m); const r = put(w, 'villager', 0, x + 2, y); expect(nearestFoe(w, scout, 6)).toBe(r);
    const legion = put(w, 'militia', 0, x, y + 1); expect([v.id, scout.id]).toContain(nearestFoe(w, legion, 6)!.id);
    w.europe!.rivals[e] = l; expect(prey(w, e, forum(w, l))).toBe(false); expect(prey(w, e, addBuilding(w, 'house', l, x, y - 6, true))).toBe(true); expect(prey(w, e, forum(w, 0))).toBe(false);
    w.europe!.rivals[e] = 0; expect(prey(w, e, forum(w, 0))).toBe(true); expect(prey(w, 0, forum(w, l))).toBe(true);
  });
  it('keep their guards on their own land, and build and gather there too', () => {
    const w = europe(2).world, l = side('latins'), a = forum(w, 0), b = forum(w, l); for (const u of [...units(w)]) { w.entities.delete(u.id); w.actors.delete(u.id); }
    const guard = put(w, 'militia', l, a.tx - 2, a.ty), v = put(w, 'villager', 0, a.tx - 1, a.ty - 1); expect(nearestFoe(w, guard, 6, true)).toBeNull(); expect(nearestFoe(w, guard, 6)).toBe(v);
    const out = abroad(w, l); expect(out(a.tx + 2, a.ty + 2)).toBe(true); expect(out(b.tx + 2, b.ty + 2)).toBe(false); expect(abroad(w, 0)(b.tx, b.ty)).toBe(false);
    const mid = [(a.tx + b.tx + 4) / 2, (a.ty + b.ty + 4) / 2] as const, near = [b.tx + 2 + (mid[0] - b.tx - 2) * 0.92, b.ty + 2 + (mid[1] - b.ty - 2) * 0.92] as const; expect(out(...near)).toBe(false); expect(abroad(w, l, 44)(...near)).toBe(true);
  });
  it('Forums and elephants spare the villagers of other peoples as well', () => {
    const s = europe(2), w = s.world, m = side('macedonians'), i = side('illyrians'), f = forum(w, m), v = put(w, 'villager', i, f.tx + 5, f.ty + 6), hp = v.hp; for (const p of w.players) p.ai = null; for (let k = 0; k < 100; k++) s.tick(); expect(v.hp).toBe(hp);
    const r = put(w, 'villager', 0, f.tx + 5, f.ty + 7), full = r.hp; for (let k = 0; k < 100; k++) s.tick(); expect(w.entities.has(r.id) ? r.hp : 0).toBeLessThan(full); expect(v.hp).toBe(hp);
    const x = f.tx - 12, y = f.ty, e = put(w, 'elephant', m, x, y), foe = put(w, 'gaul', i, x + 1, y), by = put(w, 'villager', i, x + 1, y); foe.hp = 9999; for (let k = 0; k < 100; k++) { by.x = foe.x; by.y = foe.y; s.tick(); } expect(foe.hp).toBeLessThan(9999); expect(e.hp).toBeGreaterThan(0); expect(by.hp).toBe(hp);
  });
  it('never build where only a long way round leads', () => {
    const s = europe(2, { difficulty: 2 }), w = s.world; for (let i = 0; i < 4200; i++) s.tick(); for (const b of buildings(w)) if (b.type !== 'road' && b.type !== 'townCenter') { const f = forum(w, b.owner), t = b.ty * w.size + b.tx; expect(close(w, (f.ty + 4) * w.size + f.tx + 1, t), `${sideName(w, b.owner)} ${b.type} at ${b.tx},${b.ty}`).toBe(true); }
  });
  it('Rome has peace in its first minutes, whatever the world', () => {
    for (const seed of [1, 2, 3]) { const s = europe(seed), w = s.world, all = [...units(w, 0)].length; let dead = 0; for (let i = 0; i < 6000; i++) { s.tick(); dead += w.events.filter(e => e.type === 'death' && e.owner === 0).length; } expect(dead, `world ${seed}`).toBe(0); expect([...units(w, 0)].length).toBe(all); }
  });
  it('raiders between two peoples go home after a while, and do not raid on the way', () => {
    const s = europe(3), w = s.world, p = side('iberians'), t = w.europe!.rivals[p]!; expect(t).toBeGreaterThan(0); const f = forum(w, p); for (let i = 0; i < 12; i++) put(w, 'spaniard', p, f.tx - 3 + (i % 6), f.ty + 6 + (i > 5 ? 1 : 0)); w.players[p]!.ai!.nextWave = 0;
    let at = 0; for (let i = 0; i < 200 && !at; i++) { s.tick(); if (w.events.some(e => e.type === 'raid' && e.owner === p && e.on === t)) at = w.tick; } expect(at).toBeGreaterThan(0); const back = w.players[p]!.ai!.recall!; expect(back).toBeGreaterThan(at + PEOPLE.stay); expect([...units(w, p)].some(u => u.order?.kind === 'move' && u.order.aggressive)).toBe(true);
    while (w.tick < back + 100) s.tick(); expect(w.players[p]!.ai!.recall).toBeNull(); const away = [...units(w, p)].filter(u => u.type !== 'villager' && Math.max(Math.abs(tileOf(u.x) - f.tx), Math.abs(tileOf(u.y) - f.ty)) > 20); for (const u of away) expect(u.order?.kind === 'move' && !u.order.aggressive).toBe(true);
    expect(w.players[t]!.out).toBe(false);
  });
});

describe('from the campaign to Europe', () => {
  it('veterans, research and rewards come along if a province was won', () => {
    expect(companions(fresh())).toEqual({}); const c = companions({ ...fresh(), won: ['latium'], known: ['weapons1'], veterans: ['militia', 'slinger'] }), plain = europe(1).world, w = europe(1, c).world;
    expect([...units(w, 0)].length).toBe([...units(plain, 0)].length + 2); expect(w.players[0]!.known).toContain('weapons1'); expect(w.players[0]!.lessons.length).toBeGreaterThan(0); expect(sum(wealth(w, 0))).toBeGreaterThan(sum(wealth(plain, 0)));
    expect([...units(w, 1)].length).toBe([...units(plain, 1)].length);
  });
});
