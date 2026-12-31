import { BUILDINGS, UNITS } from '../sim/data';
import { ONE } from '../sim/types';
import { maxHp, trainsAt } from '../sim/upgrades';
import { curable } from '../sim/systems/healing';
import { isForum, townOf } from '../sim/towns';
import { afloat, bears, buildings, drives, inMap, isSea, lineTiles, units, warship } from '../sim/world';
import type { Loop } from './loop';
import { mine } from './battleHud';
import { headingOf } from '../sim/math';
import { pick, pickBlock, tilesOf, unitsInBox } from './picking';
import { isRun, myUnits, say, selected, type ClientState } from './state';
import type { Camera } from '../render/camera';
import type { Minimap } from '../render/minimap';
import type { Renderer } from '../render/renderer';

export interface InputHooks { hotkey(letter: string): boolean; togglePause(): void; autoTrain(): void; verifyReplay(): void; /** True if the view of the empire has dealt with a key. */ empireKey(code: string): boolean; empirePan(dx: number, dy: number): void; /** The wheel was turned further out than the view goes. */ zoomedOut(): void; lastNews(): void; edit(phase: 'down' | 'move' | 'up', e: PointerEvent): void; editKey(e: KeyboardEvent): void }

/** Turns pointer and keyboard activity into selection changes and Commands. */
export class Input {
  private readonly keys = new Set<string>(); private readonly touches = new Map<number, [number, number]>(); private pinch = 0; private idleIndex = 0;
  private drag: { x0: number; y0: number; pan: boolean; moved: boolean; camX: number; camY: number; add: boolean; touch: boolean } | null = null;
  private last = { id: 0, time: 0 }; private readonly groups = new Map<string, number[]>();
  constructor(private readonly canvas: HTMLCanvasElement, private readonly loop: Loop, private readonly view: Renderer, map: Minimap, private readonly cam: Camera, private readonly c: ClientState, private readonly hooks: InputHooks) {
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('pointerdown', e => this.down(e)); canvas.addEventListener('pointermove', e => this.move(e)); canvas.addEventListener('pointerup', e => this.up(e));
    canvas.addEventListener('pointercancel', e => { if (c.mode === 'edit') hooks.edit('up', e); this.touches.delete(e.pointerId); this.drag = null; this.c.box = null; }); canvas.addEventListener('pointerleave', () => { c.stamp = null; this.c.pointer.inside = false; });
    canvas.addEventListener('wheel', e => { e.preventDefault(); if (e.deltaY > 0 && cam.zoom <= cam.least && c.mode === 'play') return hooks.zoomedOut(); cam.zoomAt(Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0016), e.clientX, e.clientY); }, { passive: false });
    const m = map.canvas, jump = (e: PointerEvent): void => { if (e.buttons & 1) { [cam.x, cam.y] = map.toPlane(e.clientX, e.clientY); cam.clamp(); } };
    m.addEventListener('pointerdown', jump); m.addEventListener('pointermove', jump);
    m.addEventListener('contextmenu', e => { e.preventDefault(); const [x, y] = map.toTile(e.clientX, e.clientY), us = myUnits(c, loop.sim.world); if (loop.sim.world.battle) return this.send(x, y, null); if (us.length) c.send({ type: 'move', units: us.map(u => u.id), x, y, aggressive: false }); });
    addEventListener('keydown', e => this.key(e)); addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => this.keys.clear());
  }
  pan(dt: number): void {
    const v = (720 * dt) / this.cam.zoom, k = this.keys, d = (a: string, b: string): number => (k.has(a) || k.has(b) ? v : 0);
    if (this.c.empire) return this.hooks.empirePan((d('KeyD', 'ArrowRight') - d('KeyA', 'ArrowLeft')) * this.cam.zoom, (d('KeyS', 'ArrowDown') - d('KeyW', 'ArrowUp')) * this.cam.zoom);
    this.cam.x += d('KeyD', 'ArrowRight') - d('KeyA', 'ArrowLeft'); this.cam.y += d('KeyS', 'ArrowDown') - d('KeyW', 'ArrowUp'); this.cam.clamp();
  }
  nextIdle(): void {
    const idle = [...units(this.loop.sim.world, this.c.me)].filter(u => u.type === 'villager' && u.state === 'idle'); if (!idle.length) return say(this.c, 'No idle villagers');
    const u = idle[this.idleIndex++ % idle.length]!; this.c.selection = [u.id]; this.cam.lookAt(...tilesOf(u));
  }
  /** The first Forum, or the next one if a Forum is selected already. */
  nextTown(): void { const { c } = this, all = [...buildings(this.loop.sim.world, c.me)].filter(isForum), tc = all[(all.findIndex(b => b.id === c.selection[0]) + 1) % all.length]; if (tc) { c.selection = [tc.id]; this.cam.lookAt(tc.tx + 2, tc.ty + 2); } }
  /** Whoever comes ashore has a new id. Saved groups follow. */
  landed(was: number, id: number): void { for (const g of this.groups.values()) { const i = g.indexOf(was); if (i >= 0) g[i] = id; } }
  private down(e: PointerEvent): void {
    if (this.c.mode !== 'play') { if (this.c.mode === 'edit') this.hooks.edit('down', e); return; }
    const { c } = this, x = e.clientX, y = e.clientY, touch = e.pointerType === 'touch'; c.pointer = { x, y, inside: true }; try { this.canvas.setPointerCapture(e.pointerId); } catch { /* synthetic events have no active pointer */ }
    if (touch) { this.touches.set(e.pointerId, [x, y]); if (this.touches.size === 2) { this.drag = null; this.pinch = this.spread(); return; } }
    if (!touch && this.loop.sim.world.battle && (e.button === 2 || (e.button === 0 && e.ctrlKey))) { if (c.blocks.length) c.aim = { x0: x, y0: y, x1: x, y1: y }; return; }
    if (!touch && (e.button === 2 || (e.button === 0 && e.ctrlKey))) { if (c.placing || c.attackMove || c.patrol) { c.placing = null; c.wallFrom = null; c.attackMove = c.patrol = false; } else this.order(x, y, false); return; }
    if (!touch && e.button === 0 && isRun(c.placing)) { c.wallFrom = this.view.ghost(); return; }
    if (!touch && e.button === 0 && c.placing) return this.place(e.shiftKey);
    if (!touch && e.button === 0 && (c.attackMove || c.patrol)) { this.order(x, y, true); c.attackMove = c.patrol = false; return; }
    if (e.button === 1) e.preventDefault();
    this.drag = { x0: x, y0: y, pan: touch || e.button === 1, moved: false, camX: this.cam.x, camY: this.cam.y, add: e.shiftKey, touch };
  }
  private move(e: PointerEvent): void {
    if (this.c.mode !== 'play') { if (this.c.mode === 'edit') this.hooks.edit('move', e); return; }
    const x = e.clientX, y = e.clientY; this.c.pointer = { x, y, inside: true };
    if (this.c.aim) { this.c.aim.x1 = x; this.c.aim.y1 = y; return; }
    if (this.touches.has(e.pointerId)) { this.touches.set(e.pointerId, [x, y]); if (this.touches.size === 2) { const d = this.spread(), [a, b] = [...this.touches.values()]; this.cam.zoomAt(d / this.pinch, (a![0] + b![0]) / 2, (a![1] + b![1]) / 2); this.pinch = d; return; } }
    const d = this.drag; if (!d) return; if (Math.hypot(x - d.x0, y - d.y0) > (d.touch ? 10 : 5)) d.moved = true; if (!d.moved) return;
    if (d.pan) { this.cam.x = d.camX - (x - d.x0) / this.cam.zoom; this.cam.y = d.camY - (y - d.y0) / this.cam.zoom; this.cam.clamp(); } else this.c.box = { x0: d.x0, y0: d.y0, x1: x, y1: y };
  }
  private up(e: PointerEvent): void {
    if (this.c.mode !== 'play') { if (this.c.mode === 'edit') this.hooks.edit('up', e); return; }
    if (this.c.aim) { const { x0, y0, x1, y1 } = this.c.aim, [ax, ay] = this.cam.toTile(x0, y0), [bx, by] = this.cam.toTile(x1, y1); this.c.aim = null; return this.lead(x0, y0, Math.hypot(x1 - x0, y1 - y0) > 24 ? headingOf(bx - ax, by - ay) : null); }
    if (this.c.wallFrom) { this.run(this.c.wallFrom); return; }
    this.touches.delete(e.pointerId); const { c } = this, d = this.drag, box = c.box; this.drag = null; c.box = null; if (!d) return;
    if (box) { let us = unitsInBox(this.loop.sim, this.view, this.cam, c.me, box); if (this.loop.sim.world.battle) { const hit = us.map(u => u.block!); c.blocks = [...new Set([...(d.add ? c.blocks : []), ...hit])].sort((a, b) => a - b); return; } if (us.some(bears)) us = us.filter(bears); else if (us.some(u => u.type === 'villager')) us = us.filter(u => !drives(u)); const ids = us.map(u => u.id); c.selection = d.add ? [...new Set([...myUnits(c, this.loop.sim.world).map(u => u.id), ...ids])] : ids; return; }
    if (d.moved || e.button === 1) return;
    if (this.loop.sim.world.battle) return this.tap(d.x0, d.y0, d.add, d.touch);
    if (d.touch) { if (c.placing) return this.place(false); const h = pick(this.loop.sim, this.view, this.cam, d.x0, d.y0); if (c.attackMove || c.patrol || (myUnits(c, this.loop.sim.world).length && !(h && h.kind !== 'node' && h.owner === c.me && (h.kind === 'unit' || (h.complete && h.type !== 'farm'))))) { this.order(d.x0, d.y0, c.attackMove); c.attackMove = c.patrol = false; return; } }
    this.click(d.x0, d.y0, d.add);
  }
  /** Battles: a click chooses a block. With a finger, a tap elsewhere also gives the order. */
  private tap(x: number, y: number, add: boolean, touch: boolean): void {
    const { c } = this, w = this.loop.sim.world, hit = pickBlock(this.loop.sim, this.view, this.cam, x, y), i = hit !== null && w.battle!.blocks[hit]!.owner === c.me ? hit : null;
    if (i === null) { if (touch && c.blocks.length) this.lead(x, y, null); else if (!add) c.blocks = []; return; }
    c.blocks = add ? (c.blocks.includes(i) ? c.blocks.filter(b => b !== i) : [...c.blocks, i]) : [i];
  }
  /** Battles: an enemy means charge his block, open ground means march there. */
  private lead(sx: number, sy: number, heading: number | null): void {
    const { c } = this, w = this.loop.sim.world, t = heading === null ? pickBlock(this.loop.sim, this.view, this.cam, sx, sy) : null, [x, y] = this.cam.toTile(sx, sy); if (!c.blocks.length) return;
    if (t !== null && w.battle!.blocks[t]!.owner !== c.me) { c.send({ type: 'charge', blocks: [...c.blocks], target: t }); this.view.mark(x, y, '#ff6a4a'); } else this.send(x, y, heading);
  }
  /** One block turns the way it goes, unless it only moves a little. Several keep facing as they do, so that the line stays a line. */
  private send(x: number, y: number, heading: number | null): void {
    const { c } = this, b = c.blocks.length === 1 ? this.loop.sim.world.battle!.blocks[c.blocks[0]!]! : null; if (!c.blocks.length) return; const dx = x * ONE - (b?.x ?? 0), dy = y * ONE - (b?.y ?? 0);
    c.send({ type: 'march', blocks: [...c.blocks], x, y, heading: heading ?? (b && Math.hypot(dx, dy) > 4 * ONE ? headingOf(dx, dy) : null), mode: 'attack' }); this.view.mark(x, y, '#ffffff');
  }
  private click(x: number, y: number, add: boolean): void {
    const { c } = this, w = this.loop.sim.world, e = pick(this.loop.sim, this.view, this.cam, x, y), now = performance.now(); if (!e) { if (!add) c.selection = []; return; }
    if (e.kind === 'unit' && e.owner === c.me && this.last.id === e.id && now - this.last.time < 350) { c.selection = unitsInBox(this.loop.sim, this.view, this.cam, c.me, { x0: 0, y0: 0, x1: this.cam.width, y1: this.cam.height }).filter(u => u.type === e.type).map(u => u.id); return; }
    this.last = { id: e.id, time: now };
    if (add && e.kind === 'unit' && e.owner === c.me && selected(c, w).every(s => s.kind === 'unit' && s.owner === c.me)) c.selection = c.selection.includes(e.id) ? c.selection.filter(i => i !== e.id) : [...c.selection, e.id]; else c.selection = [e.id];
  }
  private order(sx: number, sy: number, aggressive: boolean): void {
    const { c } = this, w = this.loop.sim.world, us = myUnits(c, w), ids = us.map(u => u.id), [x, y] = this.cam.toTile(sx, sy), onSea = inMap(w, Math.floor(x), Math.floor(y)) && isSea(w, Math.floor(y) * w.size + Math.floor(x)), t = pick(this.loop.sim, this.view, this.cam, sx, sy), ships = us.filter(afloat);
    // A click on a ship of yours takes the others on board. A click ashore lands whoever is on the ships.
    if (t?.kind === 'unit' && t.owner === c.me && UNITS[t.type].hold && ships.length < us.length) { c.send({ type: 'board', units: us.filter(u => !afloat(u)).map(u => u.id), ship: t.id }); return this.view.mark(x, y, '#8fb4f5'); }
    const war = ships.filter(warship).map(s => s.id), mine = ids.filter(i => !war.includes(i));
    if (c.patrol) { if (war.length) c.send({ type: 'patrol', units: war, x, y }); return this.view.mark(x, y, '#ff6a4a'); }
    if (war.length && ships.length === us.length && t?.kind === 'unit' && afloat(t) && !(aggressive && t.owner === c.me)) {
      if (t.owner !== c.me) c.send({ type: 'attack', units: war, target: t.id }); else if (UNITS[t.type].hold) { c.send({ type: 'escort', units: war, ship: t.id }); say(c, 'They escort this ship'); }
      if (t.owner !== c.me || UNITS[t.type].hold) { if (t.owner === c.me && mine.length && !mine.includes(t.id)) c.send({ type: 'move', units: mine, x, y, aggressive: false }); return this.view.mark(x, y, t.owner === c.me ? '#8fb4f5' : '#ff6a4a'); }
    }
    if (ships.length && ships.length === us.length) {
      const full = ships.filter(s => s.aboard).map(s => s.id), rest = ships.filter(s => !s.aboard || onSea).map(s => s.id); if (full.length && !onSea) c.send({ type: 'land', units: full, x, y, aggressive }); if (rest.length) c.send({ type: 'move', units: rest, x, y, aggressive });
      return this.view.mark(x, y, aggressive ? '#ff6a4a' : '#ffffff');
    }
    if (!us.length) { const b = selected(c, w)[0]; if (b?.kind === 'building' && b.owner === c.me && trainsAt(w, b.type).length) { c.send({ type: 'rally', building: b.id, x, y, target: t && (t.kind === 'node' || (t.kind === 'building' && t.type === 'farm' && t.owner === c.me) || (t.kind === 'building' && t.type === 'market' && b.type === 'market' && t.id !== b.id && t.owner === c.me)) ? t.id : null }); this.view.mark(x, y, '#ffffff'); } return; }
    const vills = us.filter(u => u.type === 'villager').map(u => u.id), rest = us.filter(u => u.type !== 'villager').map(u => u.id), go = (units: number[]): void => { if (units.length) c.send({ type: 'move', units, x, y, aggressive }); };
    // Healers look after a wounded friend who is clicked. Everyone else goes there.
    const healers = us.filter(u => u.type === 'healer').map(u => u.id); if (!aggressive && healers.length && t?.kind === 'unit' && t.owner === c.me && curable(w, t)) { c.send({ type: 'heal', units: healers, target: t.id }); const others = ids.filter(i => !healers.includes(i) && i !== t.id); if (others.length) go(others); return this.view.mark(x, y, '#c9f7ff'); }
    if (aggressive || !t || (t.kind === 'unit' && t.owner === c.me)) { go(ids); this.view.mark(x, y, aggressive ? '#ff6a4a' : '#ffffff'); }
    else if (t.kind === 'node') { if (vills.length) c.send({ type: 'gather', units: vills, target: t.id }); go(rest); this.view.mark(x, y, '#86d052'); }
    else if (t.owner !== c.me) { c.send({ type: 'attack', units: ids, target: t.id }); this.view.mark(x, y, '#ff6a4a'); }
    else if (t.kind === 'building') {
      const traders = us.filter(u => u.type === 'trader').map(u => u.id), stall = !traders.length ? null : t.type === 'market' ? t : isForum(t) ? [...buildings(w, c.me)].find(b => b.type === 'market' && b.complete && townOf(w, b) === t) ?? null : null;
      if (stall) { c.send({ type: 'trade', units: traders, to: stall.id }); if (traders.length === ids.length) return this.view.mark(x, y, '#ffcf4a'); ids.splice(0, ids.length, ...ids.filter(i => !traders.includes(i))); rest.splice(0, rest.length, ...rest.filter(i => !traders.includes(i))); } else if (traders.length === ids.length && isForum(t)) say(c, 'There is no Market in that town');
      const carts = us.filter(u => u.type === 'cart').map(u => u.id); if (carts.length && isForum(t) && t.complete) { c.send({ type: 'haul', units: carts, to: t.id }); if (carts.length === ids.length) return this.view.mark(x, y, '#8fb4f5'); ids.splice(0, ids.length, ...ids.filter(i => !carts.includes(i))); rest.splice(0, rest.length, ...rest.filter(i => !carts.includes(i))); }
      if (!t.complete || t.hp < maxHp(w, t)) { if (vills.length) c.send({ type: 'assist', units: vills, target: t.id }); go(rest); }
      else if (t.type === 'farm' && vills.length) { c.send({ type: 'gather', units: vills, target: t.id }); go(rest); }
      else { const load = us.filter(u => u.carry && BUILDINGS[t.type].accepts.includes(u.carry.resource)).map(u => u.id); if (load.length) c.send({ type: 'dropOff', units: load }); go(ids.filter(i => !load.includes(i))); }
      this.view.mark(x, y, '#8fb4f5');
    }
  }
  /** Fences and roads. Stays in this mode so a ring can be drawn side by side. Right-click or Esc leaves it. */
  private run(from: [number, number]): void {
    const { c } = this, to = this.view.ghost(); c.wallFrom = null; const vills = myUnits(c, this.loop.sim.world).filter(u => u.type === 'villager').map(u => u.id);
    if (vills.length && isRun(c.placing)) c.send({ type: c.placing, units: vills, tiles: lineTiles(from[0], from[1], to[0], to[1]) });
  }
  private place(keep: boolean): void { if (isRun(this.c.placing)) return this.run(this.view.ghost()); const { c } = this; if (!c.placing) return; const [tx, ty] = this.view.ghost(), vills = myUnits(c, this.loop.sim.world).filter(u => u.type === 'villager').map(u => u.id); if (vills.length) c.send({ type: 'build', units: vills, building: c.placing, tx, ty }); if (!keep) c.placing = null; }
  private spread(): number { const [a, b] = [...this.touches.values()]; return Math.max(1, Math.hypot(a![0] - b![0], a![1] - b![1])); }
  private key(e: KeyboardEvent): void {
    const { c } = this, w = this.loop.sim.world, code = e.code;
    if (c.mode === 'menu' || (e.target instanceof HTMLElement && e.target.matches('input,textarea,select'))) return;
    if (c.mode === 'edit') { if ((e.ctrlKey || e.metaKey) || !/^(Arrow|Key[WASD]$)/.test(code)) this.hooks.editKey(e); else { e.preventDefault(); this.keys.add(code); } return; }
    if (code === 'F3' || code === 'Backquote') { e.preventDefault(); c.debug = !c.debug; return; }
    if (w.battle && /^Digit[1-9]$/.test(code)) { const i = mine(w, c.me)[Number(code.slice(5)) - 1]; if (i !== undefined) { if (this.last.id === -1 - i && performance.now() - this.last.time < 350) { const b = w.battle.blocks[i]!; this.cam.lookAt(b.x / ONE, b.y / ONE); } this.last = { id: -1 - i, time: performance.now() }; c.blocks = e.shiftKey ? [...new Set([...c.blocks, i])] : [i]; } return; }
    if (/^Digit[1-5]$/.test(code)) { const n = code.slice(5); if (e.ctrlKey || e.metaKey || e.altKey) { e.preventDefault(); this.groups.set(n, [...c.selection]); say(c, `Group ${n} saved`); } else { const g = this.groups.get(n); if (g) { const ship = (i: number): number | undefined => [...units(w, c.me)].find(s => s.aboard?.some(u => u.id === i))?.id; c.selection = [...new Set(g.map(i => (w.entities.has(i) ? i : ship(i))).filter((i): i is number => i !== undefined))]; } } return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^(Arrow|Key[WASD]$)/.test(code)) { e.preventDefault(); this.keys.add(code); return; }
    if (code === 'KeyP') return this.hooks.togglePause(); if (code === 'Space') { e.preventDefault(); return this.hooks.lastNews(); } if (this.hooks.empireKey(code)) return; if (code === 'KeyY') { if (!w.battle) this.hooks.autoTrain(); return; } if (w.battle && code === 'Escape') { c.aim = null; c.blocks = []; return; } if (e.key === '.') { if (!w.battle) this.nextIdle(); return; }
    if (code === 'KeyH' && w.battle) { const all = mine(w, c.me).map(i => w.battle!.blocks[i]!); this.cam.lookAt(all.reduce((n, b) => n + b.x, 0) / all.length / ONE, all.reduce((n, b) => n + b.y, 0) / all.length / ONE); return; }
    if (code === 'KeyH') return this.nextTown();
    if (code === 'Escape') { if (c.placing || c.attackMove || c.patrol) { c.placing = null; c.wallFrom = null; c.attackMove = c.patrol = false; } else c.selection = []; return; }
    if (c.debug && code === 'KeyN') { c.paused = true; this.loop.step(); return; } if (c.debug && code === 'KeyV') return this.hooks.verifyReplay();
    if (code.startsWith('Key')) this.hooks.hotkey(code.slice(3));
  }
}
