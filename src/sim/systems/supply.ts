import { MEAL_TICKS, SUPPLY } from '../data';
import { ONE, type Unit, type World } from '../types';
import { bears, buildings, inCover, inMap, isBlocked, tileOf } from '../world';
import { larder } from '../towns';

const tile = (w: World, u: Unit): number => Math.floor(u.y / ONE) * w.size + Math.floor(u.x / ONE);
/** Fed for free: villagers and carts anywhere, soldiers on supplied land, and hill people among trees. */
export const inSupply = (w: World, u: Unit): boolean => !bears(u) || w.players[u.owner].supply[tile(w, u)] === 1 || inCover(w, u);

/** Tiles already looked at, all 0 between uses. */
let reached = new Uint8Array(0);
/**
 * Marks the land each side can feed soldiers on: around its depots, and along any road that starts there.
 * A road stops carrying food where something blocks it for that side, so a wall across it cuts the line.
 */
export function updateSupply(w: World): void {
  const N = w.size;
  for (const p of w.players.keys()) {
    const near: number[] = [], land = w.players[p].supply, r = SUPPLY.depot; land.fill(0);
    for (const b of buildings(w, p)) if (b.complete && SUPPLY.from.includes(b.type)) {
      const x0 = b.tx, y0 = b.ty, x1 = b.tx + b.size - 1, y1 = b.ty + b.size - 1;
      for (let y = Math.max(0, y0 - r); y <= Math.min(N - 1, y1 + r); y++) for (let x = Math.max(0, x0 - r); x <= Math.min(N - 1, x1 + r); x++) {
        const dx = Math.max(x0 - x, 0, x - x1), dy = Math.max(y0 - y, 0, y - y1); if (dx * dx + dy * dy <= r * r && !land[y * N + x]) { land[y * N + x] = 1; near.push(y * N + x); }
      }
    }
    const open = (t: number): boolean => w.roads[t] !== 0 && !isBlocked(w, t, p), line: number[] = []; if (reached.length !== N * N) reached = new Uint8Array(N * N);
    for (const t of near) if (open(t)) { reached[t] = 1; line.push(t); }
    for (let i = 0; i < line.length; i++) {
      const x = line[i]! % N, y = Math.floor(line[i]! / N);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const t = (y + dy) * N + x + dx; if (inMap(w, x + dx, y + dy) && !reached[t] && open(t)) { reached[t] = 1; line.push(t); } }
    }
    for (const t of line) reached[t] = 0;
    for (const t of line) for (let dy = -SUPPLY.road; dy <= SUPPLY.road; dy++) for (let dx = -SUPPLY.road; dx <= SUPPLY.road; dx++) if (inMap(w, t % N + dx, Math.floor(t / N) + dy)) land[t + dy * N + dx] = 1;
  }
}
/** Those on board eat like everyone else, wherever the ship is. */
export function feedCrew(w: World, s: Unit): void { for (const u of s.aboard!) { u.x = s.x; u.y = s.y; feed(w, u); } }
/** Soldiers outside supply eat from the stores. When those are empty they go hungry, but they never die of it. */
export function feed(w: World, u: Unit): void {
  if (!bears(u)) return;
  const meal = (w.tick + u.id * 7) % MEAL_TICKS === 0;
  if (!meal && !(u.hungry && w.tick % 20 === 0)) return;
  if (inSupply(w, u)) u.hungry = false;
  else { const { store, town } = larder(w, u.owner, tileOf(u.x), tileOf(u.y)); if (store.food > 0) { store.food--; u.hungry = false; if (town !== null) w.events.push({ type: 'flow', owner: u.owner, town, resource: 'food', amount: -1 }); } else u.hungry = true; }
}
