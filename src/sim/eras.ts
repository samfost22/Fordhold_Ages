import { BUILDINGS, EARN, ERAS } from './data';
import { forums } from './towns';
import { eraOf } from './upgrades';
import type { BuildingType, Era, PlayerId, TechId, World } from './types';
import { buildings, population } from './world';

/** One line of the checklist: a building that has to stand, any great building, or people and towns, where one of the two is enough. */
export type Need = { met: boolean } & ({ kind: 'building'; type: BuildingType } | { kind: 'great' } | { kind: 'growth'; people: number; towns: number; have: { people: number; towns: number } });
/** The next era of a side, or null at the end of its road. */
export const nextEra = (w: World, p: PlayerId): Era | null => (w.players[p].level < w.maxEra ? ((w.players[p].level + 1) as Era) : null);
/** What a side has to show for an era. Only the living Europe asks for anything. The same list serves the rule, the computer and the checklist at the Forum. */
export function eraNeeds(w: World, p: PlayerId, era: number): Need[] {
  const e = w.europe ? EARN[era] : undefined; if (!e) return [];
  const stands = new Set<BuildingType>(); for (const b of buildings(w, p)) if (b.complete) stands.add(b.type);
  const list: Need[] = e.buildings.map(type => ({ kind: 'building', type, met: stands.has(type) }));
  if (e.great && w.players[p].side === 'rome') list.push({ kind: 'great', met: w.europe!.great.some(g => g.id !== 0) });
  if (e.growth) { const have = { people: population(w, p).used, towns: [...forums(w, p)].length }; list.push({ kind: 'growth', ...e.growth, have, met: have.people >= e.growth.people || have.towns >= e.growth.towns }); }
  return list;
}
export const earned = (w: World, p: PlayerId, era: number): boolean => eraNeeds(w, p, era).every(n => n.met);
const ORDER = ['', 'first', 'second', 'third', 'fourth'];
export const needText = (n: Need): string => (n.kind === 'building' ? BUILDINGS[n.type].name : n.kind === 'great' ? 'great building' : `${n.people} people or a ${ORDER[n.towns]} town`);
const and = (words: string[]): string => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words.join(''));
/** Everything an era asks for, in words. */
export const needsText = (w: World, p: PlayerId, era: number, missing = false): string => and(eraNeeds(w, p, era).filter(n => !missing || !n.met).map(n => (n.kind === 'growth' ? needText(n) : `a ${needText(n)}`)));
/** Why a side may not begin this research yet, or null. */
export function unearned(w: World, p: PlayerId, t: TechId): string | null { const era = eraOf(t), lack = era ? needsText(w, p, era, true) : ''; return lack ? `The ${ERAS[era - 1]} era still needs ${lack}` : null; }
