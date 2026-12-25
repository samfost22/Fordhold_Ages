import { BUILDINGS } from '../sim/data';
import { maxHp } from '../sim/upgrades';
import { buildings, lineTiles, units } from '../sim/world';
import type { Loop } from './loop';
import { pick, tilesOf, unitsInBox } from './picking';
import { isRun, myUnits, say, selected, type ClientState } from './state';
import type { Camera } from '../render/camera';
import type { Minimap } from '../render/minimap';
import type { Renderer } from '../render/renderer';

export interface InputHooks { hotkey(letter: string): boolean; togglePause(): void; autoTrain(): void; verifyReplay(): void; edit(phase: 'down' | 'move' | 'up', e: PointerEvent): void; editKey(e: KeyboardEvent): void }

/** Turns pointer and keyboard activity into selection changes and Commands. */
export class Input {
  private readonly keys = new Set<string>(); private readonly touches = new Map<number, [number, number]>(); private pinch = 0; private idleIndex = 0;
  private drag: { x0: number; y0: number; pan: boolean; moved: boolean; camX: number; camY: number; add: boolean; touch: boolean } | null = null;
  private last = { id: 0, time: 0 }; private readonly groups = new Map<string, number[]>();
  constructor(private readonly canvas: HTMLCanvasElement, private readonly loop: Loop, private readonly view: Renderer, map: Minimap, private readonly cam: Camera, private readonly c: ClientState, private readonly hooks: InputHooks) {
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('pointerdown', e => this.down(e)); canvas.addEventListener('pointermove', e => this.move(e)); canvas.addEventListener('pointerup', e => this.up(e));
    canvas.addEventListener('pointercancel', e => { if (c.mode === 'edit') hooks.edit('up', e); this.touches.delete(e.pointerId); this.drag = null; this.c.box = null; }); canvas.addEventListener('pointerleave', () => { c.stamp = null; this.c.pointer.inside = false; });
    canvas.addEventListener('wheel', e => { e.preventDefault(); cam.zoomAt(Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0016), e.clientX, e.clientY); }, { passive: false });
    const m = map.canvas, jump = (e: PointerEvent): void => { if (e.buttons & 1) { [cam.x, cam.y] = map.toPlane(e.clientX, e.clientY); cam.clamp(); } };
    m.addEventListener('pointerdown', jump); m.addEventListener('pointermove', jump);
    m.addEventListener('contextmenu', e => { e.preventDefault(); const [x, y] = map.toTile(e.clientX, e.clientY), us = myUnits(c, loop.sim.world); if (us.length) c.send({ type: 'move', units: us.map(u => u.id), x, y, aggressive: false }); });
    addEventListener('keydown', e => this.key(e)); addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => this.keys.clear());
  }
  pan(dt: number): void {
    const v = (720 * dt) / this.cam.zoom, k = this.keys, d = (a: string, b: string): number => (k.has(a) || k.has(b) ? v : 0);
    this.cam.x += d('KeyD', 'ArrowRight') - d('KeyA', 'ArrowLeft'); this.cam.y += d('KeyS', 'ArrowDown') - d('KeyW', 'ArrowUp'); this.cam.clamp();
  }
  nextIdle(): void {
    const idle = [...units(this.loop.sim.world, this.c.me)].filter(u => u.type === 'villager' && u.state === 'idle'); if (!idle.length) return say(this.c, 'No idle villagers');
    const u = idle[this.idleIndex++ % idle.length]!; this.c.selection = [u.id]; this.cam.lookAt(...tilesOf(u));
  }
  private down(e: PointerEvent): void {
    if (this.c.mode !== 'play') { if (this.c.mode === 'edit') this.hooks.edit('down', e); return; }
    const { c } = this, x = e.clientX, y = e.clientY, touch = e.pointerType === 'touch'; c.pointer = { x, y, inside: true }; try { this.canvas.setPointerCapture(e.pointerId); } catch { /* synthetic events have no active pointer */ }
    if (touch) { this.touches.set(e.pointerId, [x, y]); if (this.touches.size === 2) { this.drag = null; this.pinch = this.spread(); return; } }
    if (!touch && (e.button === 2 || (e.button === 0 && e.ctrlKey))) { if (c.placing || c.attackMove) { c.placing = null; c.wallFrom = null; c.attackMove = false; } else this.order(x, y, false); return; }
    if (!touch && e.button === 0 && isRun(c.placing)) { c.wallFrom = this.view.ghost(); return; }
    if (!touch && e.button === 0 && c.placing) return this.place(e.shiftKey);
    if (!touch && e.button === 0 && c.attackMove) { this.order(x, y, true); c.attackMove = false; return; }
    if (e.button === 1) e.preventDefault();
    this.drag = { x0: x, y0: y, pan: touch || e.button === 1, moved: false, camX: this.cam.x, camY: this.cam.y, add: e.shiftKey, touch };
  }
  private move(e: PointerEvent): void {
    if (this.c.mode !== 'play') { if (this.c.mode === 'edit') this.hooks.edit('move', e); return; }
    const x = e.clientX, y = e.clientY; this.c.pointer = { x, y, inside: true };
    if (this.touches.has(e.pointerId)) { this.touches.set(e.pointerId, [x, y]); if (this.touches.size === 2) { const d = this.spread(), [a, b] = [...this.touches.values()]; this.cam.zoomAt(d / this.pinch, (a![0] + b![0]) / 2, (a![1] + b![1]) / 2); this.pinch = d; return; } }
    const d = this.drag; if (!d) return; if (Math.hypot(x - d.x0, y - d.y0) > (d.touch ? 10 : 5)) d.moved = true; if (!d.moved) return;
    if (d.pan) { this.cam.x = d.camX - (x - d.x0) / this.cam.zoom; this.cam.y = d.camY - (y - d.y0) / this.cam.zoom; this.cam.clamp(); } else this.c.box = { x0: d.x0, y0: d.y0, x1: x, y1: y };
  }
  private up(e: PointerEvent): void {
    if (this.c.mode !== 'play') { if (this.c.mode === 'edit') this.hooks.edit('up', e); return; }
    if (this.c.wallFrom) { this.run(this.c.wallFrom); return; }
    this.touches.delete(e.pointerId); const { c } = this, d = this.drag, box = c.box; this.drag = null; c.box = null; if (!d) return;
    if (box) { let us = unitsInBox(this.loop.sim, this.view, this.cam, c.me, box); if (us.some(u => u.type !== 'villager')) us = us.filter(u => u.type !== 'villager'); const ids = us.map(u => u.id); c.selection = d.add ? [...new Set([...myUnits(c, this.loop.sim.world).map(u => u.id), ...ids])] : ids; return; }
    if (d.moved || e.button === 1) return;
    if (d.touch) { if (c.placing) return this.place(false); const h = pick(this.loop.sim, this.view, this.cam, d.x0, d.y0); if (c.attackMove || (myUnits(c, this.loop.sim.world).length && !(h && h.kind !== 'node' && h.owner === c.me && (h.kind === 'unit' || (h.complete && h.type !== 'farm'))))) { this.order(d.x0, d.y0, c.attackMove); c.attackMove = false; return; } }
    this.click(d.x0, d.y0, d.add);
  }
  private click(x: number, y: number, add: boolean): void {
    const { c } = this, w = this.loop.sim.world, e = pick(this.loop.sim, this.view, this.cam, x, y), now = performance.now(); if (!e) { if (!add) c.selection = []; return; }
    if (e.kind === 'unit' && e.owner === c.me && this.last.id === e.id && now - this.last.time < 350) { c.selection = unitsInBox(this.loop.sim, this.view, this.cam, c.me, { x0: 0, y0: 0, x1: this.cam.width, y1: this.cam.height }).filter(u => u.type === e.type).map(u => u.id); return; }
    this.last = { id: e.id, time: now };
    if (add && e.kind === 'unit' && e.owner === c.me && selected(c, w).every(s => s.kind === 'unit' && s.owner === c.me)) c.selection = c.selection.includes(e.id) ? c.selection.filter(i => i !== e.id) : [...c.selection, e.id]; else c.selection = [e.id];
  }
  private order(sx: number, sy: number, aggressive: boolean): void {
    const { c } = this, w = this.loop.sim.world, us = myUnits(c, w), ids = us.map(u => u.id), [x, y] = this.cam.toTile(sx, sy), t = pick(this.loop.sim, this.view, this.cam, sx, sy);
    if (!us.length) { const b = selected(c, w)[0]; if (b?.kind === 'building' && b.owner === c.me && BUILDINGS[b.type].trains.length) { c.send({ type: 'rally', building: b.id, x, y, target: t && (t.kind === 'node' || (t.kind === 'building' && t.type === 'farm' && t.owner === c.me)) ? t.id : null }); this.view.mark(x, y, '#ffffff'); } return; }
    const vills = us.filter(u => u.type === 'villager').map(u => u.id), rest = us.filter(u => u.type !== 'villager').map(u => u.id), go = (units: number[]): void => { if (units.length) c.send({ type: 'move', units, x, y, aggressive }); };
    if (aggressive || !t || (t.kind === 'unit' && t.owner === c.me)) { go(ids); this.view.mark(x, y, aggressive ? '#ff6a4a' : '#ffffff'); }
    else if (t.kind === 'node') { if (vills.length) c.send({ type: 'gather', units: vills, target: t.id }); go(rest); this.view.mark(x, y, '#86d052'); }
    else if (t.owner !== c.me) { c.send({ type: 'attack', units: ids, target: t.id }); this.view.mark(x, y, '#ff6a4a'); }
    else if (t.kind === 'building') {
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
    if (/^Digit[1-5]$/.test(code)) { const n = code.slice(5); if (e.ctrlKey || e.metaKey || e.altKey) { e.preventDefault(); this.groups.set(n, [...c.selection]); say(c, `Group ${n} saved`); } else { const g = this.groups.get(n)?.filter(i => w.entities.has(i)); if (g) c.selection = g; } return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^(Arrow|Key[WASD]$)/.test(code)) { e.preventDefault(); this.keys.add(code); return; }
    if (code === 'KeyP') return this.hooks.togglePause(); if (code === 'KeyY') return this.hooks.autoTrain(); if (e.key === '.') return this.nextIdle();
    if (code === 'KeyH') { const tc = [...buildings(w, c.me)].find(b => b.type === 'townCenter'); if (tc) { c.selection = [tc.id]; this.cam.lookAt(tc.tx + 2, tc.ty + 2); } return; }
    if (code === 'Escape') { if (c.placing || c.attackMove) { c.placing = null; c.wallFrom = null; c.attackMove = false; } else c.selection = []; return; }
    if (c.debug && code === 'KeyN') { c.paused = true; this.loop.step(); return; } if (c.debug && code === 'KeyV') return this.hooks.verifyReplay();
    if (code.startsWith('Key')) this.hooks.hotkey(code.slice(3));
  }
}
