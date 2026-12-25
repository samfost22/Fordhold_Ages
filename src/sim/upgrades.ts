import { BUILDINGS, ERA_NAMES, FIREARMS_ERA, FIREARMS_RANGE, FIREARMS_RELOAD, TECHS, UNITS } from './data';
import { type Building, type BuildingType, type Cost, type PlayerId, type Projectile, type ResourceKind, type TechId, type Unit, type UnitType, type World } from './types';

/** Every place where era and research change a number. Systems ask here instead of reading techs themselves. */
export const hasTech = (w: World, p: PlayerId, t: TechId): boolean => w.players[p].techs.includes(t);
const count = (w: World, p: PlayerId, ...ts: TechId[]): number => ts.filter(t => hasTech(w, p, t)).length;
const eraStep = (w: World, p: PlayerId): number => w.players[p].level - 1;
export const isTech = (t: UnitType | TechId): t is TechId => t in TECHS;
/** Era a tech leads to, or 0 for ordinary research. */
export const eraOf = (t: TechId): number => (/^era\d$/.test(t) ? Number(t[3]) : 0);
export const queueCost = (t: UnitType | TechId): Cost => (isTech(t) ? TECHS[t].cost : UNITS[t].cost);
export const queueTicks = (t: UnitType | TechId): number => (isTech(t) ? TECHS[t].ticks : UNITS[t].trainTicks);
export const canTrain = (w: World, p: PlayerId, t: UnitType): boolean => w.players[p].level >= UNITS[t].level && w.players[p].level <= UNITS[t].until;
export const unitName = (w: World, t: UnitType, p: PlayerId): string => ERA_NAMES[t]?.[eraStep(w, p)] ?? UNITS[t].name;

export function maxHp(w: World, b: { type: BuildingType; owner: PlayerId }): number {
  const base = BUILDINGS[b.type].hp, era = eraStep(w, b.owner);
  switch (b.type) {
    case 'townCenter': return base + era * 350;
    case 'wall': case 'gate': return base * [1, 3, 6][count(w, b.owner, 'stoneWalls', 'strongWalls')]!;
    case 'tower': return Math.floor((base * (hasTech(w, b.owner, 'strongTowers') ? 160 : 100) * (100 + 10 * Math.max(0, era - 2))) / 10000);
    default: return base + Math.floor((base * era * 15) / 100);
  }
}
/** Which look a building has. Most follow the era, 0 to 6; walls follow their own research, 0 to 2. */
export const tierOf = (w: World, type: BuildingType, p: PlayerId): number => (type === 'wall' || type === 'gate' ? count(w, p, 'stoneWalls', 'strongWalls') : eraStep(w, p));
/** Finished site upgrades, shown as pennants. */
export function badgesOf(w: World, type: BuildingType, p: PlayerId): number {
  switch (type) {
    case 'mill': return count(w, p, 'ploughs1', 'ploughs2', 'ploughs3');
    case 'lumberCamp': return count(w, p, 'saws1', 'saws2', 'saws3');
    case 'miningCamp': return count(w, p, 'shafts1', 'shafts2', 'shafts3');
    case 'barracks': return Math.min(3, count(w, p, 'weapons1', 'weapons2', 'weapons3', 'armor1', 'armor2', 'armor3'));
    case 'tower': return count(w, p, 'strongTowers');
    default: return 0;
  }
}
export function buildCost(w: World, p: PlayerId, type: BuildingType): Cost {
  if (hasTech(w, p, 'stoneWalls')) { if (type === 'wall') return { stone: 3 }; if (type === 'gate') return { wood: 10, stone: 20 }; }
  return BUILDINGS[type].cost;
}
export function gatherTicks(w: World, p: PlayerId, r: ResourceKind, base: number): number {
  const n = r === 'food' ? count(w, p, 'ploughs1', 'ploughs2', 'ploughs3') : r === 'wood' ? count(w, p, 'saws1', 'saws2', 'saws3') : count(w, p, 'shafts1', 'shafts2', 'shafts3');
  return Math.floor((base * [100, 80, 66, 55][n]! * (100 - 5 * eraStep(w, p))) / 10000);
}
/** Foot and mounted soldiers, who carry gear. Machines do not benefit from it. */
const isSoldier = (u: Unit): boolean => u.type === 'footman' || u.type === 'bowman' || u.type === 'lancer';
export const maxUnitHp = (w: World, u: { type: UnitType; owner: PlayerId }): number => Math.floor((UNITS[u.type].hp * (100 + 8 * eraStep(w, u.owner))) / 100);
export function unitDamage(w: World, u: Unit, vsBuilding: boolean): number {
  const d = UNITS[u.type], base = vsBuilding ? d.vsBuilding : d.attack; if (base === 0) return 0;
  return base + (isSoldier(u) ? eraStep(w, u.owner) + 2 * count(w, u.owner, 'weapons1', 'weapons2', 'weapons3') : 0);
}
export const unitArmor = (w: World, u: Unit): number => UNITS[u.type].armor + (isSoldier(u) ? count(w, u.owner, 'armor1', 'armor2', 'armor3') : 0);
const hasFirearm = (w: World, u: Unit): boolean => u.type === 'footman' && w.players[u.owner].level >= FIREARMS_ERA;
export const unitRange = (w: World, u: Unit): number => (hasFirearm(w, u) ? FIREARMS_RANGE : UNITS[u.type].range);
export const unitReload = (w: World, u: Unit): number => (hasFirearm(w, u) ? FIREARMS_RELOAD : UNITS[u.type].reload);
export const buildingDamage = (w: World, b: Building): number => BUILDINGS[b.type].attack + (b.type === 'tower' ? (hasTech(w, b.owner, 'strongTowers') ? 5 : 0) + 2 * Math.max(0, eraStep(w, b.owner) - 2) : b.type === 'townCenter' ? 2 * eraStep(w, b.owner) : 0);
export function projectileLook(w: World, p: PlayerId, from: UnitType | BuildingType): Projectile['look'] {
  if (from === 'cannon') return 'shell';
  return w.players[p].level >= 7 ? 'beam' : w.players[p].level >= FIREARMS_ERA ? 'shot' : 'arrow';
}

/** Next research offered at a building type: not owned, predecessor owned, inside the match's era limit. */
export const techsAt = (w: World, p: PlayerId, type: BuildingType): TechId[] => (Object.keys(TECHS) as TechId[]).filter(t => TECHS[t].at === type && !hasTech(w, p, t) && TECHS[t].level <= w.maxEra && eraOf(t) <= w.maxEra && (TECHS[t].needs === null || hasTech(w, p, TECHS[t].needs)));

/** Puts a player in an era at the start of a match. Call before placing anything of theirs. */
export function startInEra(w: World, p: PlayerId, era: number): void { w.players[p].level = era; for (let e = 2; e <= era; e++) w.players[p].techs.push(`era${e}` as TechId); }

export function completeTech(w: World, p: PlayerId, t: TechId): void {
  const mine = [...w.entities.values()].filter((e): e is Unit | Building => e.kind !== 'node' && e.owner === p), me = w.players[p];
  const cap = (e: Unit | Building): number => (e.kind === 'unit' ? maxUnitHp(w, e) : maxHp(w, e)), before = mine.map(cap);
  me.techs.push(t); if (eraOf(t)) me.level = eraOf(t);
  // Standing orders follow the times: rams become cannons.
  if (me.auto.units.includes('ram') && me.level > UNITS.ram.until) me.auto.units = [...me.auto.units.filter(u => u !== 'ram' && u !== 'cannon'), 'cannon'];
  mine.forEach((e, i) => { if (e.kind === 'unit' || e.complete) e.hp += cap(e) - before[i]!; });
  w.events.push({ type: 'researched', owner: p, tech: t });
}
