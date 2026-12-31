import { think } from './ai';
import { applyCommand, type Command } from './commands';
import { commandBattle } from './battleAi';
import { hashWorld } from './math';
import { sortUnits } from './near';
import { forgetVoyages, inLegs, rough } from './routes';
import { conduct } from './systems/crossings';
import { worldFromBattle, type Battlefield } from './battlefield';
import { createEurope } from './europe';
import { readSnapshot } from './snapshot';
import { createWorld } from './mapgen';
import { broken, stepBlocks } from './systems/blocks';
import { defeat, offshore, units } from './world';
import { projectiles, towers } from './systems/combat';
import { temples } from './systems/healing';
import { separate } from './systems/movement';
import { stepUnit } from './systems/orders';
import { produce, stranded } from './systems/production';
import { mend } from './systems/ships';
import { wear } from './systems/seafight';
import { feed, feedCrew, updateSupply } from './systems/supply';
import { updateVision } from './systems/vision';
import { chooseRivals } from './rivals';
import { regrow } from './systems/woods';
import { settlePrices } from './market';
import { leadWarband } from './warbands';
import { leadFleets } from './fleets';
import { dayOf, WINTER_DAY } from './calendar';
import { AI_LEVELS, EUROPE_ERA, KEEPING, LAST_ERA, WINTER } from './data';
import { refill } from './systems/towns';
import { arrive, type Campaign } from './veterans';
import { worldFromScenario, type Scenario } from './scenario';
import type { Difficulty, Era, World } from './types';

export interface SimConfig { seed: number; /** One entry for each side: does the computer lead it? */ ai: boolean[]; difficulty?: Difficulty; prepSeconds?: number; startEra?: Era; maxEra?: Era; scenario?: Scenario;
  /** What Rome brings from provinces won earlier. */ campaign?: Campaign;
  /** A famous battle instead of a town. */ battle?: Battlefield;
  /** The living world: Rome and the peoples of Europe. `ai` needs an entry for Rome and one for each of them. */ europe?: true }
export interface LoggedCommand { tick: number; command: Command }
export interface Replay { config: SimConfig; /** Saved match the log begins with, or none for a log from the very start. */ from?: string; ticks: number; log: LoggedCommand[] }

/** Winter changes something for ships, so everyone hears of it in time. */
function tellSeason(w: World): void { const d = dayOf(w.tick); if (d === WINTER_DAY - WINTER.warn || d === WINTER_DAY || d === 0) w.events.push({ type: 'winter', phase: d === 0 ? 'over' : d === WINTER_DAY ? 'here' : 'near' }); }
/** Headless engine. Same config + same commands on the same ticks = same hash, on any machine. */
export class Sim {
  readonly world: World;
  readonly log: LoggedCommand[] = [];
  private from: string | undefined;
  constructor(readonly config: SimConfig, resume?: { world: World; log: LoggedCommand[] }) {
    if (resume) { this.world = resume.world; this.log.push(...resume.log); this.chart(); return; }
    const o = { seed: config.seed, ai: config.ai, difficulty: config.difficulty ?? 1, prepSeconds: config.prepSeconds ?? 0, startEra: config.startEra ?? 1, maxEra: config.maxEra ?? (config.europe ? EUROPE_ERA : LAST_ERA), ...(config.campaign && { campaign: config.campaign }) };
    if (config.battle) { this.world = worldFromBattle(config.battle, o); return; }
    this.world = config.europe ? createEurope(o) : config.scenario ? worldFromScenario(config.scenario, o) : createWorld(o); if (config.campaign) arrive(this.world, config.campaign); updateVision(this.world); updateSupply(this.world); this.chart();
  }
  /** Big maps are looked over once at the start, so that the first long way does not take a moment longer. */
  private chart(): void { if (inLegs(this.world)) rough(this.world); if (this.world.europe) { rough(this.world, true); offshore(this.world); } }

  tick(commands: readonly Command[] = []): void {
    const w = this.world;
    w.events = [];
    if (w.winner !== null) return;
    if (w.europe) forgetVoyages(w);
    if (w.truceUntil > 0 && w.tick === w.truceUntil) w.events.push({ type: 'truceOver' });
    for (const command of commands) { this.log.push({ tick: w.tick, command }); applyCommand(w, command); }
    if (w.battle) return this.fight();
    for (const [p, { ai, out }] of w.players.entries()) if (ai && !out) { const every = AI_LEVELS[ai.difficulty].thinkEvery; if (w.tick % every === (p * 7) % every) for (const c of think(w, p)) applyCommand(w, c); }
    if (w.europe) { if (w.tick % 200 === 0) chooseRivals(w); if (w.tick % 20 === 10) for (const c of leadWarband(w)) applyCommand(w, c); if (w.tick % 20 === 0) for (const c of leadFleets(w)) applyCommand(w, c); if (w.tick % KEEPING.every === 50) refill(w); if (w.tick % 20 === 5) conduct(w); if (w.tick % 20 === 15) wear(w); tellSeason(w); regrow(w); settlePrices(w); }
    sortUnits(w); if (w.europe && w.tick % 20 === 12) temples(w);
    for (const e of [...w.actors.values()]) {
      if (!w.entities.has(e.id)) continue;
      if (e.kind === 'unit') { feed(w, e); if (e.aboard) feedCrew(w, e); stepUnit(w, e); }
      else if (e.kind === 'building' && e.complete) { towers(w, e); produce(w, e); if (e.type === 'harbor' && w.tick % 20 === 0) mend(w, e); }
    }
    projectiles(w);
    separate(w);
    if (w.tick % 4 === 0) updateVision(w);
    if (w.tick % 20 === 0) { updateSupply(w); for (const [p, { out }] of w.players.entries()) if (!out && stranded(w, p)) defeat(w, p); }
    w.tick++;
  }
  /** A tick of a famous battle: only soldiers, in blocks. */
  private fight(): void {
    const w = this.world; for (const p of [0, 1]) if (w.players[p]!.ai && w.tick % 20 === p * 7) for (const c of commandBattle(w, this.config.battle!, p)) applyCommand(w, c);
    sortUnits(w); stepBlocks(w);
    for (const u of [...units(w)]) if (w.entities.has(u.id)) stepUnit(w, u);
    projectiles(w); separate(w); if (w.tick % 20 === 0) w.winner = broken(w); w.tick++;
  }
  /** Lets the log begin again at this save (a snapshot as text, taken just now), so that it does not grow for as long as a world lives. */
  restart(save: string): void { this.from = save; this.log.length = 0; }
  hash(): number { return hashWorld(this.world); }
  replay(): Replay { return { config: this.config, ...(this.from !== undefined && { from: this.from }), ticks: this.world.tick, log: this.log.map(l => ({ ...l })) }; }

  static fromReplay(r: Replay): Sim {
    const kept = r.from === undefined ? null : readSnapshot(JSON.parse(r.from)), sim = kept ? new Sim(kept.config, { world: kept.world, log: [] }) : new Sim(r.config); let i = 0;
    while (sim.world.tick < r.ticks) {
      const batch: Command[] = [];
      while (i < r.log.length && r.log[i]!.tick === sim.world.tick) batch.push(r.log[i++]!.command);
      const before = sim.world.tick; sim.tick(batch);
      if (sim.world.tick === before) break;
    }
    return sim;
  }
}
