import { RESOURCES, type Order, type Unit, type World } from './types';
/**
 * Determinism rules for src/sim:
 *  - positions are integers; only + - * / and Math.sqrt, floor, trunc, imul are used (all exact per IEEE-754 / spec)
 *  - no Math.random, Date, sin/cos/hypot/pow, whose results may differ between engines
 *  - iterate entities in id order (Map insertion order)
 */
export const isqrt = (n: number): number => Math.floor(Math.sqrt(n));
export const len = (dx: number, dy: number): number => isqrt(dx * dx + dy * dy);
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/** The 8 directions a unit can face, clockwise on the tile grid. */
export const HEADINGS: readonly (readonly [number, number])[] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
export function headingOf(dx: number, dy: number): number {
  const a = Math.abs(dx), b = Math.abs(dy), x = a * 5 < b * 2 ? 0 : Math.sign(dx), y = b * 5 < a * 2 ? 0 : Math.sign(dy);
  return HEADINGS.findIndex(h => h[0] === x && h[1] === y);
}

export function nextRandom(w: { rng: number }): number {
  w.rng = (w.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(w.rng ^ (w.rng >>> 15), 1 | w.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (t ^ (t >>> 14)) >>> 0;
}
export const randInt = (w: { rng: number }, n: number): number => nextRandom(w) % n;

export function valueNoise(seed: number): (x: number, y: number) => number {
  const h = (x: number, y: number): number => {
    let n = Math.imul((Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 974711)) | 0, 1274126177);
    n ^= n >>> 13; n = Math.imul(n, 1103515245);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  return (x, y) => {
    const a = Math.floor(x), b = Math.floor(y);
    let u = x - a, v = y - b;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    return (h(a, b) * (1 - u) + h(a + 1, b) * u) * (1 - v) + (h(a, b + 1) * (1 - u) + h(a + 1, b + 1) * u) * v;
  };
}

/**
 * FNV-1a over all state a later tick can read. New sim state must be added here: anything
 * unhashed desyncs silently and surfaces far from its cause.
 */
export function hashWorld(w: World): number {
  let h = 0x811c9dc5;
  const add = (n: number): void => { h = Math.imul(h ^ (n | 0), 0x01000193); };
  const text = (s: string): void => { for (let i = 0; i < s.length; i++) add(s.charCodeAt(i)); add(-1); };
  const order = (o: Order | null): void => {
    if (!o) return add(0);
    text(o.kind);
    switch (o.kind) {
      case 'move': add(o.x); add(o.y); add(o.aggressive ? 1 : 0); if (o.via) { add(o.via.x); add(o.via.y); add(o.via.near); } if (o.to !== undefined) add(o.to); break;
      case 'gather': add(o.target); text(o.resource); break;
      case 'return': text(o.resource); add(o.resume ?? -1); break;
      case 'build': add(o.target); break;
      case 'attack': add(o.target); order(o.resume); break;
      case 'heal': add(o.target); order(o.resume); break;
      case 'haul': add(o.to); break;
      case 'trade': add(o.home); add(o.away); add(o.back ? 1 : 0); add(o.wait); break;
      case 'board': add(o.ship); add(o.x); add(o.y); add(o.wait); break;
      case 'fetch': add(o.x); add(o.y); break;
      case 'land': add(o.x); add(o.y); add((o.aggressive ? 1 : 0) + (o.sorted ? 2 : 0)); add(o.at); add(o.beach); add(o.wait); break;
      case 'cross': add(o.x); add(o.y); add(o.land); add(o.sea); add(o.gx); add(o.gy); add(o.ship); add(o.wait); order(o.then); if (o.via) { add(o.via.x); add(o.via.y); add(o.via.near); } break;
      case 'ferry': add(o.land); add(o.sea); add(o.gx); add(o.gy); add(o.wait); break;
      case 'freight': add(o.from); add(o.to); add(o.at); add(o.found ? 1 : 0); add(o.wait); break;
      case 'patrol': add(o.x); add(o.y); add(o.ax); add(o.ay); add(o.back ? 1 : 0); break;
      case 'escort': add(o.ship); break;
      case 'rank': break;
    }
  };
  for (let i = 0; i < w.terrain.length; i++) add(w.terrain[i]! + w.roads[i]! * 4);
  add(w.size); add(w.tick); add(w.truceUntil); add(w.maxEra); add(w.rng); add(w.nextId); add(w.winner ?? -1);
  for (const p of w.players) {
    for (const r of RESOURCES) add(p.stock[r]);
    text(p.side); text([p.boons, p.known, p.lessons].join('/')); add(p.level); add(p.stats.lost); add(p.out ? 1 : 0); for (const t of p.techs) text(t); for (const t of p.auto.units) text(t); add(p.auto.villagers); add(p.auto.saving ? 1 : 0);
    if (p.ai) { add(p.ai.difficulty); add(p.ai.nextWave); add(p.ai.waves); add(p.ai.alarm?.x ?? -1); add(p.ai.alarm?.y ?? -1); add(p.ai.alarm?.tick ?? -1); add(p.ai.staging?.x ?? -1); add(p.ai.staging?.y ?? -1); add(p.ai.staging?.until ?? -1); add(p.ai.recall ?? -1); }
    for (let i = 0; i < p.supply.length; i++) add((p.vis[i] ?? 0) + p.supply[i]! * 4);
  }
  const person = (e: Unit): void => {
      add(e.owner); add(e.x); add(e.y); add(e.hp); add(e.cooldown); add(e.think); add(e.work); add(e.volley); add((e.hungry ? 1 : 0) + (e.shield ? 2 : 0) + e.heading * 4); text(e.state); order(e.order);
      if (e.block !== undefined) { add(e.block); add(e.slot!); }
      if (e.marines !== undefined) { add(e.marines); text(e.tactic ?? ''); } if (e.held) { add(e.held.by); add(e.held.until); }
      if (e.carry) { text(e.carry.resource); add(e.carry.amount); }
      if (e.load) for (const r of RESOURCES) add(e.load[r]);
      if (e.goal) { add(e.goal.x); add(e.goal.y); add(e.goal.size); }
      add(e.path.length); for (const t of e.path) add(t);
      if (e.aboard) for (const u of e.aboard) { add(u.id); text(u.type); person(u); }
  };
  for (const e of w.entities.values()) {
    add(e.id); text(e.type);
    if (e.kind === 'unit') person(e); else if (e.kind === 'building') {
      add(e.owner); add(e.tx); add(e.ty); add(e.hp); add(e.built); add(e.complete ? 1 : 0); add(e.cooldown); add(e.seenBy);
      for (const q of e.queue) { text(q.type); add(q.progress); }
      if (e.town) { add(e.town.place); add(e.town.wary); add(e.town.keep.soldiers); for (const r of RESOURCES) { add(e.town.store[r]); add(e.town.keep.goods[r]); } for (const c of e.town.quay ?? []) { add(c.to); add(c.found ? 1 : 0); add(c.wait); for (const r of RESOURCES) add(c.goods[r]); } }
      if (e.rally) { add(e.rally.x); add(e.rally.y); add(e.rally.target ?? -1); }
    } else { add(e.tx); add(e.ty); add(e.amount); }
  }
  for (const p of w.projectiles) { add(p.x); add(p.y); add(p.target); add(p.source); add(p.damage); add(p.age); add(p.life); text(p.look); }
  if (w.europe) { const { peoples, rivals, warband: { side, gap, next, band }, punic } = w.europe; text(peoples.join()); for (const r of rivals) add(r ?? -1); for (const g of w.europe.great) { text(g.type); add(g.id); } for (const row of w.europe.prices) for (const n of row) add(n); for (const n of [side, gap, next, ...(band ? [band.x, band.y, band.size, band.leave, band.until] : [])]) add(n); if (punic) { const v = punic.venture; for (const n of [punic.side, punic.war ?? -1, punic.gap, punic.next, punic.gone, punic.most, ...(v ? [v.kind === 'raid' ? 0 : 1, v.x, v.y, v.place, v.size, v.leave, v.until, v.sent ? 1 : 0] : [])]) add(n); } w.stumps.forEach((t, i) => { add(t); add(w.felled[i]!); }); }
  if (w.battle) {
    text(w.battle.id); add(w.battle.breaks[0]); add(w.battle.breaks[1]); add(w.battle.start[0]); add(w.battle.start[1]);
    for (const m of w.battle.minds) { add(m.step); add(m.due ?? -1); }
    for (const b of w.battle.blocks) { add(b.owner); text(b.lines.join()); add(b.files); add(b.gap); add(b.x); add(b.y); add(b.heading); text(b.mode); add(b.goal?.x ?? -1); add(b.goal?.y ?? -1); add(b.target ?? -1); add(b.round?.x ?? -1); add(b.round?.y ?? -1); add(b.wait); add(b.path.length); for (const t of b.path) add(t); }
  }
  return h >>> 0;
}
