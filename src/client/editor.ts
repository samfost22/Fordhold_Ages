import type { Camera } from '../render/camera';
import { icon } from '../render/icons';
import type { Renderer } from '../render/renderer';
import { BUILDINGS, NODES, SIDE_OF, TOWNSPEOPLE, unitFor, UNITS } from '../sim/data';
import { canPave, DEFAULT_RULES, exportScenario, fits, MAX_UNITS, problems, type Scenario, type ScenarioRules } from '../sim/scenario';
import { Sim } from '../sim/sim';
import { TOWN_SIZE as N, ONE, RESOURCES, Terrain, type BuildingType, type Difficulty, type Era, type TownNode, type PlayerId, type UnitType, type World } from '../sim/types';
import { addBuilding, addNode, addUnit, buildings, lineTiles, nodes, removeEntity, tileOf, units, setRoad } from '../sim/world';
import { blankMap, fromCode, randomMap, saveDraft, saveScenario, toCode } from './library';
import type { Loop } from './loop';
import { say, type ClientState } from './state';

type Tool = 'pan' | 'erase' | 'grass' | 'water' | 'ford' | TownNode | BuildingType | UnitType;
const GROUND: Partial<Record<Tool, Terrain>> = { grass: Terrain.Grass, water: Terrain.Water, ford: Terrain.Ford };
const SWATCH: Partial<Record<Tool, string>> = { pan: '#46548a', erase: '#8d3322', grass: '#86ae5f', water: '#3f7fae', ford: '#a9c4b4', road: '#c0a477' };
const GROUPS: [string, [Tool, string][]][] = [
  ['Map', [['pan', 'Move map'], ['erase', 'Erase'], ['grass', 'Grass'], ['water', 'Water'], ['ford', 'Ford'], ['road', 'Road']]],
  ['Resources', [['tree', 'Trees'], ['berries', 'Berries'], ['goldVein', 'Gold'], ['stoneOutcrop', 'Stone']]],
  ['Buildings', (['townCenter', 'house', 'farm', 'mill', 'lumberCamp', 'miningCamp', 'barracks', 'wall', 'gate', 'tower'] as const).map(t => [t, BUILDINGS[t].name])],
  ['People', TOWNSPEOPLE.map(t => [t, UNITS[t].name])],
];
const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const isBuilding = (t: Tool): t is Exclude<BuildingType, 'road'> => t in BUILDINGS && t !== 'road', isUnit = (t: Tool): t is UnitType => t in UNITS, isNode = (t: Tool): t is TownNode => t in NODES;

/**
 * Scenario builder. No match is running, so it edits its own World directly instead of going
 * through Commands. Whatever it produces reaches a match only as a Scenario.
 */
export class Editor {
  private tool: Tool = 'pan'; private owner: PlayerId = 0; private brush = 1; private mirror = false; private rules: ScenarioRules = { ...DEFAULT_RULES };
  private undoStack: Scenario[] = []; private before: Scenario | null = null; private last: [number, number] | null = null; private pan: { x: number; y: number; cx: number; cy: number } | null = null; private touchedGround = false;
  constructor(private readonly loop: Loop, private readonly view: Renderer, private readonly cam: Camera, private readonly c: ClientState, private readonly hooks: { test(s: Scenario): void; leave(): void }) {
    this.tools(); this.form();
  }
  private get w(): World { return this.loop.sim.world; }
  current(): Scenario { return exportScenario(this.w, this.rules); }

  open(s: Scenario, keepHistory = false): void {
    const { version: _v, terrain: _t, nodes: _n, roads: _r, buildings: _b, units: _u, ...rules } = s; this.rules = { ...rules, stock: { ...rules.stock } };
    this.loop.sim = new Sim({ seed: 1, ai: [false, false], scenario: s }); this.loop.previous.clear(); this.c.stroke.clear(); this.c.stamp = null; this.view.reset(); if (!keepHistory) this.undoStack = []; this.fill(); this.check();
  }
  undo(): void { const s = this.undoStack.pop(); if (!s) return say(this.c, 'Nothing to undo'); this.open(s, true); }
  key(e: KeyboardEvent): void { if (e.code === 'Escape') this.pick('pan'); if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); this.undo(); } }

  pointer(phase: 'down' | 'move' | 'up', e: PointerEvent): void {
    const at = this.tile(e);
    if (phase === 'down') {
      try { this.view.canvas.setPointerCapture(e.pointerId); } catch { /* synthetic events have no active pointer */ }
      (document.activeElement as HTMLElement | null)?.blur();
      if (e.button !== 0 || this.tool === 'pan') { e.preventDefault(); this.pan = { x: e.clientX, y: e.clientY, cx: this.cam.x, cy: this.cam.y }; return; }
      this.before = this.current(); this.last = at; this.apply(at);
    } else if (phase === 'move') {
      if (this.pan) { this.cam.x = this.pan.cx - (e.clientX - this.pan.x) / this.cam.zoom; this.cam.y = this.pan.cy - (e.clientY - this.pan.y) / this.cam.zoom; this.cam.clamp(); return; }
      if (this.last && (at[0] !== this.last[0] || at[1] !== this.last[1])) { for (const t of lineTiles(this.last[0], this.last[1], at[0], at[1]).slice(1)) this.apply(t); this.last = at; }
    } else { this.pan = null; if (this.before) this.finish(); }
    this.preview(at);
  }
  private tile(e: PointerEvent): [number, number] { const [x, y] = this.cam.toTile(e.clientX, e.clientY); return [Math.floor(x), Math.floor(y)]; }
  private finish(): void {
    const was = this.before!; this.before = null; this.last = null;
    if (JSON.stringify(was) !== JSON.stringify(this.current())) { this.undoStack.push(was); if (this.undoStack.length > 40) this.undoStack.shift(); }
    if (this.touchedGround) { this.touchedGround = false; this.c.stroke.clear(); this.view.reset(); } this.check();
  }
  private area([x, y]: [number, number]): [number, number][] { const r = (this.brush - 1) / 2, out: [number, number][] = []; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (x + i >= 0 && y + j >= 0 && x + i < N && y + j < N && i * i + j * j <= r * r + 1) out.push([x + i, y + j]); return out; }
  private origin(t: BuildingType, [x, y]: [number, number]): [number, number] { const h = Math.floor(BUILDINGS[t].size / 2); return [x - h, y - h]; }
  private preview(at: [number, number]): void {
    const t = this.tool; if (t === 'pan') { this.c.stamp = null; return; }
    if (isBuilding(t)) { const [x, y] = this.origin(t, at), s = BUILDINGS[t].size, tiles: [number, number][] = []; for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) tiles.push([x + i, y + j]); this.c.stamp = { tiles, ok: this.roomFor(t, x, y, this.owner), art: t, owner: this.owner }; }
    else this.c.stamp = { tiles: isUnit(t) ? [at] : this.area(at), ok: true, art: isUnit(t) ? t : null, owner: this.owner };
  }
  private apply(at: [number, number]): void {
    this.place(at, this.owner, false); if (this.mirror) this.place(at, this.owner === 0 ? 1 : 0, true);
  }
  private place(at: [number, number], owner: PlayerId, flip: boolean): void {
    const t = this.tool, w = this.w, ground = GROUND[t], turn = ([x, y]: [number, number]): [number, number] => (flip ? [y, x] : [x, y]);
    if (isBuilding(t)) {
      const [x, y] = turn(this.origin(t, at)); if (!this.roomFor(t, x, y, owner)) return;
      if (t === 'townCenter') for (const b of [...buildings(w, owner)]) if (b.type === t) removeEntity(w, b);
      this.clear(x, y, BUILDINGS[t].size); addBuilding(w, t, owner, x, y, true); return;
    }
    if (isUnit(t)) { const [x, y] = turn(at); if (this.unitAt(x, y)) return; if ([...units(w)].length >= MAX_UNITS) return say(this.c, `A scenario holds at most ${MAX_UNITS} people`); if (fits(w, x, y, 1, false) || (w.occupancy[y * N + x] === 0 && w.fields[y * N + x])) addUnit(w, unitFor(t, SIDE_OF[owner]), owner, x * ONE + ONE / 2, y * ONE + ONE / 2); return; }
    for (const p of this.area(at)) {
      const [x, y] = turn(p), i = y * N + x;
      if (t === 'erase') this.erase(x, y);
      else if (t === 'road') { if (canPave(w, i)) setRoad(w, i, owner); }
      else if (isNode(t)) { if ((this.brush === 1 || Math.random() < 0.6) && w.terrain[i] === Terrain.Grass && fits(w, x, y, 1, true) && !this.unitAt(x, y)) addNode(w, t, x, y); }
      else if (ground !== undefined && w.terrain[i] !== ground) { const on = w.entities.get(w.occupancy[i]! || w.fields[i]!); if (on?.kind === 'building') continue; if (ground !== Terrain.Grass) this.erase(x, y); w.terrain[i] = ground; this.c.stroke.set(i, ground); this.touchedGround = true; }
    }
  }
  /** Trees and people give way to buildings; other buildings, water and the map edge do not. */
  private roomFor(t: BuildingType, tx: number, ty: number, owner: PlayerId): boolean {
    const s = BUILDINGS[t].size, w = this.w;
    for (let y = ty; y < ty + s; y++) for (let x = tx; x < tx + s; x++) {
      if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1 || w.terrain[y * N + x] !== Terrain.Grass) return false;
      const on = w.entities.get(w.occupancy[y * N + x]! || w.fields[y * N + x]!); if (on?.kind === 'building' && !(t === 'townCenter' && on.type === t && on.owner === owner) && !(t === 'gate' && on.type === 'wall')) return false;
    }
    return true;
  }
  private clear(tx: number, ty: number, size: number): void { for (let y = ty; y < ty + size; y++) for (let x = tx; x < tx + size; x++) this.erase(x, y); }
  private unitAt(x: number, y: number) { return [...units(this.w)].find(u => tileOf(u.x) === x && tileOf(u.y) === y); }
  private erase(x: number, y: number): void { const w = this.w, i = y * N + x, u = this.unitAt(x, y), e = w.entities.get(w.occupancy[i]! || w.fields[i]!); setRoad(w, i, null); if (u) removeEntity(w, u); if (e) removeEntity(w, e); }

  private check(): void {
    const bad = problems(this.w), box = el('checks'); box.textContent = ''; for (const t of bad.length ? bad : ['Ready to play']) { const li = document.createElement('li'); li.textContent = t; box.append(li); }
    box.classList.toggle('ok', !bad.length); el<HTMLButtonElement>('etest').disabled = bad.length > 0; const n = [...nodes(this.w)].length, u = [...units(this.w)].length; el('ecount').textContent = `${n} resources, ${[...buildings(this.w)].length} buildings, ${u} people`; saveDraft(this.current());
  }
  private pick(t: Tool): void { this.tool = t; this.c.stamp = null; document.querySelectorAll<HTMLElement>('#tools button').forEach(b => { b.classList.toggle('act', b.dataset['t'] === t); b.setAttribute('aria-pressed', String(b.dataset['t'] === t)); }); }
  private tools(): void {
    const box = el('tools'); box.textContent = '';
    for (const [title, list] of GROUPS) { const h = document.createElement('h3'), row = document.createElement('div'); h.textContent = title; row.className = 'grid'; for (const [t, name] of list) { if (isUnit(t) && unitFor(t, SIDE_OF[this.owner]) !== t) continue; const b = document.createElement('button'); b.type = 'button'; b.dataset['t'] = t; if (SWATCH[t]) { const i = document.createElement('i'); i.style.background = SWATCH[t]!; b.append(i); } else b.append(icon(t as TownNode, 0, this.owner)); const s = document.createElement('span'); s.textContent = name; b.append(s); b.onclick = () => this.pick(t); row.append(b); } box.append(h, row); }
    this.pick(isUnit(this.tool) ? unitFor(this.tool, SIDE_OF[this.owner]) : this.tool);
  }
  private fill(): void {
    const r = this.rules; el<HTMLInputElement>('ename').value = r.name; el<HTMLSelectElement>('ediff').value = String(r.difficulty); el<HTMLSelectElement>('eera').value = String(r.era); el<HTMLSelectElement>('emax').value = String(r.maxEra);
    const prep = el<HTMLSelectElement>('eprep'), v = String(r.prepSeconds); if (![...prep.options].some(o => o.value === v)) prep.add(new Option(`${Math.round(r.prepSeconds / 60)} min`, v)); prep.value = v; for (const k of RESOURCES) el<HTMLInputElement>(`e-${k}`).value = String(r.stock[k]);
  }
  private form(): void {
    const change = (id: string, f: (v: string) => void): void => { el<HTMLInputElement>(id).addEventListener('change', e => { f((e.target as HTMLInputElement).value); saveDraft(this.current()); }); };
    el<HTMLInputElement>('ename').addEventListener('input', e => { this.rules.name = (e.target as HTMLInputElement).value.trim().slice(0, 40) || 'My scenario'; saveDraft(this.current()); }); change('ediff', v => { this.rules.difficulty = Number(v) as Difficulty; }); change('eprep', v => { this.rules.prepSeconds = Number(v); });
    change('emax', v => { this.rules.maxEra = Math.max(this.rules.era, Number(v)) as Era; this.fill(); }); change('eera', v => { this.rules.era = Number(v) as Era; this.rules.maxEra = Math.max(this.rules.era, this.rules.maxEra) as Era; this.open(this.current(), true); }); for (const k of RESOURCES) change(`e-${k}`, v => { this.rules.stock[k] = Math.max(0, Math.min(9999, Math.floor(Number(v)) || 0)); this.fill(); });
    const seg = (id: string, f: (v: string) => void): void => { el(id).addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; el(id).querySelectorAll('button').forEach(o => { o.classList.toggle('act', o === b); o.setAttribute('aria-pressed', String(o === b)); }); f(b.dataset['v']!); }); };
    seg('eowner', v => { this.owner = Number(v) as PlayerId; this.tools(); }); seg('ebrush', v => { this.brush = Number(v); }); el<HTMLInputElement>('emirror').addEventListener('change', e => { this.mirror = (e.target as HTMLInputElement).checked; });
    const swap = (s: Scenario): void => { const was = this.current(); this.open({ ...s, name: this.rules.name }, true); this.undoStack.push(was); this.cam.lookAt(N / 2, N / 2); };
    el('eundo').onclick = () => this.undo(); el('eblank').onclick = () => swap(blankMap()); el('erandom').onclick = () => swap(randomMap());
    el('etest').onclick = () => this.hooks.test(this.current()); el('eleave').onclick = () => this.hooks.leave();
    el('esave').onclick = () => say(this.c, saveScenario(this.current()) ? `Saved ${this.rules.name}` : 'This browser is blocking saves. Copy the code instead');
    el('eshare').onclick = () => { const box = el<HTMLTextAreaElement>('ecode'); box.value = toCode(this.current()); box.select(); navigator.clipboard?.writeText(box.value).then(() => say(this.c, 'Scenario code copied'), () => say(this.c, 'Copy the code from the box')); };
    el('eload').onclick = () => { const { scenario: s, refused } = fromCode(el<HTMLTextAreaElement>('ecode').value); if (!s) return say(this.c, refused); const was = this.current(); this.open(s, true); this.undoStack.push(was); say(this.c, `Loaded ${s.name}`); };
  }
}
