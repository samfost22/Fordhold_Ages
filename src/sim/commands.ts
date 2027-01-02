import { ABOARD, AI_LEVELS, BUILDINGS, CART, ERAS, MAX_BATCH, MAX_QUEUE, MAX_RUN, NODES, RAID_AFTER_TRUCE, TECHS, UNITS } from './data';
import { clamp } from './math';
import { farmFor, nearestSource } from './systems/gathering';
import { moorings, muster } from './ranks';
import { directionTo, halt, march, middleOf, musters } from './systems/blocks';
import { footway, landOf, voyage } from './routes';
import { cross, noCargo, overseas, quay } from './systems/crossings';
import { setOrder } from './systems/orders';
import { curable } from './systems/healing';
import { isWare, swap } from './market';
import { workersAt } from './near';
import { landing, meet, roomOn, stow, unstow } from './systems/ships';
import { engageTrader, partner } from './systems/trade';
import { choose, help, relocate, sendCarts } from './systems/towns';
import { add, canAfford, census, empty, isForum, missing, pay, placeName, storeAt, storeOf, sum } from './towns';
import { ONE, RESOURCES, type Building, type BuildingType, type Cost, type Order, type PlayerId, type ResourceKind, type Stock, type Tactic, type TechId, type Unit, type UnitType, type World } from './types';
import { unearned } from './eras';
import { barredGreat } from './great';
import { buildCost, knows, levelOf, queueCost, refund, techCost, techsAt, trainsAt } from './upgrades';
import { addBuilding, afloat, canAttack, canPlace, centerX, centerY, tileOf, clearFootprint, crowded, distanceTo, drives, getBuilding, getNode, getUnit, inTruce, buildings, population, removeEntity, warship } from './world';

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
  /** Living Europe: a healer goes to this wounded friend. Any others chosen with him go along. */
  | { type: 'heal'; units: number[]; target: number }
  /** Living Europe: this Market sells so many times 100 goods, or buys them. */
  | { type: 'swap'; market: number; ware: ResourceKind; lots: number; buy: boolean }
  /** Living Europe: carts on the way go to this Forum instead. */
  | { type: 'haul'; units: number[]; to: number }
  /** Traders go to and fro between this Market and their own. */
  | { type: 'trade'; units: number[]; to: number }
  /** Living Europe: people go on board this ship, which comes to meet them at the shore. */
  | { type: 'board'; units: number[]; ship: number }
  /** Living Europe: ships put everyone on board ashore near (x, y). */
  | { type: 'land'; units: number[]; x: number; y: number; aggressive: boolean }
  /** Living Europe: a ship at a harbor takes goods on board, or brings all it has ashore. */
  | { type: 'stow'; ship: number; goods: Cost } | { type: 'unstow'; ship: number }
  /** Living Europe: warships sail to and fro between here and (x, y), stay with a transport, or are told how to fight. Null leaves that to their captains. */
  | { type: 'patrol'; units: number[]; x: number; y: number } | { type: 'escort'; units: number[]; ship: number } | { type: 'tactic'; units: number[]; tactic: Tactic | null }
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
/** Whether goods brought to such a building would cross the sea by themselves, because the side has no town on this land. */
function outpost(w: World, p: PlayerId, type: BuildingType, tx: number, ty: number): boolean {
  const N = w.size, d = BUILDINGS[type]; if (!w.europe || w.players[p]!.ai || type === 'townCenter' || (!d.accepts.length && type !== 'farm') || !(tx >= 0 && ty >= 0 && tx < N && ty < N)) return false;
  const here = landOf(w, ty * N + tx); if (here < 0) return false; for (const b of buildings(w, p)) if (isForum(b) && landOf(w, (b.ty + 2) * N + b.tx + 2) === here) return false; return true;
}
const nearestTo = (us: readonly Unit[], t: Unit): Unit => us.reduce((a, b) => (distanceTo(t.x, t.y, b) < distanceTo(t.x, t.y, a) ? b : a));
export function applyCommand(w: World, c: Command): void {
  const reject = (reason: string): void => { w.events.push({ type: 'rejected', owner: c.player, reason }); };
  const own = (ids: number[]): Unit[] => [...new Set(ids)].map(i => getUnit(w, i)).filter((u): u is Unit => u !== null && u.owner === c.player);
  const site = (id: number) => { const b = getBuilding(w, id); return b && b.owner === c.player ? b : null; };
  if (w.battle) return command(w, c, own);
  /** Hands an order to everyone who can walk to (x, y). The others cross the sea first. */
  const go = (us: readonly Unit[], x: number, y: number, order: (u: Unit) => Order): void => { const far = overseas(w, us, x, y), stop = far.length ? cross(w, far, x, y, order) : null; if (stop) reject(stop); for (const u of us) if (!far.includes(u)) setOrder(u, order(u)); };
  switch (c.type) {
    case 'move': {
      const all = own(c.units).sort((a, b) => a.id - b.id), people = all.filter(u => !afloat(u)); if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) return;
      const far = overseas(w, people, c.x, c.y), us = people.filter(u => !far.includes(u)), stop = far.length ? cross(w, far, c.x, c.y, (u, x, y, via) => ({ kind: 'move', x, y, aggressive: c.aggressive, ...via })) : null, ships = all.filter(s => afloat(s) && !(far.length && !s.aboard && !s.load)); if (stop) reject(stop); // Empty ships chosen along with people are there to fetch them.
      if (ships.length) for (const [id, [x, y]] of moorings(w, ships, c.x, c.y)) { const s = getUnit(w, id)!; setOrder(s, { kind: 'move', x, y, aggressive: c.aggressive === true && warship(s) }); }
      if (!us.length) return;
      const { x, y, near, spots } = muster(w, us, c.x, c.y), via = near ? { via: { x, y, near } } : {};
      for (const u of us) { const [px, py] = spots.get(u.id)!; setOrder(u, { kind: 'move', x: px, y: py, aggressive: c.aggressive && !drives(u), ...via }); }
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
      go(own(c.units).filter(u => u.type === 'villager'), n.tx, n.ty, () => ({ kind: 'gather', target: n.id, resource: NODES[n.type].resource }));
      break;
    }
    case 'attack': {
      const t = w.entities.get(c.target); if (!t || t.kind === 'node' || t.owner === c.player || !canAttack(t)) return;
      if (inTruce(w)) return reject('No fighting during prep time');
      const us = own(c.units).filter(u => !drives(u) && u.type !== 'healer' && !afloat(u)), fleet = own(c.units).filter(warship), healers = own(c.units).filter(u => u.type === 'healer');
      // Healers come along, but stay behind those who fight.
      if (us.length && healers.length && !(t.kind === 'unit' && afloat(t))) go(healers, tileOf(centerX(t)), tileOf(centerY(t)), (u) => ({ kind: 'move', x: tileOf(centerX(t)), y: tileOf(centerY(t)), aggressive: true }));
      if (fleet.length) { if (t.kind === 'unit' && afloat(t)) for (const s of fleet) { s.work = 0; setOrder(s, { kind: 'attack', target: t.id, resume: null }); } else if (!us.length) return reject('Warships only fight ships'); }
      if (us.length && !(fleet.length && t.kind === 'unit' && afloat(t)) && t.kind === 'unit' && afloat(t) && !us.some(u => UNITS[u.type].range)) return reject('Only those who shoot or throw can reach a ship');
      if (t.kind === 'unit' && afloat(t)) { for (const u of us) if (u.type !== 'ram') setOrder(u, { kind: 'attack', target: t.id, resume: null }); break; }
      go(us.filter(u => u.type !== 'ram' || t.kind === 'building'), tileOf(centerX(t)), tileOf(centerY(t)), () => ({ kind: 'attack', target: t.id, resume: null }));
      break;
    }
    case 'assist': { const b = site(c.target); if (b) go(own(c.units).filter(u => u.type === 'villager'), b.tx + (b.size >> 1), b.ty + (b.size >> 1), () => ({ kind: 'build', target: b.id })); break; }
    case 'dropOff': for (const u of own(c.units)) if (u.carry) setOrder(u, { kind: 'return', resource: u.carry.resource, resume: null }); break;
    case 'stop': for (const u of own(c.units)) setOrder(u, null); break;
    case 'stance': for (const u of own(c.units)) if (UNITS[u.type].heavy) u.shield = c.shield === true; break;
    case 'build': {
      const cost = buildCost(w, c.player, c.building), us = own(c.units).filter(u => u.type === 'villager');
      if (!us.length) return;
      if (levelOf(w, c.building) > w.players[c.player].level) return reject(`Needs the ${ERAS[levelOf(w, c.building) - 1]} era`);
      const final = barredGreat(w, c.player, c.building); if (final) return reject(final);
      if (outpost(w, c.player, c.building, c.tx, c.ty)) return reject('First found a town on this land');
      const store = storeAt(w, c.player, c.tx, c.ty), lack = missing(store, cost); if (lack) return reject(`Not enough ${lack}`);
      if (!canPlace(w, c.building, c.tx, c.ty, c.player)) return reject(c.building === 'townCenter' && w.europe && crowded(w, c.tx, c.ty) ? 'Too close to another Forum' : 'Cannot build there');
      pay(store, cost);
      const old = w.entities.get(w.occupancy[c.ty * w.size + c.tx]!); if (old) removeEntity(w, old); // a gate replacing a wall piece
      const b = addBuilding(w, c.building, c.player, c.tx, c.ty, false);
      clearFootprint(w, b);
      go(us, b.tx + (b.size >> 1), b.ty + (b.size >> 1), () => ({ kind: 'build', target: b.id }));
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
    case 'auto': { const a = w.players[c.player].auto; a.units = a.units.filter(u => u !== c.unit); if (c.on && UNITS[c.unit] && !UNITS[c.unit].sea && c.unit !== 'trader' && knows(w, c.player, c.unit)) a.units.push(c.unit); break; }
    case 'autoRules': { const a = w.players[c.player].auto; a.villagers = clamp(Math.floor(c.villagers) || 0, 0, 9999); a.saving = c.saving; break; }
    case 'research': {
      const b = site(c.building), d = TECHS[c.tech];
      if (!b || !b.complete || !techsAt(w, c.player, b.type).includes(c.tech)) return;
      if (d.level > w.players[c.player].level) return reject(`Needs the ${ERAS[d.level - 1]} era`);
      if ([...buildings(w, c.player)].some(o => o.queue.some(q => q.type === c.tech))) return reject('Already in progress');
      const early = unearned(w, c.player, c.tech); if (early) return reject(early);
      if (b.queue.length >= MAX_QUEUE) return reject('Queue is full');
      const cost = techCost(w, c.player, c.tech), store = storeOf(w, b), lack = missing(store, cost); if (lack) return reject(`Not enough ${lack}`);
      pay(store, cost); b.queue.push({ type: c.tech, progress: 0 });
      break;
    }
    case 'train': {
      const b = site(c.building), cost = UNITS[c.unit] && queueCost(w, c.player, c.unit);
      if (!b || !b.complete || !trainsAt(w, b.type).includes(c.unit) || !knows(w, c.player, c.unit)) return;
      if (UNITS[c.unit].level > w.players[c.player].level) return reject(`Needs the ${ERAS[UNITS[c.unit].level - 1]} era`);
      if (c.unit === 'trader' && !partner(w, b)) return reject('A Trader needs a Market in another of your towns on this land');
      const store = storeOf(w, b), p = population(w, c.player), count = clamp(Math.floor(c.count ?? 1) || 1, 1, MAX_BATCH);
      for (let i = 0; i < count; i++) {
        const stop = b.queue.length >= MAX_QUEUE ? 'Queue is full' : !canAfford(store, cost) ? `Not enough ${missing(store, cost)}` : !UNITS[c.unit].sea && p.used + p.queued + i >= p.cap ? 'Build a Domus for more people' : null;
        if (stop) return reject(i ? `Only ${i} of ${count}: ${stop[0]!.toLowerCase()}${stop.slice(1)}` : stop);
        pay(store, cost); b.queue.push({ type: c.unit, progress: 0 });
      }
      break;
    }
    case 'cancel': { const b = site(c.building), q = b?.queue.splice(c.index, 1)[0]; if (b && q) add(storeOf(w, b), refund(w, c.player, q.type)); break; }
    case 'rally': { const b = site(c.building); if (b && trainsAt(w, b.type).length) b.rally = { x: Math.floor(c.x), y: Math.floor(c.y), target: c.target }; break; }
    case 'endTruce':
      if (!inTruce(w)) return;
      // Skipping prep never brings raids earlier than a match without any.
      for (const p of w.players) if (p.ai) p.ai.nextWave = Math.max(w.tick + RAID_AFTER_TRUCE, AI_LEVELS[p.ai.difficulty].firstWave);
      w.truceUntil = w.tick; w.events.push({ type: 'truceOver' });
      break;
    case 'demolish': {
      const b = site(c.building); if (!b || (b.type === 'townCenter' && b.complete)) return;
      if (!b.complete) add(storeOf(w, b), buildCost(w, c.player, b.type));
      for (const q of b.queue) add(storeOf(w, b), refund(w, c.player, q.type));
      removeEntity(w, b); break;
    }
    case 'send': {
      const from = site(c.from), to = site(c.to), goods = load(c.goods); if (!from?.town || !to?.town || from === to || !from.complete || !goods) return;
      const us = c.people ? choose(census(w, c.player).towns.get(from.id)!, c.people) : []; if (!sum(goods) && !us.length) return;
      const stop = lacks(from, goods); if (stop) return reject(stop); const N = w.size, a = (from.ty + 2) * N + from.tx + 2, b = (to.ty + 2) * N + to.tx + 2;
      if (footway(w, a, b) === null) {
        if (!voyage(w, c.player, a, b)) return reject('There is no way to that town'); const bad = noCargo(w, from, to); if (bad === 'ship') return reject('You need a Transport to cross the sea. A Harbor builds them');
        if (sum(goods) && bad) return reject(`${placeName((bad === 'from' ? from : to).town!.place)} has no harbor for the goods`); if (sum(goods)) quay(w, from, to, goods); return relocate(w, us, to);
      }
      if (sum(goods) && !sendCarts(w, from, to, goods)) return reject('The carts cannot get out of the town');
      relocate(w, us, to); break;
    }
    case 'settle': {
      const from = site(c.from), goods = load(c.goods); if (!from?.town || !from.complete || !goods || !c.people || !Number.isInteger(c.tx) || !Number.isInteger(c.ty)) return;
      const cost = buildCost(w, c.player, 'townCenter'), us = choose(census(w, c.player).towns.get(from.id)!, c.people), settlers = us.filter(u => u.type === 'villager'); if (!settlers.length) return reject('Nobody there can build a Forum');
      if (levelOf(w, 'townCenter') > w.players[c.player].level) return reject(`Needs the ${ERAS[levelOf(w, 'townCenter') - 1]} era`);
      const all = { ...goods }; add(all, cost); const stop = lacks(from, goods) ?? (missing(from.town.store, all) && `Not enough ${missing(from.town.store, all)}`); if (stop) return reject(stop);
      if (!canPlace(w, 'townCenter', c.tx, c.ty, c.player)) return reject(crowded(w, c.tx, c.ty) ? 'Too close to another Forum' : 'Cannot build there');
      const N = w.size, a = (from.ty + 2) * N + from.tx + 2, at = (c.ty + 2) * N + c.tx + 2, sea = footway(w, a, at) === null, bad = sea ? noCargo(w, from, null) : null;
      if (sea && !voyage(w, c.player, a, at)) return reject('There is no way to that place'); if (bad === 'ship') return reject('You need a Transport to cross the sea. A Harbor builds them'); if (bad && sum(goods)) return reject(`${placeName(from.town.place)} has no harbor for the goods`);
      pay(from.town.store, cost); const b = addBuilding(w, 'townCenter', c.player, c.tx, c.ty, false); clearFootprint(w, b);
      go(settlers, c.tx + 2, c.ty + 2, () => ({ kind: 'build', target: b.id })); relocate(w, us.filter(u => u.type !== 'villager'), b);
      if (sum(goods) && sea) quay(w, from, b, goods, true); else if (sum(goods) && !sendCarts(w, from, b, goods)) reject('The carts cannot get out of the town'); break;
    }
    case 'keep': { const b = site(c.town), goods = load(c.goods); if (b?.town && goods && Number.isSafeInteger(c.soldiers) && c.soldiers >= 0) b.town.keep = { soldiers: Math.min(c.soldiers, 9999), goods }; break; }
    case 'help': { const b = site(c.town); if (b?.town && b.complete && !help(w, c.player, b)) reject('No free soldiers. Those left stand guard at their own towns'); break; }
    case 'swap': { const b = site(c.market); if (!w.europe || b?.type !== 'market' || !b.complete || !isWare(c.ware) || !Number.isSafeInteger(c.lots) || c.lots < 1) return; const stop = swap(w, b, c.ware, Math.min(c.lots, MAX_BATCH), c.buy === true); if (stop) reject(stop); break; }
    case 'heal': {
      const t = getUnit(w, c.target), us = own(c.units).filter(u => u.type === 'healer' && u.id !== c.target).sort((a, b) => a.id - b.id); if (!t || t.owner !== c.player || !us.length) return;
      if (!curable(w, t)) return reject('Nobody is wounded there'); const at = nearestTo(us, t), others = us.filter(u => u !== at); if (workersAt(w, at, t.id)) return reject('A Healer is already with him');
      setOrder(at, { kind: 'heal', target: t.id, resume: null }); for (const u of others) setOrder(u, { kind: 'move', x: tileOf(t.x), y: tileOf(t.y), aggressive: true }); break;
    }
    case 'trade': {
      const to = site(c.to); if (to?.type !== 'market') return; if (!to.complete) return reject('That Market is still being built'); let stop: string | null = null;
      for (const u of own(c.units)) if (u.type === 'trader') stop = engageTrader(w, u, to) ?? stop; if (stop) reject(stop); break;
    }
    case 'haul': {
      const to = site(c.to); if (!to?.complete || !isForum(to)) return; let bad = false;
      for (const u of own(c.units)) if (u.type === 'cart') { if (footway(w, tileOf(u.y) * w.size + tileOf(u.x), (to.ty + 2) * w.size + to.tx + 2) === null) bad = true; else setOrder(u, { kind: 'haul', to: to.id }); }
      if (bad) reject('Carts cannot cross the sea. Send goods from one town to the other'); break;
    }
    case 'board': {
      const s = getUnit(w, c.ship), us = own(c.units).filter(u => !afloat(u) && u.type !== 'cart').sort((a, b) => a.id - b.id); if (!s || s.owner !== c.player || !afloat(s) || !us.length) return; if (!UNITS[s.type].hold) return reject('Only Transports take people on board');
      const go = meet(w, us, s).length; if (!go) return reject(roomOn(w, s) < ABOARD.each ? 'No room left on board' : 'The ship cannot reach them'); if (go < us.length) reject(`Room for ${go} of ${us.length}`); break;
    }
    case 'land': {
      if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) return; const x = clamp(Math.floor(c.x), 0, w.size - 1), y = clamp(Math.floor(c.y), 0, w.size - 1); let bad = false;
      for (const s of own(c.units).filter(s => s.aboard)) { const o = landing(w, s, x, y, c.aggressive === true); if (o) setOrder(s, o); else bad = true; }
      if (bad) reject('No ship can land there'); break;
    }
    case 'patrol': {
      const all = own(c.units).filter(warship).sort((a, b) => a.id - b.id); if (!all.length || !Number.isFinite(c.x) || !Number.isFinite(c.y)) return;
      for (const [id, [x, y]] of moorings(w, all, c.x, c.y)) { const s = getUnit(w, id)!; setOrder(s, { kind: 'patrol', x, y, ax: tileOf(s.x), ay: tileOf(s.y), back: false }); } break;
    }
    case 'escort': { const s = getUnit(w, c.ship); if (!s || s.owner !== c.player || !afloat(s) || warship(s)) return; for (const u of own(c.units)) if (warship(u)) setOrder(u, { kind: 'escort', ship: s.id }); break; }
    case 'tactic': for (const u of own(c.units)) if (warship(u)) { if (c.tactic === 'ram' || c.tactic === 'board') u.tactic = c.tactic; else delete u.tactic; } break;
    case 'stow': case 'unstow': { const s = getUnit(w, c.ship), goods = c.type === 'stow' ? load(c.goods) : empty(); if (!s || s.owner !== c.player || !afloat(s) || !goods) return; const stop = c.type === 'stow' ? stow(w, s, goods) : unstow(w, s); if (stop) reject(stop); }
  }
}
