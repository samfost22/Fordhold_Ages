import { describe, expect, it } from 'vitest';
import { WARBAND } from '../src/sim/data';
import { PEOPLES } from '../src/sim/europe';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { damage } from '../src/sim/systems/combat';
import { ONE, type Building, type PlayerId, type World } from '../src/sim/types';
import { around } from '../src/sim/ranks';
import { landOf } from '../src/sim/routes';
import { addUnit, buildings, defeat, isBlocked, removeEntity, tileOf, units } from '../src/sim/world';
import { island } from './port';
import { bandSize } from '../src/sim/warbands';

const europe = (seed: number): Sim => new Sim({ seed, ai: [false, ...PEOPLES.map(() => true)], europe: true });
const run = (s: Sim, n: number): void => { for (let i = 0; i < n; i++) s.tick(); };
const forum = (w: World, p: PlayerId): Building => [...buildings(w, p)].find(b => b.type === 'townCenter')!;

describe('Gauls from beyond the Alps', { timeout: 60000 }, () => {
  const called = (seed: number): Sim => { const s = europe(seed); s.world.europe!.warband.next = 0; for (let i = 0; i < 40 && !s.world.europe!.warband.band; i++) s.tick(); return s; };
  it('come in numbers that follow the wealth of Rome', () => {
    const w = europe(1).world, poor = bandSize(w); forum(w, 0).town!.store.gold += WARBAND.perGoods * 5; expect(bandSize(w)).toBe(poor + 5); for (let i = 0; i < WARBAND.perPeople * 4; i++) addUnit(w, 'villager', 0, 300 * ONE, 300 * ONE); expect(bandSize(w)).toBe(poor + 9); forum(w, 0).town!.store.food = 1e7; expect(bandSize(w)).toBe(WARBAND.most);
  });
  it('are announced 90 seconds ahead, wait until then, and march on Rome', () => {
    const s = europe(1), w = s.world, b = w.europe!.warband; b.next = 0; let told = 0; for (let i = 0; i < 40 && !told; i++) { s.tick(); for (const e of w.events) if (e.type === 'gathering') { expect(e.on).toBe(0); told = e.ticks; } } expect(told).toBe(90 * 20); const us = [...units(w, b.side)], [x, y] = [b.band!.x, b.band!.y]; expect(us.length).toBe(bandSize(w)); expect(b.band!.size).toBe(us.length);
    let raid = 0; while (w.tick < b.band!.leave) { s.tick(); if (w.events.some(e => e.type === 'raid' && e.owner === b.side)) raid = w.tick; } expect(raid).toBe(0); for (const u of units(w, b.side)) expect(Math.max(Math.abs(tileOf(u.x) - x), Math.abs(tileOf(u.y) - y))).toBeLessThan(9);
    const way = (): number => { const f = forum(w, 0), all = [...units(w, b.side)]; return all.reduce((n, u) => n + Math.hypot(tileOf(u.x) - f.tx, tileOf(u.y) - f.ty), 0) / all.length; }, before = way(); for (let i = 0; i < 1200; i++) { s.tick(); if (w.events.some(e => e.type === 'raid' && e.owner === b.side && e.on === 0)) raid++; } expect(raid).toBe(1); expect(way()).toBeLessThan(before - 40);
  });
  it('turn back after their time, vanish at home, and come again later', () => {
    const s = called(2), w = s.world, b = w.europe!.warband, band = b.band!; while (w.tick < band.leave + 600) s.tick(); band.until = w.tick; run(s, 60); for (const u of units(w, b.side)) expect(u.order?.kind === 'move' && !u.order.aggressive).toBe(true);
    for (let i = 0; i < 2400 && b.band; i++) s.tick(); expect(b.band).toBeNull(); expect([...units(w, b.side)].length).toBe(0); expect(b.next).toBeGreaterThan(w.tick + b.gap - 100); expect(w.players[b.side]!.out).toBe(false);
  });
  it('come again even if nobody got home', () => {
    const s = called(3), w = s.world, b = w.europe!.warband; for (const u of [...units(w, b.side)]) damage(w, u, 1e6, 0); expect([...units(w, b.side)].length).toBe(0); run(s, 60); expect(w.players[b.side]!.stats.lost).toBeGreaterThan(0); expect(w.players[b.side]!.out).toBe(false); expect(b.band).toBeNull(); expect(b.next).toBeGreaterThan(w.tick); b.next = 0; run(s, 40); expect(b.band).not.toBeNull();
  });
  it('leave a town across the sea alone, even when it is the closest', () => {
    const s = called(1), w = s.world, b = w.europe!.warband, band = b.band!; w.players[0]!.vis.fill(1); const far = island(w, false), home = landOf(w, band.y * w.size + band.x); expect(landOf(w, far.ty * w.size + far.tx)).not.toBe(home);
    // They stand on the strait, much closer to Sicily than to Rome.
    let toe = 0, bd = Infinity; for (let t = 0; t < w.size * w.size; t++) if (landOf(w, t) === home && !isBlocked(w, t)) { const d = (t % w.size - far.tx) ** 2 + (Math.floor(t / w.size) - far.ty) ** 2; if (d < bd) { bd = d; toe = t; } }
    const us = [...units(w, b.side)]; around(w, toe, us.length, b.side).forEach((t, i) => { us[i]!.x = (t % w.size) * ONE + ONE / 2; us[i]!.y = Math.floor(t / w.size) * ONE + ONE / 2; });
    while (w.tick < band.leave + 5) s.tick(); const refused: string[] = []; for (let i = 0; i < 600; i++) { s.tick(); for (const e of w.events) if (e.type === 'rejected' && e.owner === b.side) refused.push(e.reason); } expect(refused).toEqual([]);
  });
  it('do not gather for a Rome that lives only across the sea', () => {
    const s = europe(1), w = s.world, b = w.europe!.warband; w.players[0]!.vis.fill(1); const far = island(w, false); for (const x of [...buildings(w, 0)]) if (x !== far) removeEntity(w, x); b.next = 0; let told = 0; for (let i = 0; i < 60; i++) { s.tick(); told += w.events.filter(e => e.type === 'gathering').length; }
    expect(w.players[0]!.out).toBe(false); expect(told).toBe(0); expect(b.band).toBeNull(); expect(b.next).toBeGreaterThan(w.tick);
  });
  it('do not come for a Rome that has fallen', () => { const s = europe(1); defeat(s.world, 0); s.world.europe!.warband.next = 0; run(s, 60); expect(s.world.europe!.warband.band).toBeNull(); });
  it('a world saved while they march goes on in the same way, and replays', () => {
    const a = called(4); while (a.world.tick < a.world.europe!.warband.band!.leave + 200) a.tick(); const text = JSON.stringify(takeSnapshot(a.world, a.config, [])); a.restart(text); const m = readSnapshot(JSON.parse(text))!, b = new Sim(m.config, m); expect(b.hash()).toBe(a.hash());
    run(a, 1000); run(b, 1000); expect(b.hash()).toBe(a.hash()); expect(Sim.fromReplay(JSON.parse(JSON.stringify(a.replay()))).hash()).toBe(a.hash());
    const h = a.hash(); a.world.europe!.warband.next++; expect(a.hash()).not.toBe(h); a.world.europe!.warband.next--; a.world.europe!.rivals[3] = 9; expect(a.hash()).not.toBe(h);
  });
  it('a world saved before the peoples had rivals gets them on loading', () => {
    const a = europe(5); run(a, 300); const s = JSON.parse(JSON.stringify(takeSnapshot(a.world, a.config, []))); s.world.europe = { peoples: s.world.europe.peoples }; s.world.players.pop(); for (const p of s.world.players) { if (p.ai) delete p.ai.recall; p.side = p.side === 'rome' ? 'rome' : 'italic'; }
    const m = readSnapshot(s)!; expect(m).not.toBeNull(); const b = new Sim(m.config, m); expect(b.world.players.length).toBe(PEOPLES.length + 2); expect(b.world.players.map(p => p.side)).toEqual(a.world.players.map(p => p.side)); expect(b.world.europe!.rivals).toEqual(a.world.europe!.rivals); run(b, 200); expect(b.world.players.some(p => p.out)).toBe(false);
  });
});
