import type { BuildingType, Cost, Era, NodeType, ResourceKind, TechId, UnitType } from './types';

export interface UnitDef { name: string; hp: number; attack: number; vsBuilding: number; range: number; reload: number; speed: number; sight: number; cost: Cost; trainTicks: number; level: number; armor: number; blurb: string }
export interface BuildingDef { name: string; size: number; hp: number; cost: Cost; buildTicks: number; pop: number; sight: number; accepts: readonly ResourceKind[]; trains: readonly UnitType[]; attack: number; range: number; level: number; blurb: string }

/** range is in 1/1024 tiles, speed in 1/1024 tiles per tick, times in ticks (20 per second). */
export const UNITS: Record<UnitType, UnitDef> = {
  villager: { name: 'Villager', hp: 35, attack: 3, vsBuilding: 1, range: 0, reload: 26, speed: 112, sight: 6, cost: { food: 50 }, trainTicks: 210, level: 1, armor: 0, blurb: 'Gathers, builds and repairs.' },
  militia: { name: 'Spear Militia', hp: 60, attack: 5, vsBuilding: 5, range: 0, reload: 22, speed: 108, sight: 7, cost: { food: 55, wood: 25 }, trainTicks: 250, level: 1, armor: 0, blurb: 'Citizens with spears. Costs no gold, so you can always raise more.' },
  slinger: { name: 'Slinger', hp: 36, attack: 6, vsBuilding: 2, range: 5 * 1024, reload: 30, speed: 110, sight: 8, cost: { food: 35, gold: 25 }, trainTicks: 270, level: 1, armor: 0, blurb: 'Fragile, but strikes from 5 tiles away.' },
  rider: { name: 'Light Rider', hp: 105, attack: 10, vsBuilding: 5, range: 0, reload: 24, speed: 176, sight: 9, cost: { food: 80, gold: 60 }, trainTicks: 360, level: 2, armor: 1, blurb: 'Fast. Best for raids and for catching ranged troops.' },
  ram: { name: 'Ram', hp: 200, attack: 0, vsBuilding: 45, range: 0, reload: 46, speed: 66, sight: 6, cost: { wood: 150, gold: 60 }, trainTicks: 480, level: 3, armor: 4, blurb: 'Smashes walls, towers and halls. Cannot hit units.' },
};
const ALL: readonly ResourceKind[] = ['food', 'wood', 'gold', 'stone'];
export const BUILDINGS: Record<BuildingType, BuildingDef> = {
  townCenter: { name: 'Town Center', size: 4, hp: 1200, cost: { wood: 400, stone: 200 }, buildTicks: 1600, pop: 10, sight: 10, accepts: ALL, trains: ['villager'], attack: 6, range: 6 * 1024, level: 1, blurb: 'Lose it and the game is over.' },
  house: { name: 'House', size: 2, hp: 250, cost: { wood: 40 }, buildTicks: 240, pop: 6, sight: 4, accepts: [], trains: [], attack: 0, range: 0, level: 1, blurb: 'Room for 6 more people.' },
  mill: { name: 'Mill', size: 2, hp: 300, cost: { wood: 70 }, buildTicks: 280, pop: 0, sight: 5, accepts: ['food'], trains: [], attack: 0, range: 0, level: 1, blurb: 'Drop-off point for food.' },
  lumberCamp: { name: 'Lumber Camp', size: 2, hp: 300, cost: { wood: 70 }, buildTicks: 280, pop: 0, sight: 5, accepts: ['wood'], trains: [], attack: 0, range: 0, level: 1, blurb: 'Drop-off point for wood.' },
  miningCamp: { name: 'Mining Camp', size: 2, hp: 300, cost: { wood: 70 }, buildTicks: 280, pop: 0, sight: 5, accepts: ['gold', 'stone'], trains: [], attack: 0, range: 0, level: 1, blurb: 'Drop-off point for gold and stone.' },
  barracks: { name: 'Barracks', size: 3, hp: 650, cost: { wood: 140, stone: 60 }, buildTicks: 500, pop: 0, sight: 6, accepts: [], trains: ['militia', 'slinger', 'rider', 'ram'], attack: 0, range: 0, level: 1, blurb: 'Trains soldiers and improves their gear.' },
  farm: { name: 'Field', size: 3, hp: 120, cost: { wood: 60 }, buildTicks: 160, pop: 0, sight: 3, accepts: [], trains: [], attack: 0, range: 0, level: 1, blurb: 'Endless food for 2 villagers. Plant it beside a Mill or the Town Center.' },
  wall: { name: 'Fence', size: 1, hp: 180, cost: { wood: 2 }, buildTicks: 36, pop: 0, sight: 2, accepts: [], trains: [], attack: 0, range: 0, level: 1, blurb: 'Drag to draw a line. Later eras turn it to stone.' },
  gate: { name: 'Gate', size: 1, hp: 260, cost: { wood: 25 }, buildTicks: 100, pop: 0, sight: 3, accepts: [], trains: [], attack: 0, range: 0, level: 1, blurb: 'Lets your people through and nobody else. Can replace a fence piece.' },
  tower: { name: 'Guard Tower', size: 2, hp: 500, cost: { wood: 60, stone: 90 }, buildTicks: 420, pop: 0, sight: 9, accepts: [], trains: [], attack: 8, range: 7 * 1024, level: 2, blurb: 'Shoots enemies within 7 tiles.' },
};
/** All of Roman history the game is planned for. Only eras up to LAST_ERA have units, research and art. */
export const ERAS = ['Village', 'Kingdom', 'Early Republic', 'Punic Wars', 'Late Republic', 'Empire', 'Late Empire'] as const;
export const LAST_ERA: Era = 3;
export interface TechDef { name: string; at: BuildingType; level: number; needs: TechId | null; cost: Cost; ticks: number; blurb: string }
export const TECHS: Record<TechId, TechDef> = {
  era2: { name: 'Kingdom', at: 'townCenter', level: 1, needs: null, cost: { food: 200, wood: 100 }, ticks: 600, blurb: 'Unlocks Light Riders and Watchtowers. Every era toughens buildings, strengthens soldiers and speeds up villagers.' },
  era3: { name: 'Early Republic', at: 'townCenter', level: 2, needs: 'era2', cost: { food: 400, gold: 150 }, ticks: 900, blurb: 'Unlocks Rams and the best gear.' },
  stoneWalls: { name: 'Tufa walls', at: 'townCenter', level: 2, needs: null, cost: { wood: 100, stone: 120 }, ticks: 600, blurb: 'Every fence and gate becomes tufa stone with 3 times the health.' },
  strongTowers: { name: 'Tufa watchtowers', at: 'tower', level: 3, needs: null, cost: { wood: 150, stone: 200 }, ticks: 700, blurb: 'All Watchtowers gain 60% health and 5 attack.' },
  ploughs1: { name: 'Ard ploughs', at: 'mill', level: 1, needs: null, cost: { wood: 100 }, ticks: 400, blurb: 'Food comes in 25% faster.' },
  ploughs2: { name: 'Drained fields', at: 'mill', level: 2, needs: 'ploughs1', cost: { food: 150, wood: 150 }, ticks: 600, blurb: 'Food comes in faster again.' },
  saws1: { name: 'Iron axes', at: 'lumberCamp', level: 1, needs: null, cost: { food: 100 }, ticks: 400, blurb: 'Wood comes in 25% faster.' },
  saws2: { name: 'Two-man saws', at: 'lumberCamp', level: 3, needs: 'saws1', cost: { food: 150, gold: 80 }, ticks: 600, blurb: 'Wood comes in faster again.' },
  shafts1: { name: 'Pit props', at: 'miningCamp', level: 1, needs: null, cost: { food: 80, wood: 80 }, ticks: 400, blurb: 'Gold and stone come in 25% faster.' },
  shafts2: { name: 'Deep shafts', at: 'miningCamp', level: 3, needs: 'shafts1', cost: { food: 150, wood: 150 }, ticks: 600, blurb: 'Gold and stone come in faster again.' },
  weapons1: { name: 'Iron spearheads', at: 'barracks', level: 2, needs: null, cost: { food: 120, gold: 80 }, ticks: 600, blurb: 'Soldiers deal 2 more damage.' },
  weapons2: { name: 'Tempered blades', at: 'barracks', level: 3, needs: 'weapons1', cost: { food: 200, gold: 180 }, ticks: 800, blurb: 'Soldiers deal another 2 damage.' },
  armor1: { name: 'Bronze armor', at: 'barracks', level: 2, needs: null, cost: { food: 100, gold: 60 }, ticks: 600, blurb: 'Soldiers take 1 less damage per hit.' },
  armor2: { name: 'Bronze heart-guards', at: 'barracks', level: 3, needs: 'armor1', cost: { food: 200, gold: 150 }, ticks: 800, blurb: 'Soldiers take another 1 less damage per hit.' },
};
export const MAX_WALL_RUN = 40;

/** Fields never run out, but feed fewer hands and yield slower than berries. */
export const FARM = { workers: 2, ticksPerUnit: 23 };
export const NODES: Record<NodeType, { name: string; resource: ResourceKind; amount: number; ticksPerUnit: number }> = {
  berries: { name: 'Berry bush', resource: 'food', amount: 450, ticksPerUnit: 19 },
  tree: { name: 'Tree', resource: 'wood', amount: 120, ticksPerUnit: 21 },
  goldVein: { name: 'Gold vein', resource: 'gold', amount: 1000, ticksPerUnit: 23 },
  stoneOutcrop: { name: 'Stone outcrop', resource: 'stone', amount: 600, ticksPerUnit: 23 },
};
export const CARRY = 10;
export const POP_LIMIT = 80;
export const MAX_QUEUE = 6;
export interface AiLevel { name: string; villagers: number; firstWave: number; waveGap: number; waveSize: number; waveGrowth: number; army: number; thinkEvery: number }
/** Difficulty changes how well the AI plays, never what it is given. */
export const AI_LEVELS: readonly [AiLevel, AiLevel, AiLevel] = [
  { name: 'Gentle', villagers: 11, firstWave: 540 * 20, waveGap: 170 * 20, waveSize: 4, waveGrowth: 1, army: 14, thinkEvery: 60 },
  { name: 'Even', villagers: 18, firstWave: 390 * 20, waveGap: 100 * 20, waveSize: 6, waveGrowth: 2, army: 26, thinkEvery: 40 },
  { name: 'Ruthless', villagers: 26, firstWave: 250 * 20, waveGap: 70 * 20, waveSize: 8, waveGrowth: 5, army: 44, thinkEvery: 20 },
];
/** Breathing room between the end of the truce and the first raid. */
export const RAID_AFTER_TRUCE = 20 * 20;
