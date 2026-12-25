import type { BuildingType, Cost, NodeType, ResourceKind, TechId, UnitType } from './types';

export interface UnitDef { name: string; hp: number; attack: number; vsBuilding: number; range: number; reload: number; speed: number; sight: number; cost: Cost; trainTicks: number; level: number; armor: number; /** Last era it can be trained in. */ until: number; flies: boolean; /** Splash radius in 1/1024 tiles. */ splash: number; blurb: string }
export interface BuildingDef { name: string; size: number; hp: number; cost: Cost; buildTicks: number; pop: number; sight: number; accepts: readonly ResourceKind[]; trains: readonly UnitType[]; attack: number; range: number; level: number; blurb: string }

/** range is in 1/1024 tiles, speed in 1/1024 tiles per tick, times in ticks (20 per second). */
export const UNITS: Record<UnitType, UnitDef> = {
  villager: { name: 'Villager', hp: 35, attack: 3, vsBuilding: 1, range: 0, reload: 26, speed: 112, sight: 6, cost: { food: 50 }, trainTicks: 210, level: 1, armor: 0, until: 7, flies: false, splash: 0, blurb: 'Gathers, builds and repairs.' },
  footman: { name: 'Footman', hp: 65, attack: 5, vsBuilding: 6, range: 0, reload: 22, speed: 108, sight: 7, cost: { food: 60, gold: 20 }, trainTicks: 270, level: 1, armor: 0, until: 7, flies: false, splash: 0, blurb: 'Sturdy melee infantry. Best against buildings.' },
  bowman: { name: 'Bowman', hp: 36, attack: 6, vsBuilding: 2, range: 5 * 1024, reload: 30, speed: 110, sight: 8, cost: { wood: 35, gold: 35 }, trainTicks: 290, level: 2, armor: 0, until: 7, flies: false, splash: 0, blurb: 'Fragile, but strikes from 5 tiles away.' },
  ram: { name: 'Ram', hp: 200, attack: 0, vsBuilding: 45, range: 0, reload: 46, speed: 66, sight: 6, cost: { wood: 150, gold: 60 }, trainTicks: 480, level: 3, armor: 4, until: 4, flies: false, splash: 0, blurb: 'Smashes walls, towers and halls. Cannot hit units.' },
  lancer: { name: 'Lancer', hp: 120, attack: 12, vsBuilding: 7, range: 0, reload: 24, speed: 176, sight: 9, cost: { food: 90, gold: 70 }, trainTicks: 380, level: 4, armor: 2, until: 7, flies: false, splash: 0, blurb: 'Fast and armored. Best for raids and for catching ranged troops.' },
  cannon: { name: 'Cannon', hp: 110, attack: 16, vsBuilding: 58, range: 7 * 1024, reload: 72, speed: 62, sight: 9, cost: { wood: 120, gold: 110 }, trainTicks: 520, level: 5, armor: 1, until: 7, flies: false, splash: 1200, blurb: 'Outranges towers and hits everyone near the impact. Slow and fragile up close.' },
  glider: { name: 'Glider', hp: 150, attack: 20, vsBuilding: 10, range: 3 * 1024, reload: 24, speed: 220, sight: 11, cost: { wood: 80, gold: 120 }, trainTicks: 420, level: 6, armor: 2, until: 7, flies: true, splash: 0, blurb: 'Flies over water, walls and forests. Raids what fences cannot protect.' },
  strider: { name: 'Strider', hp: 330, attack: 24, vsBuilding: 32, range: 4 * 1024, reload: 26, speed: 116, sight: 9, cost: { food: 100, gold: 200, stone: 80 }, trainTicks: 640, level: 7, armor: 5, until: 7, flies: false, splash: 0, blurb: 'Two-legged war machine. Shrugs off small arms.' },
};
const ALL: readonly ResourceKind[] = ['food', 'wood', 'gold', 'stone'];
export const BUILDINGS: Record<BuildingType, BuildingDef> = {
  townCenter: { name: 'Town Center', size: 4, hp: 1200, cost: { wood: 400, stone: 200 }, buildTicks: 1600, pop: 10, sight: 10, accepts: ALL, trains: ['villager'], attack: 6, range: 6 * 1024, level: 1, blurb: 'Lose it and the game is over.' },
  house: { name: 'House', size: 2, hp: 250, cost: { wood: 40 }, buildTicks: 240, pop: 6, sight: 4, accepts: [], trains: [], attack: 0, range: 0, level: 1, blurb: 'Room for 6 more people.' },
  mill: { name: 'Mill', size: 2, hp: 300, cost: { wood: 70 }, buildTicks: 280, pop: 0, sight: 5, accepts: ['food'], trains: [], attack: 0, range: 0, level: 1, blurb: 'Drop-off point for food.' },
  lumberCamp: { name: 'Lumber Camp', size: 2, hp: 300, cost: { wood: 70 }, buildTicks: 280, pop: 0, sight: 5, accepts: ['wood'], trains: [], attack: 0, range: 0, level: 1, blurb: 'Drop-off point for wood.' },
  miningCamp: { name: 'Mining Camp', size: 2, hp: 300, cost: { wood: 70 }, buildTicks: 280, pop: 0, sight: 5, accepts: ['gold', 'stone'], trains: [], attack: 0, range: 0, level: 1, blurb: 'Drop-off point for gold and stone.' },
  barracks: { name: 'Barracks', size: 3, hp: 650, cost: { wood: 140, stone: 60 }, buildTicks: 500, pop: 0, sight: 6, accepts: [], trains: ['footman', 'bowman', 'ram', 'lancer', 'cannon', 'glider', 'strider'], attack: 0, range: 0, level: 1, blurb: 'Trains soldiers and improves their gear.' },
  farm: { name: 'Field', size: 3, hp: 120, cost: { wood: 60 }, buildTicks: 160, pop: 0, sight: 3, accepts: [], trains: [], attack: 0, range: 0, level: 1, blurb: 'Endless food for 2 villagers. Plant it beside a Mill or the Town Center.' },
  wall: { name: 'Fence', size: 1, hp: 180, cost: { wood: 2 }, buildTicks: 36, pop: 0, sight: 2, accepts: [], trains: [], attack: 0, range: 0, level: 1, blurb: 'Drag to draw a line. Later eras turn it to stone.' },
  gate: { name: 'Gate', size: 1, hp: 260, cost: { wood: 25 }, buildTicks: 100, pop: 0, sight: 3, accepts: [], trains: [], attack: 0, range: 0, level: 1, blurb: 'Lets your people through and nobody else. Can replace a fence piece.' },
  tower: { name: 'Guard Tower', size: 2, hp: 500, cost: { wood: 60, stone: 90 }, buildTicks: 420, pop: 0, sight: 9, accepts: [], trains: [], attack: 8, range: 7 * 1024, level: 3, blurb: 'Shoots enemies within 7 tiles.' },
};
export const ERAS = ['Ember era', 'Timber era', 'Stone era', 'Iron era', 'Powder era', 'Engine era', 'Signal era'] as const;
/** Soldiers are the same unit all match, but each era re-equips and renames them. */
export const ERA_NAMES: Partial<Record<UnitType, readonly string[]>> = {
  footman: ['Clubman', 'Spearman', 'Footman', 'Swordsman', 'Musketeer', 'Rifleman', 'Vanguard'],
  bowman: ['Slinger', 'Bowman', 'Bowman', 'Longbowman', 'Sharpshooter', 'Marksman', 'Beam Marksman'],
  lancer: ['Lancer', 'Lancer', 'Lancer', 'Lancer', 'Dragoon', 'Motor Rider', 'Hover Rider'],
};
/** From this era footmen fight at range, with a slower reload so that numbers alone do not beat every other soldier. */
export const FIREARMS_ERA = 5, FIREARMS_RANGE = 3 * 1024 + 512, FIREARMS_RELOAD = 34;
export interface TechDef { name: string; at: BuildingType; level: number; needs: TechId | null; cost: Cost; ticks: number; blurb: string }
export const TECHS: Record<TechId, TechDef> = {
  era2: { name: 'Timber era', at: 'townCenter', level: 1, needs: null, cost: { food: 200, wood: 100 }, ticks: 800, blurb: 'Unlocks Bowmen. Every era toughens buildings, strengthens soldiers and speeds up villagers.' },
  era3: { name: 'Stone era', at: 'townCenter', level: 2, needs: 'era2', cost: { food: 450, wood: 250 }, ticks: 1400, blurb: 'Unlocks Guard Towers, Rams, stone walls and better gear.' },
  era4: { name: 'Iron era', at: 'townCenter', level: 3, needs: 'era3', cost: { food: 700, gold: 350 }, ticks: 1800, blurb: 'Unlocks Lancers and fortified towers.' },
  era5: { name: 'Powder era', at: 'townCenter', level: 4, needs: 'era4', cost: { food: 950, gold: 500 }, ticks: 2100, blurb: 'Footmen take up muskets. Cannons replace Rams.' },
  era6: { name: 'Engine era', at: 'townCenter', level: 5, needs: 'era5', cost: { food: 1200, gold: 600, stone: 300 }, ticks: 2400, blurb: 'Unlocks Gliders, reinforced walls and machine farming.' },
  era7: { name: 'Signal era', at: 'townCenter', level: 6, needs: 'era6', cost: { food: 1500, gold: 900, stone: 400 }, ticks: 2600, blurb: 'Unlocks Striders and beam weapons.' },
  stoneWalls: { name: 'Stone walls', at: 'townCenter', level: 3, needs: null, cost: { wood: 100, stone: 120 }, ticks: 600, blurb: 'Every fence and gate becomes stone with 3 times the health.' },
  strongWalls: { name: 'Reinforced walls', at: 'townCenter', level: 6, needs: 'stoneWalls', cost: { stone: 250, gold: 100 }, ticks: 700, blurb: 'Walls and gates double in health again.' },
  strongTowers: { name: 'Fortified towers', at: 'tower', level: 4, needs: null, cost: { wood: 150, stone: 200 }, ticks: 700, blurb: 'All Guard Towers gain 60% health and 5 attack.' },
  ploughs1: { name: 'Digging sticks', at: 'mill', level: 1, needs: null, cost: { wood: 100 }, ticks: 400, blurb: 'Food comes in 25% faster.' },
  ploughs2: { name: 'Iron ploughs', at: 'mill', level: 3, needs: 'ploughs1', cost: { food: 150, wood: 150 }, ticks: 600, blurb: 'Food comes in faster again.' },
  ploughs3: { name: 'Steam tractors', at: 'mill', level: 6, needs: 'ploughs2', cost: { wood: 200, gold: 150 }, ticks: 700, blurb: 'Food comes in faster again.' },
  saws1: { name: 'Flint axes', at: 'lumberCamp', level: 1, needs: null, cost: { food: 100 }, ticks: 400, blurb: 'Wood comes in 25% faster.' },
  saws2: { name: 'Two-man saws', at: 'lumberCamp', level: 3, needs: 'saws1', cost: { food: 150, gold: 80 }, ticks: 600, blurb: 'Wood comes in faster again.' },
  saws3: { name: 'Steam saws', at: 'lumberCamp', level: 6, needs: 'saws2', cost: { food: 200, gold: 150 }, ticks: 700, blurb: 'Wood comes in faster again.' },
  shafts1: { name: 'Pit props', at: 'miningCamp', level: 1, needs: null, cost: { food: 80, wood: 80 }, ticks: 400, blurb: 'Gold and stone come in 25% faster.' },
  shafts2: { name: 'Deep shafts', at: 'miningCamp', level: 3, needs: 'shafts1', cost: { food: 150, wood: 150 }, ticks: 600, blurb: 'Gold and stone come in faster again.' },
  shafts3: { name: 'Power drills', at: 'miningCamp', level: 6, needs: 'shafts2', cost: { food: 200, wood: 200 }, ticks: 700, blurb: 'Gold and stone come in faster again.' },
  weapons1: { name: 'Forged blades', at: 'barracks', level: 3, needs: null, cost: { food: 120, gold: 80 }, ticks: 600, blurb: 'Soldiers deal 2 more damage.' },
  weapons2: { name: 'Tempered steel', at: 'barracks', level: 4, needs: 'weapons1', cost: { food: 200, gold: 180 }, ticks: 800, blurb: 'Soldiers deal another 2 damage.' },
  weapons3: { name: 'Rifled barrels', at: 'barracks', level: 5, needs: 'weapons2', cost: { food: 250, gold: 250 }, ticks: 900, blurb: 'Soldiers deal another 2 damage.' },
  armor1: { name: 'Padded coats', at: 'barracks', level: 3, needs: null, cost: { food: 100, gold: 60 }, ticks: 600, blurb: 'Soldiers take 1 less damage per hit.' },
  armor2: { name: 'Chain mail', at: 'barracks', level: 4, needs: 'armor1', cost: { food: 200, gold: 150 }, ticks: 800, blurb: 'Soldiers take another 1 less damage per hit.' },
  armor3: { name: 'Plated vests', at: 'barracks', level: 6, needs: 'armor2', cost: { food: 250, gold: 200 }, ticks: 900, blurb: 'Soldiers take another 1 less damage per hit.' },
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
  { name: 'Even', villagers: 15, firstWave: 390 * 20, waveGap: 100 * 20, waveSize: 6, waveGrowth: 2, army: 22, thinkEvery: 40 },
  { name: 'Ruthless', villagers: 26, firstWave: 250 * 20, waveGap: 70 * 20, waveSize: 8, waveGrowth: 5, army: 44, thinkEvery: 20 },
];
/** Breathing room between the end of the truce and the first raid. */
export const RAID_AFTER_TRUCE = 20 * 20;
