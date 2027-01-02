/** Shared simulation types. Positions are integers: ONE units = 1 tile. */
export const ONE = 1024;
export const TICK_RATE = 20;
/** Tiles along each edge of the maps for towns, scenarios and famous battles. Any other map has its own `World.size`, so nothing but the makers of those maps may use this. */
export const TOWN_SIZE = 64;
/** One tile and one road mark is a character in a save, and `Building.seenBy` holds one bit per side. */
export const MAX_SIDES = 16;

export type ResourceKind = 'food' | 'wood' | 'gold' | 'stone';
export const RESOURCES: readonly ResourceKind[] = ['food', 'wood', 'gold', 'stone'];
export type Cost = Partial<Record<ResourceKind, number>>;
export type Stock = Record<ResourceKind, number>;

export type UnitType = 'villager' | 'militia' | 'slinger' | 'rider' | 'hastatus' | 'princeps' | 'triarius' | 'hillman' | 'javelineer' | 'ram'
  /* In famous battles, and some of them among the peoples of Europe. */ | 'veles' | 'gaul' | 'chariot' | 'pikeman' | 'archer' | 'elephant' | 'libyan' | 'spaniard' | 'numidian'
  /* Carries goods from town to town in the living Europe. Nobody trains it. */ | 'cart'
  /* Walks with an army of the living Europe and heals. */ | 'healer'
  /* Goes to and fro between two Markets of the living Europe and brings gold home. */ | 'trader'
  /* Ships of the living Europe. */ | 'transport' | 'trireme' | 'quinquereme';
export type BuildingType = 'townCenter' | 'house' | 'mill' | 'lumberCamp' | 'miningCamp' | 'barracks' | 'farm' | 'wall' | 'gate' | 'tower' | 'road' /* Only in the living Europe, see `BuildingDef.europe`. */ | 'harbor' | 'stable' | 'workshop' | 'temple' | 'market' /* Great buildings of Rome, see `sim/great.ts`. */ | 'curia' | 'circus' | 'campus' | 'saturn' | 'honos' | 'porticus';
export type TechId =
  | 'era2' | 'era3' | 'stoneWalls' | 'strongTowers'
  | 'ploughs1' | 'ploughs2' | 'saws1' | 'saws2' | 'shafts1' | 'shafts2' | 'weapons1' | 'weapons2' | 'armor1' | 'armor2' | 'pay' | 'aqueduct' | 'pavedRoads'
  | 'latinAllies' | 'grottaOscura' | 'heavyJavelins'
  /* Punic Wars, so far only in the living Europe. */ | 'era4' | 'swords' | 'denarius' | 'rowers' | 'corvus';
/** A lasting reward for winning a province. */
export type BoonId = 'stores' | 'builders' | 'levy';
export type NodeType = 'berries' | 'tree' | 'goldVein' | 'stoneOutcrop' | /** Only in the living Europe. */ 'grain';
/** What scenarios and town maps can hold. */ export type TownNode = Exclude<NodeType, 'grain'>;
/** Index into World.players. In a match of two sides 0 is Rome and 1 the rival. */
export type PlayerId = number;
/** Who a player leads. A key into SIDES, so later chapters can add rivals. */
export type SideId = 'rome' | 'italic' /* Only in the living Europe. */ | 'gallic' | 'greek' | 'macedonian' | 'iberian' | 'punic';
export type Difficulty = 0 | 1 | 2;
export type Era = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export const enum Terrain { Grass = 0, Water = 1, Ford = 2, /** Nobody crosses. */ Rock = 3 }
export const enum Vis { Hidden = 0, Explored = 1, Visible = 2 }

export type UnitState = 'idle' | 'moving' | 'gathering' | 'returning' | 'building' | 'chasing' | 'attacking' | 'healing';

export type Order =
  /** With `via`, a group walks toward one tile together until everyone is `near` it, and only then to their own places. `to` is the Forum of the town they are moving to. */
  | { kind: 'move'; x: number; y: number; aggressive: boolean; via?: { x: number; y: number; near: number }; to?: number }
  | { kind: 'gather'; target: number; resource: ResourceKind }
  | { kind: 'return'; resource: ResourceKind; resume: number | null }
  | { kind: 'build'; target: number }
  | { kind: 'attack'; target: number; resume: Order | null }
  /** Healers: go to this wounded friend and heal him, then carry on with `resume`. */
  | { kind: 'heal'; target: number; resume: Order | null }
  /** Carts: bring the load to this Forum. */
  | { kind: 'haul'; to: number }
  /** Traders: to and fro between two Markets. The gold goes to the town of `home`. `back` is true on the way there, `wait` counts how often the way was shut. */
  | { kind: 'trade'; home: number; away: number; back: boolean; wait: number }
  /** People: go to the beach at (x, y) and step aboard this ship. `wait` counts how often they looked for it in vain. */
  | { kind: 'board'; ship: number; x: number; y: number; wait: number }
  /** Ships: lie at this spot off the beach until everyone who is coming is on board. */
  | { kind: 'fetch'; x: number; y: number }
  /** Ships: put everyone ashore at tile `beach` from tile `at`, and send them on to (x, y). `sorted` once they know their places there. */
  | { kind: 'land'; x: number; y: number; aggressive: boolean; at: number; beach: number; sorted: boolean; wait: number }
  /** People: cross the sea. They wait at (x, y) near the beach at tile `land`, beside the sea at tile `sea`, until a ship comes close by and brings them to the shore closest to (gx, gy). `ship` is the one that comes for them, or 0. There they go on with `then`. */
  | { kind: 'cross'; x: number; y: number; land: number; sea: number; gx: number; gy: number; ship: number; wait: number; then: Order | null; via?: { x: number; y: number; near: number } }
  /** Ships: fetch people who cross from the beach at tile `land`, and bring them to the shore closest to (gx, gy). `wait` counts the seconds since the last one stepped aboard. */
  | { kind: 'ferry'; land: number; sea: number; gx: number; gy: number; wait: number }
  /** Ships: take goods from the quay of the Forum `from` to the Forum `to`. `at` is the tile to lie at, or -1. With `found` they may go ashore on the beach beside a new town, once it stands. */
  | { kind: 'freight'; from: number; to: number; at: number; found: boolean; wait: number }
  /** Warships: sail to and fro between (ax, ay) and (x, y), and fight whoever comes close. */
  | { kind: 'patrol'; x: number; y: number; ax: number; ay: number; back: boolean }
  /** Warships: stay with this ship and fight whoever comes close to it. */
  | { kind: 'escort'; ship: number }
  /** Battles only: be where the block wants you, and fight whoever comes close. */
  | { kind: 'rank' };

/** Two ways to fight at sea. */
export type Tactic = 'ram' | 'board';
export interface Unit {
  kind: 'unit'; id: number; owner: PlayerId; type: UnitType;
  x: number; y: number; hp: number; facing: 1 | -1;
  /** Direction of travel or of the target, 0 to 7, an index into HEADINGS. */
  heading: number;
  /** Shield wall raised. */
  shield: boolean;
  state: UnitState; order: Order | null;
  /** Remaining waypoints as tile indices, and the goal they were computed for. */
  path: number[]; goal: PathGoal | null;
  cooldown: number; think: number; /** Progress of work. For Traders with a load: the tile where they took it on. */ work: number;
  /** Ticks until this unit has javelins to throw again. Only matters for units with a volley. */
  volley: number;
  /** Missed a meal outside supply. Weaker and slower until fed. */
  hungry: boolean;
  carry: { resource: ResourceKind; amount: number } | null;
  /** Carts, Traders and ships: the goods on it. */ load?: Stock;
  /** Ships only: who is on board. They are out of `World.entities` until they land, and then get a new id. */ aboard?: Unit[];
  /** Warships: men on board who fight. */ marines?: number; /** Warships: how to fight. Without it the captain decides, see `boards`. */ tactic?: Tactic;
  /** Ships only: lashed to an enemy ship up to this tick. `by` is the one that came first. */ held?: { by: number; until: number };
  /** Battles only: index into Battle.blocks, and the place in that block, counted along the ranks from the front. */
  block?: number; slot?: number;
}
/** What a town should always have. Other towns send what is missing, as far as they can spare it. */
export interface Keep { soldiers: number; goods: Stock }
/** Living Europe: what makes a Forum a town. `place` stands for its name, see `placeName`. After a robbery no carts set out for it by themselves until tick `wary`. */
export interface Town { place: number; store: Stock; keep: Keep; wary: number;
  /** Goods that wait at the harbor for a ship. They have left the store already. */ quay?: Cargo[] }
/** Goods bound for the Forum `to`. `wait` counts the seconds in which no ship did any work. */
export interface Cargo { to: number; goods: Stock; found: boolean; wait: number }
export interface Building {
  kind: 'building'; id: number; owner: PlayerId; type: BuildingType;
  tx: number; ty: number; size: number; hp: number;
  /** Construction ticks done; complete when it reaches the definition's buildTicks. */
  built: number; complete: boolean;
  queue: { type: UnitType | TechId; progress: number }[];
  rally: { x: number; y: number; target: number | null } | null;
  cooldown: number;
  /** Bit per player that has ever seen this building. */
  seenBy: number;
  /** Every Forum of the living Europe has one. */ town?: Town;
}
export interface ResourceNode {
  kind: 'node'; id: number; type: NodeType; tx: number; ty: number; size: 1; amount: number;
}
export type Entity = Unit | Building | ResourceNode;

/** size 0: stand on the tile. size > 0: stand next to that square footprint. */
export interface PathGoal { x: number; y: number; size: number }

export interface Projectile { x: number; y: number; target: number; source: number; damage: number; look: 'javelin' | 'stone' | 'arrow'; age: number; life: number; tx: number; ty: number }

export interface Player {
  side: SideId;
  /** The one store of a side. In the living Europe towns have their own, and only the Gauls from beyond the Alps use this. Ask `towns.ts` who pays. */
  stock: Stock;
  vis: Uint8Array;
  /** 1 where this side's soldiers are fed for free. Worked out once a second. */
  supply: Uint8Array;
  /** Era, 1 to `maxEra`, advanced at the Forum. Gates buildings, units and upgrades. */
  level: number;
  techs: TechId[];
  /** Rewards from provinces won before this match. */
  boons: BoonId[];
  /** Research from earlier matches that waits for its era. */
  known: TechId[];
  /** Lessons this player may research. Nobody else is offered them. */
  lessons: TechId[];
  /** Standing orders for the whole town: units to keep training, how many villagers to stop at, and whether soldiers wait for the next era's cost. */
  auto: { units: UnitType[]; villagers: number; saving: boolean };
  ai: { difficulty: Difficulty; nextWave: number; waves: number; alarm: { x: number; y: number; tick: number } | null;
    /** Wood where a raid gathers before it strikes, and when it stops waiting for stragglers. */
    staging: { x: number; y: number; until: number } | null;
    /** Living Europe: when a raid on another people turns back. */ recall: number | null } | null;
  /** Beaten: no Forum left, or nobody to go on with. */ out: boolean;
  stats: { trained: number; lost: number; killed: number };
}

/** One-tick notifications for the view. They never feed back into the simulation. */
export type SimEvent =
  | { type: 'death'; x: number; y: number; owner: PlayerId | null; size: number }
  | { type: 'hit'; id: number; owner: PlayerId }
  | { type: 'swing'; x: number; y: number }
  | { type: 'trained'; owner: PlayerId }
  | { type: 'built'; owner: PlayerId; building: BuildingType }
  | { type: 'researched'; owner: PlayerId; tech: TechId }
  /** A great building takes effect, or is lost. */ | { type: 'great'; owner: PlayerId; building: BuildingType; lost: boolean }
  | { type: 'truceOver' }
  | { type: 'raid'; owner: PlayerId; /** Whom it is meant for. */ on: PlayerId }
  /** Gauls gather beyond the Alps and will set out in so many ticks. */ | { type: 'gathering'; on: PlayerId; ticks: number }
  /** A Forum has fallen to `by`, who either lives in it now or has razed it. */ | { type: 'taken'; owner: PlayerId; by: PlayerId; place: number; razed: boolean; people: number }
  | { type: 'robbed'; owner: PlayerId; by: PlayerId; x: number; y: number; goods: number; /** A Trader with so much gold, not a cart. */ trader?: true }
  /** A Trader has brought `gold` home. */ | { type: 'traded'; owner: PlayerId; unit: number; home: number; away: number; gold: number }
  /** Something happened to the route of a Trader: another Market instead of a lost one, no Market left, or no way through. */ | { type: 'route'; owner: PlayerId; x: number; y: number; what: 'moved' | 'over' | 'shut' }
  | { type: 'delivered'; owner: PlayerId; place: number; goods: number }
  /** A Market swapped goods for gold, or gold for goods if `buy`. */ | { type: 'swapped'; owner: PlayerId; ware: ResourceKind; goods: number; gold: number; buy: boolean }
  /** Living Europe: goods that people brought into the store of a town, or ate from it. */ | { type: 'flow'; owner: PlayerId; town: number; resource: ResourceKind; amount: number }
  /** Someone went on board or came ashore. `was` is the id from before. */ | { type: 'boarded'; owner: PlayerId; id: number; ship: number } | { type: 'landed'; owner: PlayerId; id: number; was: number; ship: number }
  /** People go to the shore to be fetched by ships. */ | { type: 'crossing'; owner: PlayerId; people: number; ships: number }
  /** Goods wait at the harbor of a town for a ship. */ | { type: 'quayed'; owner: PlayerId; place: number; goods: number }
  | { type: 'sunk'; owner: PlayerId; x: number; y: number; people: number; goods: number }
  /** A warship has struck another ship, `hard` if not against the bow. */ | { type: 'rammed'; x: number; y: number; hard: boolean }
  /** A ship now belongs to `by`, with everyone on board who cannot fight and all goods. */ | { type: 'captured'; owner: PlayerId; by: PlayerId; x: number; y: number; ship: UnitType; people: number; goods: number }
  /** Living Europe: winter at sea comes in a minute, begins, or is over. */ | { type: 'winter'; phase: 'near' | 'here' | 'over' }
  /** Living Europe: Carthage goes to war with Rome, a fleet of it sets out in so many ticks (0 for now), or its fleet is broken. */ | { type: 'punicWar' } | { type: 'fleet'; on: PlayerId; kind: Venture['kind']; size: number; place: number; x: number; y: number; ticks: number } | { type: 'broken'; owner: PlayerId }
  /** A side is beaten. */ | { type: 'fallen'; owner: PlayerId }
  | { type: 'rejected'; owner: PlayerId; reason: string };

/** `attack` goes for whoever is near, `withdraw` steps back facing the enemy and only parries. */
export type BlockMode = 'hold' | 'attack' | 'withdraw';
/** Soldiers who move as one body. `x`, `y` is the middle of the front rank. */
export interface Block {
  owner: PlayerId; name: string;
  /** Kinds of soldiers from front to back, how many stand side by side, and how many there were at first. */
  lines: UnitType[]; files: number; start: number; /** Room for each, in units. */ gap: number;
  x: number; y: number; heading: number; mode: BlockMode;
  goal: { x: number; y: number } | null;
  /** Block to go after, or null. */ target: number | null;
  path: number[]; /** Point beside friends to go round by, and how long it has waited behind them. */ round: { x: number; y: number } | null; wait: number;
}
/** How far the commander of a computer side has come with the plan of a block, and the tick at which he acts next. */
export interface Mind { step: number; due: number | null }
export interface Battle { id: string; blocks: Block[]; /** One for each block. */ minds: Mind[]; /** Percent of each army that has to fall before the rest runs, and its figures at the start. */ breaks: [number, number]; start: [number, number] }

/** `peoples[i]` leads side i + 1. Side 0 is Rome. */
export interface Europe { peoples: string[];
  /** Whom each side goes for, or null for nobody. */ rivals: (PlayerId | null)[];
  warband: Warband;
  /** What food, wood and stone cost each side at its Markets, see `sim/market.ts`. */ prices: number[][];
  /** Great buildings that Rome has finished, in that order. `id` is the building that stands, or 0 once it is lost. */ great: { type: BuildingType; id: number }[];
  /** Carthage at sea. Worlds from before it came have none. */ punic?: PunicWar }
/** What Carthage does at sea, see `sim/fleets.ts`. */
export interface PunicWar { side: PlayerId; /** The tick in which it went to war with Rome, or null. */ war: number | null; /** Ticks between one venture and the next. */ gap: number; /** When the next one is announced. */ next: number; /** Ventures so far. */ gone: number;
  /** The most warships it had since the last time its fleet was broken. */ most: number; venture: Venture | null }
/** A fleet that gathers or is under way: warships against the ships of Rome around (x, y), or an army that goes ashore there. */
export interface Venture { kind: 'raid' | 'landing'; x: number; y: number; /** Name of that coast, see `placeName`. */ place: number; /** Ships of a raid, soldiers of a landing. */ size: number; /** When it sets out, and when it turns back. */ leave: number; until: number; /** It has set out. */ sent: boolean }
/** Gauls from beyond the Alps. They have a side of their own without any town, which therefore can never be beaten. */
export interface Warband { side: PlayerId; /** Ticks between one band and the next. */ gap: number; /** When the next one gathers. */ next: number;
  /** The one on the way: its gathering place, its size at the start, when it sets out and when it turns back. */ band: { x: number; y: number; size: number; leave: number; until: number } | null }

export interface World {
  seed: number; rng: number; tick: number; nextId: number;
  /** Tiles along each edge. */ size: number;
  terrain: Uint8Array;
  /** Nobody can deal damage before this tick. */
  truceUntil: number;
  /** Last era anyone can reach in this match. */
  maxEra: number;
  /** Entity id blocking each tile, or 0. */
  occupancy: Int32Array;
  /** Id of the farm or road site covering each tile, or 0. Both are walkable, so they stay out of occupancy. */
  fields: Int32Array;
  /** Finished roads: 0 for none, otherwise 1 + the player who laid it. Part of the ground, open to both sides. */
  roads: Uint8Array;
  /** How many road tiles each side has laid. Derived from `roads`: change those only with `setRoad`. */
  paved: number[];
  entities: Map<number, Entity>;
  /** Units and buildings again, without the thousands of trees, so that searches stay quick. Derived from entities, like occupancy. */
  actors: Map<number, Unit | Building>;
  /** Only the buildings, for the same reason. */
  sites: Map<number, Building>;
  projectiles: Projectile[];
  /** Tiles where a tree was felled, the oldest first, and the tick in which that was. In the living Europe the wood grows back there (`systems/woods.ts`). */ stumps: number[]; felled: number[];
  players: Player[];
  winner: PlayerId | null;
  /** Set in famous battles: two armies in blocks, no towns, no hunger and nothing hidden. */
  battle: Battle | null;
  /** Set in the living world of Europe, which goes on until you have no Forum left. */
  europe: Europe | null;
  events: SimEvent[];
}
