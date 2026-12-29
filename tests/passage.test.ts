import { describe, expect, it } from 'vitest';
import { crossingTime, dangers, passage, waters } from '../src/client/realm';
import { UNITS } from '../src/sim/data';
import { ashore, landOf, wayOf } from '../src/sim/routes';
import type { Building, World } from '../src/sim/types';
import { addBuilding, isBlocked, isSea, removeEntity } from '../src/sim/world';
import { goods, store } from './helpers';
import { FULL, SICILY, go, idle, island, people, port, until } from './port';

const door = (w: World, b: Building): number => (b.ty + 2) * w.size + b.tx + 2, yes = (): boolean => true, near = (w: World, t: number): boolean => [0, 1, -1, w.size, -w.size].some(d => isSea(w, t + d));

describe('what a person is told about a way over the sea', () => {
  it('it leads over land, sea and land, and starts and ends where they do', () => {
    const { w, rome } = port(), to = island(w, true), p = passage(w, 0, door(w, rome), door(w, to))!; expect(p.sea).toBe(true); expect(p.way[0]).toBe(door(w, rome)); expect(p.way.at(-1)).toBe(door(w, to)); expect(p.parts[1].slice(1, -1).every(t => isSea(w, t))).toBe(true); expect(p.parts[0].every(t => landOf(w, t) === landOf(w, door(w, rome)))).toBe(true); expect(p.ships).toBe(1); expect(p.fetch).not.toBeNull();
    expect(passage(w, 0, door(w, rome), door(w, rome) + 8 * w.size)?.sea).toBe(false);
  });
  it('ships sail straight on over open water, never over land', () => {
    const { w, rome } = port(), to = island(w, true), N = w.size, sea = passage(w, 0, door(w, rome), door(w, to))!.parts[1], step = (a: number, b: number): number => Math.max(Math.abs((a % N) - (b % N)), Math.abs(Math.floor(a / N) - Math.floor(b / N))); let long = 0; for (let i = 1; i < sea.length; i++) long += step(sea[i - 1]!, sea[i]!); expect(long).toBeLessThanOrEqual(step(sea[0]!, sea.at(-1)!) + 8);
    for (const [a, b] of [[SICILY, [330, 340]], [[307, 315], [393, 349]]] as const) { const at = (q: readonly [number, number] | readonly number[]): number | null => ashore(w, null, q[0]!, q[1]!, 12, true), x = at(a), y = at(b); if (x === null || y === null) continue; const way = wayOf(w, x, y, true)!; for (let i = 1; i < way.length; i++) { const n = step(way[i - 1]!, way[i]!); for (let k = 0; k <= n; k++) { const f = n ? k / n : 0, t = Math.round(Math.floor(way[i - 1]! / N) * (1 - f) + Math.floor(way[i]! / N) * f) * N + Math.round((way[i - 1]! % N) * (1 - f) + (way[i]! % N) * f); expect(near(w, t)).toBe(true); } } }
  });
  it('the time given is about what it takes, for people with one trip and with two, and for goods', () => {
    for (const n of [10, FULL + 10]) { const { s, w, rome } = port(), to = island(w, true), p = passage(w, 0, door(w, rome), door(w, to))!, told = crossingTime(p, { militia: n }), us = people(w, rome, n), t = w.tick; s.tick([go(us, [to.tx + 2, to.ty + 7])]); until(s, idle(w), 20000); const took = (w.tick - t) / 20; expect(told.trips).toBe(n > FULL ? 2 : 1); expect(told.seconds / took).toBeGreaterThan(0.7); expect(told.seconds / took).toBeLessThan(1.4); }
    const { s, w, rome } = port(), to = island(w, true), told = crossingTime(passage(w, 0, door(w, rome), door(w, to))!, null, 2000), t = w.tick; s.tick([{ player: 0, type: 'send', from: rome.id, to: to.id, goods: goods(2000) }]); until(s, () => store(to).food === 2000, 9000); expect(told.trips).toBe(Math.ceil(2000 / UNITS.transport.hold!)); expect(told.seconds / ((w.tick - t) / 20)).toBeGreaterThan(0.7); expect(told.seconds / ((w.tick - t) / 20)).toBeLessThan(1.4);
  });
  it('it is called safe only if nobody known shoots at it, and what nobody sees is not given away', () => {
    const { w, rome, ships: [ship] } = port(), to = island(w, true), p = passage(w, 0, door(w, rome), door(w, to))!, sea = p.parts[1]; expect(dangers(w, 0, p, yes)).toEqual({ bad: false, text: 'No danger in sight' });
    let spot = -1; for (const t of sea) for (let j = -4; j <= 4 && spot < 0; j++) for (let i = -4; i <= 4; i++) if (!isBlocked(w, t + j * w.size + i)) { spot = t + j * w.size + i; break; } const tower = addBuilding(w, 'tower', 4, spot % w.size, Math.floor(spot / w.size), true);
    expect(waters(w, 0, sea, yes)).toEqual({ bad: true, text: 'Passes in range of the Greeks' }); expect(waters(w, 0, sea, () => false).bad).toBe(false); expect(dangers(w, 0, p, yes).bad).toBe(true); removeEntity(w, tower); w.players[0]!.vis[sea[sea.length >> 1]!] = 0; expect(dangers(w, 0, p, yes).text).toBe('Leads over waters nobody has seen');
    ship!.order = { kind: 'move', x: 1, y: 1, aggressive: false }; w.tick++; expect(passage(w, 0, door(w, rome), door(w, to))!.fetch).toBeNull();
  });
});
