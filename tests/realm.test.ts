import { describe, expect, it } from 'vitest';
import type { Command } from '../src/sim/commands';
import { Flows, journey, promised, reports, safety, targetOf, townNear } from '../src/client/realm';
import { footway, wayOf } from '../src/sim/routes';
import type { SimEvent } from '../src/sim/types';
import { addBuilding, addUnit } from '../src/sim/world';
import { europe, forum, goods, mid, run, second, spot } from './helpers';

const flow = (town: number, amount: number, owner = 0): SimEvent => ({ type: 'flow', owner, town, resource: 'food', amount });
const door = (N: number, b: { tx: number; ty: number }): number => (b.ty + 2) * N + b.tx + 2;

describe('what the view of the empire tells', { timeout: 60000 }, () => {
  it('rates count the last minute only, for one town and one side, and wait until there is something to go by', () => {
    const f = new Flows(); f.reset(1000); f.note([flow(1, 10), flow(1, -4), flow(2, 50), flow(1, 99, 1)], 1000, 0); expect(f.rate(1, 1200)).toBe(null); expect(f.rate(1, 1600)!.food).toBe(12); expect(f.rate(1, 2100)!.food).toBe(7); expect(f.rate(1, 2200)!.food).toBe(0); f.note([flow(1, -7)], 2300, 0); expect(f.rate(1, 2400)!.food).toBe(-7);
  });
  it('the neediest town stands first: attack, then hunger, then missing goods', () => {
    const s = europe(), w = s.world, a = forum(w, 0), b = second(w, 40), c = addBuilding(w, 'townCenter', 0, ...spot(w, a, 75), true), f = new Flows(); f.reset(w.tick - 5000); a.town!.store = goods(900); b.town!.store = goods(20); c.town!.store = goods(500);
    const list = (q: Command[] = [], struck = new Set<number>()) => reports(w, 0, f, q, struck).towns; expect(list().map(r => r.need)).toEqual([0, 0, 0]); expect(list().map(r => r.town)).toEqual([a, b, c]);
    f.note([flow(b.id, -20)], w.tick, 0); expect(list()[0]).toMatchObject({ town: b, need: 2, what: 'Food for 1 min' }); b.town!.store.food = 0; expect(list()[0]!.what).toBe('No food left'); b.town!.store.food = 60; expect(list()[0]!.need).toBe(0);
    c.town!.keep = { soldiers: 1, goods: goods(0, 100) }; expect(list()[0]).toMatchObject({ town: c, need: 1, what: 'Lacks 1 soldier, 100 wood' }); b.town!.store.food = 0; expect(list().map(r => r.town)).toEqual([b, c, a]); expect(list([], new Set([a.id])).map(r => r.town)).toEqual([a, b, c]);
    addUnit(w, 'ram', 1, mid(c.tx), mid(c.ty + 7)); s.tick(); expect(list()[0]).toMatchObject({ town: c, need: 3, enemies: 1, what: '1 enemy at the gate' });
  });
  it('orders that wait while the game is paused are counted already', () => {
    const w = europe().world, a = forum(w, 0), b = second(w, 40), q: Command[] = [{ player: 0, type: 'send', from: a.id, to: b.id, goods: { food: 100 }, people: { villager: 2 } }, { player: 0, type: 'settle', from: a.id, tx: 1, ty: 1, goods: { wood: 50 }, people: { villager: 1 } }, { player: 0, type: 'keep', town: b.id, soldiers: 5, goods: { gold: 7 } }];
    expect(promised(w, q, a.id)).toEqual({ goods: goods(100, 450, 0, 200), people: { villager: 3 } }); expect(promised(w, q, b.id).people).toEqual({}); expect(targetOf(q, b)).toEqual({ soldiers: 5, goods: goods(0, 0, 7) }); expect(targetOf(q, a).soldiers).toBe(0);
  });
  it('a way is called safe only if nothing known speaks against it, and what nobody sees is not given away', () => {
    const s = europe(), w = s.world, a = forum(w, 0), b = second(w, 60), N = w.size, way = wayOf(w, door(N, a), door(N, b))!, t = way[way.length >> 1]!; w.players[0]!.vis.fill(1); const all = (): boolean => true, none = (): boolean => false; expect(safety(w, 0, way, none)).toEqual({ bad: false, text: 'No danger in sight' });
    w.players[0]!.vis[t] = 0; expect(safety(w, 0, way, none).text).toBe('Leads through land nobody has seen'); w.players[0]!.vis[t] = 1; addUnit(w, 'gaul', 1, mid((t % N) + 3), mid(Math.floor(t / N))); expect(safety(w, 0, way, none).bad).toBe(false); expect(safety(w, 0, way, all)).toMatchObject({ bad: true }); expect(safety(w, 0, way, all).text).toMatch(/^Soldiers of the .+ are on the way$/);
  });
  it('the time given for a journey is about what it takes', () => {
    const s = europe(), w = s.world, a = forum(w, 0), b = second(w, 45); w.players[0]!.vis.fill(1); const u = addUnit(w, 'villager', 0, mid(a.tx + 1), mid(a.ty + 5)), steps = footway(w, door(w.size, a), door(w.size, b))!;
    s.tick([{ player: 0, type: 'send', from: a.id, to: b.id, goods: {}, people: { villager: 1 } }]); let n = 0; while (u.order?.kind === 'move' && n < 4000) { run(s, 1); n++; } expect(journey(steps, ['villager'])).toBeGreaterThan((n / 20) * 0.7); expect(journey(steps, ['villager'])).toBeLessThan((n / 20) * 1.6); expect(journey(steps, ['villager', 'cart'])).toBeGreaterThan(journey(steps, ['villager']));
    expect(townNear(w, 0, mid(a.tx), mid(a.ty + 9))).toBe(a); expect(townNear(w, 0, mid(a.tx + 16), mid(a.ty), 10)).toBe(null);
  });
});
