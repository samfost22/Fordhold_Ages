import { BUILDINGS, GREAT } from './data';
import { chosen, greatEra, maxUnitHp } from './upgrades';
import type { Building, BuildingType, PlayerId, World } from './types';
import { buildings } from './world';

/**
 * Great buildings of Rome in the living Europe: one of two in each era, once in the whole empire, and it counts for every town.
 * `World.europe.great` lists those that were finished. That choice is final. If such a building is lost its effect stops, and only the same one can be built again.
 * What they do is asked for in `upgrades.ts` through `stands`, like research.
 */

/** The other one of the two. */
export const rivalOf = (type: BuildingType): BuildingType => { const [a, b] = GREAT[greatEra(type)]!; return type === a ? b : a; };
/** Why a side cannot begin a great building, or null. Null for every other building. */
export function barredGreat(w: World, p: PlayerId, type: BuildingType): string | null {
  if (!greatEra(type)) return null; if (!w.europe || w.players[p]!.side !== 'rome') return 'Only Rome in the living Europe builds this';
  const other = rivalOf(type); if (chosen(w, p, other)) return `You chose the ${BUILDINGS[other].name}, and that is final`;
  for (const b of buildings(w, p)) { if (b.type === type) return `There is a ${BUILDINGS[type].name} already`; if (b.type === other) return `The ${BUILDINGS[other].name} is being built. Remove it first if you want the other one`; }
  return null;
}
/** Great buildings that a side could begin now, the two of an era side by side. Eras it has not reached yet are left out. */
export const greatChoices = (w: World, p: PlayerId): BuildingType[] => Object.values(GREAT).flat().filter(t => BUILDINGS[t].level <= w.players[p]!.level && barredGreat(w, p, t) === null);

/** Something changes what the soldiers of a side can bear. Everyone gains or loses the same share, and nobody dies of it. */
function steel(w: World, p: PlayerId, change: () => void): void {
  const us = [...w.actors.values()].flatMap(e => (e.kind === 'unit' && e.owner === p ? [e, ...(e.aboard ?? [])] : [])), before = us.map(u => maxUnitHp(w, u)); change();
  us.forEach((u, i) => { u.hp = Math.max(1, u.hp + maxUnitHp(w, u) - before[i]!); });
}
/** A building stands. If it is a great one it takes effect, and the choice is made. */
export function raise(w: World, b: Building): void {
  if (!w.europe || !greatEra(b.type) || w.players[b.owner]!.side !== 'rome') return; const { great } = w.europe, old = great.find(g => g.type === b.type);
  steel(w, b.owner, () => { if (old) old.id = b.id; else great.push({ type: b.type, id: b.id }); }); w.events.push({ type: 'great', owner: b.owner, building: b.type, lost: false });
}
/** A building is gone. */
export function topple(w: World, b: Building): void {
  const g = w.europe?.great.find(g => g.id === b.id); if (!g) return; steel(w, b.owner, () => { g.id = 0; }); w.events.push({ type: 'great', owner: b.owner, building: b.type, lost: true });
}
