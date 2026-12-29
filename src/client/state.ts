import type { Command } from '../sim/commands';
import type { Look } from '../render/season';
import { getUnit } from '../sim/world';
import type { BuildingType, Entity, NodeType, PlayerId, Terrain, Unit, UnitType, World } from '../sim/types';

/** A Command before the client stamps its player id on it. */
export type Intent = Command extends infer C ? (C extends Command ? Omit<C, 'player'> : never) : never;

/** Everything that belongs to the person at the screen rather than to the match. */
export interface ClientState {
  mode: 'menu' | 'play' | 'edit';
  /** Builder only: what the pointer would place, and terrain painted in the stroke still in progress. */
  stamp: { tiles: [number, number][]; ok: boolean; art: BuildingType | UnitType | NodeType | null; owner: PlayerId } | null; stroke: Map<number, Terrain>;
  me: PlayerId; selection: number[]; placing: BuildingType | null; /** People trained with one click. */ batch: number; wallFrom: [number, number] | null; attackMove: boolean; /** The next click says where warships sail to and fro. */ patrol: boolean;
  pointer: { x: number; y: number; inside: boolean }; box: { x0: number; y0: number; x1: number; y1: number } | null;
  /** Famous battles: chosen blocks, and the way they will face while the order is being dragged, both in screen pixels. */
  blocks: number[]; aim: { x0: number; y0: number; x1: number; y1: number } | null;
  debug: boolean; paused: boolean; speed: number; message: string; messageUntil: number;
  /** The view of the whole empire is open. */ empire: boolean;
  /** Seasons and weather. They change the picture and nothing else. */ look: Look;
  /** Tile the message on screen is about, and what was reported lately, newest last. */ place: [number, number] | null; news: { text: string; place: [number, number] | null; tick: number; bad: boolean }[];
  send(c: Intent): void;
}
export function createClient(queue: Command[]): ClientState {
  const c: ClientState = {
    mode: 'menu', stamp: null, stroke: new Map(), me: 0, selection: [], placing: null, batch: 1, wallFrom: null, attackMove: false, patrol: false, pointer: { x: 0, y: 0, inside: false }, box: null, blocks: [], aim: null,
    debug: false, paused: false, speed: 1, message: '', messageUntil: 0, empire: false, look: 'all', place: null, news: [],
    send: cmd => { queue.push({ ...cmd, player: c.me } as Command); },
  };
  return c;
}
/** Placed by dragging a line instead of one at a time. */
export const isRun = (t: BuildingType | null): t is 'wall' | 'road' => t === 'wall' || t === 'road';
export const selected = (c: ClientState, w: World): Entity[] => c.selection.map(i => w.entities.get(i)).filter((e): e is Entity => e !== undefined);
export const myUnits = (c: ClientState, w: World): Unit[] => c.selection.map(i => getUnit(w, i)).filter((u): u is Unit => u !== null && u.owner === c.me);
export function say(c: ClientState, text: string, place: [number, number] | null = null): void { c.message = text; c.place = place; c.messageUntil = performance.now() + (place ? 5000 : 2600); }
/** Says it and keeps it for the list in the view of the empire. */
export function report(c: ClientState, tick: number, text: string, place: [number, number] | null, bad = false): void { say(c, text, place); c.news.push({ text, place, tick, bad }); if (c.news.length > 12) c.news.shift(); }
