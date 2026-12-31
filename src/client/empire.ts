import { FOUNDING, UNITS } from '../sim/data';
import { sideName } from '../sim/europe';
import { empty, placeName, sum, wealth } from '../sim/towns';
import { RESOURCES, TICK_RATE, type Building, type ResourceKind, type SimEvent, type UnitType } from '../sim/types';
import { waryUntil } from '../sim/systems/trade';
import { afloat, canPlace, getBuilding, getUnit, inMap, isSea, warship } from '../sim/world';
import { bandName, EmpireMap, type Band } from '../render/empireMap';
import { icon } from '../render/icons';
import type { Minimap } from '../render/minimap';
import type { Renderer } from '../render/renderer';
import { put } from './dom';
import { GLYPH } from './glyphs';
import type { Loop } from './loop';
import type { MovePanel } from './movePanel';
import { Flows, reports, targetOf, townNear, tradeRoutes, type Report, type TradeRoute } from './realm';
import { say, type ClientState } from './state';

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const HEAD = '<svg viewBox="0 0 20 20"><circle cx="10" cy="6" r="4" fill="#eab98f"/><path d="M3 19q0-9 7-9t7 9z" fill="#d8474f"/></svg>', SHIELD = '<svg viewBox="0 0 20 20"><path d="M3 2h14v8q0 6-7 9-7-3-7-9z" fill="#b3242c"/><circle cx="10" cy="9" r="3" fill="#f0c14b"/></svg>';
/** Within how many tiles of a Forum a blow at one of your people counts as an attack on the town. */
export const GATE = 14;
/** What one click changes a target by. */
const STEPS = { soldiers: 5, goods: 100 };
const short = (n: number): string => (n >= 10000 ? `${Math.floor(n / 1000)}k` : String(n)), signed = (n: number): string => (n > 0 ? `+${short(n)}` : n < 0 ? `−${short(-n)}` : '0');
const isBand = (x: Building | Band | null): x is Band => x !== null && 'units' in x;

/** The view of the whole empire: a map of Europe, a list of your towns with the neediest first, and what one can order from up here. */
export class Empire {
  readonly map: EmpireMap; private readonly flows = new Flows(); private at: number | null = null; private mode: 'move' | 'settle' | null = null; private pointer: [number, number] | null = null; private readonly struck = new Map<number, number>();
  private routes: TradeRoute[] = []; private asked = -Infinity; private seen: Report[] = []; private field: ReturnType<typeof reports>['field'] = []; private listSig = ''; private cardSig = ''; private newsSig = ''; private fresh = true;
  private drag: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null; private readonly touches = new Map<number, [number, number]>(); private pinch = 0; private tapped = -1e9;
  constructor(private readonly loop: Loop, private readonly c: ClientState, private readonly view: Renderer, mini: Minimap, private readonly move: MovePanel, private readonly go: (x: number, y: number) => void, private readonly changed: () => void) {
    this.map = new EmpireMap(el<HTMLCanvasElement>('em-map'), loop, view, mini); const m = this.map.canvas;
    m.addEventListener('pointerdown', e => this.down(e)); m.addEventListener('pointermove', e => this.moved(e)); m.addEventListener('pointerup', e => this.up(e)); m.addEventListener('pointercancel', e => { this.touches.delete(e.pointerId); this.drag = null; }); m.addEventListener('pointerleave', () => { this.pointer = null; });
    m.addEventListener('contextmenu', e => e.preventDefault()); m.addEventListener('wheel', e => { e.preventDefault(); this.wheel(e); }, { passive: false }); m.addEventListener('dblclick', e => { const [x, y] = this.tile(e); this.leaveTo(x, y); });
    new ResizeObserver(() => this.resize()).observe(m); el('em-close').onclick = () => this.close(); el('em-all').onclick = () => this.map.showAll(); el('em-mine').onclick = () => this.frame();
    el('em-list').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; if (b.dataset['n']) this.choose(Number(b.dataset['n']), true); else if (b.dataset['k'] === 'field') this.nextArmy(); });
    el('em-card').addEventListener('click', e => this.order(e)); el('em-news').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'), n = b && this.c.news[Number(b.dataset['i'])]; if (n?.place) this.leaveTo(...n.place); });
  }
  /** Food that came into a town and was eaten there, per minute. */
  food(town: number): number | null { return this.flows.rate(town, this.loop.sim.world.tick)?.food ?? null; }
  /** Every route of your Traders. Looked up once a second, because the safety of a way asks for everyone on it. */
  trade(): TradeRoute[] { const now = performance.now(); if (now - this.asked > 1000) { this.asked = now; this.routes = tradeRoutes(this.loop.sim.world, this.c.me, this.flows, e => this.view.visible(e)); } return this.routes; }
  get open(): boolean { return this.c.empire; }
  /** After a change of match. */
  reset(): void { this.close(); this.routes = []; this.asked = -Infinity; this.flows.reset(this.loop.sim.world.tick); this.struck.clear(); this.c.news = []; this.at = null; this.fresh = true; this.listSig = this.cardSig = this.newsSig = ''; }
  toggle(): void { if (this.open) this.close(); else this.show(); }
  show(): void {
    if (this.open || !this.loop.sim.world.europe || this.c.mode !== 'play') return; const { c } = this; c.empire = true; c.placing = null; c.wallFrom = null; c.attackMove = c.patrol = false; c.box = null; this.move.close(); this.changed(); this.resize();
    const f = getBuilding(this.loop.sim.world, c.selection[0] ?? -1); if (f?.town && f.owner === c.me && f.complete) this.at = f.id; if (this.fresh) { this.fresh = false; this.map.showAll(); } this.update();
  }
  close(): void { if (!this.open) return; this.c.empire = false; this.mode = null; this.drag = null; this.touches.clear(); this.move.close(); this.changed(); }
  resize(): void { if (!this.open) return; el('empire').style.top = `${el('top').getBoundingClientRect().height}px`; this.map.resize(); }
  consume(events: readonly SimEvent[]): void {
    const w = this.loop.sim.world, { me } = this.c; if (!w.europe) return; this.flows.note(events, w.tick, me);
    for (const e of events) if (e.type === 'hit' && e.owner === me) { const o = w.entities.get(e.id), b = o && o.kind !== 'node' && (o.kind === 'unit' ? townNear(w, me, o.x, o.y, GATE) : townNear(w, me, o.tx * 1024, o.ty * 1024, 20)); if (b) this.struck.set(b.id, w.tick); }
  }
  /** True if the key meant something here. */
  key(code: string): boolean {
    if (code === 'KeyM') { this.toggle(); return true; } if (!this.open) return false;
    if (code === 'Escape') { if (this.mode) this.mode = null; else if (this.move.from !== null) this.move.close(); else this.close(); this.update(); }
    if (code === 'KeyH') { const all = this.seen.map(r => r.town).sort((a, b) => a.id - b.id), next = all[(all.findIndex(b => b.id === this.at) + 1) % all.length]; if (next) this.choose(next.id, true); }
    if (code === 'KeyN' && this.at !== null) this.move.open(this.at); if (code === 'KeyF' && this.at !== null) this.settle(); return true;
  }
  pan(dx: number, dy: number): void { const { cam } = this.map; if (!dx && !dy) return; cam.x += dx / cam.zoom; cam.y += dy / cam.zoom; cam.clamp(); }
  private leaveTo(x: number, y: number): void { this.close(); this.go(x, y); }
  private frame(): void { this.map.frame(this.seen.map(r => [r.town.tx + 2, r.town.ty + 2])); }
  /** Brings both ends of a move into the open part of the map, if they are not there already. */
  private ends(): void {
    const w = this.loop.sim.world, a = getBuilding(w, this.move.from ?? -1), { goal } = this.move, { cam } = this.map; if (!a || !goal) return; const right = cam.width > 700 ? 330 : 0, ps = [[a.tx + 2, a.ty + 2], goal] as [number, number][];
    if (ps.some(p => { const [x, y] = cam.toScreen(...p); return x < 60 || y < 60 || x > cam.width - right - 60 || y > cam.height - 70; })) this.map.frame(ps, right);
  }
  private choose(id: number | null, look = false): void { if (this.mode === 'move') this.mode = null; this.at = id; if (id !== null) this.c.selection = [id]; const b = id === null ? null : getBuilding(this.loop.sim.world, id); if (this.move.from !== null && this.move.from !== id) this.move.close(); if (b && look) { const { cam } = this.map; if (cam.zoom < 0.06) cam.zoom = 0.08; cam.lookAt(b.tx + 2, b.ty + 2); } this.update(); }
  /** The groups in the field one after another. */
  private nextArmy(): void { const all = this.map.bands.filter(b => b.owner === this.c.me && !b.carts && !b.ships).sort((a, b) => b.units.length - a.units.length || a.units[0]!.id - b.units[0]!.id), i = all.findIndex(b => b.units.some(u => this.c.selection.includes(u.id))), b = all[(i + 1) % all.length]; if (!b) return; this.pickBand(b); const { cam } = this.map; if (cam.zoom < 0.06) cam.zoom = 0.08; cam.x = b.x; cam.y = b.y; cam.clamp(); }
  private pickBand(b: Band): void { this.c.selection = b.units.map(u => u.id); this.at = null; this.move.close(); say(this.c, `${bandName(b)[0]!.toUpperCase()}${bandName(b).slice(1)}. ${b.ships ? 'Right-click the sea to sail, or a shore to land' : 'Right-click where they shall go'}`); this.update(); }
  private settle(): void { const w = this.loop.sim.world; if (w.players[this.c.me]!.level < FOUNDING.level) return say(this.c, 'New towns need the Kingdom era'); this.move.close(); this.mode = this.mode === 'settle' ? null : 'settle'; this.update(); }

  private point(e: PointerEvent | MouseEvent): [number, number] { const r = this.map.canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  private tile(e: PointerEvent | MouseEvent): [number, number] { return this.map.cam.toTile(...this.point(e)); }
  /** The free spot for a Forum closest to a point, because one pixel up here is several tiles. */
  private site(x: number, y: number): { x: number; y: number; ok: boolean } {
    const w = this.loop.sim.world, cx = Math.round(x) - 2, cy = Math.round(y) - 2, reach = Math.min(8, Math.ceil(0.35 / this.map.cam.zoom)); let best: [number, number] | null = null, bd = Infinity;
    for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) if (i * i + j * j < bd && canPlace(w, 'townCenter', cx + i, cy + j, this.c.me)) { bd = i * i + j * j; best = [cx + i, cy + j]; } return best ? { x: best[0], y: best[1], ok: true } : { x: cx, y: cy, ok: false };
  }
  private down(e: PointerEvent): void {
    try { this.map.canvas.setPointerCapture(e.pointerId); } catch { /* synthetic events have no active pointer */ } const [x, y] = this.point(e); this.pointer = [x, y]; if (e.button === 2 || (e.button === 0 && e.ctrlKey)) return this.send(x, y);
    this.touches.set(e.pointerId, [x, y]); if (this.touches.size === 2) { this.drag = null; this.pinch = this.spread(); return; } const { cam } = this.map; this.drag = { x, y, cx: cam.x, cy: cam.y, moved: false };
  }
  private spread(): number { const [a, b] = [...this.touches.values()]; return Math.max(1, Math.hypot(a![0] - b![0], a![1] - b![1])); }
  private moved(e: PointerEvent): void {
    const [x, y] = this.point(e), { cam } = this.map, d = this.drag; this.pointer = [x, y]; if (this.touches.has(e.pointerId)) this.touches.set(e.pointerId, [x, y]);
    if (this.touches.size === 2) { const k = this.spread(), [a, b] = [...this.touches.values()]; cam.zoomAt(k / this.pinch, (a![0] + b![0]) / 2, (a![1] + b![1]) / 2); this.pinch = k; return; }
    if (d && Math.hypot(x - d.x, y - d.y) > (e.pointerType === 'touch' ? 10 : 5)) d.moved = true; if (d?.moved) { cam.x = d.cx - (x - d.x) / cam.zoom; cam.y = d.cy - (y - d.y) / cam.zoom; cam.clamp(); } else if (!d) this.hint();
  }
  private up(e: PointerEvent): void {
    this.touches.delete(e.pointerId); const d = this.drag; this.drag = null; if (!d || d.moved || e.button === 2) return; const { c } = this, w = this.loop.sim.world, hit = this.map.pick(d.x, d.y), touch = e.pointerType === 'touch';
    if (this.mode === 'settle' && this.at !== null) { const s = this.site(...this.map.cam.toTile(d.x, d.y)); if (!s.ok) { const { vis } = w.players[c.me]!; return say(c, vis.length && !vis[(s.y + 2) * w.size + s.x + 2] ? 'Nobody has seen that land yet. Send someone there first' : 'No room for a Forum there, or too close to another'); } this.mode = null; this.move.open(this.at, [s.x, s.y]); this.ends(); return this.update(); }
    if (hit && !isBand(hit)) {
      const own = hit.owner === c.me && hit.complete; if (own && this.move.aim(hit)) return this.update(); if (own && this.mode === 'move' && this.at !== null && this.at !== hit.id) { const from = this.at; this.mode = null; this.move.open(from, hit.id); this.ends(); return this.update(); }
      if (own) return this.choose(hit.id); return say(c, hit.owner === c.me ? `${placeName(hit.town!.place)} is being built` : `${placeName(hit.town!.place)}, a town of the ${sideName(w, hit.owner)}`);
    }
    if (isBand(hit)) { if (hit.owner === c.me && !hit.carts) return this.pickBand(hit); return say(c, `${bandName(hit)} of ${hit.owner === c.me ? 'yours' : `the ${sideName(w, hit.owner)}`}`); }
    if (touch && this.army().length && performance.now() - this.tapped > 350) { this.tapped = performance.now(); return this.send(d.x, d.y); } if (this.mode === null) { this.choose(null); c.selection = []; }
  }
  private army(): number[] { const w = this.loop.sim.world; return this.c.selection.filter(i => { const u = w.entities.get(i); return u?.kind === 'unit' && u.owner === this.c.me; }); }
  /** Right-click: chosen soldiers go there, from a chosen town it opens the panel for the other one. */
  private send(x: number, y: number): void {
    const { c } = this, hit = this.map.pick(x, y), us = this.army(), [tx, ty] = this.map.cam.toTile(x, y); if (this.mode) { this.mode = null; return this.update(); }
    const w = this.loop.sim.world, ships = us.map(i => getUnit(w, i)!).filter(afloat);
    if (ships.some(warship) && hit && isBand(hit) && hit.ships && hit.owner !== c.me) { c.send({ type: 'attack', units: ships.filter(warship).map(s => s.id), target: hit.units[0]!.id }); return say(c, this.c.paused ? 'They set sail when you go on' : 'They set sail to fight'); }
    if (ships.length && ships.length === us.length) {
      const X = Math.floor(tx), Y = Math.floor(ty), sea = inMap(w, X, Y) && isSea(w, Y * w.size + X), full = ships.filter(s => s.aboard).map(s => s.id), rest = ships.filter(s => !s.aboard || sea).map(s => s.id);
      if (full.length && !sea) c.send({ type: 'land', units: full, x: tx, y: ty, aggressive: true }); if (rest.length) c.send({ type: 'move', units: rest, x: tx, y: ty, aggressive: true }); return say(c, this.c.paused ? 'They set sail when you go on' : 'They set sail');
    }
    if (us.length) { if (hit && !isBand(hit) && hit.owner !== c.me) c.send({ type: 'attack', units: us, target: hit.id }); else if (hit && !isBand(hit)) c.send({ type: 'move', units: us, x: hit.tx + 2, y: hit.ty + 7, aggressive: true }); else c.send({ type: 'move', units: us, x: tx, y: ty, aggressive: true }); return say(c, this.c.paused ? 'They set out when you go on' : 'They are on their way'); }
    if (this.at !== null && hit && !isBand(hit) && hit.owner === c.me && hit.id !== this.at && hit.complete) { this.move.close(); this.move.open(this.at, hit.id); this.ends(); this.update(); }
  }
  private wheel(e: WheelEvent): void {
    const { cam } = this.map, k = Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.002), [x, y] = this.point(e); if (k > 1 && cam.zoom >= cam.most * 0.999) { const [a, b] = cam.toTile(x, y); return this.leaveTo(a, b); } cam.zoomAt(k, x, y);
  }
  private order(e: Event): void {
    const b = (e.target as HTMLElement).closest('button'), w = this.loop.sim.world, town = this.at === null ? null : getBuilding(w, this.at); if (!b || !town?.town) return; const { k, r } = b.dataset;
    if (k === 'more' || k === 'less') { const { soldiers, goods } = targetOf(this.loop.queue, town), by = k === 'more' ? 1 : -1; if (r === 'soldiers') this.c.send({ type: 'keep', town: town.id, soldiers: Math.max(0, soldiers + by * STEPS.soldiers), goods }); else this.c.send({ type: 'keep', town: town.id, soldiers, goods: { ...goods, [r!]: Math.max(0, goods[r as ResourceKind] + by * STEPS.goods) } }); }
    if (k === 'help') { this.c.send({ type: 'help', town: town.id }); say(this.c, `The closest free soldiers hurry to ${placeName(town.town.place)}`); } if (k === 'go') return this.leaveTo(town.tx + 2, town.ty + 2);
    if (k === 'move') { this.move.close(); if (this.seen.length === 2) { this.move.open(town.id, this.seen.find(s => s.town !== town)!.town.id); this.ends(); } else this.mode = this.mode === 'move' ? null : 'move'; } if (k === 'settle') this.settle(); this.update();
  }
  private hint(): void {
    const { mode } = this, waiting = this.loop.queue.length, hit = this.pointer && !mode ? this.map.pick(...this.pointer) : null, w = this.loop.sim.world;
    const text = mode === 'settle' ? 'Click where the new town shall stand. Right-click to stop.' : mode === 'move' ? 'Now click the town they shall go to.' : hit && !isBand(hit) && hit.owner !== this.c.me ? `${placeName(hit.town!.place)}, a town of the ${sideName(w, hit.owner)}` : hit && isBand(hit) ? `${bandName(hit)} of ${hit.owner === this.c.me ? 'yours' : `the ${sideName(w, hit.owner)}`}` : waiting && this.c.paused ? `Paused. ${waiting} order${waiting > 1 ? 's' : ''} will be carried out when you go on.` : this.army().length ? (this.army().every(i => afloat(getUnit(w, i)!)) ? 'Right-click the sea to sail, or a shore to land.' : 'Right-click where the soldiers shall go.') : this.c.paused ? 'Paused. You can give orders all the same.' : 'Click a town or soldiers. Drag to look around, turn the wheel to come closer.';
    const h = el('em-hint'); if (h.textContent !== text) h.textContent = text; h.classList.toggle('ask', mode !== null); this.map.canvas.style.cursor = mode ? 'crosshair' : hit ? 'pointer' : 'grab';
  }
  /** Ten times a second while it is open. Numbers change in place, and rows only when there are other ones. */
  update(): void {
    if (!this.open) return; const { c } = this, w = this.loop.sim.world, { tick } = w; for (const [id, t] of this.struck) if (tick - t > 10 * TICK_RATE) this.struck.delete(id);
    const all = reports(w, c.me, this.flows, this.loop.queue, new Set(this.struck.keys())); this.seen = all.towns; this.field = all.field; if (this.at !== null && !all.towns.some(r => r.town.id === this.at)) { this.at = null; this.move.close(); } if (this.at === null && this.mode) this.mode = null;
    this.map.muster(this.marks()); this.drawList(); this.drawCard(); this.drawNews(); this.hint();
  }
  private drawList(): void {
    const box = el('em-list'), { seen, field } = this, rich = wealth(this.loop.sim.world, this.c.me), gain = this.trade().reduce((n, r) => n + r.rate, 0), sig = JSON.stringify([seen.map(r => r.town.id), field.length > 0]);
    if (sig !== this.listSig) { this.listSig = sig; const f = (document.activeElement as HTMLElement | null)?.dataset['n'], cell = (k: string, g: string): string => `<span class="n">${g}<b data-v="${k}"></b><small data-v="${k}-r"></small></span>`; box.innerHTML = seen.map(({ town: { id } }) => `<button data-n="${id}"><span class="t"><b data-v="${id}"></b><em data-v="${id}-w"></em></span><span class="ns">${cell(`${id}-p`, HEAD)}${cell(`${id}-s`, SHIELD)}${RESOURCES.map(r => cell(`${id}-${r}`, GLYPH[r])).join('')}</span></button>`).join('') + (field.length ? '<button data-k="field"><span class="t"><b>In the field</b><em data-v="field"></em></span></button>' : ''); if (f) box.querySelector<HTMLElement>(`[data-n="${f}"]`)?.focus(); }
    const v: Record<string, string> = { field: `${field.length} soldier${field.length > 1 ? 's' : ''}` };
    for (const r of seen) { const id = r.town.id, { store, place } = r.town.town!; v[id] = placeName(place); v[`${id}-w`] = r.what; v[`${id}-p`] = short(r.folk.villagers.length); v[`${id}-s`] = short(r.soldiers); v[`${id}-s-r`] = r.coming ? `+${r.coming}` : ''; for (const g of RESOURCES) { v[`${id}-${g}`] = short(store[g]); v[`${id}-${g}-r`] = r.rate ? signed(r.rate[g]) : ''; } }
    put(box, v); box.querySelectorAll<HTMLElement>('button[data-n]').forEach(b => { const r = seen.find(s => s.town.id === Number(b.dataset['n']))!; b.setAttribute('aria-pressed', String(r.town.id === this.at)); b.dataset['need'] = String(r.need); });
    put(el('em-sum'), { sum: `${seen.length} town${seen.length > 1 ? 's' : ''}. In all stores: ${RESOURCES.map(r => `${rich[r]} ${r}`).join(', ')}.${gain ? ` Trade brings ${gain} gold a minute.` : ''}` });
  }
  private drawCard(): void {
    const box = el('em-card'), r = this.seen.find(s => s.town.id === this.at), w = this.loop.sim.world; box.hidden = !r; if (!r) { this.cardSig = ''; return; }
    const trade = this.trade().filter(t => t.from === r.town || t.to === r.town), one = this.seen.length < 2, kinds = ([...new Set(r.folk.guards.map(u => u.type))] as UnitType[]).sort((a, b) => UNITS[a].level - UNITS[b].level || (a < b ? -1 : 1)), sig = JSON.stringify([this.at, one, kinds, r.need === 3, trade.length]);
    if (sig !== this.cardSig) {
      this.cardSig = sig; const old = document.activeElement as HTMLElement | null, focus = old && box.contains(old) ? JSON.stringify(old.dataset) : null, row = (k: string, g: string, name: string): string => `<tr><th>${g}<span>${name}</span></th><td data-v="${k}"></td><td data-v="${k}-r"></td><td data-v="${k}-c"></td>${one ? '' : `<td class="k"><button data-k="less" data-r="${k}" aria-label="Keep less ${name}">−</button><b data-v="${k}-k"></b><button data-k="more" data-r="${k}" aria-label="Keep more ${name}">+</button></td>`}</tr>`;
      box.innerHTML = `<div class="hd"><h2 data-v="name"></h2><button data-k="go">Go there</button></div>${r.need === 3 && !one ? '<button class="hot big" data-k="help">Call for help</button>' : ''}<p data-v="who"></p><div class="kinds">${kinds.map(t => `<span title="${UNITS[t].name}"><i data-icon="${t}"></i><b data-v="n-${t}"></b></span>`).join('')}</div><table><thead><tr><th></th><td>Here</td><td>A minute</td><td>Coming</td>${one ? '' : '<td>Keep</td>'}</tr></thead><tbody>${row('soldiers', SHIELD, 'Soldiers')}${RESOURCES.map(g => row(g, GLYPH[g], g[0]!.toUpperCase() + g.slice(1))).join('')}</tbody></table>${trade.map((_, i) => `<p class="trade" data-v="t${i}"></p>`).join('')}<p>${one ? 'Found a second town, and the two can look after each other.' : 'Keep: when some of it is missing, your other towns send it if they can spare it.'}</p><div class="row"><button data-k="move"${one ? ' disabled' : ''}>Move from here</button><button data-k="settle">Found a town</button></div>`;
      box.querySelectorAll<HTMLElement>('[data-icon]').forEach(i => i.replaceWith(icon(i.dataset['icon'] as UnitType, w.players[this.c.me]!.level - 1))); if (focus) [...box.querySelectorAll<HTMLElement>('button')].find(b => JSON.stringify(b.dataset) === focus)?.focus();
    }
    const { store, wary } = r.town.town!, n = r.folk.villagers.length, moving = r.folk.coming.filter(u => u.type === 'villager').length, v: Record<string, string> = { name: placeName(r.town.town!.place), who: `${n} villager${n === 1 ? '' : 's'}${r.idle ? `, ${r.idle} without work` : ''}${moving ? `, ${moving} on the way` : ''}.${r.need > 1 ? ` ${r.what}.` : ''}${wary > w.tick && sum(r.keep.goods) ? ` A cart was robbed, so no others set out by themselves for ${Math.ceil((wary - w.tick) / TICK_RATE / 60)} min.` : ''}`, soldiers: String(r.soldiers), 'soldiers-r': '', 'soldiers-c': r.coming ? `+${r.coming}` : '', 'soldiers-k': r.keep.soldiers ? String(r.keep.soldiers) : '–' };
    for (const t of kinds) v[`n-${t}`] = String(r.folk.guards.filter(u => u.type === t).length); const rate = r.rate ?? empty(); for (const g of RESOURCES) { v[g] = String(store[g]); v[`${g}-r`] = r.rate ? signed(rate[g]) : '…'; v[`${g}-c`] = r.folk.goods[g] ? `+${r.folk.goods[g]}` : ''; v[`${g}-k`] = r.keep.goods[g] ? String(r.keep.goods[g]) : '–'; }
    trade.forEach((t, i) => { const here = t.from === r.town, other = here ? t.to : t.from, who = `${t.traders} Trader${t.traders > 1 ? 's' : ''}`; v[`t${i}`] = `${here ? `Trade with ${other ? placeName(other.town!.place) : 'another town'}: ${who}, ${t.rate} gold a minute.${waryUntil(this.loop.sim.world, t.away) > this.loop.sim.world.tick ? ' One was struck down, so they wait before they set out again.' : ''}` : `${who} of ${other ? placeName(other.town!.place) : 'another town'} come${t.traders > 1 ? '' : 's'} here.`} ${t.safe.text}.`; });
    put(box, v); trade.forEach((t, i) => box.querySelector(`[data-v=t${i}]`)!.classList.toggle('bad', t.safe.bad)); for (const g of RESOURCES) box.querySelector(`[data-v="${g}-r"]`)!.classList.toggle('bad', rate[g] < 0); box.querySelector('[data-k=move]')!.classList.toggle('act', this.mode === 'move' || this.move.from !== null); box.querySelector('[data-k=settle]')!.classList.toggle('act', this.mode === 'settle');
  }
  private drawNews(): void {
    const { news } = this.c, last = news.map((n, i) => ({ n, i })).slice(-4).reverse(), box = el('em-news'), sig = JSON.stringify(last); box.hidden = !last.length;
    if (sig !== this.newsSig) { this.newsSig = sig; box.textContent = ''; const h = document.createElement('h3'); h.textContent = 'News'; box.append(h); for (const { n, i } of last) { const b = document.createElement(n.place ? 'button' : 'p'), t = document.createElement('span'), s = document.createElement('small'); t.textContent = n.text; s.dataset['v'] = String(i); b.append(t, s); if (n.bad) b.className = 'bad'; if (n.place) b.dataset['i'] = String(i); box.append(b); } }
    const now = this.loop.sim.world.tick, ago = (t: number): string => { const s = Math.floor((now - t) / TICK_RATE); return s < 60 ? 'just now' : `${Math.floor(s / 60)} min ago`; }; put(box, Object.fromEntries(last.map(({ n, i }) => [String(i), ago(n.tick)])));
  }
  private marks(): Parameters<EmpireMap['draw']>[1] {
    const { seen } = this, notes = new Map<number, string>(), alarm = new Set<number>(), guards = new Set<number>(); for (const r of seen) { notes.set(r.town.id, r.need === 3 ? r.what : `${r.folk.villagers.length} villager${r.folk.villagers.length === 1 ? '' : 's'}, ${r.soldiers} soldier${r.soldiers === 1 ? '' : 's'}`); if (r.need === 3) alarm.add(r.town.id); for (const u of r.folk.guards) guards.add(u.id); }
    const fleet = this.c.me === 0 ? this.loop.sim.world.europe?.punic?.venture : null, site = this.mode === 'settle' && this.pointer ? this.site(...this.map.cam.toTile(...this.pointer)) : this.move.at ? { x: this.move.at[0], y: this.move.at[1], ok: true } : null; return { me: this.c.me, at: this.at, selection: new Set(this.c.selection), guards, notes, alarm, way: this.move.way, danger: this.move.danger, routes: this.trade(), site, settling: this.mode === 'settle', coast: fleet ? { x: fleet.x, y: fleet.y, army: fleet.kind === 'landing' } : null };
  }
  draw(now: number): void { this.map.draw(now, this.marks()); }
}
