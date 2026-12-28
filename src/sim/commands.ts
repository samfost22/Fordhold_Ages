import { AI_LEVELS, BUILDINGS, CART, ERAS, MAX_BATCH, MAX_QUEUE, MAX_RUN, NODES, RAID_AFTER_TRUCE, TECHS, UNITS } from './data';
import { clamp } from './math';
import { farmFor, nearestSource } from './systems/gathering';
import { muster } from './ranks';
import { directionTo, halt, march, middleOf, musters } from './systems/blocks';
import { setOrder } from './systems/orders';
import { sendCarts } from './systems/towns';
import { add, canAfford, empty, isForum, missing, pay, storeAt, storeOf, sum } from './towns';
import { ONE, RESOURCES, type BuildingType, type Cost, type PlayerId, type TechId, type Unit, type UnitType, type World } from './types';
import { buildCost, knows, levelOf, queueCost, techsAt } from './upgrades';
import { addBuilding, canAttack, canPlace, clearFootprint, crowded, getBuilding, getNode, getUnit, inTruce, buildings, population, removeEntity } from './world';

/** The only way anything outside the simulation may change it. Plain JSON, so a log of these is a replay. */
export type Command = { player: PlayerId } & (
  | { type: 'move'; units: number[]; x: number; y: number; aggressive: boolean }
  | { type: 'gather'; units: number[]; target: number }
  | { type: 'attack'; units: number[]; target: number }
  | { type: 'assist'; units: number[]; target: number }
  | { type: 'dropOff'; units: number[] }
  | { type: 'stop'; units: number[] }
  | { type: 'stance'; units: number[]; shield: boolean }
  | { type: 'build'; units: number[]; building: BuildingType; tx: number; ty: number }
  | { type: 'wall' | 'road'; units: number[]; tiles: [number, number][] }
  | { type: 'auto'; unit: UnitType; on: boolean }
  | { type: 'autoRules'; villagers: number; saving: boolean }
  | { type: 'research'; building: number; tech: TechId }
  /** `count` people at once, or as many as there are goods, room and places in the queue for. */
  | { type: 'train'; building: number; unit: UnitType; count?: number }
  | { type: 'cancel'; building: number; index: number }
  | { type: 'rally'; building: number; x: number; y: number; target: number | null }
  | { type: 'endTruce' }
  /** Living Europe: load goods from the store of one of your towns onto carts and send them to another. */
  | { type: 'send'; from: number; to: number; goods: Cost }
  /** Living Europe: carts on the way go to this Forum instead. */
  | { type: 'haul'; units: number[]; to: number }
  /** Famous battles. Several blocks keep their places toward each other. Without a heading they face the way they faced. */
  | { type: 'march'; blocks: number[]; x: number; y: number; heading: number | null; mode: 'attack' | 'withdraw' }
  | { type: 'charge'; blocks: number[]; target: number }
  | { type: 'halt'; blocks: number[] }
  | { type: 'demolish'; building: number }
);

/** Blocks take four orders. Everything about towns or single soldiers is ignored in a battle. */
function command(w: World, c: Command, own: (ids: number[]) => Unit[]): void {
  const blocks = w.battle!.blocks; if (c.type === 'stance') { for (const u of own(c.units)) if (UNITS[u.type].heavy) u.shield = c.shield === true; return; }
  if (c.type !== 'march' && c.type !== 'charge' && c.type !== 'halt') return;
  const all = musters(w), mine = [...new Set(c.blocks)].filter(i => blocks[i]?.owner === c.player && all[i]!.length).sort((a, b) => a - b); if (!mine.length) return;
  if (c.type === 'halt') { for (const i of mine) halt(w, blocks[i]!, all[i]!); return; }
  if (c.type === 'charge') {
    const foes = all[c.target]; if (!foes?.length || blocks[c.target]!.owner === c.player) return;
    const [x, y] = middleOf(foes); for (const i of mine) march(w, blocks[i]!, all[i]!, x, y, directionTo(blocks[i]!, x, y), 'attack', c.target); return;
  }
  if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) return;
  const heading = c.heading !== null && Number.isInteger(c.heading) && c.heading >= 0 && c.heading < 8 ? c.heading : null;
  const mx = Math.floor(mine.reduce((n, i) => n + blocks[i]!.x, 0) / mine.length), my = Math.floor(mine.reduce((n, i) => n + blocks[i]!.y, 0) / mine.length), x = clamp(Math.floor(c.x * ONE), 0, w.size * ONE - 1), y = clamp(Math.floor(c.y * ONE), 0, w.size * ONE - 1);
  for (const i of mine) march(w, blocks[i]!, all[i]!, x + blocks[i]!.x - mx, y + blocks[i]!.y - my, heading, c.mode === 'withdraw' ? 'withdraw' : 'attack');
}
export function applyCommand(w: World, c: Command): void {
  const reject = (reason: string): void => { w.events.push({ type: 'rejected', owner: c.player, reason }); };
  const own = (ids: number[]): Unit[] => [...new Set(ids)].map(i => getUnit(w, i)).filter((u): u is Unit => u !== null && u.owner === c.player);
  const site = (id: number) => { const b = getBuilding(w, id); return b && b.owner === c.player ? b : null; };
  if (w.battle) return command(w, c, own);
  switch (c.type) {
    case 'move': {
      const us = own(c.units).sort((a, b) => a.id - b.id); if (!us.length || !Number.isFinite(c.x) || !Number.isFinite(c.y)) return;
      const { x, y, near, spots } = muster(w, us, c.x, c.y), via = near ? { via: { x, y, near } } : {};
      for (const u of us) { const [px, py] = spots.get(u.id)!; setOrder(u, { kind: 'move', x: px, y: py, aggressive: c.aggressive && u.type !== 'cart', ...via }); }
      break;
    }
    case 'gather': {
      const n = getNode(w, c.target);
      if (site(c.target)?.type === 'farm') {
        let full = false;
        for (const u of own(c.units)) if (u.type === 'villager') {
          const f = farmFor(w, u, c.target) ?? nearestSource(w, u, 'food');
          if (f) setOrder(u, { kind: 'gather', target: f.id, resource: 'food' }); else full = true;
        }
        return full ? reject('That field already has 2 villagers') : undefined;
      }
      if (!n) return;
      for (const u of own(c.units)) if (u.type === 'villager') setOrder(u, { kind: 'gather', target: n.id, resource: NODES[n.type].resource });
      break;
    }
    case 'attack': {
      const t = w.entities.get(c.target); if (!t || t.kind === 'node' || t.owner === c.player || !canAttack(t)) return;
      if (inTruce(w)) return reject('No fighting during prep time');
      for (const u of own(c.units)) if (u.type !== 'cart' && (u.type !== 'ram' || t.kind === 'building')) setOrder(u, { kind: 'attack', target: t.id, resume: null });
      break;
    }
    case 'assist': if (site(c.target)) for (const u of own(c.units)) if (u.type === 'villager') setOrder(u, { kind: 'build', target: c.target }); break;
    case 'dropOff': for (const u of own(c.units)) if (u.carry) setOrder(u, { kind: 'return', resource: u.carry.resource, resume: null }); break;
    case 'stop': for (const u of own(c.units)) setOrder(u, null); break;
    case 'stance': for (const u of own(c.units)) if (UNITS[u.type].heavy) u.shield = c.shield === true; break;
    case 'build': {
      const cost = buildCost(w, c.player, c.building), us = own(c.units).filter(u => u.type === 'villager');
      if (!us.length) return;
      if (levelOf(w, c.building) > w.players[c.player].level) return reject(`Needs the ${ERAS[levelOf(w, c.building) - 1]} era`);
      const store = storeAt(w, c.player, c.tx, c.ty), lack = missing(store, cost); if (lack) return reject(`Not enough ${lack}`);
      if (!canPlace(w, c.building, c.tx, c.ty, c.player)) return reject(c.building === 'townCenter' && w.europe && crowded(w, c.tx, c.ty) ? 'Too close to another Forum' : 'Cannot build there');
      pay(store, cost);
      const old = w.entities.get(w.occupancy[c.ty * w.size + c.tx]!); if (old) removeEntity(w, old); // a gate replacing a wall piece
      const b = addBuilding(w, c.building, c.player, c.tx, c.ty, false);
      clearFootprint(w, b);
      for (const u of us) setOrder(u, { kind: 'build', target: b.id });
      break;
    }
    case 'wall': case 'road': {
      const us = own(c.units).filter(u => u.type === 'villager'); if (!us.length) return;
      if (BUILDINGS[c.type].level > w.players[c.player].level) return reject(`Needs the ${ERAS[BUILDINGS[c.type].level - 1]} era`);
      const cost = buildCost(w, c.player, c.type); let first: number | null = null;
      for (const [x, y] of c.tiles.slice(0, MAX_RUN)) {
        if (!canPlace(w, c.type, x, y, c.player)) continue;
        const store = storeAt(w, c.player, x, y), lack = missing(store, cost); if (lack) { reject(`Not enough ${lack}`); break; }
        pay(store, cost); const id = addBuilding(w, c.type, c.player, x, y, false).id; first ??= id;
      }
      if (first !== null) for (const u of us) setOrder(u, { kind: 'build', target: first });
      break;
    }
    case 'auto': { const a = w.players[c.player].auto; a.units = a.units.filter(u => u !== c.unit); if (c.on && UNITS[c.unit] && knows(w, c.player, c.unit)) a.units.push(c.unit); break; }
    case 'autoRules': { const a = w.players[c.player].auto; a.villagers = clamp(Math.floor(c.villagers) || 0, 0, 9999); a.saving = c.saving; break; }
    case 'research': {
      const b = site(c.building), d = TECHS[c.tech];
      if (!b || !b.complete || !techsAt(w, c.player, b.type).includes(c.tech)) return;
      if (d.level > w.players[c.player].level) return reject(`Needs the ${ERAS[d.level - 1]} era`);
      if ([...buildings(w, c.player)].some(o => o.queue.some(q => q.type === c.tech))) return reject('Already in progress');
      if (b.queue.length >= MAX_QUEUE) return reject('Queue is full');
      const store = storeOf(w, b), lack = missing(store, d.cost); if (lack) return reject(`Not enough ${lack}`);
      pay(store, d.cost); b.queue.push({ type: c.tech, progress: 0 });
      break;
    }
    case 'train': {
      const b = site(c.building), cost = UNITS[c.unit] && queueCost(w, c.player, c.unit);
      if (!b || !b.complete || !BUILDINGS[b.type].trains.includes(c.unit) || !knows(w, c.player, c.unit)) return;
      if (UNITS[c.unit].level > w.players[c.player].level) return reject(`Needs the ${ERAS[UNITS[c.unit].level - 1]} era`);
      const store = storeOf(w, b), p = population(w, c.player), count = clamp(Math.floor(c.count ?? 1) || 1, 1, MAX_BATCH);
      for (let i = 0; i < count; i++) {
        const stop = b.queue.length >= MAX_QUEUE ? 'Queue is full' : !canAfford(store, cost) ? `Not enough ${missing(store, cost)}` : p.used + p.queued + i >= p.cap ? 'Build a Domus for more people' : null;
        if (stop) return reject(i ? `Only ${i} of ${count}: ${stop[0]!.toLowerCase()}${stop.slice(1)}` : stop);
        pay(store, cost); b.queue.push({ type: c.unit, progress: 0 });
      }
      break;
    }
    case 'cancel': { const b = site(c.building), q = b?.queue.splice(c.index, 1)[0]; if (b && q) add(storeOf(w, b), queueCost(w, c.player, q.type)); break; }
    case 'rally': { const b = site(c.building); if (b && BUILDINGS[b.type].trains.length) b.rally = { x: Math.floor(c.x), y: Math.floor(c.y), target: c.target }; break; }
    case 'endTruce':
      if (!inTruce(w)) return;
      // Skipping prep never brings raids earlier than a match without any.
      for (const p of w.players) if (p.ai) p.ai.nextWave = Math.max(w.tick + RAID_AFTER_TRUCE, AI_LEVELS[p.ai.difficulty].firstWave);
      w.truceUntil = w.tick; w.events.push({ type: 'truceOver' });
      break;
    case 'demolish': {
      const b = site(c.building); if (!b || (b.type === 'townCenter' && b.complete)) return;
      if (!b.complete) add(storeOf(w, b), buildCost(w, c.player, b.type));
      for (const q of b.queue) add(storeOf(w, b), queueCost(w, c.player, q.type));
      removeEntity(w, b); break;
    }
    case 'send': {
      const from = site(c.from), to = site(c.to), goods = empty(); if (!from?.town || !to?.town || from === to || !from.complete || !to.complete) return;
      for (const r of RESOURCES) goods[r] = Math.floor(Number(c.goods?.[r] ?? 0)); if (!RESOURCES.every(r => Number.isSafeInteger(goods[r]) && goods[r] >= 0) || !sum(goods)) return;
      const lack = missing(from.town.store, goods); if (lack) return reject(`Not enough ${lack}`);
      if (sum(goods) > CART.load * CART.most) return reject(`At most ${CART.load * CART.most} at once`);
      if (!sendCarts(w, from, to, goods)) return reject('The carts cannot get out of the town');
      break;
    }
    case 'haul': { const to = site(c.to); if (to?.complete && isForum(to)) for (const u of own(c.units)) if (u.type === 'cart') setOrder(u, { kind: 'haul', to: to.id }); }
  }
}
