import { TICK_RATE } from './types';

/**
 * The clock of the year, for the sim and for the pictures alike. It follows from the tick, so there is nothing to save or to hash.
 * In the sim only ships ask for it (`stormy` in `world.ts`): farming and marching are the same all year.
 */
/** Ticks from one spring to the next: 16 minutes. */
export const YEAR = 16 * 60 * TICK_RATE;
/** Ticks of the year that have passed when a match begins, with the snow just gone. */
const START = 1632;
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;
/** How far into the year a tick lies, in ticks. */
export const dayOf = (tick: number): number => (tick + START) % YEAR;
/** The first day of winter. It lasts for the last quarter of the year. */
export const WINTER_DAY = (YEAR * 3) / 4;
export const winterAt = (tick: number): boolean => dayOf(tick) >= WINTER_DAY;
