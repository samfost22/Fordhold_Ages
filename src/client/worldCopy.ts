import { EUROPE_ERA } from '../sim/data';
import { Sim } from '../sim/sim';
import { readSnapshot } from '../sim/snapshot';

/** Which saves of the living Europe are kept, and copies of them as files. The rules only, without any page code. */
export interface Kept { text: string; /** For the menu, so that it need not open the whole world. */ era: number; minutes: number }
/** The last save, an earlier one of the same world, `mid` on its way to becoming the earlier one, and the last save of another world that was replaced. */
export interface Shelf { now: Kept | null; mid: Kept | null; before: Kept | null; aside: Kept | null }
export const EMPTY: Shelf = { now: null, mid: null, before: null, aside: null };
/** The earlier save is at least so many minutes of play older than the last one, and at most twice as many. A save from a minute ago would be no help. */
export const GAP = 5;
/** A world younger than this is not worth losing the one that was set aside for. */
const YOUNG = 5;

/** Every world has its own seed, which stands at the very start of the save. */
const seedOf = (k: Kept): string => /"seed":(\d+)/.exec(k.text.slice(0, 200))?.[1] ?? '';
const setAside = (s: Shelf): Kept | null => (s.now && !(s.aside && s.now.minutes < YOUNG && s.aside.minutes > s.now.minutes) ? s.now : s.aside);
/** Whether a new world would push out one that was set aside before. */
export const losesAside = (s: Shelf): boolean => !!s.aside && setAside(s) !== s.aside;
/** Where everything belongs once `k` is the last save. `other`: it does not continue the world saved last, so that one is set aside. */
export function shelve(s: Shelf, k: Kept, other = false): Shelf {
  if (s.now && (other || seedOf(s.now) !== seedOf(k))) return { ...EMPTY, now: k, aside: setAside(s) };
  const due = !s.mid || k.minutes - s.mid.minutes >= GAP, later = s.before && s.before.minutes > k.minutes; // Whoever went back keeps the later save until play has passed it.
  return { now: k, mid: due ? s.now : s.mid, before: due && s.mid && !later ? s.mid : s.before, aside: s.aside };
}
/** Goes back to the earlier save or to the other world. The last save takes its place, so nothing is lost. */
export const swap = (s: Shelf, slot: 'before' | 'aside'): Shelf => (slot === 'before' ? (earlier(s) ? { ...s, now: earlier(s), mid: null, before: s.now } : s) : s.aside ? { ...EMPTY, now: s.aside, aside: s.now } : s);
/** The save to go back to, however young the world is. */
export const earlier = (s: Shelf): Kept | null => s.before ?? s.mid;

const PLAIN = /^[\w .:>-]*$/;
/** Names in a world are plain words. Anything else has been put there by hand and must not reach the page. */
const plain = (v: unknown): boolean => (typeof v === 'string' ? PLAIN.test(v) : Array.isArray(v) ? v.every(plain) : typeof v === 'object' && v !== null ? Object.entries(v).every(([k, x]) => PLAIN.test(k) && plain(x)) : true);
/** Reads a copy that somebody loads. It comes from outside, so it has to be a whole world that also runs. */
export function readCopy(text: string): Kept | { refused: string } {
  const no = { refused: 'This is not a copy of a world, or it is damaged. Nothing was changed.' };
  try {
    const raw: unknown = JSON.parse(text), held = plain(raw) ? readSnapshot(raw) : null; if (!held) return no;
    const { config, world } = held, { seed, ai, difficulty } = config; if (config.europe !== true || !world.europe || config.scenario || config.battle || !Number.isSafeInteger(seed) || seed < 0 || !Array.isArray(ai) || ai[0] || ai.length !== world.europe.peoples.length + 1 || ![undefined, 0, 1, 2].includes(difficulty) || !Number.isSafeInteger(world.tick)) return no;
    if (world.players[0].out) return { refused: 'Rome has already fallen in this world. Nothing was changed.' };
    // A few steps on a copy that is thrown away. Whatever is wrong with it shows here and not in the middle of play.
    const era = world.players[0].level, minutes = Math.floor(world.tick / 1200), trial = new Sim(config, held); for (let i = 0; i < 40; i++) trial.tick(); if (!Number.isSafeInteger(trial.hash()) || trial.world.tick !== world.tick || !(Number.isInteger(era) && era >= 1 && era <= EUROPE_ERA)) return no;
    return { text, era, minutes };
  } catch { return no; }
}
export const copyName = (k: Kept, era: string): string => `fordhold-world-${era.toLowerCase().replace(/\W+/g, '-')}-${k.minutes}-min.json`;
