import { Terrain, MAP_SIZE as N } from '../sim/types';
import { DEFAULT_RULES, exportScenario, fits, parseScenario, type Scenario } from '../sim/scenario';
import { Sim } from '../sim/sim';
import { readSnapshot, type Snapshot } from '../sim/snapshot';
import { addBuilding, addUnit, nodes, removeEntity } from '../sim/world';

/** Scenarios kept in this browser, and the text codes used to share them. */
const KEY = 'fordhold.scenarios', DRAFT = 'fordhold.draft', PREFIX = 'FH1.';
const read = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
const write = (k: string, v: unknown): boolean => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

export const listSaved = (): Scenario[] => { const v = read(KEY); return Array.isArray(v) ? v.map(parseScenario).filter((s): s is Scenario => s !== null) : []; };
/** Same name replaces. */
export const saveScenario = (s: Scenario): boolean => write(KEY, [s, ...listSaved().filter(o => o.name !== s.name)].slice(0, 30));
export const deleteScenario = (name: string): void => { write(KEY, listSaved().filter(s => s.name !== name)); };
export const loadDraft = (): Scenario | null => parseScenario(read(DRAFT));
export const saveDraft = (s: Scenario): void => { write(DRAFT, s); };

const MATCH = 'fordhold.match';
/** The one match in progress. */
export const saveMatch = (s: Snapshot): boolean => write(MATCH, s);
export const loadMatch = () => readSnapshot(read(MATCH));
export const clearMatch = (): void => { try { localStorage.removeItem(MATCH); } catch { /* storage blocked */ } };

export function toCode(s: Scenario): string { let b = ''; for (const c of new TextEncoder().encode(JSON.stringify(s))) b += String.fromCharCode(c); return PREFIX + btoa(b); }
export function fromCode(text: string): Scenario | null {
  const t = text.trim(); if (!t.startsWith(PREFIX) || t.length > 200000) return null;
  try { return parseScenario(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.slice(PREFIX.length)), c => c.charCodeAt(0))))); } catch { return null; }
}
export const randomMap = (): Scenario => exportScenario(new Sim({ seed: Math.floor(Math.random() * 1e6), ai: [false, false] }).world, DEFAULT_RULES);
export const blankMap = (): Scenario => ({ version: 2, ...DEFAULT_RULES, terrain: `${(N * N).toString(36)}G`, nodes: { berries: '', tree: '', goldVein: '', stoneOutcrop: '' }, buildings: [], units: [] });

let cached: Scenario[] | null = null;
export function samples(): Scenario[] {
  if (cached) return cached;
  const siege = new Sim({ seed: 77, ai: [false, false] }).world; siege.terrain.forEach((t, i) => { if (t === Terrain.Ford && Math.abs((i % N) - 32) > 8) siege.terrain[i] = Terrain.Water; });
  for (let i = 4; i <= 23; i++) for (const [x, y] of [[i, 42], [23, 38 + i]] as const) { const gate = i === 14 || i === 15; if (fits(siege, x, y, 1, true)) addBuilding(siege, gate ? 'gate' : 'wall', 0, x, y, true); }
  for (const [x, y] of [[19, 44], [10, 44], [20, 51]] as const) { for (const n of [...nodes(siege)]) if (n.tx >= x && n.tx < x + 2 && n.ty >= y && n.ty < y + 2) removeEntity(siege, n); if (fits(siege, x, y, 2, true)) addBuilding(siege, 'tower', 0, x, y, true); }
  for (let i = 0; i < 8; i++) if (fits(siege, 16 + (i % 4), 47 + (i >> 2), 1, true)) addUnit(siege, i < 4 ? 'footman' : 'bowman', 0, (16 + (i % 4)) * 1024 + 512, (47 + (i >> 2)) * 1024 + 512);
  const plain = new Sim({ seed: 31, ai: [false, false] }).world; plain.terrain.fill(Terrain.Grass);
  return (cached = [
    exportScenario(siege, { name: 'One ford to hold', difficulty: 2, prepSeconds: 300, era: 3, maxEra: 5, stock: { food: 500, wood: 500, gold: 250, stone: 300 } }),
    exportScenario(plain, { name: 'Open country, guns drawn', difficulty: 1, prepSeconds: 120, era: 5, maxEra: 7, stock: { food: 300, wood: 300, gold: 100, stone: 60 } }),
  ]);
}
