import { MAX_VETERANS, SIDE_OF, TECHS, UNITS } from '../sim/data';
import { defended, HOME, ITALY, type ProvinceDef } from '../sim/provinces';
import type { SimConfig } from '../sim/sim';
import type { BoonId, Difficulty, TechId, UnitType, World } from '../sim/types';
import { eraOf } from '../sim/upgrades';
import { units } from '../sim/world';
import { keep, raw, read, remove, write } from './storage';

/** What survives from one province to the next. Provinces are kept by id, so the save still fits when later chapters add more. */
export interface Progress { version: 1; won: string[]; known: TechId[]; veterans: UnitType[] }
type Map_ = readonly ProvinceDef[];
export const fresh = (): Progress => ({ version: 1, won: [], known: [], veterans: [] });

export const provinceOf = (id: string | undefined, map: Map_ = ITALY): ProvinceDef | undefined => map.find(p => p.id === id);
const held = (p: Progress, map: Map_): ProvinceDef[] => map.filter(d => p.won.includes(d.id));
export const boonsOf = (p: Progress, map: Map_ = ITALY): BoonId[] => held(p, map).map(d => d.reward);
export const lessonsOf = (p: Progress, map: Map_ = ITALY): TechId[] => held(p, map).map(d => d.lesson);
/** Provinces you can attack now: not yet won, and next to land you hold. */
export const available = (p: Progress, map: Map_ = ITALY): ProvinceDef[] => map.filter(d => !p.won.includes(d.id) && d.borders.some(b => b === HOME || p.won.includes(b)));

/** Soldiers of Rome who can march on. Villagers stay to farm, and rams are built anew. */
export const canFollow = (t: unknown): t is UnitType => typeof t === 'string' && Object.hasOwn(UNITS, t) && t !== 'villager' && t !== 'ram' && [undefined, SIDE_OF[0]].includes(UNITS[t as UnitType].side);
const worth = (t: UnitType): number => Object.values(UNITS[t].cost).reduce((a, b) => a + b, 0);
const ORDER = Object.keys(UNITS) as UnitType[];
/** Most valuable first, so the front of the list is the best pick. */
export const byWorth = (list: readonly UnitType[]): UnitType[] => [...list].sort((a, b) => worth(b) - worth(a) || ORDER.indexOf(a) - ORDER.indexOf(b));
export const survivors = (w: World): UnitType[] => byWorth([...units(w, 0)].map(u => u.type).filter(canFollow));

/** Everything Rome takes into a match for this province, or null if it cannot be attacked now. */
export function configFor(p: Progress, id: string, seed: number, difficulty: Difficulty, map: Map_ = ITALY): SimConfig | null {
  const d = available(p, map).find(d => d.id === id); if (!d) return null;
  return { seed, ai: [false, true], scenario: { ...defended(d, held(p, map).length, p.veterans.length), difficulty }, campaign: { province: id, boons: boonsOf(p, map), known: [...p.known], lessons: lessonsOf(p, map), veterans: [...p.veterans] } };
}
/** Research carries over, eras do not. Soldiers who were not chosen settle in the new province. */
export function afterWin(p: Progress, id: string, w: World, chosen: readonly UnitType[]): Progress {
  const me = w.players[0], learned = new Set<TechId>([...p.known, ...me.known, ...me.techs]);
  return { version: 1, won: p.won.includes(id) ? p.won : [...p.won, id], known: (Object.keys(TECHS) as TechId[]).filter(t => !eraOf(t) && learned.has(t)), veterans: byWorth(chosen.filter(canFollow)).slice(0, MAX_VETERANS) };
}

/** Rebuilds progress from untrusted data. Unknown names are dropped. Null when it is not a campaign save this version can open. */
export function readProgress(data: unknown, map: Map_ = ITALY): Progress | null {
  const r = data as Partial<Record<keyof Progress, unknown>> | null; if (typeof r !== 'object' || r === null || r.version !== 1) return null;
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []), p: Progress = { ...fresh(), won: map.map(d => d.id).filter(id => list(r.won).includes(id)) }, lessons = lessonsOf(p, map);
  for (const t of Object.keys(TECHS) as TechId[]) if (list(r.known).includes(t) && !eraOf(t) && (!TECHS[t].lesson || lessons.includes(t)) && (TECHS[t].needs === null || p.known.includes(TECHS[t].needs))) p.known.push(t);
  p.veterans = p.won.length ? byWorth(list(r.veterans).filter(canFollow)).slice(0, MAX_VETERANS) : [];
  return p;
}
const KEY = 'fordhold.campaign', OLD = 'fordhold.campaign.old';
/** `lost` means something is stored that cannot be opened. It is set aside, not deleted, when the next save is written. */
export function loadCampaign(): { progress: Progress; lost: boolean } { const p = readProgress(read(KEY)); return { progress: p ?? fresh(), lost: p === null && raw(KEY) !== null }; }
export function saveCampaign(p: Progress): boolean { const before = raw(KEY); if (before !== null && loadCampaign().lost) keep(OLD, before); return write(KEY, p); }
export const clearCampaign = (): void => remove(KEY);
