import { ABOARD, AI_LEVELS, BUILDINGS, CART, ERAS, MAX_BATCH, MAX_QUEUE, MAX_RUN, NODES, RAID_AFTER_TRUCE, TECHS, UNITS } from './data';
import { clamp } from './math';
import { farmFor, nearestSource } from './systems/gathering';
import { moorings, muster } from './ranks';
import { directionTo, halt, march, middleOf, musters } from './systems/blocks';
import { footway } from './routes';
import { setOrder } from './systems/orders';
import { landing, meet, roomOn, stow, unstow } from './systems/ships';
import { choose, help, relocate, sendCarts } from './systems/towns';
import { add, canAfford, census, empty, isForum, missing, pay, storeAt, storeOf, sum } from './towns';
import { ONE, RESOURCES, type Building, type BuildingType, type Cost, type PlayerId, type Stock, type TechId, type Unit, type UnitType, type World } from './types';
import { buildCost, knows, levelOf, queueCost, techsAt } from './upgrades';
import { addBuilding, afloat, canAttack, canPlace, clearFootprint, crowded, getBuilding, getNode, getUnit, inTruce, buildings, population, removeEntity } from './world';

/** How many of each kind. */
export type People = Partial<Record<UnitType, number>>;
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
  /** Living Europe: goods on carts, and people, from one of your towns to another, or to a Forum that is being built. */
  | { type: 'send'; from: number; to: number; goods: Cost; people?: People }
  /** Living Europe: people from a town found a new one at (tx, ty), and it pays. `goods` follow them on carts for the start. */
  | { type: 'settle'; from: number; tx: number; ty: number; goods: Cost; people: People }
  /** Living Europe: what this town should always have. Others send it by themselves if they can spare it. */
  | { type: 'keep'; town: number; soldiers: number; goods: Cost }
  /** Living Europe: the closest free soldiers hurry to this town. */
  | { type: 'help'; town: number }
  /** Living Europe: carts on the way go to this Forum instead. */
  | { type: 'haul'; units: number[]; to: number }
  /** Living Europe: people go on board this ship, which comes to meet them at the shore. */
  | { type: 'board'; units: number[]; ship: number }
  /** Living Europe: ships put everyone on board ashore near (x, y). */
  | { type: 'land'; units: number[]; x: number; y: number; aggressive: boolean }
  /** Living Europe: a ship at a harbor takes goods on board, or brings all it has ashore. */
  | { type: 'stow'; ship: number; goods: Cost } | { type: 'unstow'; ship: number }
  /** Famous battles. Several blocks keep their places toward each other. Without a heading they face the way they faced. */
  | { type: 'march'; blocks: number[]; x: number; y: number; heading: number | null; mode: 'attack' | 'withdraw' }
  | { type: 'charge'; blocks: number[]; target: number }
  | { type: 'halt'; blocks: number[] }
  | { type: 'demolish'; building: number }
);

/** Goods from an order as whole numbers, or null if they make no sense. */
function load(goods: Cost): Stock | null { const out = empty(); for (const r of RESOURCES) { out[r] = Math.floor(Number(goods?.[r] ?? 0)); if (!Number.isSafeInteger(out[r]) || out[r] < 0) return null; } return out; }
/** Why carts cannot leave a town with these goods, or null. */
function lacks(from: Building, goods: Stock): string | null { const lack = missing(from.town!.store, goods), most = CART.load * CART.most; return lack ? `Not enough ${lack}` : sum(goods) > most ? `At most ${most} at once` : null; }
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
      const all = own(c.units).sort((a, b) => a.id - b.id), us = all.filter(u => !afloat(u)), ships = all.filter(afloat); if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) return;
      if (ships.length) for (const [id, [x, y]] of moorings(w, ships, c.x, c.y)) setOrder(getUnit(w, id)!, { kind: 'move', x, y, aggressive: false });
      if (!us.length) return;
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
      const us = own(c.units).filter(u => u.type !== 'cart' && !afloat(u)); if (us.length && t.kind === 'unit' && afloat(t) && !us.some(u => UNITS[u.type].range)) return reject('Only those who shoot or throw can reach a ship');
      for (const u of us) if (u.type !== 'ram' || t.kind === 'building') setOrder(u, { kind: 'attack', target: t.id, resume: null });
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
    case 'auto': { const a = w.players[c.player].auto; a.units = a.units.filter(u => u !== c.unit); if (c.on && UNITS[c.unit] && !UNITS[c.unit].sea && knows(w, c.player, c.unit)) a.units.push(c.unit); break; }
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
        const stop = b.queue.length >= MAX_QUEUE ? 'Queue is full' : !canAfford(store, cost) ? `Not enough ${missing(store, cost)}` : !UNITS[c.unit].sea && p.used + p.queued + i >= p.cap ? 'Build a Domus for more people' : null;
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
      const from = site(c.from), to = site(c.to), goods = load(c.goods); if (!from?.town || !to?.town || from === to || !from.complete || !goods) return;
      const us = c.people ? choose(census(w, c.player).towns.get(from.id)!, c.people) : []; if (!sum(goods) && !us.length) return;
      const stop = lacks(from, goods); if (stop) return reject(stop);
      if (sum(goods) && !sendCarts(w, from, to, goods)) return reject('The carts cannot get out of the town');
      relocate(w, us, to); break;
    }
    case 'settle': {
      const from = site(c.from), goods = load(c.goods); if (!from?.town || !from.complete || !goods || !c.people || !Number.isInteger(c.tx) || !Number.isInteger(c.ty)) return;
      const cost = buildCost(w, c.player, 'townCenter'), us = choose(census(w, c.player).towns.get(from.id)!, c.people), settlers = us.filter(u => u.type === 'villager'); if (!settlers.length) return reject('Nobody there can build a Forum');
      if (levelOf(w, 'townCenter') > w.players[c.player].level) return reject(`Needs the ${ERAS[levelOf(w, 'townCenter') - 1]} era`);
      const all = { ...goods }; add(all, cost); const stop = lacks(from, goods) ?? (missing(from.town.store, all) && `Not enough ${missing(from.town.store, all)}`); if (stop) return reject(stop);
      if (!canPlace(w, 'townCenter', c.tx, c.ty, c.player)) return reject(crowded(w, c.tx, c.ty) ? 'Too close to another Forum' : 'Cannot build there');
      if (footway(w, (from.ty + 2) * w.size + from.tx + 2, (c.ty + 2) * w.size + c.tx + 2) === null) return reject('There is no way by land');
      pay(from.town.store, cost); const b = addBuilding(w, 'townCenter', c.player, c.tx, c.ty, false); clearFootprint(w, b);
      for (const u of settlers) setOrder(u, { kind: 'build', target: b.id }); relocate(w, us.filter(u => u.type !== 'villager'), b);
      if (sum(goods) && !sendCarts(w, from, b, goods)) reject('The carts cannot get out of the town'); break;
    }
    case 'keep': { const b = site(c.town), goods = load(c.goods); if (b?.town && goods && Number.isSafeInteger(c.soldiers) && c.soldiers >= 0) b.town.keep = { soldiers: Math.min(c.soldiers, 9999), goods }; break; }
    case 'help': { const b = site(c.town); if (b?.town && b.complete && !help(w, c.player, b)) reject('No free soldiers. Those left stand guard at their own towns'); break; }
    case 'haul': { const to = site(c.to); if (to?.complete && isForum(to)) for (const u of own(c.units)) if (u.type === 'cart') setOrder(u, { kind: 'haul', to: to.id }); break; }
    case 'board': {
      const s = getUnit(w, c.ship), us = own(c.units).filter(u => !afloat(u) && u.type !== 'cart').sort((a, b) => a.id - b.id); if (!s || s.owner !== c.player || !afloat(s) || !us.length) return;
      const go = meet(w, us, s).length; if (!go) return reject(roomOn(s) < ABOARD.each ? 'No room left on board' : 'The ship cannot reach them'); if (go < us.length) reject(`Room for ${go} of ${us.length}`); break;
    }
    case 'land': {
      if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) return; const x = clamp(Math.floor(c.x), 0, w.size - 1), y = clamp(Math.floor(c.y), 0, w.size - 1); let bad = false;
      for (const s of own(c.units).filter(s => s.aboard)) { const o = landing(w, s, x, y, c.aggressive === true); if (o) setOrder(s, o); else bad = true; }
      if (bad) reject('No ship can land there'); break;
    }
    case 'stow': case 'unstow': { const s = getUnit(w, c.ship), goods = c.type === 'stow' ? load(c.goods) : empty(); if (!s || s.owner !== c.player || !afloat(s) || !goods) return; const stop = c.type === 'stow' ? stow(w, s, goods) : unstow(w, s); if (stop) reject(stop); }
  }
}
