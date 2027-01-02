import type { BoonId, BuildingType, Cost, Era, NodeType, ResourceKind, SideId, TechId, UnitType } from './types';

export interface UnitDef { name: string; hp: number; attack: number; vsBuilding: number; range: number; reload: number; speed: number; sight: number; cost: Cost; trainTicks: number; level: number; armor: number;
  /** Carries the large shield, so it can form a shield wall. */ heavy?: boolean;
  /** Damage of the javelins thrown once just before contact. */ volley?: number;
  /** Extra armor while not marching. */ brace?: number;
  /** Only this side can train it. */ side?: SideId;
  /** Percent more damage and extra armor among trees, where these fighters also feed themselves. */ forest?: { damage: number; armor: number };
  /** Belongs to famous battles. No scenario holds it, and no town trains it except those of `peoples`. */ battle?: true;
  /** Who trains it in the living Europe. */ peoples?: readonly SideId[];
  /** Hits this far away in melee, in units. */ pike?: number;
  /** Each blow also does this percent of its damage to every other enemy beside the target. */ sweep?: number;
  /** Animals in one figure, for those that are not counted in men. */ beasts?: number;
  /** Sails, and never comes ashore. */ sea?: true; /** Room on board, see `ABOARD`. */ hold?: number; /** Men who fight when ships lie side by side. */ marines?: number;
  /** Places it takes on board, if more than one. */ places?: number;
  /** Damage in percent against particular units. */ versus?: Partial<Record<UnitType, number>>;
  blurb: string }
export interface BuildingDef { name: string; size: number; hp: number; cost: Cost; buildTicks: number; pop: number; sight: number; accepts: readonly ResourceKind[]; trains: readonly UnitType[]; attack: number; range: number; level: number;
  /** Stands only in the living Europe. No scenario and no town map holds it. */ europe?: true; blurb: string }

/** What everyone who only fights in famous battles has in common. */
const FIELD = { vsBuilding: 0, range: 0, sight: 7, cost: {}, trainTicks: 0, level: 1, battle: true } as const;
/** range is in 1/1024 tiles, speed in 1/1024 tiles per tick, times in ticks (20 per second). */
export const UNITS: Record<UnitType, UnitDef> = {
  villager: { name: 'Villager', hp: 35, attack: 3, vsBuilding: 1, range: 0, reload: 26, speed: 112, sight: 6, cost: { food: 50 }, trainTicks: 210, level: 1, armor: 0, blurb: 'Gathers, builds and repairs.' },
  militia: { name: 'Spear Militia', hp: 54, attack: 4, vsBuilding: 5, range: 0, reload: 22, speed: 108, sight: 7, cost: { food: 55, wood: 25 }, trainTicks: 250, level: 1, armor: 0, versus: { rider: 140 }, blurb: 'Citizens with spears. Costs no gold, so you can always raise more.' },
  slinger: { name: 'Slinger', hp: 36, attack: 7, vsBuilding: 2, range: 5 * 1024, reload: 30, speed: 110, sight: 8, cost: { food: 35, gold: 25 }, trainTicks: 270, level: 1, armor: 0, blurb: 'Fragile, but strikes from 5 tiles away.' },
  rider: { name: 'Light Rider', hp: 105, attack: 10, vsBuilding: 5, range: 0, reload: 24, speed: 176, sight: 9, cost: { food: 70, gold: 45 }, trainTicks: 340, level: 2, armor: 1, versus: { slinger: 160, archer: 160, veles: 160, elephant: 50 }, places: 2, blurb: 'Fast. Best for raids and for catching slingers.' },
  hastatus: { name: 'Hastati', hp: 70, attack: 7, vsBuilding: 6, range: 0, reload: 22, speed: 106, sight: 7, cost: { food: 55, gold: 35 }, trainTicks: 270, level: 3, armor: 1, side: 'rome', heavy: true, volley: 13, blurb: 'The first line. Throws javelins just before contact, then draws swords. Opens a fight.' },
  princeps: { name: 'Principes', hp: 100, attack: 8, vsBuilding: 7, range: 0, reload: 22, speed: 100, sight: 7, cost: { food: 65, gold: 50 }, trainTicks: 320, level: 3, armor: 3, side: 'rome', heavy: true, blurb: 'The second line. The best armor in melee, so it wins long fights.' },
  triarius: { name: 'Triarii', hp: 100, attack: 9, vsBuilding: 5, range: 0, reload: 26, speed: 88, sight: 7, cost: { food: 80, gold: 60 }, trainTicks: 380, level: 3, armor: 2, side: 'rome', heavy: true, brace: 2, versus: { rider: 220, numidian: 220, chariot: 220 }, blurb: 'The last line. Long spears beat riders, and the armor counts double while holding ground.' },
  hillman: { name: 'Hill Fighter', hp: 80, attack: 8, vsBuilding: 6, range: 0, reload: 22, speed: 112, sight: 7, cost: { food: 60, gold: 35 }, trainTicks: 290, level: 2, armor: 1, side: 'italic', forest: { damage: 25, armor: 1 }, blurb: 'Quick and tough. Hits 25% harder with 1 more armor among trees.' },
  javelineer: { name: 'Javelin Thrower', hp: 46, attack: 9, vsBuilding: 3, range: 4608, reload: 36, speed: 114, sight: 8, cost: { food: 45, gold: 25 }, trainTicks: 270, level: 2, armor: 0, side: 'italic', forest: { damage: 25, armor: 1 }, blurb: 'Strikes from 4 tiles away. Hits 25% harder with 1 more armor among trees.' },
  ram: { name: 'Ram', hp: 200, attack: 0, vsBuilding: 45, range: 0, reload: 46, speed: 66, sight: 6, cost: { wood: 150, gold: 60 }, trainTicks: 480, level: 3, armor: 4, places: 4, blurb: 'Smashes walls, towers and halls. Cannot hit units.' },
  veles: { ...FIELD, name: 'Light Infantry', peoples: ['rome'], cost: { food: 40, gold: 20 }, trainTicks: 250, vsBuilding: 3, level: 4, hp: 48, attack: 8, range: 4608, reload: 36, speed: 122, sight: 8, armor: 0, versus: { elephant: 500 }, blurb: 'The youngest and poorest citizens. Javelins from 4 tiles away, and the best answer to elephants.' },
  gaul: { ...FIELD, name: 'Gallic Swordsman', peoples: ['gallic'], cost: { food: 60, gold: 30 }, trainTicks: 280, vsBuilding: 6, hp: 78, attack: 9, reload: 26, speed: 114, armor: 0, blurb: 'Hits hard with a long sword, but wears no armor.' },
  chariot: { ...FIELD, name: 'Gallic Chariot', peoples: ['gallic'], cost: { food: 110, gold: 75 }, trainTicks: 460, vsBuilding: 5, level: 2, hp: 150, attack: 15, reload: 34, speed: 170, sight: 9, armor: 1, versus: { rider: 180 }, places: 3, blurb: 'Horses that never saw one run from it. Weak against long spears.' },
  pikeman: { ...FIELD, name: 'Greek Pikeman', peoples: ['greek', 'macedonian'], cost: { food: 70, gold: 45 }, trainTicks: 320, vsBuilding: 5, level: 2, hp: 88, attack: 9, reload: 24, speed: 82, armor: 2, brace: 2, pike: 2400, versus: { rider: 200, numidian: 200 }, blurb: 'The pike strikes before a sword can. Slow, and lost once someone gets behind it.' },
  archer: { ...FIELD, name: 'Archer', peoples: ['greek', 'macedonian'], cost: { food: 40, gold: 30 }, trainTicks: 280, vsBuilding: 2, hp: 38, attack: 6, range: 6 * 1024, reload: 34, speed: 108, sight: 9, armor: 0, blurb: 'Shoots 6 tiles far. Keep others in front.' },
  elephant: { ...FIELD, name: 'War Elephant', peoples: ['macedonian', 'punic'], cost: { food: 260, gold: 180 }, trainTicks: 900, vsBuilding: 22, level: 3, hp: 380, attack: 26, reload: 44, speed: 118, sight: 9, armor: 4, sweep: 60, beasts: 5, versus: { rider: 200, numidian: 150 }, places: 6, blurb: 'Strikes everyone around its target. Horses fear it, javelins bring it down.' },
  libyan: { ...FIELD, name: 'Libyan Spearman', peoples: ['punic'], cost: { food: 65, gold: 50 }, trainTicks: 320, vsBuilding: 6, level: 3, hp: 98, attack: 8, reload: 22, speed: 100, armor: 3, heavy: true, versus: { rider: 150 }, blurb: 'The core of the army, many of them in armor taken from Romans.' },
  spaniard: { ...FIELD, name: 'Spanish Swordsman', peoples: ['iberian', 'punic'], cost: { food: 60, gold: 40 }, trainTicks: 290, vsBuilding: 6, hp: 82, attack: 9, reload: 22, speed: 110, armor: 1, blurb: 'Quick with a short, curved sword.' },
  numidian: { ...FIELD, name: 'Numidian Rider', peoples: ['punic'], cost: { food: 65, gold: 40 }, trainTicks: 320, vsBuilding: 3, level: 2, hp: 72, attack: 8, range: 3584, reload: 34, speed: 196, sight: 9, armor: 0, versus: { elephant: 250 }, places: 2, blurb: 'The fastest on the field. Throws javelins and is gone.' },
  cart: { ...FIELD, name: 'Ox Cart', hp: 60, attack: 0, reload: 30, speed: 84, sight: 5, armor: 0, blurb: 'Carries goods to another town. Whoever strikes it down drives away with the load.' },
  healer: { ...FIELD, name: 'Healer', peoples: ['rome', 'italic', 'gallic', 'greek', 'macedonian', 'iberian', 'punic'], cost: { food: 60, gold: 40 }, trainTicks: 340, level: 3, hp: 44, attack: 0, reload: 20, speed: 106, sight: 8, armor: 0, blurb: 'Walks with an army and heals the wounded, one after the other. Cannot fight, and stays back on its own when enemies are close.' },
  trader: { ...FIELD, name: 'Trader', peoples: ['rome', 'italic', 'gallic', 'greek', 'macedonian', 'iberian', 'punic'], cost: { food: 50, wood: 60 }, trainTicks: 300, hp: 45, attack: 0, reload: 20, speed: 92, sight: 5, armor: 0, blurb: 'Goes to and fro between the Markets of two towns and brings gold home each time, more for a longer way. Faster on roads. Whoever strikes him down takes the gold.' },
  transport: { ...FIELD, name: 'Transport', sea: true, hold: 1500, cost: { wood: 120, gold: 30 }, trainTicks: 500, level: 2, hp: 260, attack: 0, reload: 30, speed: 205, sight: 8, armor: 0, blurb: 'Carries 30 people or 1500 goods across the sea. Unarmed.' },
  trireme: { ...FIELD, name: 'Trireme', sea: true, marines: 10, cost: { food: 60, wood: 160, gold: 60 }, trainTicks: 700, level: 3, hp: 240, attack: 46, reload: 110, speed: 290, sight: 10, armor: 0, blurb: 'Fast and light. Rams ships from the side, or boards them and takes them. Cannot fight on land.' },
  quinquereme: { ...FIELD, name: 'Quinquereme', sea: true, marines: 25, cost: { food: 140, wood: 360, gold: 140 }, trainTicks: 1100, level: 4, hp: 420, attack: 64, reload: 130, speed: 225, sight: 10, armor: 0, blurb: 'Big and slow, with 25 marines on deck. Hard to sink and dangerous alongside. Three Triremes get the better of it.' },
};
/** `roads` and `woods` are habits of the computer: it lays a road toward its enemy, or gathers and strikes from the forest. */
export interface SideDef { name: string; roads: boolean; woods: boolean; army: Partial<Record<UnitType, number>> }
export const SIDES: Record<SideId, SideDef> = {
  rome: { name: 'Rome', roads: true, woods: false, army: { militia: 4, slinger: 3, rider: 3, hastatus: 4, princeps: 3, triarius: 2, veles: 2 } },
  italic: { name: 'The peoples of Italy', roads: false, woods: true, army: { militia: 3, slinger: 2, rider: 2, hillman: 5, javelineer: 4 } },
  gallic: { name: 'Gauls', roads: false, woods: false, army: { militia: 2, gaul: 7, chariot: 2, rider: 1 } },
  greek: { name: 'Greeks', roads: false, woods: false, army: { militia: 3, slinger: 1, rider: 2, pikeman: 5, archer: 3 } },
  macedonian: { name: 'Macedonians', roads: false, woods: false, army: { militia: 2, rider: 3, pikeman: 6, archer: 2, elephant: 1 } },
  iberian: { name: 'Iberians', roads: false, woods: false, army: { militia: 2, slinger: 3, rider: 2, spaniard: 6 } },
  punic: { name: 'Carthaginians', roads: false, woods: false, army: { militia: 2, slinger: 2, spaniard: 3, numidian: 3, libyan: 5, elephant: 1 } },
};
/** Everyone a town, a scenario or the campaign can have. */
export const TOWNSPEOPLE = (Object.keys(UNITS) as UnitType[]).filter(t => !UNITS[t].battle);
export const SIDE_OF: readonly SideId[] = ['rome', 'italic'];
/** What a unit becomes when a map hands it to a side that cannot train it. */
export const COUNTERPART: Partial<Record<UnitType, UnitType>> = { hastatus: 'javelineer', princeps: 'hillman', triarius: 'hillman', hillman: 'princeps', javelineer: 'hastatus' };
export const unitFor = (t: UnitType, side: SideId): UnitType => (UNITS[t].side && UNITS[t].side !== side ? COUNTERPART[t] ?? 'militia' : t);
/** This many trees within 2 tiles make a forest. */
export const FOREST = 3;
const ALL: readonly ResourceKind[] = ['food', 'wood', 'gold', 'stone'];
export const BUILDINGS: Record<BuildingType, BuildingDef> = {
  townCenter: { name: 'Forum', size: 4, hp: 1200, cost: { wood: 400, stone: 200 }, buildTicks: 1600, pop: 10, sight: 10, accepts: ALL, trains: ['villager'], attack: 6, range: 6 * 1024, level: 1, blurb: 'Lose it and the game is over.' },
  house: { name: 'Domus', size: 2, hp: 250, cost: { wood: 40 }, buildTicks: 240, pop: 6, sight: 4, accepts: [], trains: [], attack: 0, range: 0, level: 1, blurb: 'Room for more people: 6, then 10 in the Kingdom, 15 in the Early Republic and 20 in the Punic Wars.' },
  mill: { name: 'Granary', size: 2, hp: 300, cost: { wood: 70 }, buildTicks: 280, pop: 0, sight: 5, accepts: ['food'], trains: [], attack: 0, range: 0, level: 1, blurb: 'Drop-off point for food. Feeds soldiers within 12 tiles, so build one near the front.' },
  lumberCamp: { name: 'Lumber Camp', size: 2, hp: 300, cost: { wood: 70 }, buildTicks: 280, pop: 0, sight: 5, accepts: ['wood'], trains: [], attack: 0, range: 0, level: 1, blurb: 'Drop-off point for wood.' },
  miningCamp: { name: 'Mining Camp', size: 2, hp: 300, cost: { wood: 70 }, buildTicks: 280, pop: 0, sight: 5, accepts: ['gold', 'stone'], trains: [], attack: 0, range: 0, level: 1, blurb: 'Drop-off point for gold and stone.' },
  barracks: { name: 'Castra', size: 3, hp: 650, cost: { wood: 140, stone: 60 }, buildTicks: 500, pop: 0, sight: 6, accepts: [], trains: ['militia', 'slinger', 'rider', 'hastatus', 'princeps', 'triarius', 'veles', 'hillman', 'javelineer', 'gaul', 'chariot', 'spaniard', 'libyan', 'numidian', 'pikeman', 'archer', 'elephant', 'ram'], attack: 0, range: 0, level: 1, blurb: 'Trains soldiers, improves their gear and feeds them within 12 tiles.' },
  farm: { name: 'Field', size: 3, hp: 120, cost: { wood: 60 }, buildTicks: 160, pop: 0, sight: 3, accepts: [], trains: [], attack: 0, range: 0, level: 1, blurb: 'Endless food for 2 villagers. Plant it beside a Granary or the Forum.' },
  wall: { name: 'Fence', size: 1, hp: 180, cost: { wood: 2 }, buildTicks: 36, pop: 0, sight: 2, accepts: [], trains: [], attack: 0, range: 0, level: 1, blurb: 'Drag to draw a line. Tufa walls turn it to stone.' },
  gate: { name: 'Gate', size: 1, hp: 260, cost: { wood: 25 }, buildTicks: 100, pop: 0, sight: 3, accepts: [], trains: [], attack: 0, range: 0, level: 1, blurb: 'Lets your people through and nobody else. Can replace a fence piece.' },
  road: { name: 'Road', size: 1, hp: 40, cost: { wood: 1, stone: 1 }, buildTicks: 30, pop: 0, sight: 1, accepts: [], trains: [], attack: 0, range: 0, level: 2, blurb: 'Drag to draw a line. Everyone moves 40% faster on it, the enemy too. Carries food to soldiers along it.' },
  tower: { name: 'Watchtower', size: 2, hp: 500, cost: { wood: 60, stone: 90 }, buildTicks: 420, pop: 0, sight: 9, accepts: [], trains: [], attack: 8, range: 7 * 1024, level: 2, blurb: 'Throws javelins at enemies within 7 tiles.' },
  harbor: { name: 'Harbor', size: 3, hp: 450, cost: { wood: 150, stone: 50 }, buildTicks: 500, pop: 0, sight: 9, accepts: ALL, trains: ['transport', 'trireme', 'quinquereme'], attack: 0, range: 0, level: 2, europe: true, blurb: 'Builds ships and mends those that lie close by. Takes in goods of every kind. Has to stand on the shore of the open sea.' },
  stable: { name: 'Stable', size: 3, hp: 500, cost: { wood: 150 }, buildTicks: 440, pop: 0, sight: 6, accepts: [], trains: ['rider', 'chariot', 'numidian', 'elephant'], attack: 0, range: 0, level: 1, europe: true, blurb: 'Trains everyone who rides. Light Riders wait for the Kingdom.' },
  workshop: { name: 'Workshop', size: 3, hp: 500, cost: { wood: 180, stone: 60 }, buildTicks: 520, pop: 0, sight: 5, accepts: [], trains: ['ram'], attack: 0, range: 0, level: 3, europe: true, blurb: 'Builds Rams. New buildings of its town go up 25% faster.' },
  market: { name: 'Market', size: 3, hp: 480, cost: { food: 120 }, buildTicks: 440, pop: 0, sight: 6, accepts: [], trains: ['trader'], attack: 0, range: 0, level: 1, europe: true, blurb: 'Swaps food, wood and stone for gold, or gold for those. Selling lowers the price, buying raises it, and within a few minutes it recovers. Trains Traders, who go to the Market of another town of yours.' },
  // Great buildings: one of two in each era, see `GREAT`.
  curia: { name: 'Senate House', size: 4, hp: 900, cost: { wood: 200, stone: 250 }, buildTicks: 1200, pop: 0, sight: 7, accepts: [], trains: [], attack: 0, range: 0, level: 2, europe: true, blurb: 'Research costs a quarter less in all your towns, new eras too.' },
  circus: { name: 'Circus Maximus', size: 4, hp: 900, cost: { wood: 300, stone: 150 }, buildTicks: 1200, pop: 0, sight: 7, accepts: [], trains: [], attack: 0, range: 0, level: 2, europe: true, blurb: 'Villagers are trained a quarter faster in all your towns.' },
  campus: { name: 'Campus Martius', size: 4, hp: 900, cost: { wood: 400, stone: 200 }, buildTicks: 1400, pop: 0, sight: 7, accepts: [], trains: [], attack: 0, range: 0, level: 3, europe: true, blurb: 'Soldiers are trained a quarter faster in all your towns.' },
  saturn: { name: 'Temple of Saturn', size: 4, hp: 1000, cost: { wood: 200, stone: 400 }, buildTicks: 1400, pop: 0, sight: 7, accepts: [], trains: [], attack: 0, range: 0, level: 3, europe: true, blurb: 'The treasury. Your Markets keep 12% of each swap instead of 20%, and Traders bring home a quarter more gold.' },
  honos: { name: 'Temple of Honor and Virtue', size: 4, hp: 1100, cost: { wood: 200, stone: 500, gold: 200 }, buildTicks: 1600, pop: 0, sight: 7, accepts: [], trains: [], attack: 0, range: 0, level: 4, europe: true, blurb: 'All your soldiers on land have a tenth more health.' },
  porticus: { name: 'Porticus Aemilia', size: 4, hp: 1100, cost: { wood: 500, stone: 300, gold: 100 }, buildTicks: 1600, pop: 0, sight: 7, accepts: [], trains: [], attack: 0, range: 0, level: 4, europe: true, blurb: 'The port store. Ships cost a fifth less, and Transports hold half as much again.' },
  temple: { name: 'Temple', size: 3, hp: 550, cost: { wood: 120, stone: 120 }, buildTicks: 600, pop: 0, sight: 6, accepts: [], trains: ['healer'], attack: 0, range: 0, level: 2, europe: true, blurb: 'Slowly heals your people within 9 tiles. Trains Healers from the Early Republic on.' },
};
/** All of Roman history the game is planned for. Only eras up to LAST_ERA have units, research and art. */
export const ERAS = ['Village', 'Kingdom', 'Early Republic', 'Punic Wars', 'Late Republic', 'Empire', 'Late Empire'] as const;
export const LAST_ERA: Era = 3;
/** The living Europe goes one era further than towns, scenarios and the campaign. */
export const EUROPE_ERA: Era = 4;
/**
 * Living Europe: eras are earned. These buildings have to stand, and from the third era on a people needs that many people or that many towns, whichever it reaches first.
 * It counts at the moment the research begins. An era once reached is kept. In return it costs only `ERA_PRICE` percent.
 */
export const EARN: Readonly<Record<number, { buildings: readonly BuildingType[]; /** Rome alone has great buildings, so it alone has to show one. */ great?: true; growth?: { people: number; towns: number } }>> = {
  2: { buildings: ['barracks', 'market', 'mill'] },
  3: { buildings: ['stable', 'temple'], growth: { people: 40, towns: 2 } },
  4: { buildings: ['workshop'], great: true, growth: { people: 60, towns: 3 } },
};
export const ERA_PRICE = 80;
/** Great buildings by era. Rome chooses one of the two, see `sim/great.ts`. */
export const GREAT: Readonly<Record<number, readonly [BuildingType, BuildingType]>> = { 2: ['curia', 'circus'], 3: ['campus', 'saturn'], 4: ['honos', 'porticus'] };
/** What they do, in percent of the usual. `spread` takes the place of `MARKET.spread`. */
export const BOUNTY = { research: 75, villagers: 80, soldiers: 80, spread: 12, trade: 125, health: 110, ships: 80, hold: 150 };
export interface TechDef { name: string; at: BuildingType; level: number; needs: TechId | null; cost: Cost; ticks: number;
  /** When Rome had it, for the timeline. Sources are in docs/history.md. */ date: string;
  /** Learned from a defeated people. Offered only to players who beat them. */ lesson?: true;
  /** Only this side can research it. */ side?: SideId;
  blurb: string }
export const TECHS: Record<TechId, TechDef> = {
  era2: { name: 'Kingdom', at: 'townCenter', level: 1, needs: null, cost: { food: 300, wood: 150 }, ticks: 800, date: 'about 625 BC', blurb: 'Unlocks Light Riders and Watchtowers. Every era toughens buildings, strengthens soldiers and speeds up villagers.' },
  era3: { name: 'Early Republic', at: 'townCenter', level: 2, needs: 'era2', cost: { food: 800, gold: 400 }, ticks: 1800, date: '509 BC', blurb: 'Unlocks the three battle lines, Rams and the best gear.' },
  stoneWalls: { name: 'Tufa walls', at: 'townCenter', level: 2, needs: null, cost: { wood: 100, stone: 120 }, ticks: 600, date: '6th century BC, disputed', blurb: 'Every fence and gate becomes tufa stone with 3 times the health.' },
  strongTowers: { name: 'Tufa watchtowers', at: 'tower', level: 3, needs: null, cost: { wood: 150, stone: 200 }, ticks: 700, date: 'after 378 BC', blurb: 'All Watchtowers gain 60% health and 5 attack.' },
  ploughs1: { name: 'Ard ploughs', at: 'mill', level: 1, needs: null, cost: { wood: 100 }, ticks: 400, date: 'Iron Age', blurb: 'Food comes in 25% faster.' },
  ploughs2: { name: 'Drained fields', at: 'mill', level: 2, needs: 'ploughs1', cost: { food: 150, wood: 150 }, ticks: 600, date: 'about 600 BC', blurb: 'Food comes in faster again.' },
  saws1: { name: 'Felling axes', at: 'lumberCamp', level: 1, needs: null, cost: { food: 100 }, ticks: 400, date: 'Iron Age', blurb: 'Wood comes in 25% faster.' },
  saws2: { name: 'Ox teams', at: 'lumberCamp', level: 3, needs: 'saws1', cost: { food: 150, gold: 80 }, ticks: 600, date: 'by the 4th century BC', blurb: 'Wood comes in faster again.' },
  shafts1: { name: 'Etruscan miners', at: 'miningCamp', level: 2, needs: null, cost: { food: 80, wood: 80 }, ticks: 400, date: '7th century BC', blurb: 'Gold and stone come in 25% faster.' },
  shafts2: { name: 'Block quarrying', at: 'miningCamp', level: 3, needs: 'shafts1', cost: { food: 150, wood: 150 }, ticks: 600, date: 'after 378 BC', blurb: 'Gold and stone come in faster again.' },
  weapons1: { name: 'Citizen classes', at: 'barracks', level: 2, needs: null, cost: { food: 120, gold: 80 }, ticks: 600, date: '6th century BC', blurb: 'Every citizen arms himself as well as he can afford. Soldiers deal 2 more damage.' },
  weapons2: { name: 'Iron swords', at: 'barracks', level: 3, needs: 'weapons1', cost: { food: 200, gold: 180 }, ticks: 800, date: 'early 5th century BC', blurb: 'Soldiers deal another 2 damage.' },
  armor1: { name: 'Bronze armor', at: 'barracks', level: 2, needs: null, cost: { food: 100, gold: 60 }, ticks: 600, date: '6th century BC', blurb: 'Soldiers take 1 less damage per hit.' },
  armor2: { name: 'Heart-guards', at: 'barracks', level: 3, needs: 'armor1', cost: { food: 200, gold: 150 }, ticks: 800, date: 'by the 4th century BC', blurb: 'A bronze plate over the chest. Soldiers take another 1 less damage per hit.' },
  pay: { name: 'Soldiers\u2019 pay', at: 'barracks', level: 3, needs: null, cost: { food: 100, gold: 150 }, ticks: 600, date: '406 BC, disputed', blurb: 'Soldiers train 25% faster.' },
  aqueduct: { name: 'Aqueduct', at: 'townCenter', level: 3, needs: null, cost: { food: 100, stone: 180 }, ticks: 800, date: '312 BC', blurb: 'Every Domus has room for 5 more people.' },
  pavedRoads: { name: 'Paved roads', at: 'townCenter', level: 3, needs: null, cost: { food: 100, stone: 120 }, ticks: 600, date: 'from 296 BC', blurb: 'Roads you lay are paved with stone. Everyone moves 60% faster on them instead of 40%.' },
  latinAllies: { name: 'Latin allies', at: 'barracks', level: 2, needs: null, cost: { food: 150, gold: 60 }, ticks: 600, date: '338 BC', lesson: true, blurb: 'Allied towns send horsemen. Light Riders cost 25% less and train 25% faster.' },
  grottaOscura: { name: 'Grotta Oscura tufa', at: 'townCenter', level: 2, needs: 'stoneWalls', cost: { wood: 100, stone: 150 }, ticks: 700, date: '396 BC', lesson: true, blurb: 'Harder stone from the quarries of Veii. Walls, gates and Watchtowers gain 50% health.' },
  heavyJavelins: { name: 'Heavy javelins', at: 'barracks', level: 3, needs: null, cost: { food: 150, gold: 120 }, ticks: 700, date: 'about 300 BC, disputed', lesson: true, blurb: 'The Hastati volley hits 8 harder.' },
  era4: { name: 'Punic Wars', at: 'townCenter', level: 3, needs: 'era3', cost: { food: 1600, gold: 900, stone: 300 }, ticks: 2400, date: '264 BC', blurb: 'Unlocks Quinqueremes. Rome also gets Light Infantry, the Spanish sword, silver coins and the boarding bridge. Every Domus has room for 5 more people.' },
  swords: { name: 'Spanish swords', at: 'barracks', level: 4, needs: 'weapons2', cost: { food: 300, gold: 300 }, ticks: 900, date: '3rd century BC, disputed', side: 'rome', blurb: 'For cutting and thrusting. Everyone who fights hand to hand deals another 2 damage.' },
  denarius: { name: 'Silver denarius', at: 'townCenter', level: 4, needs: 'pay', cost: { food: 200, gold: 400 }, ticks: 900, date: '211 BC', side: 'rome', blurb: 'Good silver coins for the army. Soldiers cost 20% less gold.' },
  rowers: { name: 'Rowers trained on land', at: 'harbor', level: 4, needs: null, cost: { food: 250, wood: 150 }, ticks: 700, date: 'about 260 BC', side: 'rome', blurb: 'Crews practice on benches ashore before the ships are built. Warships sail 15% faster.' },
  corvus: { name: 'Boarding bridge', at: 'harbor', level: 4, needs: null, cost: { wood: 300, gold: 200 }, ticks: 800, date: '260 BC', side: 'rome', blurb: 'A bridge with an iron spike drops onto the other deck. Your men strike down 60% more when they board. The weight makes warships still slower in winter and wears them down faster.' },
};
export interface BoonDef { name: string; blurb: string }
export const BOONS: Record<BoonId, BoonDef> = {
  stores: { name: 'Farmland of Latium', blurb: 'Start every later match with 200 more food.' },
  builders: { name: 'Etruscan builders', blurb: 'Your buildings go up 25% faster.' },
  levy: { name: 'Levies from Samnium', blurb: 'Your soldiers cost 15% less.' },
};
/** Most soldiers who can follow you from one province to the next. */
export const MAX_VETERANS = 10;
export const MAX_RUN = 40;
/** Soldiers are fed for free within `depot` tiles of these buildings, and within `road` tiles of a road leading there. */
export const SUPPLY: { from: readonly BuildingType[]; depot: number; road: number } = { from: ['townCenter', 'mill', 'barracks'], depot: 12, road: 3 };
/** Shield wall, in percent: missile damage by the side it comes from, speed, and time between blows. */
/**
 * Rules that only count in famous battles. `toughness`: health in percent, so that a battle lasts minutes and orders matter.
 * `behind`: damage in percent when struck from behind. `volley`: the same for the javelins thrown before contact, which are thrown only once. `pace` and `withdraw`: speed of a block compared with its slowest soldier.
 * A block stops when one in `stopAt` of its people is fighting. `reach` and `leash` are tiles from the soldier and from his place.
 */
export const BATTLE = { toughness: 4000, /** An army runs once this percent of it has fallen. */ breaks: 50, /** Percent of a usual blow against someone's back, and against anyone in a block hemmed in from two sides. */ behind: 175, /** Percent of a usual blow by people who are hemmed in themselves: they have no room to fight. */ cramped: 60, /** Percent of a usual blow when both sit on horses. Fights on the wings were over long before the infantry was done. */ horse: 250, volley: 2000, pace: 85, withdraw: 45, stopAt: 4, detour: 26, patience: 8, /** A blow does this percent more or less than usual, by chance. */ luck: 25, /** Reach of a sword or spear and the space nobody enters around an enemy, in units. */ melee: 1400, body: 700, close: 860, enemies: 640, /** How far a soldier looks for a fight, and the last steps of a charge, in tiles. */ look: { hold: 2, attack: 4, march: 0, withdraw: 0 }, dash: 2 };
/** Men that one figure stands for in a famous battle. */
export const MEN = 100;
export const SHIELD_WALL = { front: 30, behind: 150, speed: 50, reload: 150 };
/**
 * Healing in the living Europe. A Healer gives `hp` health every `every` ticks to one wounded within `reach` units, and nobody is healed by two of them at once. He looks for the wounded within `look` tiles, and goes no further than `leash` tiles from his post.
 * On a march he waits while enemies are within `back` tiles, or their towers in range, and gives up after `alone` looks (10 ticks each) without a soldier of his side within `with` tiles. A Temple gives `temple` health a second within `around` tiles. One Healer is enough for `per` soldiers when they are trained by themselves.
 */
export const HEALING = { hp: 3, every: 20, reach: 2400, look: 8, leash: 11, back: 5, alone: 60, with: 12, temple: 1, around: 9, per: 12 };
/** A Workshop speeds up new buildings of its town: one more step of work every so many ticks. */
export const WORKSHOP = 4;
/**
 * The Market swaps `lot` goods at a time. A price is gold for one lot: `normal` at first, between `least` and `most`. Whoever sells gets `spread` percent less, whoever buys pays `spread` percent more.
 * Each lot moves the price by `step`, and every `settle` ticks it comes back by 1. Swapping to and fro must always lose, so `step` has to stay far below what `spread` takes, even at the `least` price (`tests/market.test.ts`).
 * Prices recover at a fixed pace, so whoever sells a little at a time earns most.
 * Computer sides sell what they have `plenty` more of than they need while it is not too `cheap`, and in any case from a `heap` on. They buy what they lack unless it is too `dear`.
 */
export const MARKET = { lot: 100, normal: 100, least: 30, most: 300, spread: 20, step: 4, settle: 80, plenty: 200, heap: 900, cheap: 84, dear: 170 };
/** Traders: `gold` for every 100 tiles between two Markets, how many ticks they `stop` at each of them, and how many times they try a way that is shut, once in 5 seconds. */
export const TRADE = { gold: 100, stop: 60, patience: 12 };
/** Everywhere else each soldier eats 1 food this often. */
export const MEAL_TICKS = 15 * 20;
/** What is left of a hungry soldier's damage and speed, in percent. */
export const HUNGRY_PERCENT = 80;

/** Fields never run out, but feed fewer hands and yield slower than berries. */
export const FARM = { workers: 2, ticksPerUnit: 23 };
export const NODES: Record<NodeType, { name: string; resource: ResourceKind; amount: number; ticksPerUnit: number }> = {
  berries: { name: 'Berry bush', resource: 'food', amount: 450, ticksPerUnit: 19 },
  tree: { name: 'Tree', resource: 'wood', amount: 120, ticksPerUnit: 21 },
  goldVein: { name: 'Gold vein', resource: 'gold', amount: 1000, ticksPerUnit: 23 },
  stoneOutcrop: { name: 'Stone outcrop', resource: 'stone', amount: 600, ticksPerUnit: 23 },
  grain: { name: 'Grain field', resource: 'food', amount: 900, ticksPerUnit: 14 },
};
export const CARRY = 10;
/** Goods on one cart, and carts one order can send. */
export const CART = { load: 250, most: 20 };
/** Living Europe: the era from which further Forums can be founded, how far they must be from any other (tiles from middle to middle), and the health a captured one keeps, in percent. */
export const FOUNDING = { level: 2, apart: 24, left: 30 };
/**
 * Living Europe, how towns look after each other. Soldiers within `guard` tiles of a Forum belong to that town, and enemy soldiers within `alarm` tiles threaten it.
 * No town gives away its last `goods` of a kind or its last `soldiers` by itself, nor anything below its own target. Goods set out once a `share` (one in so many) of the target is missing,
 * looked at every so many ticks. After a robbery carts stay at home for `wary` ticks. A call for help brings `help` soldiers or more.
 */
export const KEEPING = { guard: 16, alarm: 14, goods: 200, soldiers: 5, share: 5, every: 100, wary: 2400, help: 5 };
/**
 * At sea. Someone on board takes the room of `each` goods. People step aboard and ashore within `reach` units of the ship, one every `pace` ticks, and give up after looking for it `wait` times, a second apart.
 * Goods are loaded, and ships mended by `mend` health a second, within `dock` units of a harbor. A harbor needs `shore` tiles of open sea beside it. Ships keep `room` units apart.
 * `body`: water with fewer tiles than this is a lake. `click`: how far from land one may click and still mean the shore.
 */
export const ABOARD = { each: 50, reach: 2600, pace: 3, wait: 10, dock: 4 * 1024, mend: 8, shore: 2, room: 1600, body: 2000, click: 12 };
/**
 * Crossing the sea without being led by hand. Seconds that people or goods wait while no ship at all is at work (`patience`), that a ship waits at the beach for the next one to come aboard (`linger`),
 * and that it lies off a new town that is not finished (`found`). Standing orders send ships for `least` goods or more. At most `berths` ships at a time lie along the shore for one group. Boarding and landing count like `fuss` thousandths of a tile on foot. Idle transports with less than `worn` percent of their health go to a harbor.
 */
export const CROSSING = { patience: 120, linger: 40, found: 600, least: 200, berths: 32, fuss: 24000, worn: 60 };
/**
 * Fighting at sea. Ships ram within `ram` units and hold on to each other within `grip`. A blow that does not hit the bow does `flank` percent, and chance changes it by up to `luck` percent.
 * Before it rams, a ship turns `aside` tiles away, for up to `patience` ticks once its crew is ready again. While boarding, every `every` ticks each man has a chance of `kills` percent to strike one down, and nobody takes a ship in less than `seize` ticks.
 * A captain boards by himself with `odds` times as many men. Warships on watch let a ship go that is more than `guard` tiles away from what they watch, or twice that far while it is within `close` tiles of them. Escorts keep within `beside` tiles. `straight`: how far one looks for open water ahead.
 */
export const SEAFIGHT = { ram: 1300, grip: 1750, flank: 300, luck: 20, aside: 3, patience: 100, every: 20, kills: 5, seize: 60, odds: 2, guard: 16, close: 8, beside: 3, straight: 20 };
/** Winter at sea: speed of ships in percent, health lost a second further than `coast` tiles from land, and the percent of health at which that stops. `warn` ticks ahead people are told. */
export const WINTER = { pace: 75, wear: 2, coast: 4, least: 40, warn: 60 * 20 };
/** The boarding bridge: men struck down while boarding, in percent, what it does to warships in winter, see `WINTER`, and the `odds` that are enough for a captain who trusts it, see `SEAFIGHT`. */
export const CORVUS = { kills: 160, pace: 60, wear: 3, odds: 1.5 };
/** Places in a training queue, and people one order can add to it. */
export const MAX_QUEUE = 40, MAX_BATCH = 20;
/** Room in a Domus from each era on. There is no other limit on how many people a town may have. */
export const DOMUS_ROOM: readonly number[] = [6, 10, 15, 20];
export interface AiLevel { name: string; villagers: number; firstWave: number; waveGap: number; waveSize: number; waveGrowth: number; army: number; thinkEvery: number }
/** Difficulty changes how well the AI plays, never what it is given. */
export const AI_LEVELS: readonly [AiLevel, AiLevel, AiLevel] = [
  { name: 'Gentle', villagers: 11, firstWave: 540 * 20, waveGap: 170 * 20, waveSize: 4, waveGrowth: 1, army: 14, thinkEvery: 60 },
  { name: 'Even', villagers: 15, firstWave: 390 * 20, waveGap: 100 * 20, waveSize: 6, waveGrowth: 2, army: 22, thinkEvery: 40 },
  { name: 'Ruthless', villagers: 26, firstWave: 250 * 20, waveGap: 70 * 20, waveSize: 8, waveGrowth: 5, army: 44, thinkEvery: 20 },
];
/**
 * How the computer leads the peoples of the living Europe. `foes`: how many may go for the same side at a time. `share`: each of them raids Rome this many times more rarely than a lone enemy would. `growth`: villagers a town adds over time,
 * and `every` how many of its thoughts it takes for one. `pause`: raids between two peoples are this many times rarer than raids on Rome. `stay`: ticks before such a raid turns back.
 * `later`: ticks by which the first raids come later than in other matches, because the Kingdom has to be earned. `extra`: a raid on Rome brings at most this many more than its usual size, and one more for each raid before it. So they begin small, however large the army is.
 * `worn`: a people with fewer buildings than this is left in peace until it has half an army again. `reach`: tiles from the Forum within which it looks for room for a building that it cannot do without.
 */
export const PEOPLE = { foes: 2, share: 2, later: 60 * 20, extra: 2, growth: 25, every: 60, pause: 3, stay: 75 * 20, worn: 14, reach: 28 };
/** Woods of the living Europe grow back: `regrow` ticks after a tree was felled (32 minutes, two of its years), at least `room` tiles away from people and whatever they built, and no more than `atOnce` in a tick. */
export const WOODS = { regrow: 32 * 60 * 20, room: 3, atOnce: 4 };
/** Gauls from beyond the Alps: `first` and `gap` in raids of the computer, the time they take to gather, how long they stay away from home, and their numbers. */
export const WARBAND = { first: 2, gap: 5, gather: 90 * 20, away: 300 * 20, least: 6, perPeople: 6, perGoods: 400, most: 250 };
/**
 * Fleets that the computer leads. A harbor is at most `reach` tiles on foot from its Forum, and ships are only paid for as long as `spare` goods of each kind stay in the store.
 * Carthage: `gap` between two ventures in raids of the computer, `gather` ticks of warning, `away` before a fleet turns back, and `peace` in gaps after its fleet was broken. An army waits up to `late` ticks for ships. Every `landing`th venture brings an army ashore.
 * Numbers follow the wealth of Rome: one more for so many people and goods. `warships` and `soldiers` give the least and the most that set out. `guards` warships stay at home, and so does half of the army.
 * An elephant counts as `beast` men. An army lands at least `off` tiles from any Forum and from towers. Raiders look for ships within `hunt` tiles. `colony`: villagers of a town across the sea. `cargo`: goods worth a trip.
 * `hired`: one more soldier for so much food and gold that lies idle in Carthage. `stone`: what it keeps for harbors and Forums.
 */
export const FLEET = { reach: 45, spare: 60, gap: 3, gather: 90 * 20, away: 300 * 20, late: 60 * 20, peace: 4, landing: 3, warships: { least: 2, most: 24, perPeople: 40, perGoods: 4000 }, soldiers: { least: 6, most: 150, perPeople: 16, perGoods: 1000 }, beast: 4, guards: 2, off: 13, hunt: 40, home: 16, colony: 8, cargo: 300, hired: { per: 100, most: 160 }, stone: 400 };
/** Breathing room between the end of the truce and the first raid. */
export const RAID_AFTER_TRUCE = 20 * 20;
