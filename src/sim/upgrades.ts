import { BATTLE, BOUNTY, BUILDINGS, CORVUS, DOMUS_ROOM, ERA_PRICE, FOUNDING, GREAT, HUNGRY_PERCENT, MARKET, SHIELD_WALL, TECHS, UNITS, WINTER } from './data';
import { HEADINGS } from './math';
import { afloat, fights, inCover, stormy, warship } from './world';
import { ONE, type BoonId, type Building, type BuildingType, type Cost, type PlayerId, type Projectile, type ResourceKind, type TechId, type Unit, type UnitType, type World } from './types';

/** Every place where era and research change a number. Systems ask here instead of reading techs themselves. */
export const hasTech = (w: World, p: PlayerId, t: TechId): boolean => w.players[p].techs.includes(t);
const count = (w: World, p: PlayerId, ...ts: TechId[]): number => ts.filter(t => hasTech(w, p, t)).length;
const eraStep = (w: World, p: PlayerId): number => w.players[p].level - 1;
export const isTech = (t: UnitType | TechId): t is TechId => t in TECHS;
/** Era a tech leads to, or 0 for ordinary research. */
export const eraOf = (t: TechId): number => (/^era\d$/.test(t) ? Number(t[3]) : 0);
const hasBoon = (w: World, p: PlayerId, b: BoonId): boolean => w.players[p].boons.includes(b);
/** The era a great building belongs to, or 0 for every other building. */
export const greatEra = (t: BuildingType): number => (GREAT[BUILDINGS[t].level]?.includes(t) ? BUILDINGS[t].level : 0);
/** Has this side ever finished this great building? Then the choice is made, even if it is lost. Only Rome has them. */
export const chosen = (w: World, p: PlayerId, t: BuildingType): boolean => w.europe !== null && w.players[p].side === 'rome' && w.europe.great.some(g => g.type === t);
/** Does this great building stand right now, so that it counts? */
export const stands = (w: World, p: PlayerId, t: BuildingType): boolean => w.europe !== null && w.players[p].side === 'rome' && w.europe.great.some(g => g.type === t && g.id !== 0);
/** Soldiers on land, but neither rams nor healers: those whom great buildings train faster and make tougher. */
const warrior = (t: UnitType): boolean => fights({ type: t } as Unit) && t !== 'ram';
/** What research costs a side. Nobody reads `TECHS[t].cost` directly. */
export function techCost(w: World, p: PlayerId, t: TechId, counts = stands): Cost {
  const percent = (w.europe && eraOf(t) ? ERA_PRICE : 100) * (counts(w, p, 'curia') ? BOUNTY.research : 100), c = TECHS[t].cost;
  return percent === 10000 ? c : (Object.fromEntries(Object.entries(c).map(([r, n]) => [r, Math.floor((n * percent) / 10000)])) as Cost);
}
/** What comes back when something in a queue is cancelled. Whoever chose a great building always gets the lower price back, or one could order, pull it down and gain. */
export const refund = (w: World, p: PlayerId, t: UnitType | TechId): Cost => queueCost(w, p, t, chosen);
export function queueCost(w: World, p: PlayerId, t: UnitType | TechId, counts = stands): Cost {
  if (isTech(t)) return techCost(w, p, t, counts);
  const percent = [UNITS[t].sea && counts(w, p, 'porticus') ? BOUNTY.ships : t !== 'villager' && hasBoon(w, p, 'levy') ? 85 : 100, t === 'rider' && hasTech(w, p, 'latinAllies') ? 75 : 100], silver = t !== 'ram' && !UNITS[t].sea && hasTech(w, p, 'denarius') ? 80 : 100, cost = UNITS[t].cost;
  return silver === 100 && percent.every(n => n === 100) ? cost : Object.fromEntries(Object.entries(cost).map(([r, n]) => [r, Math.floor((n * percent[0]! * percent[1]! * (r === 'gold' ? silver : 100)) / 1000000)]));
}
export function queueTicks(w: World, p: PlayerId, t: UnitType | TechId): number {
  if (isTech(t)) return TECHS[t].ticks;
  const haste = t === 'villager' ? (stands(w, p, 'circus') ? BOUNTY.villagers : 100) : warrior(t) && stands(w, p, 'campus') ? BOUNTY.soldiers : 100;
  return Math.floor((UNITS[t].trainTicks * haste * (t !== 'villager' && hasTech(w, p, 'pay') ? 75 : 100) * (t === 'rider' && hasTech(w, p, 'latinAllies') ? 75 : 100)) / 1000000);
}
/** Percent that a Market keeps of each swap. */
export const spreadOf = (w: World, p: PlayerId): number => (stands(w, p, 'saturn') ? BOUNTY.spread : MARKET.spread);
/** Goods that fit on a ship. */
export const holdOf = (w: World, s: { type: UnitType; owner: PlayerId }): number => Math.floor(((UNITS[s.type].hold ?? 0) * (stands(w, s.owner, 'porticus') ? BOUNTY.hold : 100)) / 100);
/** Work it takes to finish a building. */
export const buildTicks = (w: World, p: PlayerId, t: BuildingType): number => (hasBoon(w, p, 'builders') ? Math.floor((BUILDINGS[t].buildTicks * 100) / 125) : BUILDINGS[t].buildTicks);
/** In the living Europe riders and rams have a building of their own. */
const APART: ReadonlySet<UnitType> = new Set([...BUILDINGS.stable.trains, ...BUILDINGS.workshop.trains]), ON_FOOT = BUILDINGS.barracks.trains.filter(t => !APART.has(t));
/** Whom a building trains in this match, whatever the side and its era. Nobody reads `BUILDINGS[t].trains` directly. */
export const trainsAt = (w: World, type: BuildingType): readonly UnitType[] => (w.europe && type === 'barracks' ? ON_FOOT : BUILDINGS[type].trains);
/** Units a side has at all, whatever its era. */
export const knows = (w: World, p: PlayerId, t: UnitType): boolean => (UNITS[t].sea ? w.europe !== null : UNITS[t].battle ? w.europe !== null && UNITS[t].peoples?.includes(w.players[p].side) === true : UNITS[t].side === undefined || UNITS[t].side === w.players[p].side);
export const canTrain = (w: World, p: PlayerId, t: UnitType): boolean => knows(w, p, t) && w.players[p].level >= UNITS[t].level;

export function maxHp(w: World, b: { type: BuildingType; owner: PlayerId }): number {
  const base = BUILDINGS[b.type].hp, era = eraStep(w, b.owner), quarry = hasTech(w, b.owner, 'grottaOscura') ? 150 : 100;
  switch (b.type) {
    case 'townCenter': return base + era * 350;
    case 'wall': case 'gate': return Math.floor((base * (hasTech(w, b.owner, 'stoneWalls') ? 3 : 1) * quarry) / 100);
    case 'tower': return Math.floor((base * (hasTech(w, b.owner, 'strongTowers') ? 160 : 100) * (100 + 10 * Math.max(0, era - 1)) * quarry) / 1000000);
    default: return base + Math.floor((base * era * 15) / 100);
  }
}
/** Which look a building has. Most follow the era, from 0; walls follow their own research, 0 or 1. */
export const tierOf = (w: World, type: BuildingType, p: PlayerId): number => (type === 'wall' || type === 'gate' ? count(w, p, 'stoneWalls') : eraStep(w, p));
/** Finished site upgrades, shown as pennants. */
export function badgesOf(w: World, type: BuildingType, p: PlayerId): number {
  switch (type) {
    case 'mill': return count(w, p, 'ploughs1', 'ploughs2');
    case 'lumberCamp': return count(w, p, 'saws1', 'saws2');
    case 'miningCamp': return count(w, p, 'shafts1', 'shafts2');
    case 'barracks': return Math.min(3, count(w, p, 'weapons1', 'weapons2', 'armor1', 'armor2', 'swords'));
    case 'tower': return count(w, p, 'strongTowers');
    default: return 0;
  }
}
/** Era a building needs. Only the living Europe has further Forums, and there they wait for the Kingdom. */
export const levelOf = (w: World, type: BuildingType): number => (w.europe && type === 'townCenter' ? FOUNDING.level : BUILDINGS[type].level);
export function buildCost(w: World, p: PlayerId, type: BuildingType): Cost {
  if (hasTech(w, p, 'stoneWalls')) { if (type === 'wall') return { stone: 3 }; if (type === 'gate') return { wood: 10, stone: 20 }; }
  return BUILDINGS[type].cost;
}
export function gatherTicks(w: World, p: PlayerId, r: ResourceKind, base: number): number {
  const n = r === 'food' ? count(w, p, 'ploughs1', 'ploughs2') : r === 'wood' ? count(w, p, 'saws1', 'saws2') : count(w, p, 'shafts1', 'shafts2');
  return Math.floor((base * [100, 80, 66][n]! * (100 - 5 * eraStep(w, p))) / 10000);
}
/** People who carry gear. Rams and healers do not benefit from it. */
export const isSoldier = (u: Unit): boolean => fights(u) && u.type !== 'ram';
export const maxUnitHp = (w: World, u: { type: UnitType; owner: PlayerId }): number => Math.floor((UNITS[u.type].hp * (100 + 8 * eraStep(w, u.owner)) * (w.battle ? BATTLE.toughness : 100) * (warrior(u.type) && stands(w, u.owner, 'honos') ? BOUNTY.health : 100)) / 1000000);
const fed = (u: Unit, n: number): number => (u.hungry ? Math.max(1, Math.floor((n * HUNGRY_PERCENT) / 100)) : n);
export function unitDamage(w: World, u: Unit, vsBuilding: boolean): number {
  const d = UNITS[u.type], base = vsBuilding ? d.vsBuilding : d.attack; if (base === 0) return 0;
  const full = base + (isSoldier(u) ? eraStep(w, u.owner) + 2 * count(w, u.owner, 'weapons1', 'weapons2', ...(d.range ? [] : ['swords' as const])) : 0);
  return fed(u, d.forest && inCover(w, u) ? Math.floor((full * (100 + d.forest.damage)) / 100) : full);
}
/** What one blow does to this target before its armor. */
export function strike(w: World, u: Unit, t: Unit | Building): number {
  const base = unitDamage(w, u, t.kind === 'building'), percent = t.kind === 'unit' ? UNITS[u.type].versus?.[t.type] : undefined;
  const blow = percent ? Math.floor((base * percent) / 100) : base;
  return w.battle && t.kind === 'unit' && fromBehind(t, u.x, u.y) ? Math.floor((blow * BATTLE.behind) / 100) : blow;
}
/** Whether (x, y) lies in the third of the circle at someone's back. */
export function fromBehind(t: Unit, x: number, y: number): boolean {
  const [hx, hy] = HEADINGS[t.heading]!, dx = x - t.x, dy = y - t.y, side = hx * dx + hy * dy;
  return side < 0 && 4 * side * side > (dx * dx + dy * dy) * (hx * hx + hy * hy);
}
export const volleyDamage = (w: World, u: Unit): number => { const v = UNITS[u.type].volley; return v ? Math.floor(((v + 2 * count(w, u.owner, 'weapons1', 'weapons2') + (hasTech(w, u.owner, 'heavyJavelins') ? 8 : 0)) * (w.battle ? BATTLE.volley : 100)) / 100) : 0; };
/** Ticks until the next javelins: 25 seconds, or never again in a battle. */
export const volleyTicks = (w: World): number => (w.battle ? 1e9 : 25 * 20);
export const unitArmor = (w: World, u: Unit): number => UNITS[u.type].armor + (u.path.length || (u.block !== undefined && u.state === 'moving') ? 0 : UNITS[u.type].brace ?? 0) + (isSoldier(u) ? count(w, u.owner, 'armor1', 'armor2') : 0) + (UNITS[u.type].forest && inCover(w, u) ? UNITS[u.type].forest!.armor : 0);
/** People a finished building has room for. */
export const roomIn = (w: World, b: { type: BuildingType; owner: PlayerId }): number => (b.type === 'house' ? DOMUS_ROOM[Math.min(w.players[b.owner]!.level, DOMUS_ROOM.length) - 1]! + (hasTech(w, b.owner, 'aqueduct') ? 5 : 0) : BUILDINGS[b.type].pop);
/** Travel on a road compared with open ground, in percent. It depends on who laid the road, not on who walks it. */
export const roadPercent = (w: World, builder: PlayerId): number => (hasTech(w, builder, 'pavedRoads') ? 160 : 140);
/** Lashed to an enemy ship, so it cannot get away. */
export const gripped = (w: World, u: Unit): boolean => u.held !== undefined && u.held.until >= w.tick;
/** Boarding bridges make a warship heavy, which tells in a rough sea. */
const bridged = (w: World, u: Unit): boolean => warship(u) && hasTech(w, u.owner, 'corvus');
/** Percent of the usual number of men that a crew strikes down while it boards another ship. */
export const boardingPercent = (w: World, u: Unit): number => (bridged(w, u) ? CORVUS.kills : 100);
/** Health a ship loses each second in winter, far from the coast. */
export const winterWear = (w: World, u: Unit): number => (bridged(w, u) ? CORVUS.wear : WINTER.wear);
export function unitSpeed(w: World, u: Unit): number {
  if (afloat(u)) return gripped(w, u) ? 0 : Math.floor((UNITS[u.type].speed * (warship(u) && hasTech(w, u.owner, 'rowers') ? 115 : 100) * (stormy(w) ? (bridged(w, u) ? CORVUS.pace : WINTER.pace) : 100)) / 10000);
  const road = w.roads[Math.floor(u.y / ONE) * w.size + Math.floor(u.x / ONE)]!, speed = UNITS[u.type].speed;
  const pace = fed(u, road ? Math.floor((speed * roadPercent(w, (road - 1) as PlayerId)) / 100) : speed);
  return u.shield ? Math.floor((pace * SHIELD_WALL.speed) / 100) : pace;
}
export const unitRange = (_w: World, u: Unit): number => UNITS[u.type].range;
export const unitReload = (_w: World, u: Unit): number => (u.shield ? Math.floor((UNITS[u.type].reload * SHIELD_WALL.reload) / 100) : UNITS[u.type].reload);
/** What is left of a missile thrown from (x, y) once a raised shield wall has met it, or missed it from behind. */
export function missileDamage(w: World, t: Unit | Building, amount: number, x: number, y: number): number {
  if (t.kind !== 'unit') return amount;
  if (!t.shield) return w.battle && fromBehind(t, x, y) ? Math.floor((amount * BATTLE.behind) / 100) : amount;
  const [hx, hy] = HEADINGS[t.heading]!, side = hx * (x - t.x) + hy * (y - t.y);
  return side === 0 ? amount : Math.floor((amount * (side > 0 ? SHIELD_WALL.front : SHIELD_WALL.behind)) / 100);
}
export const buildingDamage = (w: World, b: Building): number => BUILDINGS[b.type].attack + (b.type === 'tower' ? (hasTech(w, b.owner, 'strongTowers') ? 5 : 0) + 2 * Math.max(0, eraStep(w, b.owner) - 1) : b.type === 'townCenter' ? 2 * eraStep(w, b.owner) : 0);
export const projectileLook = (from: UnitType | BuildingType): Projectile['look'] => (from === 'slinger' ? 'stone' : from === 'archer' ? 'arrow' : 'javelin');

/** Next research offered at a building type: not owned or remembered, predecessor owned, inside the match's era limit, and lessons only to those who won them. */
export const techsAt = (w: World, p: PlayerId, type: BuildingType): TechId[] => (Object.keys(TECHS) as TechId[]).filter(t => TECHS[t].at === type && !hasTech(w, p, t) && !w.players[p].known.includes(t) && (!TECHS[t].lesson || w.players[p].lessons.includes(t)) && (TECHS[t].side === undefined || TECHS[t].side === w.players[p].side) && TECHS[t].level <= w.maxEra && eraOf(t) <= w.maxEra && (TECHS[t].needs === null || hasTech(w, p, TECHS[t].needs)));

/** Puts a player in an era at the start of a match. Call before placing anything of theirs. */
export function startInEra(w: World, p: PlayerId, era: number): void { w.players[p].level = era; for (let e = 2; e <= era; e++) w.players[p].techs.push(`era${e}` as TechId); recall(w, p); }
/** Remembered research comes back once the town reaches its era. */
function recall(w: World, p: PlayerId): void {
  const me = w.players[p];
  for (const t of me.known.filter(t => TECHS[t].level <= me.level)) me.techs.push(t);
  me.known = me.known.filter(t => TECHS[t].level > me.level);
}

export function completeTech(w: World, p: PlayerId, t: TechId): void {
  const mine = [...w.actors.values()].filter(e => e.owner === p).flatMap(e => (e.kind === 'unit' && e.aboard ? [e, ...e.aboard] : [e])), me = w.players[p];
  const cap = (e: Unit | Building): number => (e.kind === 'unit' ? maxUnitHp(w, e) : maxHp(w, e)), before = mine.map(cap);
  me.techs.push(t); if (eraOf(t)) { me.level = eraOf(t); recall(w, p); }
  mine.forEach((e, i) => { if (e.kind === 'unit' || e.complete) e.hp += cap(e) - before[i]!; });
  w.events.push({ type: 'researched', owner: p, tech: t });
}
