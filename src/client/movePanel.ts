import type { People } from '../sim/commands';
import { ABOARD, BUILDINGS, CART, NODES, UNITS } from '../sim/data';
import { noCargo, reach } from '../sim/systems/crossings';
import { census, forums, newTown, placeName, sum } from '../sim/towns';
import { RESOURCES, type Building, type ResourceKind, type Stock, type UnitType, type World } from '../sim/types';
import { fights, getBuilding } from '../sim/world';
import { icon } from '../render/icons';
import type { Renderer } from '../render/renderer';
import { put } from './dom';
import { GLYPH } from './glyphs';
import type { Loop } from './loop';
import { crossingTime, dangers, journey, passage, promised, type Passage } from './realm';
import type { ClientState } from './state';

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
/** Goods one click adds to the load or takes off it, and people, by how many there are. */
const STEP = 50, many = (have: number): number => (have >= 60 ? 10 : have >= 15 ? 5 : 1);
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const door = (w: World, x: number, y: number): number => (y + 2) * w.size + x + 2;
/** What one can find within a dozen tiles of a spot, as far as it is known. */
export function around(w: World, me: number, tx: number, ty: number): string {
  const found: Partial<Record<ResourceKind, number>> = {}, { vis } = w.players[me]!; let grain = false; for (let y = Math.max(0, ty - 10); y < Math.min(w.size, ty + 14); y++) for (let x = Math.max(0, tx - 10); x < Math.min(w.size, tx + 14); x++) { const t = y * w.size + x, e = w.entities.get(w.occupancy[t]!); if (e?.kind === 'node' && (!vis.length || vis[t])) { const r = NODES[e.type].resource; found[r] = (found[r] ?? 0) + 1; if (e.type === 'grain') grain = true; } }
  const names: Record<ResourceKind, string> = { food: grain ? 'grain' : 'berries', wood: 'wood', gold: 'gold', stone: 'stone' }, all = RESOURCES.filter(r => (found[r] ?? 0) > (r === 'wood' ? 12 : 0)).map(r => names[r]); return all.length ? `Nearby: ${all.join(', ')}` : 'Nothing to gather nearby but fields';
}

/** People and goods from one town to another, or to the spot where they are to found a new one. Only what is there can be chosen. */
export class MovePanel {
  from: number | null = null; private to: number | null = null; private spot: [number, number] | null = null; private goods: Stock = { food: 0, wood: 0, gold: 0, stone: 0 }; private people: People = {}; private sig = '';
  /** The way, one tile in eight, and whether there is danger on it. */ way: number[] | null = null; danger = false; private pass: Passage | null = null;
  constructor(private readonly loop: Loop, private readonly c: ClientState, private readonly view: Pick<Renderer, 'visible'>) { el('send').addEventListener('click', e => this.click(e)); }
  open(from: number, to: number | [number, number] | null = null): void {
    if (this.from === from && to === null) return this.close(); this.from = from; this.goods = { food: 0, wood: 0, gold: 0, stone: 0 }; this.people = {}; this.spot = typeof to === 'object' ? to : null; this.to = typeof to === 'number' ? to : null; this.sig = '';
    if (this.spot) { const { town } = this.stock(); this.people = { villager: Math.min(3, town.villager ?? 0) }; } el('auto').hidden = true; this.update();
  }
  /** Where the new town is to stand. */
  get at(): [number, number] | null { return this.from === null ? null : this.spot; }
  /** Tile where they are to arrive. */
  get goal(): [number, number] | null { const b = this.to === null ? null : getBuilding(this.loop.sim.world, this.to); return this.from === null ? null : this.spot ? [this.spot[0] + 2, this.spot[1] + 2] : b && [b.tx + 2, b.ty + 2]; }
  close(): void { this.from = null; this.way = null; this.sig = ''; el('send').hidden = true; }
  /** What the town has and has not promised yet. */
  private stock(): { store: Stock; town: People } {
    const w = this.loop.sim.world, b = getBuilding(w, this.from!)!, f = census(w, this.c.me).towns.get(b.id)!, late = promised(w, this.loop.queue, b.id), store = { ...b.town!.store }, town: People = {}, cost = this.spot ? BUILDINGS.townCenter.cost : {};
    for (const r of RESOURCES) store[r] = Math.max(0, store[r] - late.goods[r] - (cost[r] ?? 0)); for (const u of [...f.villagers, ...f.guards]) town[u.type] = (town[u.type] ?? 0) + 1; for (const t of Object.keys(late.people) as UnitType[]) town[t] = Math.max(0, (town[t] ?? 0) - late.people[t]!); return { store, town };
  }
  private count(soldiers = true): number { return (Object.keys(this.people) as UnitType[]).reduce((n, t) => n + (soldiers || t === 'villager' ? this.people[t]! : 0), 0); }
  private click(e: Event): void {
    const b = (e.target as HTMLElement).closest('button'); if (!b || this.from === null || !getBuilding(this.loop.sim.world, this.from)?.town) return; const { k, r, n, t } = b.dataset, { store, town } = this.stock();
    if (k === 'close') return this.close(); if (k === 'to') this.to = Number(n); const by = k === 'all' ? Infinity : k === 'more' ? 1 : k === 'less' ? -1 : 0;
    if (r && by) { const q = r as ResourceKind, room = CART.load * CART.most - sum(this.goods) + this.goods[q]; this.goods[q] = Math.max(0, Math.min(store[q], room, this.goods[q] + by * STEP)); }
    if (t && by) { const u = t as UnitType, have = town[u] ?? 0; this.people[u] = Math.max(0, Math.min(have, (this.people[u] ?? 0) + by * many(have))); }
    if (k === 'go' && this.ready() === null) {
      const people = Object.fromEntries(Object.entries(this.people).filter(([, n]) => n > 0)) as People, goods = { ...this.goods };
      if (this.spot) this.c.send({ type: 'settle', from: this.from, tx: this.spot[0], ty: this.spot[1], goods, people }); else this.c.send({ type: 'send', from: this.from, to: this.to!, goods, people }); return this.close();
    }
    this.update();
  }
  /** What is still missing before they can set out, or null. */
  private ready(): string | null {
    const w = this.loop.sim.world, b = getBuilding(w, this.from!)!; if (!this.spot && this.to === null) return 'Choose a town'; if (!this.pass) return 'There is no way to it';
    const bad = this.pass.sea ? noCargo(w, b, this.spot ? null : getBuilding(w, this.to!)!) : null; if (bad === 'ship') return 'You need a Transport'; if (bad && sum(this.goods)) return `${placeName((bad === 'from' ? b : getBuilding(w, this.to!)!).town!.place)} needs a Harbor for goods`;
    if (this.spot) { const cost = BUILDINGS.townCenter.cost, late = promised(w, this.loop.queue, b.id).goods, lack = RESOURCES.find(r => b.town!.store[r] - late[r] < (cost[r] ?? 0)); if (lack) return `The Forum needs ${cost[lack]} ${lack}`; if (!this.count(false)) return 'Choose at least 1 villager'; }
    return this.count() || sum(this.goods) ? null : 'Choose people or goods';
  }
  update(): void {
    if (this.from === null) return; const w = this.loop.sim.world, box = el('send'), a = getBuilding(w, this.from), others = a ? [...forums(w, this.c.me)].filter(b => b !== a) : []; if (!a?.town || !a.complete || a.owner !== this.c.me || (!others.length && !this.spot)) return this.close();
    if (!this.spot && !others.some(b => b.id === this.to)) this.to = others.length === 1 ? others[0]!.id : null; const { store, town } = this.stock(), kinds = (Object.keys(town) as UnitType[]).filter(t => town[t]! > 0 || this.people[t]).sort((x, y) => Number(x !== 'villager') - Number(y !== 'villager') || UNITS[x].level - UNITS[y].level || (x < y ? -1 : 1));
    for (const r of RESOURCES) this.goods[r] = Math.min(this.goods[r], store[r]); for (const t of Object.keys(this.people) as UnitType[]) this.people[t] = Math.min(this.people[t]!, town[t] ?? 0);
    const here = door(w, a.tx, a.ty), end = this.spot ? door(w, ...this.spot) : this.to === null ? null : door(w, getBuilding(w, this.to)!.tx, getBuilding(w, this.to)!.ty); const pass = this.pass = end === null ? null : passage(w, this.c.me, here, end); this.way = pass?.way ?? null; const safe = pass && dangers(w, this.c.me, pass, e => this.view.visible(e)); this.danger = safe?.bad ?? false;
    const sig = JSON.stringify([this.from, this.spot, others.map(b => b.id), kinds]); box.hidden = false;
    if (sig !== this.sig) {
      this.sig = sig; const old = document.activeElement as HTMLElement | null, focus = old && box.contains(old) ? JSON.stringify(old.dataset) : null;
      const row = (key: string, name: string, attr: string, picture: string): string => `<div class="st">${picture}<span><b data-v="${key}"></b><small data-v="${key}-of"></small></span><button data-k="less" ${attr} aria-label="Less ${name}">−</button><button data-k="more" ${attr} aria-label="More ${name}">+</button><button data-k="all" ${attr} aria-label="All ${name}">All</button></div>`;
      box.innerHTML = `<div class="hd"><h2 data-v="title"></h2><button data-k="close">Close</button></div>` + (this.spot ? `<p data-v="near"></p>` : `<div class="tos">${others.map(b => `<button class="to" data-k="to" data-n="${b.id}"><b data-v="to${b.id}"></b><small data-v="t${b.id}"></small></button>`).join('')}</div>`) +
        kinds.map(t => row(t, UNITS[t].name, `data-t="${t}"`, `<i data-icon="${t}"></i>`)).join('') + RESOURCES.map(r => row(r, r, `data-r="${r}"`, GLYPH[r])).join('') + `<p class="way" data-v="way"></p><button class="hot big" data-k="go" data-v="go"></button><p data-v="hint"></p>`;
      box.querySelectorAll<HTMLElement>('[data-icon]').forEach(i => i.replaceWith(icon(i.dataset['icon'] as UnitType, w.players[this.c.me]!.level - 1))); if (focus) [...box.querySelectorAll<HTMLElement>('button')].find(b => JSON.stringify(b.dataset) === focus)?.focus();
    }
    const all = sum(this.goods), carts = Math.ceil(all / CART.load), stop = this.ready(), long = pass?.walk ?? null, chosen = (Object.keys(this.people) as UnitType[]).filter(t => this.people[t]), values: Record<string, string> = { title: this.spot ? `Found ${placeName(newTown(w, ...this.spot).place)}` : `Move from ${placeName(a.town.place)}`, go: stop ?? (this.spot ? 'Set out' : 'Send') };
    if (this.spot) values['near'] = around(w, this.c.me, ...this.spot); for (const b of others) { const s = reach(w, here, door(w, b.tx, b.ty), true); values[`to${b.id}`] = placeName(b.town!.place); values[`t${b.id}`] = s === null ? 'no way to it' : `${s.sea ? 'by sea, ' : ''}about ${clock(journey(s.d, ['villager']))}`; }
    for (const t of kinds) { values[t] = String(this.people[t] ?? 0); values[`${t}-of`] = `of ${town[t]} ${UNITS[t].name}`; } for (const r of RESOURCES) { values[r] = String(this.goods[r]); values[`${r}-of`] = `of ${store[r]} ${r}`; }
    const some = Object.fromEntries(chosen.map(t => [t, this.people[t]!])) as People, trip = pass?.sea ? crossingTime(pass, some) : null, cargo = pass?.sea && all ? crossingTime(pass, null, all) : null, turns = (n: number): string => (n > 1 ? ` in ${n} trips` : '');
    if (trip && cargo && chosen.length && (this.spot || pass!.ships < 2)) cargo.seconds += trip.seconds; // The same ships carry the goods afterwards.
    const times = pass && trip ? [...(chosen.length || !cargo ? [`People by sea ${clock(trip.seconds)}${turns(trip.trips)}`] : []), ...(cargo ? [`goods ${clock(cargo.seconds)}${turns(cargo.trips)}`] : []), ...(pass.ships && pass.fetch === null ? ['once a ship is free'] : [])] : long === null ? [] : [...(chosen.length || !carts ? [`${chosen.length ? 'People' : 'On foot'} ${clock(journey(long, chosen.length ? chosen : ['villager']))}`] : []), ...(carts ? [`${carts} cart${carts > 1 ? 's' : ''} ${clock(journey(long, ['cart']))}`] : [])]; values['way'] = safe ? `${times.join(', ')}. ${safe.text}.` : '';
    const guards = Object.entries(town).reduce((n, [t, k]) => n + (fights({ type: t } as Parameters<typeof fights>[0]) ? k! - (this.people[t as UnitType] ?? 0) : 0), 0);
    values['hint'] = this.spot ? `The Forum costs ${RESOURCES.filter(r => BUILDINGS.townCenter.cost[r]).map(r => `${BUILDINGS.townCenter.cost[r]} ${r}`).join(' and ')} on top. ${pass?.sea ? 'Settlers land on the beach. Their goods come after them.' : 'Carts wait until it stands.'}` : guards === 0 && this.count() ? 'No soldiers stay behind.' : pass?.sea ? `A Transport takes ${UNITS.transport.hold! / ABOARD.each} people or ${UNITS.transport.hold} goods. Goods need a Harbor in both towns.` : `A cart holds ${CART.load}. Roads make everyone faster.`;
    put(box, values); box.querySelector('.way')!.classList.toggle('bad', this.danger); box.querySelector<HTMLButtonElement>('[data-k=go]')!.disabled = stop !== null; box.querySelectorAll<HTMLElement>('.to').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset['n']) === this.to)));
  }
  /** Whether a building may be chosen as the goal by clicking it. */
  aim(b: Building): boolean { if (this.from === null || this.spot || b.id === this.from || b.owner !== this.c.me || !b.complete) return false; this.to = b.id; this.update(); return true; }
}
