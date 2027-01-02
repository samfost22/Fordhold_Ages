import { describe, expect, it } from 'vitest';
import { BUILDINGS, MARKET } from '../src/sim/data';
import { bargain, deal, goldFor as gold, priceOf, WARES, type Ware } from '../src/sim/market';
import { hashWorld } from '../src/sim/math';
import { Sim } from '../src/sim/sim';
import { readSnapshot, takeSnapshot } from '../src/sim/snapshot';
import { ONE, type Building, type World } from '../src/sim/types';
import { addBuilding, addNode, addUnit, buildings, canPlace, isBlocked, removeEntity } from '../src/sim/world';
import { landOf } from '../src/sim/routes';
import { wealth } from '../src/sim/towns';
import { europe, field, forum, run, second, store } from './helpers';

function stall(w: World, near: Building, done = true): Building {
  for (let r = 5; r < 30; r++) for (let y = near.ty - r; y <= near.ty + r; y++) for (let x = near.tx - r; x <= near.tx + r; x++) if (Math.max(Math.abs(x - near.tx), Math.abs(y - near.ty)) === r && canPlace(w, 'market', x, y, near.owner, 1)) return addBuilding(w, 'market', near.owner, x, y, done);
  throw new Error('no room');
}
function town(p = 0): { s: Sim; w: World; f: Building; m: Building } { const s = europe(), w = s.world, f = forum(w, p); w.players[p]!.ai = null; Object.assign(store(f), { food: 2000, wood: 2000, gold: 2000, stone: 2000 }); const m = stall(w, f); w.tick = 1; return { s, w, f, m }; }
const goldFor = (price: number, buy: boolean): number => gold(price, buy, MARKET.spread);
const swap = (m: Building, ware: Ware, lots: number, buy: boolean) => ({ player: m.owner, type: 'swap' as const, market: m.id, ware, lots, buy });

describe('the Market', () => {
  it('stands only in the living Europe, from the Village on', () => { expect(canPlace(field(3).world, 'market', 30, 30, 0)).toBe(false); expect(BUILDINGS.market.level).toBe(1); const { w, m } = town(); expect(m.complete).toBe(true); expect(w.players[0]!.level).toBe(1); });
  it('gives exactly the gold it shows, and moves the price with every 100', () => {
    const { s, w, f, m } = town(), d = deal(w, 0, store(f), 'food', 3, false); expect(d).toEqual({ lots: 3, gold: 80 + 76 + 73, price: 88 });
    s.tick([swap(m, 'food', 3, false)]); expect(store(f)).toEqual({ food: 1700, wood: 2000, gold: 2000 + d.gold, stone: 2000 }); expect(priceOf(w, 0, 'food')).toBe(88); expect(priceOf(w, 0, 'wood')).toBe(100); expect(w.events).toContainEqual({ type: 'swapped', owner: 0, ware: 'food', goods: 300, gold: d.gold, buy: false });
    const b = deal(w, 0, store(f), 'stone', 2, true); expect(b.gold).toBe(120 + 125); s.tick([swap(m, 'stone', 2, true)]); expect(store(f).stone).toBe(2200); expect(store(f).gold).toBe(2000 + d.gold - b.gold); expect(priceOf(w, 0, 'stone')).toBe(108);
  });
  it('stays within its limits however much is swapped', () => { const { s, w, f, m } = town(); Object.assign(store(f), { food: 90000, gold: 90000 }); for (let i = 0; i < 4; i++) s.tick([swap(m, 'food', 20, false), swap(m, 'wood', 20, true)]); expect(priceOf(w, 0, 'food')).toBe(MARKET.least); expect(priceOf(w, 0, 'wood')).toBe(MARKET.most); });
  it('swaps what is there and says so if that is nothing', () => {
    const { s, f, m, w } = town(); Object.assign(store(f), { food: 250, gold: 130 }); s.tick([swap(m, 'food', 5, false)]); expect(store(f)).toMatchObject({ food: 50, gold: 130 + 80 + 76 }); s.tick([swap(m, 'food', 1, false)]); expect(w.events).toContainEqual({ type: 'rejected', owner: 0, reason: 'Not enough food' }); expect(store(f).food).toBe(50);
    store(f).gold = 119; s.tick([swap(m, 'stone', 1, true)]); expect(store(f)).toMatchObject({ gold: 119, stone: 2000 }); store(f).gold = 120; s.tick([swap(m, 'stone', 9, true)]); expect(store(f)).toMatchObject({ gold: 0, stone: 2100 });
  });
  it('takes the goods of its own town only, and all Markets of a side share a price', () => {
    const { s, w, f, m } = town(), g = second(w), n = stall(w, g); Object.assign(store(g), { food: 500, gold: 0 }); s.tick([swap(n, 'food', 2, false)]); expect(store(g)).toMatchObject({ food: 300, gold: 156 }); expect(store(f)).toMatchObject({ food: 2000, gold: 2000 }); expect(deal(w, 0, store(f), 'food', 1, false).gold).toBe(goldFor(92, false)); expect(m.id).not.toBe(n.id);
    const o = forum(w, 3); w.players[3]!.ai = null; Object.assign(store(o), { food: 500 }); s.tick([swap(stall(w, o), 'food', 4, false)]); expect([0, 1, 2, 3, 4].map(p => priceOf(w, p, 'food'))).toEqual([92, 100, 100, 84, 100]);
  });
  it('comes back to normal within a few minutes, from above and below', () => { const { s, w, m } = town(); s.tick([swap(m, 'food', 5, false), swap(m, 'wood', 5, true)]); run(s, 10 * MARKET.settle); expect([priceOf(w, 0, 'food'), priceOf(w, 0, 'wood')]).toEqual([90, 110]); run(s, 15 * MARKET.settle); expect([priceOf(w, 0, 'food'), priceOf(w, 0, 'wood')]).toEqual([100, 100]); });
  it('never pays for swapping to and fro, at any price', () => {
    for (let p = MARKET.least; p <= MARKET.most; p++) { expect(goldFor(Math.max(MARKET.least, p - MARKET.step), true), `sell at ${p}`).toBeGreaterThan(goldFor(p, false)); expect(goldFor(p, true), `buy at ${p}`).toBeGreaterThan(goldFor(Math.min(MARKET.most, p + MARKET.step), false)); }
  });
  it('makes nobody rich who swaps at random for hours and waits for good prices', () => {
    const { w, f } = town(); let seed = 7; const rnd = (n: number): number => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    for (let round = 0; round < 20; round++) {
      const s = { ...store(f), gold: 100000, food: 100000 }, prices = w.europe!.prices[0]!; prices[0] = MARKET.normal; let held = 0;
      const go = (buy: boolean, lots: number): void => { const d = deal(w, 0, s, 'food', lots, buy); s.gold += buy ? -d.gold : d.gold; held += buy ? d.lots : -d.lots; prices[0] = d.price; };
      for (let i = 0; i < 400; i++) { const k = rnd(5); if (k < 2) go(prices[0]! < MARKET.normal ? k === 0 : k !== 0, 1 + rnd(12)); else for (let t = rnd(30); t > 0; t--) prices[0] = prices[0]! + Math.sign(MARKET.normal - prices[0]!); }
      while (held !== 0) go(held < 0, Math.abs(held)); expect(s.gold).toBeLessThan(100000);
    }
  });
  it('refuses orders that make no sense', () => {
    const { s, w, f, m } = town(), before = { ...store(f) }, bad = (c: object): void => { s.tick([{ ...swap(m, 'food', 1, false), ...c } as never]); expect(store(f)).toEqual(before); expect(priceOf(w, 0, 'food')).toBe(100); };
    bad({ ware: 'gold' }); bad({ ware: '__proto__' }); bad({ lots: 0 }); bad({ lots: -3 }); bad({ lots: 1.5 }); bad({ lots: NaN }); bad({ player: 1 }); bad({ market: f.id }); m.complete = false; bad({}); m.complete = true;
    s.tick([swap(m, 'food', 1e9, false)]); expect(store(f).food).toBe(0);
  });
  it('changes goods into gold and nothing else', () => { const { s, w, f, m } = town(), had = wealth(w, 0), rest = wealth(w, 3); s.tick([swap(m, 'wood', 4, false)]); const now = wealth(w, 0); expect(now).toEqual({ ...had, wood: had.wood - 400, gold: had.gold + 80 + 76 + 73 + 70 }); expect(store(f).wood).toBe(1600); expect(wealth(w, 3)).toEqual(rest); });
  it('is part of the hash and of a save, and damaged prices are refused', () => {
    const { s, w, m } = town(); s.tick([swap(m, 'food', 5, false)]); for (let i = 0; i < 3; i++) { const h = hashWorld(w), row = w.europe!.prices[4]!; row[i]!++; expect(hashWorld(w)).not.toBe(h); row[i]!--; expect(hashWorld(w)).toBe(h); }
    const save = JSON.parse(JSON.stringify(takeSnapshot(w, s.config, []))), r = readSnapshot(save)!, b = new Sim(r.config, r); expect(b.hash()).toBe(s.hash()); run(s, 500); run(b, 500); expect(b.hash()).toBe(s.hash()); expect(priceOf(b.world, 0, 'food')).toBeGreaterThan(80);
    const hurt = (f: (p: unknown[][]) => void): unknown => { const c = structuredClone(save); f(c.world.europe.prices); return readSnapshot(c); }; expect(hurt(() => {})).not.toBe(null); expect(hurt(p => { p[0]![0] = 5; })).toBe(null); expect(hurt(p => { p[0]![1] = 1e9; })).toBe(null); expect(hurt(p => { p[2]![1] = '100'; })).toBe(null); expect(hurt(p => { p.pop(); })).toBe(null); expect(hurt(p => { p[1]!.pop(); })).toBe(null); expect(hurt(p => { p[1]![0] = 80.5; })).toBe(null);
    delete save.world.europe.prices; const old = readSnapshot(save)!; expect(old.world.europe!.prices).toHaveLength(w.players.length); expect(old.world.europe!.prices[0]).toEqual(WARES.map(() => MARKET.normal));
  });
});
/** A people led by the computer whose land has nothing left to gather. */
function barren(): { s: Sim; w: World; p: number; f: Building } {
  const s = new Sim({ seed: 2, ai: Array(12).fill(true), europe: true, difficulty: 1 }), w = s.world, p = 3, f = forum(w, p); w.truceUntil = 1e9;
  for (const e of [...w.entities.values()]) if (e.kind === 'node' && Math.abs(e.tx - f.tx) < 50 && Math.abs(e.ty - f.ty) < 50) { w.entities.delete(e.id); w.occupancy[e.ty * w.size + e.tx] = 0; } return { s, w, p, f };
}
describe('computer sides and the Market', () => {
  it('buy what they lack, sell what they have too much of, and otherwise leave it alone', () => {
    const { w } = town(), want = { food: 300, wood: 200, gold: 100, stone: 0 }, b = (food: number, wood: number, gold: number, stone: number) => bargain(w, 0, { food, wood, gold, stone }, want);
    expect(b(300, 200, 100, 0)).toBe(null); expect(b(450, 350, 400, 100)).toBe(null); expect(b(300, 50, 400, 0)).toEqual({ ware: 'wood', lots: 2, buy: true }); expect(b(300, 50, 150, 0)).toBe(null);
    expect(b(900, 50, 100, 0)).toEqual({ ware: 'food', lots: 5, buy: false }); expect(b(600, 200, 0, 0)).toEqual({ ware: 'food', lots: 2, buy: false }); expect(b(1300, 200, 500, 0)).toMatchObject({ ware: 'food', buy: false });
    w.europe!.prices[0]![1] = MARKET.dear + 1; expect(b(300, 50, 900, 0)).toBe(null); w.europe!.prices[0]![0] = MARKET.cheap - 1; expect(b(1100, 200, 0, 0)).toBe(null); expect(b(3000, 200, 100, 0)).toBe(null); expect(b(3000, 200, 0, 0), 'a heap is sold at any price where gold is short').toMatchObject({ ware: 'food', buy: false }); expect(bargain(w, 0, { food: 300, wood: 50, gold: 900, stone: 0 }, want, true)).toMatchObject({ ware: "wood", buy: true }); expect(bargain(w, 0, { food: 3000, wood: 50, gold: 0, stone: 0 }, want, true)).toMatchObject({ ware: 'food', buy: false });
  });
  it('send villagers without work to new fields', () => {
    const { s, w, p, f } = barren();
    stall(w, f); Object.assign(store(f), { food: 3000, wood: 300, gold: 300, stone: 200 }); run(s, 9000); const vills = [...w.actors.values()].filter(e => e.kind === 'unit' && e.owner === p && e.type === 'villager'), idle = vills.filter(e => e.kind === 'unit' && !e.order), farms = [...buildings(w, p)].filter(b => b.type === 'farm').length;
    expect(vills.length).toBeGreaterThan(12); expect(farms).toBeGreaterThan(5); expect(idle.length).toBeLessThan(5);
  }, 60000);
  it('get out of ruin: without wood, soldiers or a Castra, a Market leads back to fields', () => {
    const { s, w, p, f } = barren(); Object.assign(store(f), { food: 900, wood: 5, gold: 0, stone: 0 }); for (let i = 0; i < 10; i++) addUnit(w, 'villager', p, (f.tx + 1 + (i % 5)) * ONE, (f.ty + 5) * ONE); run(s, 7000);
    const done = (t: string): number => [...buildings(w, p)].filter(b => b.type === t && b.complete).length; expect(done('market')).toBe(1); expect(done('farm')).toBeGreaterThan(2);
  }, 60000);
  it('save for a new Castra after the last one burned down, before fields and towers', () => {
    const { s, w, p, f } = barren(); stall(w, f); w.players[p]!.stats.lost = 3; Object.assign(store(f), { food: 4000, wood: 20, gold: 0, stone: 20 }); for (let i = 0; i < 14; i++) addUnit(w, 'villager', p, (f.tx + 1 + (i % 6)) * ONE, (f.ty + 5) * ONE);
    const has = (t: string): number => [...buildings(w, p)].filter(b => b.type === t).length, before = has('farm'); let at = 0; for (let i = 1; i <= 5000 && !at; i++) { s.tick(); if (has('barracks')) at = i; } expect(at, 'no Castra').toBeGreaterThan(0); expect(has('tower')).toBe(0); expect(has('farm')).toBeLessThanOrEqual(before);
  }, 60000);
  it('build no towers while people wait for work, nor while the Castra is gone', () => {
    for (const gone of [false, true]) {
      const { s, w, p, f } = barren(); stall(w, f); w.players[p]!.level = 2; w.players[p]!.stats.lost = 3; const put = (t: 'farm' | 'barracks', n: number): void => { for (let r = 6; r < 30 && n; r++) for (let y = f.ty - r; y <= f.ty + r; y++) for (let x = f.tx - r; x <= f.tx + r; x++) if (n && canPlace(w, t, x, y, p, 1)) { addBuilding(w, t, p, x, y, true); n--; } expect(n).toBe(0); };
      if (gone) put('farm', 14); else { put('barracks', 1); for (const t of ['stable', 'temple'] as const) addBuilding(w, t, p, 20 + (t === 'temple' ? 6 : 0), 20, true); } for (let i = 0; i < 20; i++) addUnit(w, 'villager', p, (f.tx + 1 + (i % 6)) * ONE, (f.ty + 5) * ONE);
      for (let i = 0; i < 1500; i++) { if (i % 20 === 0) Object.assign(store(f), { food: 900, wood: 100, gold: 0, stone: 400 }); s.tick(); } expect([...buildings(w, p)].filter(b => b.type === 'tower').length, `Castra gone: ${gone}`).toBe(0);
      if (gone) { w.europe!.prices[p]![1] = MARKET.dear + 40; Object.assign(store(f), { food: 900, wood: 0, gold: 900, stone: 400 }); let bought = 0; for (let i = 0; i < 200; i++) { s.tick(); for (const e of w.events) if (e.type === 'swapped' && e.owner === p && e.ware === 'wood' && e.buy) bought += e.goods; } expect(bought, 'pays any price for a Castra').toBeGreaterThan(0); }
    }
  }, 60000);
  it('find room for a new Castra on crowded land', () => {
    const { s, w, p, f } = barren(); stall(w, f); w.players[p]!.level = 2; let left = 0; const open: [number, number][] = [];
    for (let y = f.ty - 29; y <= f.ty + 30; y++) for (let x = f.tx - 29; x <= f.tx + 30; x++) if (canPlace(w, 'barracks', x, y, p, 1)) open.push([x, y]); const [X, Y] = open[Math.floor(open.length / 3)]!;
    for (const [x, y] of open) if (Math.max(Math.abs(x - X), Math.abs(y - Y)) > 5 && canPlace(w, 'farm', x, y, p, 0)) { addBuilding(w, 'farm', p, x, y, true); left++; } expect(left).toBeGreaterThan(20);
    for (let i = 0; i < 14; i++) addUnit(w, 'villager', p, (f.tx + 1 + (i % 6)) * ONE, (f.ty + 5) * ONE); Object.assign(store(f), { food: 900, wood: 900, gold: 300, stone: 300 }); run(s, 300); expect([...buildings(w, p)].some(b => b.type === 'barracks')).toBe(true);
  }, 60000);
  it('send no more people to a field than it has places', () => {
    const { s, w, p, f } = barren(); stall(w, f); for (let r = 5, n = 0; n < 1; r++) for (let x = f.tx - r; x <= f.tx + r && !n; x++) if (canPlace(w, 'farm', x, f.ty + r, p, 0)) { addBuilding(w, 'farm', p, x, f.ty + r, true); n++; }
    for (let i = 0; i < 20; i++) addUnit(w, 'villager', p, (f.tx + 1 + (i % 6)) * ONE, (f.ty + 5) * ONE); let refused = 0; for (let i = 0; i < 600; i++) { s.tick(); for (const e of w.events) if (e.type === 'rejected' && e.reason.startsWith('That field')) refused++; } expect(refused).toBe(0);
  }, 60000);
  it('keep gold for the next field while people wait for work', () => {
    const { s, w, p, f } = barren(); stall(w, f); const c = [...Array(12)].map((_, i) => addUnit(w, 'villager', p, (f.tx + 1 + (i % 6)) * ONE, (f.ty + 5) * ONE)); expect(c).toHaveLength(12); Object.assign(store(f), { food: 600, wood: 0, gold: 125, stone: 0 }); run(s, 300); expect(store(f).wood + [...buildings(w, p)].filter(b => b.type === 'farm').length * 60).toBeGreaterThanOrEqual(100);
  }, 60000);
  it('pay for fields before soldiers while many wait, and get out of poverty', () => {
    const { s, w, p, f } = barren(); stall(w, f); w.players[p]!.level = 2; const put = (t: 'farm' | 'barracks' | 'house' | 'stable' | 'temple' | 'mill', n: number): void => { for (let r = 5; r < 30 && n; r++) for (let y = f.ty - r; y <= f.ty + r; y++) for (let x = f.tx - r; x <= f.tx + r; x++) if (n && canPlace(w, t, x, y, p, 1)) { addBuilding(w, t, p, x, y, true); n--; } expect(n).toBe(0); };
    put('farm', 5); for (const t of ['barracks', 'stable', 'temple', 'mill'] as const) put(t, 1); put('house', 12); for (let i = 0; i < 40; i++) addUnit(w, 'villager', p, (f.tx + 1 + (i % 6)) * ONE, (f.ty + 5) * ONE);
    Object.assign(store(f), { food: 430, wood: 20, gold: 130, stone: 190 }); const farms = (): number => [...buildings(w, p)].filter(b => b.type === 'farm' && b.complete).length; run(s, 4800); expect(farms()).toBeGreaterThanOrEqual(12);
  }, 60000);
  it('sell their last reserves for a new Castra, and lay out fields beside it', () => {
    const start = (goods: object, market: boolean): { s: Sim; w: World; p: number; has: (t: string) => number } => { const { s, w, p, f } = barren(); if (market) stall(w, f); w.players[p]!.stats.lost = 3; for (let i = 0; i < 40; i++) addUnit(w, 'villager', p, (f.tx + 1 + (i % 6)) * ONE, (f.ty + 5) * ONE); Object.assign(store(f), goods); return { s, w, p, has: t => [...buildings(w, p)].filter(b => b.type === t).length }; };
    const a = start({ food: 440, wood: 145, gold: 110, stone: 22 }, true); for (let i = 0; i < 400 && !a.has('barracks'); i++) a.s.tick(); expect(a.has('barracks'), 'buys the stone that is missing').toBe(1);
    for (const [wood, fields] of [[190, 0], [320, 1]] as const) { const b = start({ food: 900, wood, gold: 0, stone: 0 }, false); run(b.s, 160); expect(b.has('farm'), `${wood} wood`).toBe(fields); }
  }, 60000);
  it('lay out fields while there is still wood to spare and nobody waits', () => {
    const { s, w, p, f } = barren(); stall(w, f); for (let i = 0; i < 36; i++) addUnit(w, 'villager', p, (f.tx + 1 + (i % 6)) * ONE, (f.ty + 5 + (i >> 3)) * ONE); let trees = 0;
    for (let y = f.ty - 9; y < f.ty + 14; y += 3) for (let x = f.tx - 12; x < f.tx - 6; x += 3) if (!isBlocked(w, y * w.size + x)) { addNode(w, 'tree', x, y).amount = 1e6; trees++; } expect(trees).toBeGreaterThan(5);
    let idle = 0; for (let i = 0; i < 6000; i++) { store(f).wood = 900; store(f).food = 900; s.tick([]); if (i > 200 && i % 100 === 0) idle = Math.max(idle, [...w.actors.values()].filter(e => e.kind === 'unit' && e.owner === p && e.type === 'villager' && !e.order).length); }
    expect(idle).toBeLessThan(2); expect([...buildings(w, p)].filter(b => b.type === 'farm').length).toBeGreaterThanOrEqual(13);
  }, 60000);
  it('fetch people without work from far away to a field that is free', () => {
    const { s, w, p, f } = barren(); stall(w, f); for (let r = 5, n = 0; n < 1; r++) for (let x = f.tx - r; x <= f.tx + r && !n; x++) if (canPlace(w, 'farm', x, f.ty + r, p, 0)) { addBuilding(w, 'farm', p, x, f.ty + r, true); n++; }
    for (const e of [...w.actors.values()]) if (e.kind === 'unit' && e.owner === p) removeEntity(w, e); Object.assign(store(f), { food: 0, wood: 0, gold: 0, stone: 0 }); const far: [number, number][] = [];
    for (let d = 25; d < 32; d++) for (let y = f.ty - d; y <= f.ty + d; y++) for (let x = f.tx - d; x <= f.tx + d; x += Math.abs(y - f.ty) === d ? 1 : 2 * d) if (!isBlocked(w, y * w.size + x) && landOf(w, y * w.size + x) === landOf(w, (f.ty + 4) * w.size + f.tx + 1)) far.push([x, y]);
    const us = far.slice(0, 2).map(([x, y]) => addUnit(w, 'villager', p, x * ONE + 512, y * ONE + 512)); expect(us).toHaveLength(2); run(s, 200); expect(us.map(u => u.order?.kind)).toEqual(['gather', 'gather']);
  }, 60000);
  it('put up a Market early on, all of them', () => {
    const s = new Sim({ seed: 2, ai: Array(12).fill(true), europe: true, difficulty: 1 }), w = s.world; run(s, 7800); const without = w.players.map((_, p) => p).filter(p => w.players[p]!.ai && ![...buildings(w, p)].some(b => b.type === 'market')); expect(without.filter(p => p !== w.europe!.warband.side).length, `without: ${without}`).toBe(0);
  }, 60000);
});
