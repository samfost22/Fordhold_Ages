import { CART } from '../sim/data';
import { footway } from '../sim/routes';
import { cartSeconds, empty, forums, placeName, sum } from '../sim/towns';
import { RESOURCES, type Building, type ResourceKind, type Stock } from '../sim/types';
import { getBuilding } from '../sim/world';
import { GLYPH } from './glyphs';
import type { Loop } from './loop';
import type { ClientState } from './state';

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
/** Goods one click adds to the load or takes off it. */
const STEP = 50;
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Loads carts at one Forum for another. Only what the store holds can be chosen, and the choice shrinks along with it. */
export class SendPanel {
  from: number | null = null; private to: number | null = null; private goods: Stock = empty(); private sig = '';
  constructor(private readonly loop: Loop, private readonly c: ClientState) { el('send').addEventListener('click', e => this.click(e)); }
  open(from: number): void { if (this.from === from) return this.close(); this.from = from; this.to = null; this.goods = empty(); this.sig = ''; el('auto').hidden = true; this.update(); }
  close(): void { this.from = null; el('send').hidden = true; }
  /** Seconds a cart needs for the way, by the lie of the land. Roads make it shorter. */
  private seconds(a: Building, b: Building): number | null { const w = this.loop.sim.world, way = footway(w, (a.ty + 2) * w.size + a.tx + 2, (b.ty + 2) * w.size + b.tx + 2); return way === null ? null : cartSeconds(way); }
  private click(e: Event): void {
    const b = (e.target as HTMLElement).closest('button'); if (!b || this.from === null) return; const { k, r, n } = b.dataset, store = getBuilding(this.loop.sim.world, this.from)?.town?.store; if (!store) return;
    if (k === 'close') return this.close(); if (k === 'to') this.to = Number(n);
    if (k === 'more' || k === 'less' || k === 'all') { const q = r as ResourceKind, room = CART.load * CART.most - sum(this.goods) + this.goods[q]; this.goods[q] = Math.max(0, Math.min(store[q], room, k === 'all' ? Infinity : this.goods[q] + (k === 'more' ? STEP : -STEP))); }
    if (k === 'go' && this.to !== null && sum(this.goods)) { this.c.send({ type: 'send', from: this.from, to: this.to, goods: { ...this.goods } }); return this.close(); }
    this.update();
  }
  update(): void {
    const w = this.loop.sim.world, box = el('send'), a = this.from === null ? null : getBuilding(w, this.from), others = a ? [...forums(w, this.c.me)].filter(b => b !== a) : []; if (!a?.town || a.owner !== this.c.me || !others.length) return this.close();
    box.hidden = false; if (!others.some(b => b.id === this.to)) this.to = others.length === 1 ? others[0]!.id : null; const { store } = a.town, all = sum(this.goods); for (const r of RESOURCES) this.goods[r] = Math.min(this.goods[r], store[r]);
    const sig = JSON.stringify([this.from, this.to, this.goods, others.map(b => b.id), store]); if (sig === this.sig) return; this.sig = sig; const old = document.activeElement as HTMLElement | null, focus = old && box.contains(old) ? JSON.stringify(old.dataset) : null, carts = Math.ceil(all / CART.load);
    box.innerHTML = `<div class="hd"><h2>Send from ${placeName(a.town.place)}</h2><button data-k="close">Close</button></div>` + others.map(b => { const s = this.seconds(a, b); return `<button class="to" data-k="to" data-n="${b.id}" aria-pressed="${b.id === this.to}"><b>${placeName(b.town!.place)}</b><small>${s === null ? 'no way by land' : `about ${clock(s)}`}</small></button>`; }).join('') +
      RESOURCES.map(r => `<div class="st">${GLYPH[r]}<span><b>${this.goods[r]}</b><small>of ${store[r]} ${r}</small></span><button data-k="less" data-r="${r}" aria-label="Less ${r}">−${STEP}</button><button data-k="more" data-r="${r}" aria-label="More ${r}">+${STEP}</button><button data-k="all" data-r="${r}" aria-label="All ${r}">All</button></div>`).join('') +
      `<button class="hot big" data-k="go"${all && this.to !== null ? '' : ' disabled'}>${this.to === null ? 'Choose a town' : all ? `Send ${carts} cart${carts > 1 ? 's' : ''}` : 'Choose goods'}</button><p>A cart holds ${CART.load}. It is faster on roads, and enemies can take it.</p>`;
    if (focus) [...box.querySelectorAll<HTMLElement>('button')].find(b => JSON.stringify(b.dataset) === focus)?.focus();
  }
}
