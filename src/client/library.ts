import { Terrain, TOWN_SIZE as N } from '../sim/types';
import { DEFAULT_RULES, exportScenario, fits, readScenario, type Parsed, type Scenario } from '../sim/scenario';
import { Sim } from '../sim/sim';
import { LAST_ERA } from '../sim/data';
import { readSnapshot, type Snapshot } from '../sim/snapshot';
import { addBuilding, addUnit, nodes, removeEntity } from '../sim/world';
import { read, remove, write } from './storage';

/** Scenarios kept in this browser, and the text codes used to share them. */
const KEY = 'fordhold.scenarios', DRAFT = 'fordhold.draft', PREFIX = 'FH1.';

/** A saved scenario, or one this version cannot open. Those stay in the list so that nothing is lost by saving another. */
export interface SavedEntry { name: string; parsed: Parsed }
const nameOf = (raw: unknown): string => { const n = (raw as { name?: unknown } | null)?.name; return typeof n === 'string' ? n.slice(0, 40) : 'Scenario'; };
const rawSaved = (): unknown[] => { const v = read(KEY); return Array.isArray(v) ? v : []; };
export const listSaved = (): SavedEntry[] => rawSaved().map(raw => ({ name: nameOf(raw), parsed: readScenario(raw) }));
const put = (s: unknown): boolean => write(KEY, [s, ...rawSaved().filter(o => nameOf(o) !== nameOf(s))].slice(0, 30));
/** Same name replaces. */
export const saveScenario = (s: Scenario): boolean => put(s);
export const deleteScenario = (name: string): void => { write(KEY, rawSaved().filter(o => nameOf(o) !== name)); };
/** A draft this version cannot open moves to the saved list, because the builder is about to overwrite it. */
export function loadDraft(): Scenario | null { const raw = read(DRAFT), p = readScenario(raw); if (p.scenario) return p.scenario; if (raw && put(raw)) write(DRAFT, null); return null; }
export const saveDraft = (s: Scenario): void => { write(DRAFT, s); };

/** One match in progress for each way of playing, so a single match never overwrites a campaign match. */
export type Slot = 'menu' | 'campaign' | 'battle';
const MATCH: Record<Slot, string> = { menu: 'fordhold.match', campaign: 'fordhold.campaign.match', battle: 'fordhold.battle.match' };
export const saveMatch = (s: Snapshot, slot: Slot): boolean => write(MATCH[slot], s);
export const loadMatch = (slot: Slot) => readSnapshot(read(MATCH[slot]));
/** A save exists but comes from a version whose matches cannot continue. */
export const staleMatch = (slot: Slot): boolean => read(MATCH[slot]) !== null && loadMatch(slot) === null;
export const clearMatch = (slot: Slot): void => remove(MATCH[slot]);

export function toCode(s: Scenario): string { let b = ''; for (const c of new TextEncoder().encode(JSON.stringify(s))) b += String.fromCharCode(c); return PREFIX + btoa(b); }
export function fromCode(text: string): Parsed {
  const t = text.trim(), junk = readScenario(null); if (!t.startsWith(PREFIX) || t.length > 200000) return junk;
  try { return readScenario(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.slice(PREFIX.length)), c => c.charCodeAt(0))))); } catch { return junk; }
}
export const randomMap = (): Scenario => exportScenario(new Sim({ seed: Math.floor(Math.random() * 1e6), ai: [false, false] }).world, DEFAULT_RULES);
export const blankMap = (): Scenario => ({ version: 3, ...DEFAULT_RULES, terrain: `${(N * N).toString(36)}G`, nodes: { berries: '', tree: '', goldVein: '', stoneOutcrop: '' }, roads: ['', ''], buildings: [], units: [] });

let cached: Scenario[] | null = null;
export function samples(): Scenario[] {
  if (cached) return cached;
  const siege = new Sim({ seed: 77, ai: [false, false] }).world; siege.terrain.forEach((t, i) => { if (t === Terrain.Ford && Math.abs((i % N) - 32) > 8) siege.terrain[i] = Terrain.Water; });
  for (let i = 4; i <= 23; i++) for (const [x, y] of [[i, 42], [23, 38 + i]] as const) { const gate = i === 14 || i === 15; if (fits(siege, x, y, 1, true)) addBuilding(siege, gate ? 'gate' : 'wall', 0, x, y, true); }
  for (const [x, y] of [[19, 44], [10, 44], [20, 51]] as const) { for (const n of [...nodes(siege)]) if (n.tx >= x && n.tx < x + 2 && n.ty >= y && n.ty < y + 2) removeEntity(siege, n); if (fits(siege, x, y, 2, true)) addBuilding(siege, 'tower', 0, x, y, true); }
  for (let i = 0; i < 8; i++) if (fits(siege, 16 + (i % 4), 47 + (i >> 2), 1, true)) addUnit(siege, i < 4 ? 'militia' : 'slinger', 0, (16 + (i % 4)) * 1024 + 512, (47 + (i >> 2)) * 1024 + 512);
  const plain = new Sim({ seed: 31, ai: [false, false] }).world; plain.terrain.fill(Terrain.Grass);
  return (cached = [
    exportScenario(siege, { name: 'One ford to hold', difficulty: 2, prepSeconds: 300, era: 2, maxEra: LAST_ERA, stock: { food: 500, wood: 500, gold: 250, stone: 300 } }),
    exportScenario(plain, { name: 'Open country', difficulty: 1, prepSeconds: 120, era: 1, maxEra: LAST_ERA, stock: { food: 300, wood: 300, gold: 100, stone: 60 } }),
  ]);
}
