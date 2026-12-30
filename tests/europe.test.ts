import { describe, expect, it } from 'vitest';
import { WARBAND } from '../src/sim/data';
import { GATHERINGS } from '../src/sim/europeMap';
import { around } from '../src/sim/ranks';
import { clearings, PEOPLES, sideName, trails } from '../src/sim/europe';
import { close, footway } from '../src/sim/routes';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { nearestNode } from '../src/sim/systems/gathering';
import type { Command } from '../src/sim/commands';
import { ONE, Terrain, type World } from '../src/sim/types';
import { addNode, addUnit, buildings, canPlace, defeat, isBlocked, tileOf, units } from '../src/sim/world';

const europe = (seed: number, rome = false): Sim => new Sim({ seed, ai: [rome, ...PEOPLES.map(() => true)], europe: true });
const run = (s: Sim, n: number): void => { for (let i = 0; i < n; i++) s.tick(); };
const gate = (w: World, p: number): number => { const f = [...buildings(w, p)].find(b => b.type === 'townCenter')!; return (f.ty + 4) * w.size + f.tx + 1; };
/** Steps on foot from `from` to every tile up to `far`, round trees and buildings. */
function steps(w: World, from: number, far = Infinity): Map<number, number> { const d = new Map([[from, 0]]), N = w.size; for (const [t, k] of d) if (k < far) for (const to of [t + 1, t - 1, t + N, t - N]) if (!d.has(to) && !isBlocked(w, to)) d.set(to, k + 1); return d; }

describe('the map of Europe', { timeout: 60000 }, () => {
  for (const part of [0, 1]) it(`every town can be reached on foot and has all it needs nearby, worlds ${part * 25} to ${part * 25 + 24}`, () => {
    for (let seed = part * 25; seed < part * 25 + 25; seed++) {
      const w = europe(seed).world, all = steps(w, gate(w, 0)), N = w.size;
      expect(w.players.length).toBe(PEOPLES.length + 2); for (const [x, y] of GATHERINGS) { expect(all.has(y * N + x), `world ${seed}, Gauls at ${x},${y}`).toBe(true); expect(around(w, y * N + x, WARBAND.most, PEOPLES.length + 1).length).toBeGreaterThanOrEqual(WARBAND.most); }
      for (let p = 0; p <= PEOPLES.length; p++) {
        expect(all.has(gate(w, p)), `world ${seed}, ${sideName(w, p)}`).toBe(sideName(w, p) !== 'Carthaginians'); // Nobody walks to Africa.
        const near = steps(w, gate(w, p), 24), found = new Set<string>(); for (const t of near.keys()) for (const to of [t + 1, t - 1, t + N, t - N]) { const e = w.entities.get(w.occupancy[to]!); if (e?.kind === 'node' && e.type !== 'grain') found.add(e.type); }
        expect([...found].sort(), `world ${seed}, ${sideName(w, p)}`).toEqual(['berries', 'goldVein', 'stoneOutcrop', 'tree']);
      }
    }
  });
  it('no mine on the mainland is shut in by trees, and towns keep their distance', () => {
    for (const seed of [3, 4, 5]) {
      const w = europe(seed).world, all = steps(w, gate(w, 0)), N = w.size; let shut = 0;
      for (const e of w.entities.values()) if (e.kind === 'node' && e.type === 'goldVein' && footway(w, gate(w, 0), e.ty * N + e.tx) !== null) { const t = e.ty * N + e.tx; if (![t + 1, t - 1, t + N, t - N].some(q => all.has(q) || w.entities.get(w.occupancy[q]!)?.type === 'goldVein')) shut++; }
      expect(shut).toBe(0); const at = [...buildings(w)]; for (const a of at) for (const b of at) if (a.id < b.id) expect(Math.max(Math.abs(a.tx - b.tx), Math.abs(a.ty - b.ty))).toBeGreaterThan(17);
    }
  });
  it('cuts a way to a town and to a mine that trees have closed off', () => {
    const w = europe(6).world, N = w.size, ring = (x0: number, y0: number, x1: number, y1: number): void => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if ((x === x0 || x === x1 || y === y0 || y === y1) && !isBlocked(w, y * N + x)) addNode(w, 'tree', x, y); };
    const towns = [...buildings(w)].map((b): [number, number] => [b.tx, b.ty]), [x, y] = towns[2]!; ring(x - 3, y - 3, x + 7, y + 7); expect(steps(w, gate(w, 0)).has(gate(w, 2))).toBe(false); trails(w, towns); expect(steps(w, gate(w, 0)).has(gate(w, 2))).toBe(true);
    const [t] = [...steps(w, gate(w, 0), 12)].filter(([q]) => [0, 1, 2, 3, 4].every(j => [0, 1, 2, 3, 4].every(i => !isBlocked(w, q + (j - 2) * N + i - 2)))).at(-1)!, mx = t % N, my = Math.floor(t / N); addNode(w, 'goldVein', mx, my); ring(mx - 2, my - 2, mx + 2, my + 2);
    expect(steps(w, gate(w, 0)).has(t + 1)).toBe(false); clearings(w, gate(w, 0)); expect([t + 1, t - 1, t + N, t - N].some(q => steps(w, gate(w, 0)).has(q))).toBe(true);
  });
  it('mountains stop everyone, and an army finds the pass', () => {
    const s = europe(1), w = s.world, rock = w.terrain.findIndex((t, i) => t === Terrain.Rock && i > w.size); expect(isBlocked(w, rock)).toBe(true); expect(canPlace(w, 'wall', rock % w.size, Math.floor(rock / w.size), 1)).toBe(false);
    const from = gate(w, 5), us = Array.from({ length: 12 }, (_, i) => addUnit(w, 'militia', 0, ((from % w.size) + (i % 4)) * ONE + 512, (Math.floor(from / w.size) + 2 + (i >> 2)) * ONE + 512).id), foes = [...buildings(w), ...units(w)].filter(e => e.owner); for (const e of foes) { w.entities.delete(e.id); w.actors.delete(e.id); } w.sites.clear(); w.occupancy.forEach((id, i) => { if (id && !w.entities.has(id)) w.occupancy[i] = 0; });
    w.players.forEach((p, i) => { if (i) { p.ai = null; } }); const goal = gate(europe(1).world, 10), gx = goal % w.size, gy = Math.floor(goal / w.size);
    s.tick([{ player: 0, type: 'move', units: us, x: gx, y: gy, aggressive: false }]);
    for (let i = 0; i < 9000 && [...units(w, 0)].some(u => us.includes(u.id) && u.order); i++) { s.tick(); if (i % 50 === 0) for (const u of units(w, 0)) expect(w.terrain[tileOf(u.y) * w.size + tileOf(u.x)]).not.toBe(Terrain.Rock); }
    for (const u of units(w, 0)) if (us.includes(u.id)) expect(Math.hypot(tileOf(u.x) - gx, tileOf(u.y) - gy)).toBeLessThan(8);
  });
  it('nobody walks round a river for the tree on the other bank', () => {
    const w = europe(2).world, N = w.size; let checked = 0;
    for (let y = 40; y < N - 40 && checked < 5; y += 3) for (let x = 40; x < N - 40 && checked < 5; x++) {
      const row = [0, 1, 2, 3, 4, 5].map(i => y * N + x + i); if (w.terrain[row[0]!] !== Terrain.Grass || w.terrain[row[5]!] !== Terrain.Grass || !row.slice(1, 5).some(t => w.terrain[t] === Terrain.Water) || close(w, row[0]!, row[5]!) || row.some(t => w.occupancy[t])) continue;
      const n = addNode(w, 'tree', x + 5, y), u = addUnit(w, 'villager', 1, x * ONE + 512, y * ONE + 512); expect(nearestNode(w, u, 'wood')?.id).not.toBe(n.id); checked++;
    }
    expect(checked).toBe(5);
  });
});

describe('a world that goes on', { timeout: 60000 }, () => {
  it('continues from a save exactly as if it had never stopped, and replays from there', () => {
    const a = europe(7, true); const go: Command = { player: 0, type: 'move', units: [[...units(a.world, 0)][0]!.id], x: 300, y: 300, aggressive: false }; run(a, 1200); a.tick([go]); run(a, 1200); const text = JSON.stringify(takeSnapshot(a.world, a.config, [])); expect(text.length).toBeLessThan(1e6); a.restart(text);
    const m = readSnapshot(JSON.parse(text))!, b = new Sim(m.config, m); expect(b.hash()).toBe(a.hash());
    a.tick([go]); b.tick([go]); run(a, 1500); run(b, 1500); expect(b.hash()).toBe(a.hash());
    expect(a.log.length).toBe(1); expect(Sim.fromReplay(JSON.parse(JSON.stringify(a.replay()))).hash()).toBe(a.hash());
  });
  it('refuses damaged saves', () => {
    const a = europe(8), whole = JSON.stringify(takeSnapshot(a.world, a.config, [])), spoil = (f: (s: any) => void): unknown => { const s = JSON.parse(whole); f(s); return s; }; expect(readSnapshot(JSON.parse(whole))).not.toBeNull();
    for (const f of [(s: any) => { s.world.terrain = s.world.terrain.slice(0, -9); }, (s: any) => { s.world.terrain += '5A'; }, (s: any) => { s.world.terrain = 'zzzzzzzA' + s.world.terrain; }, (s: any) => { s.world.nodes.pop(); }, (s: any) => { s.world.nodes[2] = 1e9; }, (s: any) => { s.world.nodes[1] = 9; }, (s: any) => { s.world.players[0].supply = 'A'; }, (s: any) => { s.world.size = 1e6; }, (s: any) => { delete s.world.players; }, (s: any) => { s.version = 4; }]) expect(readSnapshot(spoil(f)), String(f)).toBeNull();
  });
  it('does not end when every rival has fallen', () => {
    const s = europe(9); for (let p = 1; p < 11; p++) defeat(s.world, p); expect(s.world.winner).toBeNull(); const t = s.world.tick; s.tick(); expect(s.world.tick).toBe(t + 1);
  });
  it('hides Europe at first and tells the peoples apart', () => {
    const w = europe(10).world; expect(w.players[0]!.vis.filter(v => v).length).toBeLessThan(600); expect(new Set(w.players.map((_, p) => sideName(w, p))).size).toBe(PEOPLES.length + 2);
  });
});
