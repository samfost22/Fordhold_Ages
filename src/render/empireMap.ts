import type { Loop } from '../client/loop';
import { BUILDINGS, FOUNDING } from '../sim/data';
import { wayOf } from '../sim/routes';
import { placeName } from '../sim/towns';
import { ONE, Terrain, type Building, type PlayerId, type Unit, type World } from '../sim/types';
import { afloat, bears, buildings, drives, getBuilding, tileOf, units, warship } from '../sim/world';
import { Camera, HX, HY, iso, type Pt } from './camera';
import type { Minimap } from './minimap';
import { Pen, type Ctx } from './pen';
import type { Renderer } from './renderer';
import { cover } from './season';
import { peakSprite, TEAMS } from './sprites';

/** What the view around the map wants to see on it. */
export interface Marks {
  me: PlayerId; /** Chosen town. */ at: number | null; selection: ReadonlySet<number>;
  /** Soldiers standing guard at a town, who are counted there and not drawn beside it. */ guards: ReadonlySet<number>;
  /** One line under the name of each of your towns, and the ones under attack. */ notes: ReadonlyMap<number, string>; alarm: ReadonlySet<number>;
  /** Where Traders go to and fro. */ routes: readonly { way: readonly number[]; safe: { bad: boolean } }[];
  /** The way people would take, and whether there is danger. */ way: readonly number[] | null; danger: boolean;
  /** Settling: the upper corner of the Forum under the pointer, and whether it may stand there. */ site: { x: number; y: number; ok: boolean } | null; settling: boolean;
  /** The stretch of coast that a fleet of Carthage is bound for. */ coast: { x: number; y: number; army: boolean } | null;
}
/** Soldiers of one side who stand close together on the screen, or carts, or ships. `to` is the tile they are bound for, as far as the viewer may know. */
export interface Band { owner: PlayerId; units: Unit[]; x: number; y: number; carts: boolean; ships: boolean; to: number | null }
/** Where a ship of one's own is going, or where someone who crosses waits for one. For drawing the way there. */
const heading = (w: World, u: Unit): number | null => { const o = u.order; return !o ? null : o.kind === 'cross' ? o.land : !afloat(u) ? null : o.kind === 'land' ? o.at : o.kind === 'ferry' ? o.sea : o.kind === 'freight' ? (o.at < 0 ? null : o.at) : o.kind === 'move' || o.kind === 'fetch' ? o.y * w.size + o.x : o.kind === 'patrol' ? (o.back ? o.ay * w.size + o.ax : o.y * w.size + o.x) : null; };
/** What to call such a group. */
export function bandName(b: Band): string {
  const n = b.units.length, some = (k: number, what: string): string => `${k} ${what}${k > 1 ? 's' : ''}`, on = b.units.reduce((k, u) => k + (u.aboard?.length ?? 0), 0); const war = b.units.filter(warship).length; return b.ships ? `${war ? `${some(war, 'warship')}${n > war ? ` and ${some(n - war, 'transport')}` : ''}` : some(n, 'ship')}${on ? ` with ${on} people` : ''}` : some(n, b.carts ? (b.units[0]!.type === 'trader' ? 'Trader' : 'cart') : 'soldier');
}
/** Screen pixels between two mountains, and within which soldiers count as one band. */
const PEAKS = 17, NEAR = 30;
/** The land is painted this much larger than the window, so that dragging it does not mean painting it anew each time. */
const ROOM = 1.3;
/** Fades the unknown, but lets the coasts of the world shine through a little. */
const VEIL = 0.78;

/** All of Europe on one screen: land, roads, towns, bands of soldiers and carts under way. Reads the world and never writes it. */
export class EmpireMap {
  readonly cam = new Camera(); bands: Band[] = []; private readonly g: Ctx; private readonly pen: Pen; private readonly land = document.createElement('canvas'); private dpr = 1; /** Where the picture of the land was painted from, or null when it is out of date. */ private from: { x: number; y: number; zoom: number } | null = null; private lately = 0; private painted = -Infinity;
  private peaks: { t: number; h: number }[] = []; private roads: number[] = []; private seen: object | null = null;
  constructor(readonly canvas: HTMLCanvasElement, private readonly loop: Loop, private readonly view: Renderer, private readonly mini: Minimap) { this.g = canvas.getContext('2d')!; this.pen = new Pen(this.g); this.cam.most = 0.3; }
  /** The zoom at which the whole world fits. */
  private whole(): number { const N = this.loop.sim.world.size; return Math.min(this.cam.width / (2 * N * HX), this.cam.height / (2 * N * HY)); }
  resize(): void {
    const r = this.canvas.getBoundingClientRect(), { cam } = this, was = cam.least; this.dpr = Math.min(2, devicePixelRatio || 1); cam.width = r.width; cam.height = r.height; cam.size = this.loop.sim.world.size;
    this.canvas.width = Math.round(r.width * this.dpr); this.canvas.height = Math.round(r.height * this.dpr); this.land.width = Math.round(r.width * this.dpr * ROOM); this.land.height = Math.round(r.height * this.dpr * ROOM); cam.least = this.whole(); if (cam.zoom <= was) cam.zoom = cam.least; cam.zoom = Math.max(cam.least, Math.min(cam.most, cam.zoom)); this.from = null;
  }
  showAll(): void { const N = this.cam.size; this.cam.zoom = this.cam.least = this.whole(); this.cam.lookAt(N / 2, N / 2); }
  /** Looks at a few places at once, with room around them. `right` is the part of the map that something covers. */
  frame(tiles: readonly Pt[], right = 0): void {
    if (!tiles.length) return this.showAll(); const p = tiles.map(([x, y]) => iso(x, y)), xs = p.map(q => q[0]), ys = p.map(q => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), { cam } = this;
    cam.zoom = Math.max(cam.least, Math.min(0.16, (cam.width - right) / (x1 - x0 + 1800), cam.height / (y1 - y0 + 1300))); cam.x = (x0 + x1) / 2 + right / 2 / cam.zoom; cam.y = (y0 + y1) / 2; cam.clamp();
  }
  /** Mountains are found once for each world, roads every other second. */
  private survey(now: number): void {
    const w = this.loop.sim.world, N = w.size; if (this.seen !== w) { this.seen = w; this.peaks = []; for (let t = 0; t < N * N; t++) if (w.terrain[t] === Terrain.Rock) { const h = Math.imul(t ^ (t >>> 9), 2654435761) >>> 0; this.peaks.push({ t, h: h % 9973 }); } this.painted = -Infinity; }
    if (now - this.painted < 2000) return; this.painted = now; this.from = null; this.mini.reset(); this.roads = []; for (let t = 0; t < N * N; t++) if (w.roads[t]) this.roads.push(t);
  }
  /** Everything that hardly changes, painted again only when the view moves. */
  private paint(): void {
    const { cam, dpr } = this; this.from = { x: cam.x, y: cam.y, zoom: cam.zoom }; const w = this.loop.sim.world, N = w.size, z = cam.zoom * dpr, g = this.land.getContext('2d')!, p = new Pen(g), vis = this.view.sight(), W = this.land.width, H = this.land.height;
    const at = (x: number, y: number): Pt => { const [a, b] = iso(x, y); return [(a - cam.x) * z + W / 2, (b - cam.y) * z + H / 2]; };
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = '#161b2d'; g.fillRect(0, 0, W, H); const [ox, oy] = at(0, 0);
    const ground = (): void => { g.setTransform(HX * z, HY * z, -HX * z, HY * z, ox, oy); }; ground(); g.imageSmoothingQuality = 'high'; g.drawImage(this.view.ground.flat, 0, 0, N, N); g.globalAlpha = 0.8; g.drawImage(this.mini.standing(), 0, 0); g.globalAlpha = 1;
    // One mountain to a square of the land, so that they stay where they are while the map is moved.
    g.setTransform(1, 0, 0, 1, 0, 0); const cell = Math.max(1, Math.round((PEAKS * dpr) / (HX * z * 1.4))), taken = new Map<number, { t: number; h: number }>(), k = Math.max(z * 1.1, 0.125 * dpr);
    for (const q of this.peaks) { const x = q.t % N, y = Math.floor(q.t / N), c = Math.floor(y / cell) * N + Math.floor(x / cell), o = taken.get(c); if (!o || q.h < o.h) taken.set(c, q); }
    for (const { t, h } of [...taken.values()].sort((a, b) => (a.t % N) + Math.floor(a.t / N) - (b.t % N) - Math.floor(b.t / N) || a.t - b.t)) {
      const [x, y] = at((t % N) + 0.5, Math.floor(t / N) + 0.5); if (x < -40 || y < -40 || x > W + 40 || y > H + 60) continue; const deep = this.view.ground.height(t), south = ((t % N) + Math.floor(t / N)) / (2 * N), white = this.view.season.winter && cover(this.view.season, this.view.ground.cold(t)) > 0.4, s = peakSprite(deep > 0.9 ? 2 : deep > 0.6 ? 1 : 0, h % 4, white ? 2 : south < 0.6 ? 1 : 0); g.drawImage(s.canvas, x - s.ox * k, y - s.oy * k, s.width * k, s.height * k);
    }
    const on = new Set(this.roads), known = (t: number): boolean => on.has(t) && (!vis || vis[t] !== 0); g.beginPath();
    for (const t of this.roads) { if (!known(t)) continue; const x = t % N, y = Math.floor(t / N), a = at(x + 0.5, y + 0.5); for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]] as const) if (known(t + dy * N + dx) && !(dx && dy && (known(t + dx) || known(t + dy * N)))) { g.moveTo(...a); g.lineTo(...at(x + dx + 0.5, y + dy + 0.5)); } }
    g.lineCap = 'round'; for (const [color, width] of [['#5b4636', 3.6], ['#f0d9a8', 2]] as const) { g.strokeStyle = color; g.lineWidth = width * dpr; g.stroke(); }
    if (vis) { ground(); g.globalAlpha = VEIL; g.drawImage(this.view.fog.canvas, 0, 0); g.globalAlpha = 1; g.setTransform(1, 0, 0, 1, 0, 0); }
    p.poly([at(-3, -3), at(N + 3, -3), at(N + 3, N + 3), at(-3, N + 3)], null); g.strokeStyle = '#161b2d'; g.lineWidth = HX * z * 5; g.stroke(); // The dense scrub along the edge of the map.
  }
  /** Gathers who is where. Not needed for every picture, because on this map nobody moves a pixel in a tenth of a second. */
  muster(m: Marks): void {
    const w = this.loop.sim.world, r = NEAR / this.cam.zoom; this.bands = [];
    for (const u of units(w)) {
      const cart = drives(u), ship = afloat(u); if ((!cart && !ship && (!bears(u) || m.guards.has(u.id))) || !this.view.visible(u)) continue; const [x, y] = iso(u.x / ONE, u.y / ONE), town = u.owner !== m.me || !u.order ? null : u.order.kind === 'haul' ? u.order.to : u.order.kind === 'move' && !ship ? u.order.to ?? null : null, goal = town === null ? null : getBuilding(w, town), to = goal ? (goal.ty + 2) * w.size + goal.tx + 2 : u.owner === m.me ? heading(w, u) : null;
      const b = this.bands.find(b => b.owner === u.owner && b.carts === cart && (!cart || b.units[0]!.type === u.type) && b.ships === ship && b.to === to && Math.abs(b.x - x) < r && Math.abs(b.y - y) < r); if (b) b.units.push(u); else this.bands.push({ owner: u.owner, units: [u], x, y, carts: cart, ships: ship, to });
    }
    for (const b of this.bands) { let x = 0, y = 0; for (const u of b.units) { const q = iso(u.x / ONE, u.y / ONE); x += q[0]; y += q[1]; } b.x = x / b.units.length; b.y = y / b.units.length; }
  }
  private at([x, y]: Pt): Pt { const { cam } = this; return [(x - cam.x) * cam.zoom + cam.width / 2, (y - cam.y) * cam.zoom + cam.height / 2]; }
  private spot = (b: Building): Pt => this.at(iso(b.tx + b.size / 2, b.ty + b.size / 2));
  /** Towns the viewer knows of, finished or not. */
  private *towns(): Generator<Building> { for (const b of buildings(this.loop.sim.world)) if (b.town && this.view.visible(b)) yield b; }
  /** What lies under a point of the canvas: a town first, then the closest band. */
  pick(x: number, y: number): Building | Band | null {
    let best: Building | Band | null = null, bd = 22; for (const b of this.towns()) { const [a, c] = this.spot(b), d = Math.hypot(a - x, c - 9 - y); if (d < bd) { bd = d; best = b; } } if (best) return best;
    bd = 18; for (const b of this.bands) { const [a, c] = this.at([b.x, b.y]), d = Math.hypot(a - x, c - y); if (d < bd) { bd = d; best = b; } } return best;
  }
  private dashes(way: readonly number[], color: string, width: number, now: number): void {
    const { g } = this, N = this.cam.size, p = way.map(t => this.at(iso((t % N) + 0.5, Math.floor(t / N) + 0.5))); if (p.length < 2) return; g.beginPath(); g.moveTo(...p[0]!); for (let i = 1; i < p.length - 1; i++) { const a = p[i]!, b = p[i + 1]!; g.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); } g.lineTo(...p.at(-1)!);
    g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#161b2dcc'; g.lineWidth = width + 2.5; g.stroke(); g.setLineDash([9, 8]); g.lineDashOffset = -now / 60; g.strokeStyle = color; g.lineWidth = width; g.stroke(); g.setLineDash([]);
  }
  /** A ring on the ground, `r` tiles around a place. */
  private ring(x: number, y: number, r: number, color: string, width: number, fill?: string): void { const { g } = this, [a, b] = this.at(iso(x, y)), k = r * this.cam.zoom * Math.SQRT2; g.beginPath(); g.ellipse(a, b, k * HX, k * HY, 0, 0, 7); if (fill) { g.fillStyle = fill; g.fill(); } g.strokeStyle = color; g.lineWidth = width; g.stroke(); }
  draw(now: number, m: Marks): void { this.view.turn(); this.view.ground.follow();
    const { g, pen: p, cam, dpr } = this, w = this.loop.sim.world, N = w.size; if (!this.canvas.width) return; this.survey(now); const f = this.from, spare = (ROOM - 1) / 2 / cam.zoom, far = !f || Math.abs(f.x - cam.x) > cam.width * spare || Math.abs(f.y - cam.y) > cam.height * spare;
    // While one moves around, the picture of the land moves along. A new one comes when its edge gets near, and shortly after each change of zoom.
    if (far || (f.zoom !== cam.zoom && now - this.lately > 120)) { this.paint(); this.lately = now; }
    const o = this.from!, k = cam.zoom / o.zoom, W = this.canvas.width, H = this.canvas.height; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#161b2d'; g.fillRect(0, 0, W, H); g.drawImage(this.land, W / 2 + (o.x - cam.x) * cam.zoom * dpr - (this.land.width * k) / 2, H / 2 + (o.y - cam.y) * cam.zoom * dpr - (this.land.height * k) / 2, this.land.width * k, this.land.height * k); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (m.settling) for (const b of this.towns()) this.ring(b.tx + 2, b.ty + 2, FOUNDING.apart, '#ff9d8a90', 1.5, '#ff514826');
    for (const b of this.bands) if (b.to !== null) { const u = b.units[0]!, way = wayOf(w, tileOf(u.y) * N + tileOf(u.x), b.to, b.ships); if (way) this.dashes(way, b.carts ? '#ffd98a' : b.ships ? '#bfe3ff' : '#ffffff', 1.6, now); }
    if (m.coast) { const { x, y, army } = m.coast, k = (now / 1400) % 1; this.ring(x + 0.5, y + 0.5, 5 + 9 * k, `rgba(255,81,64,${(1 - k).toFixed(2)})`, 3); this.ring(x + 0.5, y + 0.5, 9, '#ff7a5c', 2, army ? '#ff514838' : '#ff514822'); }
    for (const r of m.routes) this.dashes(r.way, r.safe.bad ? '#ff7a5c' : '#ffcf4a', 2.4, now);
    if (m.way) this.dashes(m.way, m.danger ? '#ff7a5c' : '#9be07a', 3.4, now);
    for (const b of this.bands) this.band(b, m);
    // Names keep out of each other's way. Your own towns choose first.
    const boxes: [number, number, number, number][] = [], all = [...this.towns()].sort((a, b) => Number(b.owner === m.me) - Number(a.owner === m.me) || a.id - b.id); for (const b of all) { const [x, y] = this.spot(b); boxes.push([x - 12, y - 26, 24, 30]); } for (const b of this.bands) { const [x, y] = this.at([b.x, b.y]); boxes.push([x - 13, y - 13, 26, 28]); }
    for (const b of [...all].reverse()) this.town(b, m, now); for (const b of all) this.name(b, m, boxes);
    if (m.site) { const { x, y, ok } = m.site, s = BUILDINGS.townCenter.size, color = ok ? '#9be07a' : '#ff7a5c'; this.ring(x + s / 2, y + s / 2, 7, color, 2.5, ok ? '#9be07a40' : '#ff514840'); const [a, b] = this.at(iso(x + s / 2, y + s / 2)); p.line([[a, b], [a, b - 24]], '#4d3b30', 2.5); p.poly([[a, b - 24], [a + 15, b - 19], [a, b - 14]], color); }
  }
  private town(b: Building, m: Marks, now: number): void {
    const { g, pen: p } = this, [x, y] = this.spot(b), t = TEAMS[b.owner]!, own = b.owner === m.me; if (m.alarm.has(b.id)) { const k = (now / 900) % 1; g.globalAlpha = 1 - k; g.strokeStyle = '#ff5140'; g.lineWidth = 4; g.beginPath(); g.ellipse(x, y, 12 + 26 * k, 7 + 14 * k, 0, 0, 7); g.stroke(); g.globalAlpha = 1; }
    if (m.at === b.id) { g.strokeStyle = '#ffffff'; g.lineWidth = 2.5; g.beginPath(); g.ellipse(x, y, 19, 11, 0, 0, 7); g.stroke(); }
    p.dot(x, y, own ? 11 : 8, '#161b2d90', own ? 6 : 4.5); g.globalAlpha = b.complete ? 1 : 0.55; p.line([[x, y], [x, y - 24]], '#3b2a20', 2.6);
    if (t.square) { p.poly([[x - 9, y - 24], [x + 9, y - 24], [x + 9, y - 8], [x - 9, y - 8]], t.base, '#161b2d'); p.line([[x - 10.5, y - 24.5], [x + 10.5, y - 24.5]], '#3b2a20', 3); p.line([[x - 8, y - 10], [x + 8, y - 10]], t.light, 2.4); p.dot(x, y - 17, 3, t.light); }
    else { g.lineWidth = 1.4; p.poly([[x, y - 24], [x + 16, y - 20], [x + 11, y - 16.5], [x + 16, y - 12], [x, y - 10]], t.base, '#161b2d'); } g.globalAlpha = 1;
  }
  private name(b: Building, m: Marks, boxes: [number, number, number, number][]): void {
    const { g } = this, [x, y] = this.spot(b), own = b.owner === m.me, note = own ? m.notes.get(b.id) ?? '' : '', text = placeName(b.town!.place); g.textAlign = 'left'; g.font = `700 ${own ? 15 : 13}px Barlow, sans-serif`; const a = g.measureText(text).width; g.font = '500 13px Barlow, sans-serif'; const wide = Math.max(a, note ? g.measureText(note).width : 0) + 12, high = note ? 36 : 20;
    const free = ([l, t]: Pt): boolean => l > 2 && t > 2 && l + wide < this.cam.width - 2 && t + high < this.cam.height - 2 && boxes.every(o => l + wide <= o[0] || o[0] + o[2] <= l || t + high <= o[1] || o[1] + o[3] <= t), places: Pt[] = [[x - wide / 2, y + 7], [x + 18, y - 26], [x - wide - 14, y - 26], [x - wide / 2, y - 30 - high], [x + 14, y + 4], [x - wide - 10, y + 4]], place = places.find(free) ?? (m.at === b.id || (own && m.alarm.has(b.id)) ? places[0]! : null); if (!place) return;
    const [l, t] = place; boxes.push([l, t, wide, high]); g.fillStyle = own ? '#161b2de0' : '#161b2db0'; g.beginPath(); g.roundRect(l, t, wide, high, 4); g.fill(); g.fillStyle = own ? '#ffffff' : '#d5dcee'; g.font = `700 ${own ? 15 : 13}px Barlow, sans-serif`; g.fillText(text, l + 6, t + 15); if (note) { g.fillStyle = m.alarm.has(b.id) ? '#ff9d8a' : '#b9c3de'; g.font = '500 13px Barlow, sans-serif'; g.fillText(note, l + 6, t + 30); }
  }
  /** Soldiers as a shield with their number, carts as a wheel, ships as a sail with the number of people on board. */
  private band(b: Band, m: Marks): void {
    const { g, pen: p } = this, [x, y] = this.at([b.x, b.y]), t = TEAMS[b.owner]!, n = b.units.length;
    if (b.carts) { p.dot(x, y, 6.5, '#161b2d'); p.dot(x, y, 5, b.owner !== m.me ? t.base : b.units[0]!.type === 'trader' ? '#ffcf4a' : '#d9a05b'); p.line([[x - 4, y], [x + 4, y]], '#4d3b30', 1.4); p.line([[x, y - 4], [x, y + 4]], '#4d3b30', 1.4); return; }
    if (b.ships) {
      const on = b.units.some(u => m.selection.has(u.id)), crew = b.units.reduce((k, u) => k + (u.aboard?.length ?? 0), 0), rim = on ? '#ffffff' : '#161b2d'; g.lineWidth = on ? 3 : 1.8; p.poly([[x - 8, y - 15], [x + 9, y - 13], [x + 7, y + 1], [x - 7, y + 1]], t.base, rim); p.line([[x, y - 17], [x, y + 4]], '#3b2a20', 1.6);
      p.poly([[x - 14, y + 2], [x + 14, y + 2], [x + 9, y + 9], [x - 9, y + 9]], '#8a5a34', rim); const label = [n > 1 ? `${n}×` : '', crew ? String(crew) : ''].filter(Boolean).join(' '); if (label) { g.font = '700 12px Barlow, sans-serif'; g.textAlign = 'center'; g.lineJoin = 'round'; g.strokeStyle = '#161b2d'; g.lineWidth = 3; g.strokeText(label, x, y - 2); g.fillStyle = '#ffffff'; g.fillText(label, x, y - 2); } return;
    }
    const r = Math.min(17, 10 + Math.sqrt(n) * 0.6), on = b.units.some(u => m.selection.has(u.id)); g.lineWidth = on ? 3 : 1.8; p.poly([[x - r, y - r], [x + r, y - r], [x + r, y + r * 0.35], [x, y + r * 1.25], [x - r, y + r * 0.35]], t.base, on ? '#ffffff' : '#161b2d');
    g.font = `700 ${n > 99 ? 12 : 13.5}px Barlow, sans-serif`; g.textAlign = 'center'; g.lineJoin = 'round'; g.strokeStyle = '#161b2d'; g.lineWidth = 3; g.strokeText(String(n), x, y + 3); g.fillStyle = '#ffffff'; g.fillText(String(n), x, y + 3);
  }
}
