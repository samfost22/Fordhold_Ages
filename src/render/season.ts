import { valueNoise } from '../sim/math';
import { TICK_RATE, type World } from '../sim/types';

/** Seasons and weather change how the world looks and nothing else. Both follow from the clock of the match, so nothing here is saved, and the sim never asks. */

/** What a person wants to see: seasons and weather, seasons without weather, or summer all year. */
export type Look = 'all' | 'calm' | 'summer';
/** Ticks from one spring to the next, in how many steps the land changes, and the part of the year at which a match begins, with the snow just gone. */
export const YEAR = 16 * 60 * TICK_RATE, STEPS = 96;
const START = 0.085;
const NAMES = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;
export const clamp = (v: number): number => Math.max(0, Math.min(1, v));
const ramp = (a: number, b: number, v: number): number => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };

/** `year` runs from 0 to 1. `winter`, `spring` and `autumn` say how strongly the land shows each of them, 0 to 1. */
export interface Season { step: number; year: number; name: (typeof NAMES)[number]; winter: number; spring: number; autumn: number }
function at(step: number): Season {
  const year = (step + 0.5) / STEPS; return { step, year, name: NAMES[Math.floor(year * 4)]!, winter: year < 0.5 ? 1 - ramp(0, 0.08, year) : ramp(0.72, 0.84, year), spring: ramp(0.02, 0.08, year) * (1 - ramp(0.2, 0.34, year)), autumn: ramp(0.47, 0.6, year) * (1 - ramp(0.75, 0.84, year)) };
}
const ALL = Array.from({ length: STEPS }, (_, i) => at(i));
export const SUMMER = ALL[Math.floor(STEPS * 0.38)]!;
export const seasonAt = (tick: number): Season => ALL[Math.floor((tick / YEAR + START) * STEPS) % STEPS]!;
/** Battles were fought in summer, and the builder shows its map as it is. */
export const seasonOf = (w: World, look: Look, editing = false): Season => (look === 'summer' || w.battle || editing ? SUMMER : seasonAt(w.tick));

/** How cold a place is, from 0 for Africa to about 1.1 for the far north and the high mountains. `rock` is how deep in the mountains it lies. */
export function climate(w: World, x: number, y: number, rock = 0): number {
  const south = (x + y) / (2 * w.size); return w.europe ? Math.max(0, Math.min(1.1, (0.66 - south) * 4.3)) + (south < 0.74 ? rock * 0.45 : 0) : 0.36 - south * 0.12 + rock * 0.45;
}
/** How much of the ground lies under snow. It comes from the north and the heights, and goes back the same way. */
export const cover = (s: Season, cold: number): number => clamp(cold + s.winter * 1.08 - 1.08);
/** The same in three stages, for whatever is painted only a few times: none, some, deep. `luck` from 0 to 1 lets neighbors differ. */
export const snowStage = (s: Season, cold: number, luck = 0.5): 0 | 1 | 2 => { const c = cover(s, cold) + (luck - 0.5) * 0.16; return s.winter < 0.05 || c < 0.13 ? 0 : c < 0.55 ? 1 : 2; };
/** Leaves of a tree that sheds them: 0 fresh, 1 full, 2 turning, 3 red and gold, 4 bare. */
export const leafStage = (s: Season, luck = 0.5): 0 | 1 | 2 | 3 | 4 => { const y = s.year + (luck - 0.5) * 0.07; return y < 0.05 || y > 0.81 ? 4 : y < 0.2 ? 0 : y < 0.53 ? 1 : y < 0.62 ? 2 : 3; };

/** What stands in the fields: 0 shoots, 1 grain, 2 stubble, 3 nothing. */
export const cropStage = (s: Season): 0 | 1 | 2 | 3 => (s.year < 0.05 || s.year > 0.76 ? 3 : s.year < 0.24 ? 0 : s.year < 0.52 ? 1 : 2);

export interface Weather { /** 0 to 1. */ rain: number; snow: number }
const CLEAR: Weather = { rain: 0, snow: 0 };
let front: { seed: number; at: (x: number, y: number) => number } | null = null;
/** Fronts pass over the map, so it can rain in one place and not in another. More of them come in autumn and winter, and fewer in the south. */
export function weatherAt(w: World, look: Look, x: number, y: number, cold: number): Weather {
  if (look !== 'all' || w.battle) return CLEAR; if (front?.seed !== w.seed) front = { seed: w.seed, at: valueNoise(w.seed + 77) };
  const s = seasonAt(w.tick), v = front.at(w.tick / 1300 + x / 70, y / 70 + 9.5), dry = 0.66 - s.autumn * 0.13 - s.winter * 0.12 - s.spring * 0.05 + (cold <= 0 ? 0.16 : 0), wet = clamp((v - dry) * 6); if (!wet) return CLEAR;
  const white = clamp((cover(s, cold) - 0.12) * 8); return { rain: wet * (1 - white), snow: wet * white };
}
