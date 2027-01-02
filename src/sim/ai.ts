import type { Command } from './commands';
import { greatChoices } from './great';
import { earned, eraNeeds, nextEra, unearned } from './eras';
import { bargain, deal, goldFor, priceOf } from './market';
import { AI_LEVELS, BUILDINGS, FARM, MARKET, PEOPLE, SIDES, TECHS, UNITS, FLEET, HEALING } from './data';
import { randInt } from './math';
import { workersAt } from './near';
import { findPath } from './pathfind';
import { fullArmy, handsOf } from './rivals';
import { close, inLegs, landOf, route } from './routes';
import { farmFor, nearestDropOff, nearestNode, nearestSource } from './systems/gathering';
import { canAfford, storeOf } from './towns';
import { canTrain, queueCost, spreadOf, techCost, techsAt, trainsAt } from './upgrades';
import { ONE, RESOURCES, type Building, type BuildingType, type Cost, type PlayerId, type ResourceKind, type TechId, type Unit, type UnitType, type World } from './types';
import { abroad, bears, buildings, canAttack, canPlace, centerX, centerY, distanceTo, foeBuildings, foes, inForest, isBlocked, pathGrid, population, prey, tileOf, units } from './world';

/**
 * Scripted opponent. It plays through the same Command type as a person and gets no bonus income.
 * It does know the map layout, so it can find distant resources and your Forum without scouting.
 */
export function think(w: World, me: PlayerId): Command[] {
  const p = w.players[me], ai = p.ai, out: Command[] = []; if (!ai) return out;
  const AI = AI_LEVELS[ai.difficulty], habit = SIDES[p.side];
  // After 8 raids that decided nothing the army may grow, or a rich town would keep sending too few for good.
  // Whoever crosses the sea or lives beyond it is led by `fleets.ts`.
  const home = [...buildings(w, me)].find(b => b.type === 'townCenter'), land = home && w.europe?.punic?.side === me ? landOf(w, (home.ty + 2) * w.size + home.tx + 2) : null, here = (x: number, y: number): boolean => land === null || landOf(w, y * w.size + x) === land;
  const mine = [...units(w, me)].filter(u => land === null || (here(tileOf(u.x), tileOf(u.y)) && u.order?.kind !== 'cross')), vills = mine.filter(u => u.type === 'villager'), army = mine.filter(bears);
  // In the living world towns keep growing, and their armies with them.
  // Whoever lacks nothing but people for the next era raises more of them, but not while the land has no work for those who are there.
  const needs = eraNeeds(w, me, p.level + 1), grow = needs.some(n => !n.met) && needs.every(n => n.met || n.kind === 'growth') && vills.filter(u => !u.order).length < 4;
  const hands = w.europe ? handsOf(w, ai.difficulty) : AI.villagers, more = Math.max(0, vills.length - AI.villagers);
  const bs = [...buildings(w, me)].filter(b => here(b.tx, b.ty)), tc = home; if (!tc) return out;
  const hx = tileOf(centerX(tc)), hy = tileOf(centerY(tc)), pop = population(w, me);
  const count = (t: BuildingType): number => bs.filter(b => b.type === t).length;
  const front = toward(w, me, tc, hx, hy), foreign = abroad(w, me), outside = abroad(w, me, 44);
  const stock = storeOf(w, tc), spent = { ...stock }, claimed = new Set<number>();
  // Carthage has no neighbors who wear its army down, so it hires more soldiers with what is left over.
  const hired = land === null ? 0 : Math.min(FLEET.hired.most, Math.floor(Math.max(0, Math.min(stock.food, stock.gold) - 1000) / FLEET.hired.per));
  const size = (w.europe ? fullArmy(w, ai.difficulty, vills.length) : AI.army + Math.floor((Math.max(0, ai.waves - 8) * AI.waveGrowth) / 2)) + hired;
  const afford = (c: Cost): boolean => RESOURCES.every(r => spent[r] >= (c[r] ?? 0));
  const spend = (c: Cost): void => { for (const r of RESOURCES) spent[r] -= c[r] ?? 0; };
  const builders = (x: number, y: number, n: number): Unit[] => vills.filter(u => u.order?.kind !== 'build' && !claimed.has(u.id)).sort((a, b) => dist2(a, x, y) - dist2(b, x, y) || a.id - b.id).slice(0, n);
  // Carthage lies on a narrow cape between the sea and its woods, where a barracks may find no room close by.
  const wide = land === null ? 16 : 28;
  const place = (t: BuildingType, cx: number, cy: number, rMin: number, n: number): void => {
    if (!afford(BUILDINGS[t].cost) || bs.some(b => !b.complete && b.type === t) || out.some(c => c.type === 'build')) return;
    for (let r = rMin; r < wide; r++) for (let k = 0; k < 14; k++) {
      const tx = cx + randInt(w, 2 * r + 1) - r, ty = cy + randInt(w, 2 * r + 1) - r;
      if (Math.max(Math.abs(tx - cx), Math.abs(ty - cy)) < rMin || outside(tx, ty) || !canPlace(w, t, tx, ty, me, t === 'farm' ? 0 : 1) || !close(w, (tc.ty + 4) * w.size + tc.tx + 1, ty * w.size + tx)) continue; // Fields can be walked over, so they need no gap.
      const team = builders(tx, ty, n); if (!team.length) return;
      for (const u of team) claimed.add(u.id);
      spend(BUILDINGS[t].cost); out.push({ player: me, type: 'build', units: team.map(u => u.id), building: t, tx, ty }); return;
    }
  };
  /** For buildings that a town cannot do without: every tile in turn, from the Forum outward, because narrow land has room at a handful of spots only. Where nothing keeps a gap on all sides it may stand wall to wall, as long as that closes no way. */
  const settle = (t: BuildingType, tight = false): void => {
    if (!afford(BUILDINGS[t].cost) || bs.some(b => !b.complete && b.type === t) || out.some(c => c.type === 'build')) return; let ways = 0;
    for (let r = 6; r <= PEOPLE.reach && ways < 6; r++) for (let ty = hy - r; ty <= hy + r; ty++) for (let tx = hx - r; tx <= hx + r; tx += Math.abs(ty - hy) === r ? 1 : 2 * r) {
      if (ways >= 6 || !canPlace(w, t, tx, ty, me, tight || t === 'farm' ? 0 : 1) || outside(tx, ty) || (tight && !harmless(w, me, tx, ty, BUILDINGS[t].size))) continue; ways++; if (!close(w, (tc.ty + 4) * w.size + tc.tx + 1, ty * w.size + tx)) continue;
      const team = builders(tx, ty, 2); for (const u of team) claimed.add(u.id); if (team.length) { spend(BUILDINGS[t].cost); out.push({ player: me, type: 'build', units: team.map(u => u.id), building: t, tx, ty }); } return;
    }
    if (!ways && !tight && t !== 'farm') settle(t, true);
  };
  // Whoever lays a road carries on to the next piece alone, so a whole road counts as one site.
  const sites = bs.filter(b => !b.complete), roadwork = sites.filter(b => b.type === 'road'), busy = (b: { id: number }): boolean => vills.some(u => u.order?.kind === 'build' && u.order.target === b.id);
  for (const b of [...sites.filter(b => b.type !== 'road' && !busy(b)), ...(roadwork.some(busy) ? [] : roadwork.slice(0, 1))]) { const u = builders(b.tx, b.ty, 1)[0]; if (u) { claimed.add(u.id); out.push({ player: me, type: 'assist', units: [u.id], target: b.id }); } }

  if ((grow || vills.length < hands) && !tc.queue.length && pop.used < pop.cap && canAfford(stock, queueCost(w, me, 'villager'))) { spend(queueCost(w, me, 'villager')); out.push({ player: me, type: 'train', building: tc.id, unit: 'villager' }); }
  if (pop.used + pop.queued + 3 > pop.cap) place('house', hx, hy, 4, 1);

  const era = nextEra(w, me), next = era ? (`era${era}` as TechId) : null, nextCost: Cost = next ? techCost(w, me, next) : {};
  // Rome chooses a great building in each era, in every other world the other one of the two. Whatever the next era asks for comes before it.
  const grand = w.europe && p.side === 'rome' && (needs.some(n => n.kind === 'great' && !n.met) || ['stable', 'temple'].every(t => count(t as BuildingType))) ? greatChoices(w, me).find((t, i, all) => all.filter(o => BUILDINGS[o].level === BUILDINGS[t].level).length < 2 || (i + w.seed) % 2 === 0) : undefined;
  // In the living world there is a Market, and riders, rams and healers have a building of their own. The first that is still missing comes next: the Market, because without wood nothing else can be had, then what the next era asks for.
  const wanted = w.europe && count('barracks') ? (['market', ...needs.flatMap(n => (n.kind === 'building' ? [n.type] : []))] as BuildingType[]).find(t => !count(t)) ?? (['market', 'stable', 'temple', 'workshop'] as const).find(t => !count(t) && BUILDINGS[t].level <= p.level) ?? grand : w.europe && !count('market') && vills.filter(u => !u.order).length > 3 ? 'market' : undefined; // Whoever lost everything and has no wood left can still afford a Market.
  // Economy: send idle hands to whichever resource is furthest below its share.
  const barracks = bs.filter(b => b.type === 'barracks'), needStone = (count('barracks') < 2 && stock.stone < 60) || (p.level > 1 && count('tower') < 3 && stock.stone < 100) || (habit.roads && p.level > 1 && stock.stone < 40) || (land !== null && p.level > 1 && stock.stone < FLEET.stone) || (wanted !== undefined && stock.stone < (BUILDINGS[wanted].cost.stone ?? 0)) || stock.stone < (nextCost.stone ?? 0);
  const share: Record<ResourceKind, number> = { food: 0.42, wood: 0.34, gold: barracks.length ? (p.level > 2 ? 0.36 : 0.28) : 0.04, stone: needStone && vills.length > 5 ? 0.18 : 0.001 };
  const load: Record<ResourceKind, number> = { food: 0, wood: 0, gold: 0, stone: 0 };
  for (const u of vills) if (u.order && (u.order.kind === 'gather' || u.order.kind === 'return')) load[u.order.resource]++;
  const need = (): ResourceKind[] => [...RESOURCES].sort((a, b) => (load[a] + stock[a] / 110) / share[a] - (load[b] + stock[b] / 110) / share[b]);
  // Places given away in this round. Orders count only once they are carried out, and without this 40 people went for the same field.
  const seats = new Map<number, number>(), seat = (u: Unit, f: { id: number }): boolean => { const k = seats.get(f.id) ?? 0; if (!w.europe) return true; if (workersAt(w, u, f.id) + k >= FARM.workers) return false; seats.set(f.id, k + 1); return true; };
  const assign = (u: Unit, choices: ResourceKind[]): boolean => { for (const r of choices) { const n = r === 'food' ? nearestSource(w, u, r, 16) ?? nearestNode(w, u, r, 45) : nearestNode(w, u, r, 45); if (n && (n.kind === 'node' || seat(u, n))) { load[r]++; claimed.add(u.id); out.push({ player: me, type: 'gather', units: [u.id], target: n.id }); return true; } } return false; };
  // Where four found nothing in Europe the rest take turns: 30 people who all search far around in vain take 30 ms.
  let vain = 0; for (const u of vills) if (!u.order && !claimed.has(u.id) && (!w.europe || vain < 4 || (u.id + Math.floor(w.tick / 20)) % 8 === 0) && !assign(u, need())) vain++;
  // Land that is used up feeds a town all the same: whoever finds nothing goes to the fields, and the Market turns bread into what is missing.
  const stall = w.europe ? bs.find(b => b.type === 'market' && b.complete) : undefined, waiting = (): Unit[] => vills.filter(u => !u.order && !claimed.has(u.id));
  if (stall && vain) for (const f of bs) if (f.type === 'farm' && f.complete) { const u = builders(f.tx, f.ty, vills.length).find(u => !u.order); if (!u) break; if (farmFor(w, u, f.id) && seat(u, f)) { claimed.add(u.id); out.push({ player: me, type: 'gather', units: [u.id], target: f.id }); } }
  const spare = stall ? waiting().length : 0;
  // A town in the living world that lost its last Castra keeps its wood for a new one, or fields and towers would use it up for good and nobody could ever defend it.
  const bare = w.europe !== null && vills.length >= 10 && !count('barracks') && p.stats.lost > 0 && stock.food > 300;
  // A town that lost nearly everyone sees to food first, or it could never pay for another villager.
  if (vills.length < 4 && !afford(queueCost(w, me, 'villager'))) for (const u of vills) if (u.order?.kind === 'gather' && u.order.resource !== 'food' && !claimed.has(u.id)) assign(u, ['food']);
  if (w.tick % 180 < 20) { const order = need(), worst = order[3]!, u = vills.find(v => v.order?.kind === 'gather' && v.order.resource === worst && !v.carry && !claimed.has(v.id)); if (u) { load[worst]--; assign(u, order.slice(0, 1)); } }

  const berries = vills[0] ? nearestNode(w, { ...vills[0], x: centerX(tc), y: centerY(tc) }, 'food', 15) : null;
  if (bare && stock.wood < BUILDINGS.barracks.cost.wood! + BUILDINGS.farm.cost.wood!) { /* Fields can wait. */ }
  else if (vills.length && (!berries || berries.amount < 80 || vills.length > 13) && count('farm') < (stock.wood > 300 && stock.food < 300 ? 8 : 5) + (more >> 2)) place('farm', hx, hy, 4, 1);
  else if (spare > 1) { place('farm', hx, hy, 4, 3); if (w.tick % 120 < AI.thinkEvery) settle('farm'); }
  // Mines and woods often run out together. Fields are laid out while there is wood to spare, for two thirds of the villagers.
  else if (stall && stock.wood > 500 && 3 * FARM.workers * count('farm') < 2 * vills.length) place('farm', hx, hy, 4, 1);
  // What it cannot pay for yet has to wait for nothing else. If it only finds no room, the rest goes on.
  const lacks = wanted !== undefined && vills.length >= 10, hold = lacks && !afford(BUILDINGS[wanted].cost);
  if (count('barracks') === 0 && vills.length >= 7 && (wanted === undefined || afford(BUILDINGS.barracks.cost))) { place('barracks', hx, hy, 6, 2); if (w.europe && w.tick % 120 < AI.thinkEvery) settle('barracks'); }
  else if (lacks) { place(wanted!, hx, hy, 6, 2); if (w.tick % 120 < AI.thinkEvery) settle(wanted!); }
  if (hold || count('barracks') === 0) { /* Saves for it. */ }
  else if (count('barracks') === 1 && army.length > 5) place('barracks', hx, hy, 6, 2);
  else if (count('barracks') === 2 && stock.food > 500 && stock.gold > 500) place('barracks', hx, hy, 6, 2);
  if (!bare) for (const [t, r] of [['lumberCamp', 'wood'], ['miningCamp', 'gold'], ['mill', 'food'], ['miningCamp', 'stone']] as const) {
    const u = vills.find(v => v.state === 'gathering' && v.order?.kind === 'gather' && v.order.resource === r); if (!u || count(t) >= 3 + (more >> 3)) continue;
    const d = nearestDropOff(w, u, r); if (d && distanceTo(u.x, u.y, d) > 5 * ONE) place(t, tileOf(u.x), tileOf(u.y), 2, 1);
  }
  // While people wait and there is no wood for a field, or while the last Castra is gone and cannot be paid for, nothing is put aside for anything else. Otherwise soldiers would use up the gold before it is enough, for good.
  const castra = BUILDINGS.barracks.cost, stuck = bare ? !canAfford(stock, castra) : spare > 1 && stock.wood < BUILDINGS.farm.cost.wood!;
  if (stall && w.tick % 100 < AI.thinkEvery) {
    const soon = barracks.length > 0 && vills.length >= 14, goal: Cost = {}; for (const r of RESOURCES) goal[r] = Math.max({ food: 250, wood: spare > 1 ? 300 : 150, gold: 120, stone: p.level > 1 ? 60 : 0 }[r], wanted ? BUILDINGS[wanted].cost[r] ?? 0 : 0, bare ? BUILDINGS.barracks.cost[r] ?? 0 : 0, soon ? nextCost[r] ?? 0 : 0); if (stuck) { goal.food = 100; goal.gold = 0; goal.stone = bare ? castra.stone! : 0; if (bare) goal.wood = castra.wood!; }
    // What it just sold may pay for what it buys.
    let last = ''; for (let i = 0; i < 2; i++) { const b = bargain(w, me, spent, goal, spare > 1 || bare); if (!b || b.ware === last) break; last = b.ware; const g = deal(w, me, spent, b.ware, b.lots, b.buy); spent[b.ware] += (b.buy ? 1 : -1) * g.lots * MARKET.lot; spent.gold += (b.buy ? -1 : 1) * g.gold; out.push({ player: me, type: 'swap', market: stall.id, ...b }); }
  }
  if (spare > 1) spent.gold = Math.max(0, spent.gold - goldFor(priceOf(w, me, 'wood'), true, spreadOf(w, me))); // The next field comes before the next soldier.
  // Town levels first, then towers and whatever research is cheap enough not to stall the army.
  const research = (t: TechId): boolean => {
    const b = bs.find(b => b.type === TECHS[t].at && b.complete && b.queue.length < 2);
    if (!b || TECHS[t].level > p.level || unearned(w, me, t) || !afford(techCost(w, me, t)) || bs.some(o => o.queue.some(q => q.type === t))) return false;
    spend(techCost(w, me, t)); out.push({ player: me, type: 'research', building: b.id, tech: t }); return true;
  };
  const rising = tc.queue.some(q => q.type === next), ready = next !== null && !rising && earned(w, me, p.level + 1) && barracks.length > 0 && vills.length >= Math.min(AI.villagers, 14) && army.length >= Math.min(size - 4, 2 + 2 * p.level);
  const saving = ready && !research(next);
  if (p.level > 1 && count('tower') < 3 && !saving && !hold && !bare && spare < 2) place('tower', ...front(0.22, 6), 2, 2);
  if (!saving && w.tick % 240 < 20 && vills.length >= 12) for (const at of ['lumberCamp', 'miningCamp', 'mill', 'barracks', 'tower', 'townCenter'] as const) if (count(at) && techsAt(w, me, at).some(t => research(t))) break;
  // Each pick goes to a building that is free and trains such people. In the living world that need not be the Castra.
  const halls = w.europe ? bs.filter(b => ['barracks', 'stable', 'workshop', 'temple'].includes(b.type)) : barracks, taken = new Set<Building>();
  if (army.length < size && !saving) for (const b of halls) if (b.complete && !b.queue.length) {
    const have = (t: UnitType): number => army.filter(u => u.type === t).length;
    // The longer the war, the more rams, so that even sides wear each other's towns down.
    const wants = [...(Object.entries(habit.army) as [UnitType, number][]).map(([t, k]): [UnitType, number] => [t, t === 'militia' && p.level > 2 && stock.gold > 60 ? 1 : k]), ['ram', have('ram') < 2 + Math.min(4, Math.floor(ai.waves / 5)) ? 2 : 0] as [UnitType, number], ...(w.europe ? [['healer', (have('healer') + 1) * HEALING.per <= army.length ? 2 : 0] as [UnitType, number]] : [])];
    const open = wants.filter(([t, k]) => k > 0 && canTrain(w, me, t) && (!w.europe || halls.some(h => h.complete && trainsAt(w, h.type).includes(t)))); if (!open.length) break; let roll = randInt(w, open.reduce((n, [, k]) => n + k, 0));
    const unit = open.find(([, k]) => (roll -= k) < 0)![0];
    const at = w.europe ? halls.find(h => h.complete && !h.queue.length && !taken.has(h) && trainsAt(w, h.type).includes(unit)) : b; if (!at) continue;
    if (pop.used + pop.queued < pop.cap && afford(queueCost(w, me, unit))) { taken.add(at); spend(queueCost(w, me, unit)); out.push({ player: me, type: 'train', building: at.id, unit }); }
  }
  // A road toward the enemy, a stretch at a time. It brings soldiers forward and keeps them fed.
  const foe = [...foeBuildings(w, me)].find(b => b.type === 'townCenter');
  if (habit.roads && foe && p.level > 1 && !saving && !roadwork.length && w.tick % 400 < 20 && spent.wood >= 60 && spent.stone >= 20) {
    const way = findPath(pathGrid(w, me), (tc.ty + 4) * w.size + tc.tx + 2, { x: foe.tx, y: foe.ty, size: foe.size }).path;
    const tiles = way.slice(0, Math.min(Math.floor(way.length * 0.6), 16 + ai.waves * 8)).filter(t => !w.roads[t]).slice(0, 10).map((t): [number, number] => [t % w.size, Math.floor(t / w.size)]);
    const u = tiles.length ? builders(tiles[0]![0], tiles[0]![1], 1)[0] : undefined; if (u) { claimed.add(u.id); out.push({ player: me, type: 'road', units: [u.id], tiles }); }
  }
  // Shields go up while missiles are coming in and nobody is close enough to strike.
  const line = army.filter(u => UNITS[u.type].heavy);
  if (line.length) {
    const enemies = [...foes(w, me)].filter(bears), forts = [...foeBuildings(w, me)].filter(b => BUILDINGS[b.type].attack > 0 && b.complete);
    const near = (u: Unit, tiles: number, of: Unit[]): boolean => of.some(f => distanceTo(u.x, u.y, f) < tiles * ONE), shooters = enemies.filter(f => UNITS[f.type].range > 0), blades = enemies.filter(f => UNITS[f.type].range === 0);
    const want = (u: Unit): boolean => !near(u, 2, blades) && ((near(u, 7, shooters) && !near(u, 2, shooters)) || forts.some(b => distanceTo(u.x, u.y, b) < BUILDINGS[b.type].range));
    for (const shield of [true, false]) { const ids = line.filter(u => u.shield !== shield && want(u) === shield).map(u => u.id); if (ids.length) out.push({ player: me, type: 'stance', units: ids, shield }); }
  }
  // Hill people fall back to the nearest trees when caught in the open by a larger force.
  if (habit.woods) {
    const enemies = [...foes(w, me)].filter(bears);
    const caught = army.filter(u => u.type !== 'ram' && u.order?.kind === 'attack' && dist2(u, hx, hy) > 196 && !inForest(w, tileOf(u.x), tileOf(u.y)) && 2 * enemies.filter(f => dist2(f, tileOf(u.x), tileOf(u.y)) < 49).length > 3 * army.filter(f => dist2(f, tileOf(u.x), tileOf(u.y)) < 49).length);
    const trees = caught[0] ? wood(tileOf(caught[0].x), tileOf(caught[0].y), 0, 8) : null; if (trees) { out.push({ player: me, type: 'move', units: caught.map(u => u.id), x: trees[0], y: trees[1], aggressive: false }); return out; }
  }
  const free = army.filter(u => !u.order), ids = free.map(u => u.id);
  if (ai.alarm && w.tick - ai.alarm.tick < 100 && !foreign(tileOf(ai.alarm.x), tileOf(ai.alarm.y)) && here(tileOf(ai.alarm.x), tileOf(ai.alarm.y))) { if (ids.length) out.push({ player: me, type: 'move', units: ids, x: tileOf(ai.alarm.x), y: tileOf(ai.alarm.y), aggressive: true }); return out; }
  // Raids stop growing short of the army cap. A size the army can never reach would end the raids for good, so a larger one waits for a single raid's time at most.
  const rival = w.europe ? w.europe.rivals[me] ?? null : null, border = rival !== null && rival !== 0 && me !== 0, gap = AI.waveGap * (border ? PEOPLE.pause : rival === 0 ? PEOPLE.share : 1);
  const raidSize = Math.min((w.tick > ai.nextWave + AI.waveGap ? AI.army : size) - 6, AI.waveSize + ai.waves * AI.waveGrowth);
  // An army marches on its stores: wait for two minutes of food, but never more than a minute late.
  const stores = stock.food >= free.length * 8 || w.tick > ai.nextWave + 60 * 20;
  const target = [...foeBuildings(w, me)].filter(b => canAttack(b) && (!w.europe || (b.owner === rival && prey(w, me, b) && landOf(w, b.ty * w.size + b.tx) === landOf(w, tc.ty * w.size + tc.tx)))).sort((a, b) => value(a) - value(b) || a.id - b.id)[0];
  const strike = (us: number[]): void => { if (target && us.length) out.push({ player: me, type: 'move', units: us, x: target.tx, y: target.ty, aggressive: true }); };
  // A raid between two peoples is over after a while. Everyone goes home, so neither wipes out the other.
  if (ai.recall !== null) {
    if (w.tick < ai.recall) return out;
    ai.recall = null; const [x, y] = front(0.4, 9), away = army.filter(u => dist2(u, x, y) > 144).map(u => u.id); if (away.length) out.push({ player: me, type: 'move', units: away, x, y, aggressive: false }); return out;
  }
  if (ai.staging) {
    const { x, y, until } = ai.staging, there = free.filter(u => dist2(u, x, y) < 64);
    const coming = army.filter(u => u.order && (u.order.kind === 'move' ? near2(u.order.x - x, u.order.y - y) : u.order.kind === 'attack' && u.order.resume?.kind === 'move' && near2(u.order.resume.x - x, u.order.resume.y - y)));
    if (coming.length && there.length < 4 * coming.length && w.tick < until) return out;
    ai.staging = null; strike(there.map(u => u.id)); return out;
  }
  // Nobody left to gather and no food for anyone new: nothing gets better by waiting, so everyone who is left attacks.
  if (!vills.length && !tc.queue.length && !canAfford(stock, queueCost(w, me, 'villager'))) { ai.staging = null; strike(ids); return out; }
  if (w.tick >= ai.nextWave && free.length >= raidSize && stores) {
    // In the living world, with neighbors on all sides, half of them stay as guards.
    const half = Math.ceil(ids.length / 2), go = w.europe ? ids.slice(0, Math.max(raidSize, rival === 0 ? Math.min(half, raidSize + PEOPLE.extra + ai.waves) : half)) : ids, t = target, trees = t && habit.woods ? wood(t.tx, t.ty, 12, 20) : null;
    if (t && trees) { ai.staging = { x: trees[0], y: trees[1], until: w.tick + 60 * 20 }; out.push({ player: me, type: 'move', units: go, x: trees[0], y: trees[1], aggressive: true }); w.events.push({ type: 'raid', owner: me, on: t.owner }); ai.waves++; ai.nextWave = w.tick + gap; if (border) ai.recall = w.tick + Math.floor(20 * Math.sqrt(near(t))) + PEOPLE.stay; }
    else if (t) { out.push({ player: me, type: 'move', units: go, x: t.tx, y: t.ty, aggressive: true }); w.events.push({ type: 'raid', owner: me, on: t.owner }); ai.waves++; ai.nextWave = w.tick + gap; if (border) ai.recall = w.tick + Math.floor(20 * Math.sqrt(near(t))) + PEOPLE.stay; }
    return out;
  }
  const [mx, my] = front(0.4, 9), sweep = w.tick % 120 < 20, [gx, gy] = (sweep && habit.woods ? wood(mx, my, 0, 9) : null) ?? [mx, my];
  const strays = free.filter(u => dist2(u, gx, gy) > 36).map(u => u.id);
  if (strays.length && sweep) out.push({ player: me, type: 'move', units: strays, x: gx, y: gy, aggressive: !w.europe }); // Between many neighbors, going back to one's post must not start a war.
  return out;

  /** Open tile among trees closest to (x, y), at most `hi` tiles away. With `lo` it is also that far off, and on the near side. */
  function wood(x: number, y: number, lo: number, hi: number): [number, number] | null {
    const far = (x - hx) * (x - hx) + (y - hy) * (y - hy); let best: [number, number] | null = null, bd = hi * hi + 1;
    for (let j = Math.max(1, y - hi); j < Math.min(w.size - 1, y + hi + 1); j++) for (let i = Math.max(1, x - hi); i < Math.min(w.size - 1, x + hi + 1); i++) {
      const d = (i - x) * (i - x) + (j - y) * (j - y); if (d < bd && d >= lo * lo && (!lo || (i - hx) * (i - hx) + (j - hy) * (j - hy) < far) && !isBlocked(w, j * w.size + i, me) && inForest(w, i, j)) { bd = d; best = [i, j]; }
    }
    return best;
  }
  function near(b: { tx: number; ty: number }): number { return (b.tx - hx) * (b.tx - hx) + (b.ty - hy) * (b.ty - hy); }
  function value(b: { type: BuildingType; tx: number; ty: number }): number { return near(b) - (b.type === 'townCenter' ? 300 : 0); }
}
/** Can something stand here without closing a way? The open tiles all around it must hang together in one piece, and be a third of the ring or more, so that people get in and out. */
export function harmless(w: World, p: PlayerId, tx: number, ty: number, size: number): boolean {
  const ring: boolean[] = [], look = (x: number, y: number): void => { ring.push(!isBlocked(w, y * w.size + x, p)); };
  for (let i = -1; i < size; i++) look(tx + i, ty - 1); for (let i = -1; i < size; i++) look(tx + size, ty + i); for (let i = size; i >= 0; i--) look(tx + i, ty + size); for (let i = size; i >= 0; i--) look(tx - 1, ty + i);
  return 3 * ring.filter(Boolean).length >= ring.length && ring.filter((open, i) => open && !ring[(i + 1) % ring.length]).length <= 1;
}
/** A spot in front of the town: some of the way to the middle of a small map, or some steps along the way to the nearest enemy on a big one. */
function toward(w: World, me: PlayerId, tc: Building, hx: number, hy: number): (share: number, steps: number) => [number, number] {
  if (!inLegs(w)) return share => [hx + Math.trunc((w.size / 2 - hx) * share), hy + Math.trunc((w.size / 2 - hy) * share)];
  // Neighbors who live close keep their guards closer to home, or the two would never stop fighting.
  let way: number[] | null = null, most = 0;
  return (_, steps) => {
    if (!way) { const foe = nearestTown(w, me, hx, hy); if (foe) most = Math.max(2, Math.floor(Math.max(Math.abs(foe.tx - tc.tx), Math.abs(foe.ty - tc.ty)) / 8)); way = foe ? route(w, me, (tc.ty + 4) * w.size + tc.tx + 1, { x: foe.tx, y: foe.ty, size: foe.size }) : []; }
    const t = way[Math.min(steps, most, way.length) - 1]; return t === undefined ? [hx, hy + 5] : [t % w.size, Math.floor(t / w.size)];
  };
}
/** The enemy Forum that lies closest, or in the living Europe that of the rival. */
function nearestTown(w: World, me: PlayerId, x: number, y: number): Building | null {
  let best: Building | null = null, bd = Infinity; for (const b of foeBuildings(w, me)) if (b.type === 'townCenter' && (!w.europe || (b.owner === w.europe.rivals[me] && landOf(w, b.ty * w.size + b.tx) === landOf(w, y * w.size + x)))) { const d = (b.tx + 2 - x) * (b.tx + 2 - x) + (b.ty + 2 - y) * (b.ty + 2 - y); if (d < bd) { bd = d; best = b; } } return best;
}
const near2 = (dx: number, dy: number): boolean => dx * dx + dy * dy < 64;
const dist2 = (u: Unit, x: number, y: number): number => { const dx = tileOf(u.x) - x, dy = tileOf(u.y) - y; return dx * dx + dy * dy; };
