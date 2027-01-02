import type { Loop } from '../client/loop';
import { isRun, type ClientState } from '../client/state';
import { ABOARD, BUILDINGS, NODES, SUPPLY, UNITS } from '../sim/data';
import { placeName, storeOf } from '../sim/towns';
import { ONE, RESOURCES, Terrain, Vis, type Building, type BuildingType, type Entity, type ResourceKind, type ResourceNode, type SimEvent, type Stock, type Unit, type UnitType } from '../sim/types';
import { badgesOf, buildTicks, hasTech, holdOf, maxHp, maxUnitHp, tierOf, unitReload } from '../sim/upgrades';
import { HEADINGS, headingOf, valueNoise } from '../sim/math';
import { musters } from '../sim/systems/blocks';
import { inSupply } from '../sim/systems/supply';
import { afloat, bears, canPlace, centerX, centerY, getUnit, inCover, isFlat, lineTiles, warship } from '../sim/world';
import { HX, HY, iso, tilesIn, type Camera, type Pt } from './camera';
import { drawDebugWorld } from './debug';
import { Fog } from './fog';
import { Pen, type Ctx } from './pen';
import { drawUnit, GIRTH } from './people';
import { Poses } from './poses';
import { isShip, jetties, jetty, shipSprite, type ShipType } from './ships';
import { drawRoads, drawSupply } from './roads';
import { logsSprite, nodeSprite, SHAPES, stumpSprite, treeAt, TREES, treeSprite, yardSprite } from './nature';
import { climate, cover, cropStage, leafStage, seasonOf, snowStage, SUMMER, weatherAt, type Season } from './season';
import { buildingSprite, peakSprite, TEAMS, type Sprite } from './sprites';
import { Ground } from './terrain';
import { Sky } from './weather';

const BIG = new Set(Object.keys(GIRTH) as UnitType[]);
/** A number for each tile without any pattern, to vary what is drawn there. */
const scatter = (t: number): number => { let n = Math.imul(t ^ (t >>> 9), 2654435761); n = Math.imul(n ^ (n >>> 15), 2246822519); return (n ^ (n >>> 13)) >>> 0; };
/** Milliseconds for new pictures of trees while one frame is drawn. */
const NEW = 5;
interface Effect { kind: 'fall' | 'rubble' | 'order' | 'splash'; x: number; y: number; size: number; color: string; age: number; life: number }

/** What there is most of on a cart. */
const most = (load: Stock): ResourceKind => RESOURCES.reduce((a, b) => (load[b] > load[a] ? b : a));
/** Draws the world. It reads simulation state and never writes to it. */
export class Renderer {
  readonly g: Ctx; fog: Fog; ground: Ground; private readonly pen: Pen; private effects: Effect[] = []; private readonly hurt = new Map<number, number>(); private readonly poses = new Poses(); private readonly sky = new Sky(); private dpr = 1;
  season: Season = SUMMER;
  /** Smaller copies for the zoom of the moment, and for how many pictures it has not changed. */
  private readonly small = new Map<Sprite, Map<number, HTMLCanvasElement>>(); private steady = 0; private scale = 0;
  /** Pictures of trees and mines by name, the last one of each kind and shape, and the time spent on new ones in this picture. */
  private readonly arts = new Map<string, Sprite>(); private readonly latest = new Map<string, Sprite>(); private spent = 0;
  /** 1 + the kind of tree for each tile that has been in view, how woods of one kind hold together, and the stumps by tile, read from the list in tick `felled`. */
  private kinds!: Uint8Array; private grove!: (x: number, y: number) => number; private stumps!: Uint8Array; private felled = 0;
  constructor(readonly canvas: HTMLCanvasElement, private readonly loop: Loop, private readonly client: ClientState, private readonly cam: Camera) { this.g = canvas.getContext('2d')!; this.pen = new Pen(this.g); this.ground = this.land(); this.fog = new Fog(loop.sim.world.size); this.plant(); }
  private plant(): void { const w = this.loop.sim.world; this.kinds = new Uint8Array(w.size ** 2); this.stumps = new Uint8Array(w.size ** 2); this.felled = -1; this.grove = valueNoise(w.seed + 19); this.sky.reset(); }
  resize(): void { this.dpr = Math.min(2, devicePixelRatio || 1); this.cam.width = innerWidth; this.cam.height = innerHeight; this.canvas.width = innerWidth * this.dpr; this.canvas.height = innerHeight * this.dpr; }
  consume(events: SimEvent[], now: number): void {
    for (const e of events) {
      if (e.type === 'hit') this.hurt.set(e.id, now);
      if (e.type === 'rammed' || e.type === 'sunk') this.effects.push({ kind: 'splash', x: e.x / ONE, y: e.y / ONE, size: e.type === 'sunk' ? 3 : e.hard ? 2 : 1, color: '#6b4a2e', age: 0, life: e.type === 'sunk' ? 4 : 1.1 });
      if (e.type === 'death') this.effects.push({ kind: e.size ? 'rubble' : 'fall', x: e.x / ONE, y: e.y / ONE, size: e.size, color: e.owner === null ? '#888' : TEAMS[e.owner].dark, age: 0, life: e.size ? 9 : 2.5 });
    }
  }
  reset(): void { this.courses.clear(); const size = this.loop.sim.world.size; this.cam.size = size; this.fog = new Fog(size); this.effects = []; this.hurt.clear(); this.ground = this.land(); this.plant(); }
  mark(x: number, y: number, color: string): void { this.effects.push({ kind: 'order', x, y, size: 0, color, age: 0, life: 0.6 }); }
  position = (u: Unit): Pt => { const q = this.loop.previous.get(u.id), a = this.loop.alpha; return q ? [(q.x + (u.x - q.x) * a) / ONE, (q.y + (u.y - q.y) * a) / ONE] : [u.x / ONE, u.y / ONE]; };
  /** What the viewer has seen of the map, or null when nothing is hidden. */
  sight(): Uint8Array | null { return this.client.debug || this.loop.sim.world.battle || this.client.mode === 'edit' ? null : this.loop.sim.world.players[this.client.me].vis; }
  visible(e: Entity): boolean {
    const me = this.client.me, vis = this.sight(); if (!vis) return true;
    if (e.kind === 'unit') return e.owner === me || vis[Math.floor(e.y / ONE) * this.cam.size + Math.floor(e.x / ONE)] === Vis.Visible;
    return e.kind === 'building' ? (e.seenBy & (1 << me)) !== 0 : vis[e.ty * this.cam.size + e.tx] !== Vis.Hidden;
  }
  private land(): Ground { const w = this.loop.sim.world; this.season = seasonOf(w, this.client.look, this.client.mode === 'edit'); return new Ground(w, this.season); }
  /** The land follows the season. The view of the empire asks for this too. */
  turn(): void { this.season = seasonOf(this.loop.sim.world, this.client.look, this.client.mode === 'edit'); this.ground.turn(this.season); }
  draw(now: number, dt: number): void {
    this.turn(); this.spent = 0; if (this.cam.zoom * this.dpr !== this.scale) { this.scale = this.cam.zoom * this.dpr; this.steady = 0; this.small.clear(); } else this.steady++;
    const { g, pen: p, cam, client: c, season } = this, w = this.loop.sim.world, z = cam.zoom * this.dpr;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#161b2d'; g.fillRect(0, 0, this.canvas.width, this.canvas.height);
    g.setTransform(z, 0, 0, z, this.canvas.width / 2 - cam.x * z, this.canvas.height / 2 - cam.y * z);
    const world = g.getTransform(), l = cam.x - cam.width / 2 / cam.zoom, t = cam.y - cam.height / 2 / cam.zoom, r = cam.x + cam.width / 2 / cam.zoom, b = cam.y + cam.height / 2 / cam.zoom;
    const on = ([x, y]: Pt): boolean => x > l - 150 && x < r + 150 && y > t - 90 && y < b + 170;
    this.ground.draw(g, { l, t, r, b });
    // Everything that stands still is found through the tiles in view, because a big map holds tens of thousands of trees.
    const tiles: number[] = []; tilesIn(w.size, l - 150, t - 90, r + 150, b + 170, i => { tiles.push(i); });
    for (const t of tiles) if (w.terrain[t] === Terrain.Water) { const i = scatter(t) % 1000; if (i % 2) continue; const k = Math.sin(now / 700 + i * 1.7); if (k <= 0) continue; const q = iso((t % w.size) + 0.3 + ((i * 7) % 5) / 10, Math.floor(t / w.size) + 0.5); p.line([[q[0] - 6 * k, q[1]], [q[0] + 7 * k, q[1]]], `rgba(235,250,255,${k * 0.6})`, 1.6); }
    for (const [t, kind] of c.stroke) p.tile(t % w.size, Math.floor(t / w.size), 1, 1, ['#86ae5f', '#3f7fae', '#a9c4b4'][kind]!);

    for (const b of w.sites.values()) if (b.complete && b.size > 1 && b.type !== 'farm' && on(iso(centerX(b) / ONE, centerY(b) / ONE)) && this.visible(b)) { const white = season.winter ? cover(season, this.ground.cold(b.ty * w.size + b.tx)) : 0; g.globalAlpha = 1 - white * 0.45; this.blit(yardSprite(b.size, b.id % 3), iso(b.tx, b.ty), 1); } g.globalAlpha = 1;
    drawRoads(p, w.size, w.roads, w.players.map((_, i) => hasTech(w, i, 'pavedRoads')), this.sight(), tiles);
    if (c.mode === 'play' && (c.selection.some(i => { const e = w.entities.get(i); return e?.kind === 'unit' && e.owner === c.me && bears(e); }) || c.placing === 'road' || (c.placing && SUPPLY.from.includes(c.placing)))) drawSupply(p, w.size, w.players[c.me].supply, tiles);
    const drawn: [number, Entity][] = [], sel = new Set(c.selection), vis = this.sight(), peaks: number[] = []; if (this.felled !== w.tick) { this.felled = w.tick; for (const t of w.stumps) this.stumps[t] = 1; }
    for (const t of tiles) {
      const id = w.occupancy[t]!, e = id ? w.entities.get(id) : undefined; if (e?.kind === 'node' && this.visible(e)) drawn.push([e.tx + e.ty + 1, e]);
      if (this.stumps[t] && !id && !w.fields[t] && !w.roads[t] && (!vis || vis[t])) { const h = scatter(t); this.blit(stumpSprite(h % 3, snowStage(season, this.ground.cold(t), (h % 89) / 89)), this.stand(t), 1); }
      if (w.terrain[t] === Terrain.Rock && (!vis || vis[t]) && scatter(t) % 7 < 2) peaks.push(t);
    }
    for (const e of w.actors.values()) if (on(iso(centerX(e) / ONE, centerY(e) / ONE)) && this.visible(e)) { if (e.kind === 'unit') { const [x, y] = this.position(e); drawn.push([x + y, e]); } else drawn.push([isFlat(e.type) ? -1 : e.tx + e.ty + e.size, e]); }
    for (const f of this.effects) if (f.kind === 'rubble') { g.globalAlpha = Math.min(1, (f.life - f.age) / 3); for (let i = 0; i < f.size * 6; i++) { const d = f.size * 0.42 * ((i % 5) / 5), q = iso(f.x + Math.cos(i * 2.4) * d, f.y + Math.sin(i * 2.4) * d); p.dot(q[0], q[1], 5 + (i % 4) * 2, i % 3 ? '#78706a' : '#a39a90', 4 + (i % 4)); } g.globalAlpha = 1; }
    drawn.sort((a, q) => a[0] - q[0] || a[1].id - q[1].id);
    for (const [k, e] of drawn) if (k < 0 && e.kind === 'building') this.building(e, now); else if (e.kind === 'building' && e.type === 'harbor') for (const j of jetties(w, e)) { if (!e.complete) g.globalAlpha = 0.4; jetty(p, j); g.globalAlpha = 1; }
    for (const [, e] of drawn) if (sel.has(e.id)) this.ring(e);
    if (w.battle && c.mode === 'play') this.feet(drawn);
    const N = w.size, far = (t: number): number => (t % N) + Math.floor(t / N) + 1; let next = 0; peaks.sort((a, q) => far(a) - far(q) || a - q);
    let device = false; // Figures are copied in device pixels. Switching costs more than a figure, so it happens only when needed.
    for (const [k, e] of drawn) {
      if (k < 0) continue;
      if (next < peaks.length && far(peaks[next]!) <= k) { if (device) { device = false; g.setTransform(world); } while (next < peaks.length && far(peaks[next]!) <= k) this.peak(peaks[next++]!); }
      const ship = e.kind === 'unit' && isShip(e.type); if (device !== (e.kind !== 'building' && !ship)) { device = !device; if (device) g.setTransform(1, 0, 0, 1, 0, 0); else g.setTransform(world); }
      if (e.kind === 'building') this.building(e, now);
      else if (e.kind === 'node') this.node(e);
      else if (ship) { this.ship(e, now); this.boarding(e); }
      else this.unit(e, now);
    }
    g.setTransform(world); while (next < peaks.length) this.peak(peaks[next++]!);
    for (const f of this.effects) {
      const q = iso(f.x, f.y), k = f.age / f.life;
      if (f.kind === 'order') { g.globalAlpha = 1 - k; g.strokeStyle = f.color; g.lineWidth = 2.5; g.beginPath(); g.ellipse(q[0], q[1], 18 * (1 - k), 9 * (1 - k), 0, 0, 7); g.stroke(); g.globalAlpha = 1; }
      if (f.kind === 'fall') { g.save(); g.globalAlpha = 1 - k; g.translate(q[0], q[1]); g.rotate(-1.45 * Math.min(1, f.age * 4)); p.line([[0, -3], [0, -15]], f.color, 8); p.dot(0, -21, 4, '#eab98f'); g.restore(); }
      if (f.kind === 'splash') { // Water thrown up, and planks that drift away.
        const n = f.size * 5; for (let i = 0; i < n; i++) { const a = i * 2.4, d = (0.25 + k * 0.7) * (1 + f.size * 0.25), [x, y] = iso(f.x + Math.cos(a) * d, f.y + Math.sin(a) * d); g.globalAlpha = 1 - k; if (f.size > 1 && i % 3 === 0) p.line([[x - 7, y], [x + 6, y - 3]], i % 2 ? f.color : '#a87a4c', 3.5); else p.dot(x, y - Math.sin(Math.min(1, f.age * 1.6) * Math.PI) * 26 * ((i % 4) / 4 + 0.4), 3 + (i % 3), '#e8f6ff'); } g.globalAlpha = 1;
      }
      f.age += dt;
    }
    this.effects = this.effects.filter(f => f.age < f.life);
    for (const s of w.projectiles) {
      const arc = s.look === 'javelin' ? 20 : 12, k = Math.min(1, (s.age + this.loop.alpha) / s.life), at = (k: number): Pt => iso((s.x + (s.tx - s.x) * k) / ONE, (s.y + (s.ty - s.y) * k) / ONE, 18 + Math.sin(k * Math.PI) * arc);
      if (s.look === 'arrow') p.line([at(Math.max(0, k - 0.09)), at(k)], '#efe6d2', 1.7); else if (s.look === 'stone') { const [x, y] = at(k); p.dot(x, y, 2.4, '#d8d2c4'); } else { const tail = Math.max(0, k - 0.16); p.line([at(tail), at(k)], '#7b5a3c', 2.2); p.line([at(tail + (k - tail) * 0.7), at(k)], '#f4f7fa', 2.6); }
    }

    if (!c.debug && c.mode !== 'edit' && !w.battle) { g.save(); g.transform(HX, HY, -HX, HY, 0, 0); g.drawImage(this.fog.canvas, 0, 0); g.restore(); }
    const [mx, my] = cam.toTile(cam.width / 2, cam.height / 2), middle = Math.max(0, Math.min(N - 1, Math.floor(my))) * N + Math.max(0, Math.min(N - 1, Math.floor(mx))); this.sky.draw(g, cam, this.dpr, now, dt, c.mode === 'edit' ? { rain: 0, snow: 0 } : weatherAt(w, c.look, mx, my, this.ground.cold(middle))); g.setTransform(world);
    g.lineWidth = 57; p.poly([iso(-1, -1), iso(N + 1, -1), iso(N + 1, N + 1), iso(-1, N + 1)], null, '#161b2d'); // Whatever leans out over the edge.
    if (w.battle) this.standards(); else for (const [, e] of drawn) if (e.kind !== 'node' && (sel.has(e.id) || now - (this.hurt.get(e.id) ?? -9999) < 3000)) { const q = e.kind === 'unit' ? iso(...this.position(e)) : iso(centerX(e) / ONE, centerY(e) / ONE); if (e.kind === 'unit') this.bar(q[0], q[1] - (isShip(e.type) ? 84 : e.type === 'rider' ? 58 : 46), isShip(e.type) ? 44 : 24, e.hp / maxUnitHp(w, e)); else this.bar(q[0], q[1] - ({ townCenter: 126, farm: 20, road: 16, wall: 40, gate: 52, tower: 116, house: 78, mill: 84, lumberCamp: 70, miningCamp: 70, barracks: 90, harbor: 84, stable: 88, workshop: 96, market: 80, temple: 122, curia: 128, circus: 84, campus: 84, saturn: 138, honos: 130, porticus: 92 }[e.type]), e.size === 1 ? 26 : 54, e.hp / maxHp(w, e)); }
    for (const [, e] of drawn) if (e.kind === 'building' && !e.complete && e.owner === c.me) { const q = iso(centerX(e) / ONE, centerY(e) / ONE); this.bar(q[0], q[1] - 16, e.size === 1 ? 22 : 46, e.built / buildTicks(w, e.owner, e.type), '#8fb4f5'); }
    if (w.europe) for (const [, e] of drawn) if (e.kind === 'unit' && e.state === 'healing' && e.order?.kind === 'heal') { const t = getUnit(w, e.order.target); if (t) { const [x, y] = iso(...this.position(t)); for (let i = 0; i < 3; i++) { const k = (now / 1100 + i / 3) % 1; p.dot(x + Math.sin(i * 2.3 + k * 4) * 9, y - 8 - k * 34, 2.6 * (1 - k * 0.6), `rgba(214,255,190,${0.9 * (1 - k)})`); } } }
    if (!w.battle) for (const [, e] of drawn) if (e.kind === 'unit' && inCover(w, e)) { const q = iso(...this.position(e)); this.leaf(q[0] - 15, q[1] - 40); }
    if (c.mode === 'play' && !w.battle) for (const [, e] of drawn) if (e.kind === 'unit' && e.owner === c.me && (e.hungry || !inSupply(w, e))) { const q = iso(...this.position(e)); this.loaf(q[0] + 15, q[1] - (BIG.has(e.type) ? 56 : 40), e.hungry); }
    if (w.europe) for (const [, e] of drawn) if (e.kind === 'building' && e.town && e.complete) this.label(placeName(e.town.place), iso(e.tx + 2, e.ty + 2, 0), TEAMS[e.owner].base);
    const s0 = w.entities.get(c.selection[0] ?? -1);
    if (s0?.kind === 'building' && s0.owner === c.me && s0.rally) { const q = iso(s0.rally.x + 0.5, s0.rally.y + 0.5); g.setLineDash([6, 5]); p.line([iso(centerX(s0) / ONE, centerY(s0) / ONE), q], '#ffffffb0', 1.5); g.setLineDash([]); p.banner(s0.rally.x + 0.5, s0.rally.y + 0.5, 0, 32, TEAMS[c.me].base, TEAMS[c.me].light, TEAMS[c.me].square); }
    if (c.placing && c.pointer.inside) {
      const at = this.ghost(), type = c.placing, d = BUILDINGS[type], tiles = isRun(type) && c.wallFrom ? lineTiles(c.wallFrom[0], c.wallFrom[1], at[0], at[1]) : [at], art = buildingSprite(type, c.me, tierOf(w, type, c.me));
      g.lineWidth = 2; for (const [x, y] of tiles) { const ok = canPlace(w, type, x, y, c.me); p.tile(x, y, d.size, d.size, ok ? '#8fb4f566' : '#ff514877', ok ? '#ffffff' : '#ff9d8a'); }
      g.globalAlpha = 0.65; for (const [x, y] of [...tiles].sort((a, q) => a[0] + a[1] - q[0] - q[1])) this.blit(art, iso(x, y), 1); g.globalAlpha = 1;
    }
    if (c.stamp) {
      const s = c.stamp; g.lineWidth = 1.5; for (const [x, y] of s.tiles) p.tile(x, y, 1, 1, s.ok ? '#ffffff40' : '#ff514877', s.ok ? '#ffffff' : '#ff9d8a');
      const o = s.tiles[0]; if (o && s.art) { g.globalAlpha = 0.7; if (s.art in BUILDINGS) this.blit(buildingSprite(s.art as BuildingType, s.owner, tierOf(w, s.art as BuildingType, s.owner)), iso(o[0], o[1]), 1); else if (s.art in UNITS && !isShip(s.art as UnitType)) { const q = iso(o[0] + 0.5, o[1] + 0.5); g.save(); g.translate(q[0], q[1]); drawUnit(p, s.art as UnitType, TEAMS[s.owner], 0, 0, null, w.players[s.owner].level - 1); g.restore(); } g.globalAlpha = 1; }
    }
    if (c.debug) drawDebugWorld(p, this.loop, c, cam, this.position);
    if (c.box) { const { x0, y0, x1, y1 } = c.box; g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.fillStyle = '#8fb4f533'; g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.fillRect(x0, y0, x1 - x0, y1 - y0); g.strokeRect(x0, y0, x1 - x0, y1 - y0); }
  }
  /** Tile origin of the building being placed, centered on the pointer. */
  ghost(): Pt { const c = this.client, [x, y] = this.cam.toTile(c.pointer.x, c.pointer.y), s = c.placing ? BUILDINGS[c.placing].size : 1; return [Math.round(x - s / 2), Math.round(y - s / 2)]; }
  private blit(s: Sprite, q: Pt, k: number): void { this.g.drawImage(s.canvas, q[0] - s.ox * k, q[1] - s.oy * k, s.width * k, s.height * k); }
  private peak(t: number): void {
    const N = this.loop.sim.world.size, x = t % N, y = Math.floor(t / N), h = (scatter(t) >>> 5) % 97, deep = this.ground.height(t), south = (x + y) / (2 * N), white = cover(this.season, climate(this.loop.sim.world, x, y, deep));
    this.blit(peakSprite(deep > 0.93 ? 2 : deep > 0.6 ? 1 : 0, h % 4, this.season.winter && white > 0.4 ? 2 : south < 0.56 || (h % 3 === 0 && south < 0.66) ? 1 : 0), iso(x + 0.35 + (h % 7) * 0.05, y + 0.35 + (h % 5) * 0.06), 0.88 + (h % 6) * 0.05);
  }
  /** Where something stands on its tile. Nobody plants a wood in rows, so everything is a little off the middle. */
  private stand(t: number): Pt { const N = this.loop.sim.world.size, h = scatter(t) >>> 4; return iso((t % N) + 0.3 + (h % 41) / 100, Math.floor(t / N) + 0.3 + ((h >>> 6) % 41) / 100); }
  /** Copies a tree or a mine in device pixels. Zoomed out, it is made smaller once and kept, because making thousands of them smaller in every picture is slow. */
  private stamp(s: Sprite, [a, b]: Pt, k: number): void {
    const z = this.cam.zoom * this.dpr, q = z * k, x = (a - this.cam.x) * z + this.canvas.width / 2, y = (b - this.cam.y) * z + this.canvas.height / 2, w = Math.ceil(s.width * q), h = Math.ceil(s.height * q);
    if (q > 1.4 || this.steady < 6) { this.g.drawImage(s.canvas, Math.round(x - s.ox * q), Math.round(y - s.oy * q), w, h); return; }
    let sizes = this.small.get(s); if (!sizes) this.small.set(s, (sizes = new Map())); let c = sizes.get(w);
    if (!c) { if (this.spent > NEW) { this.g.drawImage(s.canvas, Math.round(x - s.ox * q), Math.round(y - s.oy * q), w, h); return; } const start = performance.now(); c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(s.canvas, 0, 0, w, h); sizes.set(w, c); this.spent += performance.now() - start; }
    this.g.drawImage(c, Math.round(x - s.ox * q), Math.round(y - s.oy * q));
  }
  /** A picture that depends on the season. When many are due at once, the one from before serves a moment longer. */
  private art(slot: string, stage: string, make: () => Sprite): Sprite {
    const key = `${slot}/${stage}`, old = this.arts.get(key); if (old) { this.latest.set(slot, old); return old; } const before = this.latest.get(slot); if (before && this.spent > NEW) return before;
    const start = performance.now(), s = make(); this.arts.set(key, s); this.latest.set(slot, s); this.spent += performance.now() - start; return s;
  }
  private node(e: ResourceNode): void {
    const N = this.loop.sim.world.size, t = e.ty * N + e.tx, h = scatter(t), luck = (h % 89) / 89, cold = this.ground.cold(t), snow = snowStage(this.season, cold, luck);
    if (e.type !== 'tree') { this.stamp(nodeSprite(e.type, h, e.amount / NODES[e.type].amount, snow, leafStage(this.season, luck) > 2), iso(e.tx + 0.5, e.ty + 0.5), 1); return; }
    const kind = TREES[(this.kinds[t] ||= 1 + TREES.indexOf(treeAt(cold, this.grove(e.tx / 6, e.ty / 6), ((h >>> 7) % 97) / 97))) - 1]!; const shape = (h >>> 3) % SHAPES, leaf = leafStage(this.season, luck); this.stamp(this.art(kind + shape, `${leaf}${snow}`, () => treeSprite(kind, shape, leaf, snow)), this.stand(t), 0.72 + ((h >>> 11) % 6) * 0.075);
  }
  private building(b: Building, now: number): void {
    const { g, pen: p, season } = this, w = this.loop.sim.world, snow = snowStage(season, this.ground.cold(b.ty * w.size + b.tx), (b.id % 7) / 7), s = buildingSprite(b.type, b.owner, tierOf(w, b.type, b.owner), badgesOf(w, b.type, b.owner), snow, cropStage(season)), q = iso(b.tx, b.ty);
    if (b.complete) { this.blit(s, q, 1); if (b.type === 'lumberCamp') this.blit(logsSprite(b.owner === this.client.me ? Math.min(3, Math.floor(storeOf(w, b).wood / 200)) : 1, snow), iso(b.tx + 2.25, b.ty + 1.35), 0.9); }
    else {
      g.lineWidth = 2; p.tile(b.tx, b.ty, b.size, b.size, '#a08a66c0', '#5b4636'); const f = 0.12 + (b.built / buildTicks(this.loop.sim.world, b.owner, b.type)) * 0.88, base = s.oy + b.size * 32 + 8, h = (b.size * 32 + 100) * f;
      g.drawImage(s.canvas, 0, (base - h) * 2, s.width * 2, h * 2, q[0] - s.ox, q[1] - s.oy + base - h, s.width, h); if (b.type !== 'farm' && b.size > 1) for (const [i, j] of [[0, b.size], [b.size, b.size], [b.size, 0]] as const) p.line([iso(b.tx + i, b.ty + j), iso(b.tx + i, b.ty + j, 44)], '#6d4f36', 2.5);
    }
    if (b.complete && b.type !== 'farm' && b.size > 1 && b.hp < maxHp(w, b) * 0.55) for (let i = 0; i < 3; i++) { const k = (now / 900 + i * 0.33) % 1, [x, y] = iso(b.tx + b.size / 2 + (i - 1) * 0.45, b.ty + b.size / 2, 30); p.dot(x + k * 9, y - k * 42, 3 + k * 9, `rgba(50,48,56,${0.5 * (1 - k)})`); p.poly([[x - 6, y + 4], [x + Math.sin(now / 90 + i) * 3, y - 13], [x + 6, y + 4]], i % 2 ? '#ffc04a' : '#ff6f3d'); }
  }
  private unit(u: Unit, now: number): void {
    const { g } = this, [x, y] = iso(...this.position(u)), z = this.cam.zoom * this.dpr, reload = unitReload(this.loop.sim.world, u), moving = u.block !== undefined ? this.walks(u) : u.path.length > 0 && u.state !== 'attacking', work = u.state === 'gathering' || u.state === 'building' || u.state === 'healing';
    this.poses.draw(g, { type: u.type, owner: u.owner, facing: u.facing, walk: moving ? now / 85 + u.id : 0, swing: work ? (now / 650 + u.id * 0.3) % 1 : u.state === 'attacking' && u.cooldown > reload - 8 ? (reload - u.cooldown + this.loop.alpha + 0.2) / 9 : 0, carry: u.carry?.resource ?? (u.load ? most(u.load) : null), era: this.loop.sim.world.players[u.owner].level - 1, wall: u.shield }, (x - this.cam.x) * z + this.canvas.width / 2, (y - this.cam.y) * z + this.canvas.height / 2, z);
  }
  /** Ships keep the heading in which they last moved. */
  private readonly courses = new Map<number, number>();
  private ship(u: Unit, now: number): void {
    const { g, pen: p } = this, q = this.loop.previous.get(u.id), dx = q ? u.x - q.x : 0, dy = q ? u.y - q.y : 0, war = warship(u), sails = Math.abs(dx) + Math.abs(dy) > 60, old = this.courses.get(u.id) ?? 0, heading = war ? u.heading : sails ? headingOf(dx, dy) : old; if (sails) this.courses.set(u.id, heading);
    const [x, y] = iso(...this.position(u)), full = (u.aboard?.length ?? 0) / ((holdOf(this.loop.sim.world, u) || 1) / ABOARD.each), bob = Math.sin(now / 700 + u.id) * 1.3;
    if (sails) { const [hx, hy] = HEADINGS[heading]!, k = hx && hy ? 0.707 : 1, at = (a: number, b: number): Pt => { const [i, j] = iso(hx * k * a - hy * k * b, hy * k * a + hx * k * b); return [x + i, y + j]; }; for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const t = (now / 700 + i / 3) % 1; g.globalAlpha = 0.5 * (1 - t); p.line([at(0.5 - t * 2, s * (0.3 + t * 0.5)), at(0.15 - t * 2, s * (0.38 + t * 0.5))], '#e8f6ff', 2); } g.globalAlpha = 1; }
    this.blit(shipSprite(u.type as ShipType, u.owner, { heading, sail: sails && (!war || (u.state !== 'chasing' && u.state !== 'attacking')), people: war ? Math.ceil(((u.marines ?? 0) / UNITS[u.type].marines!) * 3) : u.aboard ? Math.max(1, Math.round(full * 3)) : 0, goods: u.load ? most(u.load) : null, ...(war && { bridge: hasTech(this.loop.sim.world, u.owner, 'corvus') }), ...(war && sails && { oars: 1 + (Math.floor(now / 150 + u.id) % 4) }) }), [x, y + bob], 1);
  }
  /** Planks and ropes between two ships whose crews are fighting. */
  private boarding(u: Unit): void {
    const t = u.order?.kind === 'attack' && u.work > 0 ? getUnit(this.loop.sim.world, u.order.target) : null; if (!t || u.state !== 'attacking' || !afloat(u)) return; const [ax, ay] = this.position(u), [bx, by] = this.position(t), dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1;
    for (const s of [-0.5, 0, 0.5]) { const ox = (-dy / d) * s, oy = (dx / d) * s; this.pen.line([iso(ax + dx * 0.14 + ox, ay + dy * 0.14 + oy, 12), iso(bx - dx * 0.14 + ox, by - dy * 0.14 + oy, 12)], s ? '#d8c08a' : '#7b5a3c', s ? 1.4 : 5); }
  }
  /** In a block people follow their place, not a path of their own, so what counts is whether they really move. */
  private walks(u: Unit): boolean { const q = this.loop.previous.get(u.id); return !!q && Math.abs(q.x - u.x) + Math.abs(q.y - u.y) > 20; }
  /** Battles: a ring under everyone in a chosen block, as one stroke because it can be hundreds. */
  private feet(drawn: readonly [number, Entity][]): void {
    const g = this.g, c = this.client; if (!c.blocks.length) return; const on = new Set(c.blocks); g.beginPath();
    for (const [, e] of drawn) if (e.kind === 'unit' && e.block !== undefined && on.has(e.block)) { const [x, y] = iso(...this.position(e)), r = (GIRTH[e.type] ?? 8) + 3; g.moveTo(x + r, y); g.ellipse(x, y, r, r * 0.55, 0, 0, 7); }
    g.strokeStyle = '#ffffff'; g.lineWidth = 1.8; g.stroke();
  }
  /** Battles: where the standard of each block stands, on the plane of the ground. They step aside for each other so that every one can be read and clicked. */
  banners(): { block: number; x: number; y: number; k: number }[] {
    const all = musters(this.loop.sim.world), k = Math.max(1, 0.8 / this.cam.zoom), out: { block: number; x: number; y: number; k: number }[] = [];
    all.forEach((us, block) => { if (!us.length) return; let [x, y] = iso(...this.midst(us)); y -= 34; const [dx, dy] = [[0, 0], [1, 0], [-1, 0], [0, -1], [1, -1], [-1, -1], [2, 0], [-2, 0]].find(([i, j]) => !out.some(o => Math.abs(o.x - x - i! * 32 * k) < 31 * k && Math.abs(o.y - y - j! * 50 * k) < 49 * k)) ?? [0, 0]; x += dx! * 32 * k; y += dy! * 50 * k; out.push({ block, x, y, k }); });
    return out;
  }
  /** Battles: a standard over every block with its number and what is left of it, where it is going, and the way it will face. */
  private standards(): void {
    const { g, pen: p, client: c } = this, w = this.loop.sim.world, all = musters(w), blocks = w.battle!.blocks, count = [0, 0], at = new Map(this.banners().map(b => [b.block, b]));
    for (const i of c.blocks) { const b = blocks[i]; if (!b?.goal || !all[i]!.length) continue; const from = iso(...this.midst(all[i]!)), to = iso(b.goal.x / ONE, b.goal.y / ONE); g.setLineDash([9, 7]); p.line([from, to], b.target !== null ? '#ff9d8a' : '#ffffffc0', 2.5); g.setLineDash([]); this.arrow(to, b.heading, b.files, '#ffffffc0'); }
    blocks.forEach((b, i) => {
      const n = ++count[b.owner]!, us = all[i]!, place = at.get(i); if (!place) return; const { x, y, k } = place, own = b.owner === c.me, t = TEAMS[b.owner];
      g.save(); g.translate(x, y); g.scale(k, k); p.line([[0, 6], [0, -46]], '#4d3b30', 3); p.poly([[-13, -46], [13, -46], [13, -20], [0, -14], [-13, -20]], t.base, c.blocks.includes(i) ? '#ffffff' : t.dark); p.line([[-15, -47], [15, -47]], '#4d3b30', 3.5);
      if (own) { g.fillStyle = '#ffffff'; g.font = '700 19px Barlow, sans-serif'; g.textAlign = 'center'; g.fillText(String(n), 0, -26); } else p.dot(0, -32, 5, t.light);
      this.bar(0, -8, 34, us.length / b.start); g.restore();
    });
    if (c.aim && Math.hypot(c.aim.x1 - c.aim.x0, c.aim.y1 - c.aim.y0) > 24) { const [ax, ay] = this.cam.toTile(c.aim.x0, c.aim.y0), [bx, by] = this.cam.toTile(c.aim.x1, c.aim.y1), b = c.blocks.length === 1 ? blocks[c.blocks[0]!] : undefined; this.arrow(iso(ax, ay), headingOf(bx - ax, by - ay), b?.files ?? 12, '#f0c14b'); }
  }
  private midst(us: readonly Unit[]): Pt { let x = 0, y = 0; for (const u of us) { const [a, b] = this.position(u); x += a; y += b; } return [x / us.length, y / us.length]; }
  /** The front of a block as a line on the ground, with a point toward the way it faces. */
  private arrow(at: Pt, heading: number, files: number, color: string): void {
    const [hx, hy] = HEADINGS[heading]!, k = hx && hy ? 0.707 : 1, [fx, fy] = iso(hx * k, hy * k), [sx, sy] = iso(-hy * k, hx * k), h = files / 4, go = (s: number, f: number): Pt => [at[0] + sx * s + fx * f, at[1] + sy * s + fy * f];
    this.pen.line([go(-h, 0), go(h, 0)], color, 3); this.pen.poly([go(-0.7, 0.3), go(0, 1.6), go(0.7, 0.3)], color);
  }
  private ring(e: Entity): void {
    const g = this.g; g.strokeStyle = e.kind !== 'node' && e.owner !== this.client.me ? '#ff9d8a' : '#ffffff'; g.lineWidth = 2;
    if (e.kind === 'unit') { const q = iso(...this.position(e)); g.beginPath(); const ship = isShip(e.type), big = BIG.has(e.type); g.ellipse(q[0], q[1], ship ? 46 : big ? 20 : 12, ship ? 25 : big ? 11 : 6.5, 0, 0, 7); g.stroke(); if (e.shield) this.front(e, q); } else this.pen.tile(e.tx, e.ty, e.size, e.size, null, g.strokeStyle);
  }
  /** Gold edge on the side a shield wall protects. */
  private front(u: Unit, q: Pt): void {
    const [hx, hy] = HEADINGS[u.heading]!, [a, b] = iso(hx, hy), g = this.g, mid = Math.atan2(2 * b, a); g.strokeStyle = '#f0c14b'; g.lineWidth = 4;
    g.beginPath(); g.ellipse(q[0], q[1], 16, 8.5, 0, mid - 1.2, mid + 1.2); g.stroke(); g.lineWidth = 2;
  }
  /** The name of a town above its Forum, just as large on the screen however far away one looks. */
  private label(text: string, [x, y]: Pt, color: string): void {
    const g = this.g, k = Math.max(1, 1 / this.cam.zoom); g.save(); g.translate(x, y - 142); g.scale(k, k); g.font = '700 15px Barlow, sans-serif'; g.textAlign = 'center'; const half = g.measureText(text).width / 2 + 8;
    g.fillStyle = '#161b2dcc'; g.fillRect(-half, -16, 2 * half, 21); g.fillStyle = color; g.fillRect(-half, 5, 2 * half, 3); g.fillStyle = '#ffffff'; g.fillText(text, 0, 0); g.restore();
  }
  /** Leaf over a hill fighter who is stronger where he stands. */
  private leaf(x: number, y: number): void { const p = this.pen; p.dot(x, y, 7.5, '#161b2dcc'); p.poly([[x - 4.6, y + 4], [x - 3.6, y - 2.4], [x + 1.4, y - 5], [x + 4.8, y - 4.8], [x + 4.4, y], [x + 1, y + 3.4]], '#8fdc5a'); p.line([[x - 5, y + 4.6], [x + 2.6, y - 2.8]], '#2c5e22', 1.3); }
  /** Bread over a soldier who eats from the stores. A red, bitten one means there is none left. */
  private loaf(x: number, y: number, hungry: boolean): void {
    const p = this.pen; p.dot(x, y, 8, hungry ? '#c8322b' : '#161b2dcc'); p.dot(x, y, 5.6, '#8a5a2b', 4.6); p.dot(x, y - 0.7, 5, '#d9a05b', 3.8);
    if (hungry) p.dot(x + 4.4, y - 2.6, 3, '#c8322b'); else for (const d of [-2.2, 0.8]) p.line([[x + d, y - 3], [x + d + 1.4, y + 1.4]], '#8a5a2b', 1.2);
  }
  private bar(x: number, y: number, w: number, f: number, color?: string): void { const g = this.g; g.fillStyle = '#161b2dcc'; g.fillRect(x - w / 2 - 1, y - 1, w + 2, 6); g.fillStyle = color ?? (f > 0.55 ? '#86d052' : f > 0.28 ? '#f5c542' : '#ff5f48'); g.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, f)), 4); }
}
