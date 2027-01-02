import { deal, goldFor, priceOf, WARES } from '../sim/market';
import { ABOARD, BUILDINGS, ERAS, FARM, FOUNDING, GREAT, HEALING, MARKET, MEAL_TICKS, NODES, TECHS, UNITS } from '../sim/data';
import { RESOURCES, TICK_RATE, type Building, type BuildingType, type Cost, type ResourceKind, type Stock, type Tactic, type Unit, type UnitType, type World } from '../sim/types';
import { barredGreat, rivalOf } from '../sim/great';
import { eraNeeds, needText, nextEra, unearned, type Need } from '../sim/eras';
import { buildCost, buildingDamage, canTrain, buildTicks, eraOf, greatEra, isTech, knows, levelOf, maxHp, maxUnitHp, queueCost, queueTicks, spreadOf, techCost, techsAt, trainsAt, tierOf, unitArmor, unitDamage } from '../sim/upgrades';
import { sideName } from '../sim/europe';
import { defenders } from '../sim/systems/seafight';
import { dockOf, roomOn } from '../sim/systems/ships';
import { inSupply } from '../sim/systems/supply';
import { canAfford, forums, missing, placeName, storeAt, townAt, townOf } from '../sim/towns';
import { afloat, bears, buildings, fights, getBuilding, inCover, inTruce, population, tileOf, units, warship } from '../sim/world';
import { icon } from '../render/icons';
import { seasonAt } from '../render/season';
import type { Loop } from './loop';
import { BattleHud } from './battleHud';
import { GLYPH } from './glyphs';
import { Guide } from './guide';
import type { MovePanel } from './movePanel';
import type { TradeRoute } from './realm';
import { fare, waryUntil } from '../sim/systems/trade';
import { isRun, myUnits, say, selected, type ClientState } from './state';

const PEOPLE = '<svg viewBox="0 0 20 20"><circle cx="10" cy="6" r="4" fill="#eab98f"/><path d="M3 19q0-9 7-9t7 9z" fill="#d8474f"/></svg>';
/** Nobody trains these by themselves. */
const alone = (t: UnitType): boolean => UNITS[t].sea === true || t === 'trader';
const BUILD: readonly BuildingType[] = ['house', 'farm', 'mill', 'lumberCamp', 'miningCamp', 'barracks', 'wall', 'gate', 'tower', 'townCenter', 'road', 'harbor'], /** Only in the living Europe, on a page of their own. */ MORE: readonly BuildingType[] = ['stable', 'workshop', 'temple', 'market'], KEYS = ['Q', 'E', 'R', 'T', 'G', 'X', 'C', 'V', 'B', 'F', 'Z', 'U', 'J', 'K', 'L'];
/** Goods that one click brings on board. */
const LOAD = 250;
interface Action { key: string; name: string; hint: string; cost: Cost | null; level: number; icon: HTMLCanvasElement | null; /** Has the era behind this button still to be earned? */ early?: () => boolean; active: () => boolean; run: () => void; unit?: UnitType; /** Goods and gold that would change hands, worked out anew all the time. `short` if the store has too little. */ gold?: () => { goods: number; gold: number; short: boolean } }
/** Ending prep takes two clicks, because it cannot be taken back. */
let armed = -Infinity;
function disarm(): void { armed = -Infinity; el('ready').textContent = 'Skip prep'; }
export function confirmSkip(): boolean { if (performance.now() - armed < 4000) { disarm(); return true; } armed = performance.now(); el('ready').textContent = 'Click again to skip'; setTimeout(() => { if (performance.now() - armed >= 3900) disarm(); }, 4000); return false; }
const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

/** Who is on a ship, and how much room is left. */
function crew(w: World, s: Unit): string {
  const n = new Map<UnitType, number>(); for (const u of s.aboard ?? []) n.set(u.type, (n.get(u.type) ?? 0) + 1); const free = Math.floor(roomOn(w, s) / ABOARD.each);
  return `${[...n].map(([t, k]) => `${k} ${UNITS[t].name}`).join(', ') || 'nobody'}. Room for ${free} more people or ${roomOn(w, s)} goods`;
}
/** Buildings whose people are trained by themselves. */
const HALLS: readonly BuildingType[] = ['townCenter', 'barracks', 'stable', 'workshop', 'temple'];
/** Great buildings on the second page: those to choose from now, and the two of the next era. What is chosen and stands is gone from the list. */
const greats = (w: World, me: number): BuildingType[] => Object.values(GREAT).flat().filter(t => BUILDINGS[t].level <= Math.min(w.maxEra, w.players[me]!.level + 1) && barredGreat(w, me, t) === null);
/** Villagers one click adds to the auto-train goal or takes from it. */
const stepOf = (n: number): number => (n >= 200 ? 25 : n >= 50 ? 10 : 5);

/** DOM overlay. Rebuilds buttons only when the selection's shape changes, so clicks never land on a vanished node. */
export class Hud {
  private signature = ''; /** Second page of the build menu. */ private more = false; private actions: Action[] = []; private readonly guide = new Guide(); readonly battle: BattleHud;
  /** `middle` is the tile in the middle of the screen. */
  /** The routes of your Traders. */ routes: () => readonly TradeRoute[] = () => [];
  /** Food a minute for a town of the living Europe, once it is known. */ eaten: (town: number) => number | null = () => null;
  constructor(private readonly loop: Loop, private readonly c: ClientState, private readonly middle: () => [number, number], nextTown: () => void, private readonly carts: MovePanel) {
    this.battle = new BattleHud(loop, c);
    el('stock').innerHTML = `<button id="s-town" title="This town pays. Click for the next one (H)" hidden></button>` + RESOURCES.map(r => `<span class="rs" title="${r}">${GLYPH[r]}<b id="s-${r}"></b>${r === 'food' ? '<small id="s-eat" title="Eaten by soldiers out of supply"></small>' : ''}</span>`).join('') + `<span class="rs" title="Population">${PEOPLE}<b id="s-pop"></b></span>`;
    el('s-town').addEventListener('click', nextTown);
    el('card').addEventListener('contextmenu', e => { const b = (e.target as HTMLElement).closest('button'), a = b && this.actions[Number(b.dataset['i'])]; e.preventDefault(); if (a?.unit) this.toggleAuto(a.unit); });
    el('auto').addEventListener('click', e => this.autoClick(e)); el('autobtn').addEventListener('click', () => this.openAuto());
    el('card').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (b?.dataset['i']) { this.actions[Number(b.dataset['i'])]?.run(); b.blur(); } });
  }
  reset(): void { this.battle.reset(); this.signature = ''; this.autoSig = ''; el('auto').hidden = true; this.carts.close(); }
  /** Where something would be paid for right now: at what is selected, or in the middle of the screen. */
  private spot(): [number, number] { const { c } = this, f = selected(c, this.loop.sim.world)[0]; return f && f.kind !== 'node' && f.owner === c.me ? (f.kind === 'unit' ? [tileOf(f.x), tileOf(f.y)] : [f.tx + (f.size >> 1), f.ty + (f.size >> 1)]) : this.middle(); }
  private town(): Building | null { const w = this.loop.sim.world; return w.europe ? townAt(w, this.c.me, ...this.spot()) : null; }
  private store(): Stock { return storeAt(this.loop.sim.world, this.c.me, ...this.spot()); }
  private autoSig = '';
  openAuto(): void { this.carts.close(); el('auto').hidden = !el('auto').hidden; this.autoSig = ''; this.drawAuto(); }
  private toggleAuto(unit: UnitType): void { this.c.send({ type: 'auto', unit, on: !this.loop.sim.world.players[this.c.me].auto.units.includes(unit) }); }
  private autoClick(e: Event): void {
    const b = (e.target as HTMLElement).closest('button'); if (!b) return; const a = this.loop.sim.world.players[this.c.me].auto, k = b.dataset['k'];
    if (k === 'close') el('auto').hidden = true; else if (k === 'off') a.units.forEach(unit => this.c.send({ type: 'auto', unit, on: false }));
    else if (k === 'more' || k === 'less') this.c.send({ type: 'autoRules', villagers: a.villagers + (k === 'more' ? 1 : -1) * stepOf(a.villagers), saving: a.saving }); else if (k === 'save') this.c.send({ type: 'autoRules', villagers: a.villagers, saving: !a.saving }); else if (k) this.toggleAuto(k as UnitType);
  }
  /** One switch per unit for the whole town, so nothing has to be set building by building. */
  private drawAuto(): void {
    const w = this.loop.sim.world, me = this.c.me, a = w.players[me].auto, n = a.units.length; el('autobtn').textContent = n ? `Auto-train ${n}` : 'Auto-train'; el('autobtn').classList.toggle('act', n > 0); if (el('auto').hidden) return;
    const own = [...units(w, me)], list = HALLS.filter(h => w.europe || !BUILDINGS[h].europe).flatMap(h => trainsAt(w, h)).filter(t => canTrain(w, me, t)), stands = (h: BuildingType): boolean => [...buildings(w, me)].some(b => b.complete && b.type === h), sites = HALLS.filter(stands), hall = (t: UnitType): BuildingType => HALLS.find(h => trainsAt(w, h).includes(t))!, sig = JSON.stringify([a, w.players[me].level, list.map(t => own.filter(u => u.type === t).length), sites]);
    if (sig === this.autoSig) return; this.autoSig = sig; const box = el('auto'), focus = (document.activeElement as HTMLElement | null)?.dataset['k'];
    const sw = (k: string, label: string, note: string, on: boolean, t?: UnitType): string => `<button data-k="${k}" class="sw${on ? ' on' : ''}" role="switch" aria-checked="${on}"${t ? ` data-t="${t}"` : ''}><span><b>${label}</b><small>${note}</small></span><i></i></button>`;
    box.innerHTML = `<div class="hd"><h2>Auto-train</h2><button data-k="close" aria-label="Close">Close</button></div>` + list.map(t => sw(t, UNITS[t].name, t === 'villager' ? `${own.filter(u => u.type === t).length} of ${a.villagers}` : sites.includes(hall(t)) ? `You have ${own.filter(u => u.type === t).length}` : `Needs a ${BUILDINGS[hall(t)].name}`, a.units.includes(t), t)).join('') + `<div class="st"><span>Stop at ${a.villagers} villagers</span><button data-k="less" aria-label="Fewer villagers">−${stepOf(a.villagers)}</button><button data-k="more" aria-label="More villagers">+${stepOf(a.villagers)}</button></div>` + sw('save', 'Save for the next era', 'Soldiers wait until you can still afford it', a.saving) + `<p>${!sites.includes('barracks') && !w.europe ? 'Soldiers need a Castra first.' : `${w.europe ? 'All your towns follow' : 'Every Castra follows'} this, new ones too. Turn on several soldiers for an even mix.${w.europe ? ` Healers are trained until there is one for every ${HEALING.per} soldiers.` : ''}`}</p>${n ? '<button data-k="off" class="big">Turn all off</button>' : ''}`;
    box.querySelectorAll<HTMLElement>('[data-t]').forEach(b => b.prepend(icon(b.dataset['t'] as UnitType, w.players[me].level - 1))); if (focus) box.querySelector<HTMLElement>(`[data-k="${focus}"]`)?.focus();
  }
  hotkey(letter: string): boolean { if (this.loop.sim.world.battle) return this.battle.hotkey(letter); const a = this.actions.find(a => a.key === letter); a?.run(); return !!a; }
  update(): void {
    const battle = this.loop.sim.world.battle !== null; el('armies').hidden = !battle; el('stock').hidden = battle; for (const id of ['idle', 'autobtn']) el(id).hidden = battle;
    el('map').hidden = !this.loop.sim.world.europe; el('map').classList.toggle('act', this.c.empire); el('pause').classList.toggle('hot', this.c.paused);
    if (battle) { for (const id of ['truce', 'guide', 'auto', 'send']) el(id).hidden = true; return this.battle.update(); }
    const { c } = this, w = this.loop.sim.world, p = w.players[c.me], pop = population(w, c.me);
    const town = this.town(), stock = this.store(), tb = el('s-town'), many = w.europe ? [...forums(w, c.me)] : []; tb.hidden = !town; if (town) { const label = placeName(town.town!.place) + (many.length > 1 ? ` ${many.indexOf(town) + 1}/${many.length}` : ''); if (tb.textContent !== label) tb.textContent = label; }
    for (const r of RESOURCES) el(`s-${r}`).textContent = String(stock[r]);
    const away = [...units(w, c.me)].filter(u => !inSupply(w, u)), starving = away.some(u => u.hungry) || (away.length > 0 && !w.europe && stock.food === 0); const food = town ? this.eaten(town.id) : null; el('s-eat').textContent = w.europe ? (food ? `${food > 0 ? '+' : '−'}${Math.abs(food)}/min` : '') : away.length ? `−${Math.round((away.length * 60 * TICK_RATE) / MEAL_TICKS)}/min` : ''; el('s-food').classList.toggle('low', starving);
    const po = el('s-pop'); po.textContent = `${pop.used}/${pop.cap}`; po.classList.toggle('low', pop.used >= pop.cap);
    const s = Math.floor(w.tick / TICK_RATE); el('clock').textContent = `${ERAS[p.level - 1]}, ${c.look !== 'summer' ? `${seasonAt(w.tick).name.toLowerCase()}, ` : w.europe ? `${seasonAt(w.tick).name.toLowerCase()} at sea, ` : ''}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    const left = Math.ceil((w.truceUntil - w.tick) / TICK_RATE); const foe = w.europe ? null : w.players[c.me === 0 ? 1 : 0]!.ai, prep = inTruce(w), band = c.me === 0 ? w.europe?.warband.band : null, fleet = c.me === 0 && w.europe?.punic?.venture?.sent === false ? w.europe.punic.venture : null, sails = fleet !== null && (!band || band.leave <= w.tick || fleet.leave < band.leave), raid = sails ? Math.ceil((fleet.leave - w.tick) / TICK_RATE) : band ? Math.ceil((band.leave - w.tick) / TICK_RATE) : foe && foe.waves === 0 ? Math.ceil((foe.nextWave - w.tick) / TICK_RATE) : 0;
    // Shown in real seconds, so it stays honest at 2x and 4x speed.
    const secs = Math.ceil((prep ? left : raid) / c.speed); el('truce').hidden = secs <= 0; el('what').textContent = prep ? 'Prep time, no fighting' : sails ? `Carthage sails ${fleet.kind === 'raid' ? 'against your ships' : 'to land an army'} near ${placeName(fleet.place)} in` : band ? 'Gauls set out over the Alps in' : 'No raid for at least'; el('ready').hidden = !prep; if (secs > 0) el('left').textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`; if (!prep) disarm();
    const idle = [...units(w, c.me)].filter(u => u.type === 'villager' && u.state === 'idle').length, ib = el('idle'); ib.textContent = `Idle ${idle}`; ib.classList.toggle('hot', idle > 0);
    const toast = el('toast'), shown = performance.now() < c.messageUntil; toast.textContent = shown ? c.message : ''; toast.classList.toggle('there', shown && c.place !== null);
    const tip = this.guide.current(this.loop.sim, c.me), gb = el('guide'); gb.hidden = c.debug || c.empire || !tip; if (tip && gb.dataset['t'] !== tip.title + tip.text) { gb.dataset['t'] = tip.title + tip.text; gb.innerHTML = `<b>${tip.title}</b><p>${tip.text}</p>`; }
    this.drawAuto();
    c.selection = c.selection.filter(i => w.entities.has(i));
    const sel = selected(c, w), f = sel[0], sig = `${this.more}/${this.more ? greats(w, c.me).join() : ''}/${w.europe?.great.map(g => g.id).join() ?? ''}/${many.length}/${p.level}/${p.techs.length}/${[...buildings(w, c.me)].flatMap(b => b.queue).filter(q => isTech(q.type)).length}/` + sel.map(e => e.id + (e.kind === 'building' ? `${e.complete}${e.queue.map(q => q.type)}` : e.kind === 'unit' && afloat(e) ? `${!!e.aboard}${!!e.load}${dockOf(w, e) !== null}` : '')).join();
    if (!sel.some(e => e.kind === 'unit' && e.type === 'villager') && this.more) this.more = false; if (sig !== this.signature) { this.signature = sig; this.rebuild(); }
    this.checklist();
    if (f) {
      const hp = el('hp'), t = el('hpText');
      if (f.kind === 'node') { hp.style.width = `${(f.amount / NODES[f.type].amount) * 100}%`; t.textContent = `${f.amount} ${NODES[f.type].resource} left`; }
      else { const max = f.kind === 'unit' ? maxUnitHp(w, f) : maxHp(w, f); hp.style.width = `${(f.hp / max) * 100}%`; t.textContent = f.kind === 'building' && f.complete && f.owner === c.me && greatEra(f.type) ? `${f.hp} of ${max} health. ${BUILDINGS[f.type].blurb}` : f.kind === 'unit' ? `${Math.max(0, f.hp)} of ${max} health${!fights(f) ? '' : `, ${f.type === 'ram' ? unitDamage(w, f, true) : unitDamage(w, f, false)} attack, ${unitArmor(w, f)} armor`}, ${f.shield ? 'shield wall, ' : ''}${inCover(w, f) ? 'stronger among trees, ' : ''}${f.type === 'trader' && f.owner === c.me ? this.trip(f) : f.state}${f.carry ? `, carrying ${f.carry.amount} ${f.carry.resource}` : ''}${warship(f) ? `, ${UNITS[f.type].attack} ramming, ${defenders(f)} of ${UNITS[f.type].marines} marines${f.order?.kind === 'patrol' ? ', on patrol' : f.order?.kind === 'escort' ? ', escorting' : ''}` : ''}${UNITS[f.type].hold ? `. On board: ${crew(w, f)}` : ''}${f.load && f.type !== 'trader' ? `. Carries ${RESOURCES.filter(r => f.load![r]).map(r => `${f.load![r]} ${r}`).join(', ')}` : ''}${f.owner !== c.me || inSupply(w, f) ? '' : f.hungry ? '. Hungry: 20% weaker and slower' : '. Out of supply: eats 1 food every 15 seconds'}` : f.complete ? `${f.hp} of ${max} health${buildingDamage(w, f) ? `, ${buildingDamage(w, f)} attack` : ''}${f.type === 'farm' && f.owner === c.me ? `, ${[...units(w, c.me)].filter(u => (u.order?.kind === 'gather' && u.order.target === f.id) || (u.order?.kind === 'return' && u.order.resume === f.id)).length} of ${FARM.workers} villagers farming` : ''}${f.type === 'market' && f.owner === c.me ? `. ${WARES.map(r => `${r[0]!.toUpperCase()}${r.slice(1)} at ${Math.round((priceOf(w, c.me, r) * 100) / MARKET.normal)}%`).join(', ')} of the usual price${this.routes().filter(r => r.home === f).map(r => `. ${r.traders} Trader${r.traders > 1 ? 's' : ''} to ${r.to ? placeName(r.to.town!.place) : 'another town'}: ${r.rate} gold a minute`).join('')}` : ''}` : `Under construction, ${Math.floor((f.built / buildTicks(w, f.owner, f.type)) * 100)}%`; }
      const q = document.getElementById('qp'); if (q && f.kind === 'building' && f.queue[0]) q.textContent = !isTech(f.queue[0].type) && pop.used >= pop.cap && f.queue[0].progress >= queueTicks(w, c.me, f.queue[0].type) ? 'No room' : `${Math.floor((f.queue[0].progress / queueTicks(w, c.me, f.queue[0].type)) * 100)}%`;
    }
    el('card').childNodes.forEach((n, i) => { const a = this.actions[i], b = n as HTMLElement; if (!a) return; if (a.gold) { const { goods, gold, short } = a.gold(); for (const [k, n] of [['n', goods], ['g', gold]] as const) { const at = b.querySelector<HTMLElement>(`[data-${k}]`)!; if (at.textContent !== String(n)) at.textContent = String(n); } b.classList.toggle('dis', short); return; } b.classList.toggle('dis', a.level > p.level || !!a.early?.() || (!!a.cost && !canAfford(stock, a.cost))); b.classList.toggle('act', a.active()); if (a.unit) b.classList.toggle('auto', a.active()); b.querySelectorAll<HTMLElement>('[data-r]').forEach(s => s.classList.toggle('no', stock[s.dataset['r'] as ResourceKind] < Number(s.dataset['v']))); });
  }
  /** What the next era still asks for. Nothing while it is under way. */
  private needs(): Need[] { const w = this.loop.sim.world, me = this.c.me, era = nextEra(w, me); return era && ![...buildings(w, me)].some(b => b.queue.some(q => q.type === `era${era}`)) ? eraNeeds(w, me, era) : []; }
  /** The lines of the checklist change in place, like all numbers that move by themselves. */
  private checklist(): void {
    const lines = document.querySelectorAll<HTMLElement>('#card .needs li'); if (!lines.length) return;
    this.needs().forEach((n, i) => { const li = lines[i]; if (!li) return; const text = n.kind === 'great' ? 'A great building, any of them' : n.kind === 'building' ? needText(n) : `${needText(n)}: ${n.have.people} ${n.have.people === 1 ? 'person' : 'people'}, ${n.have.towns} ${n.have.towns === 1 ? 'town' : 'towns'}`; if (li.textContent !== text) li.textContent = text; li.classList.toggle('met', n.met); li.setAttribute('aria-label', `${text}, ${n.met ? 'done' : 'missing'}`); });
  }
  private rebuild(): void {
    const { c } = this, w = this.loop.sim.world, sel = selected(c, w), f = sel[0], info = el('info'), card = el('card'); this.actions = this.list(); card.innerHTML = '';
    this.actions.forEach((a, i) => { const b = document.createElement('button'); b.dataset['i'] = String(i); b.title = a.hint; if (a.icon) b.append(a.icon); b.insertAdjacentHTML('beforeend', `<span><b>${a.name}</b>${a.level > w.players[c.me].level ? `<span class="cost lock">${ERAS[a.level - 1]}</span>` : a.gold ? `<span class="cost"><span><span data-n></span>&nbsp;for</span><span>${GLYPH.gold}<span data-g></span></span></span>` : a.cost ? `<span class="cost">${RESOURCES.filter(r => a.cost![r]).map(r => `<span data-r="${r}" data-v="${a.cost![r]}">${GLYPH[r]}${a.cost![r]}</span>`).join('')}</span>` : ''}</span>${a.key ? `<kbd>${a.key}</kbd>` : ''}`); card.append(b); });
    if (f?.kind === 'building' && f.type === 'townCenter' && f.complete && f.owner === c.me && this.needs().length) card.insertAdjacentHTML('beforeend', `<div class="needs"><b>${ERAS[w.players[c.me].level]} needs</b><ul>${this.needs().map(() => '<li></li>').join('')}</ul></div>`);
    if (!f) { info.innerHTML = '<h2>Nothing selected</h2><p>Click a villager or building, or drag a box around units.</p>'; return; }
    const label = f.kind === 'unit' ? UNITS[f.type].name : f.kind === 'building' ? (f.type === 'wall' && tierOf(w, 'wall', f.owner) ? 'Tufa Wall' : BUILDINGS[f.type].name) : NODES[f.type].name;
    info.innerHTML = `<h2>${sel.length > 1 ? `${sel.length} units, first is ${label}` : `${f.kind !== 'node' && f.owner !== c.me ? `${sideName(w, f.owner)}${w.europe ? ':' : ''} ` : ''}${label}${f.kind === 'building' && f.town ? ` of ${placeName(f.town.place)}` : ''}`}</h2><div class="bar"><i id="hp"></i></div><p id="hpText"></p>${f.kind === 'building' && f.complete && f.owner === c.me && (trainsAt(w, f.type).length || f.type === 'market') ? `<div class="batch" role="group" aria-label="${f.type === 'market' ? 'How many' : 'Train'} at once"><span>${f.type === 'market' ? 'At once' : 'Train'}</span>${[1, 5, 10].map(n => `<button data-n="${n}" aria-pressed="${c.batch === n}">${n}</button>`).join('')}</div>` : ''}<div class="q"></div>`;
    info.querySelectorAll<HTMLElement>('.batch button').forEach(b => { b.onclick = () => { c.batch = Number(b.dataset['n']); info.querySelectorAll('.batch button').forEach(o => o.setAttribute('aria-pressed', String(o === b))); b.blur(); }; });
    // People of one kind waiting in a row share a button. It takes the last of them out.
    if (f.kind === 'building' && f.owner === c.me) f.queue.forEach((q, first) => { if (first && f.queue[first - 1]!.type === q.type) return; let index = first; while (f.queue[index + 1]?.type === q.type) index++; const many = index - first + 1, b = document.createElement('button'); b.title = many > 1 ? 'Cancel one and refund' : 'Cancel and refund'; b.append(icon(q.type, w.players[c.me].level - 1)); if (many > 1) b.insertAdjacentHTML('beforeend', `<b>×${many}</b>`); if (!first) b.insertAdjacentHTML('beforeend', '<span id="qp"></span>'); b.onclick = () => c.send({ type: 'cancel', building: f.id, index }); info.lastElementChild!.append(b); });
  }
  /** Goods in steps of `LOAD`, while a ship lies at a harbor. */
  private shipActions(us: readonly Unit[]): Action[] {
    const { c } = this, w = this.loop.sim.world, base = { cost: null, level: 1, active: (): boolean => false }, out: Action[] = [], s = us[0]!, dock = us.length === 1 && !!UNITS[s.type].hold && dockOf(w, s) !== null, war = us.filter(warship);
    if (us.some(u => u.aboard)) out.push({ ...base, key: 'F', name: 'Land, ready to fight', hint: 'Then click a shore. A right-click lands them without looking for a fight.', icon: null, active: () => c.attackMove, run: () => { c.attackMove = !c.attackMove; if (c.attackMove) say(c, 'Click where they should land'); } });
    if (war.length) {
      const all = (): Unit[] => myUnits(c, w).filter(warship), told = (t: Tactic): boolean => { const s = all(); return s.length > 0 && s.every(u => u.tactic === t); }, tell = (t: Tactic): void => c.send({ type: 'tactic', units: all().map(u => u.id), tactic: told(t) ? null : t });
      if (!us.some(u => u.aboard)) out.push({ ...base, key: 'F', name: 'Sail and fight', hint: 'Then click the sea. They fight every enemy ship on the way.', icon: null, active: () => c.attackMove, run: () => { c.attackMove = !c.attackMove; c.patrol = false; } });
      out.push({ ...base, key: 'V', name: 'Patrol', hint: 'Then click the sea. They sail to and fro between here and there, and fight whoever comes close.', icon: null, active: () => c.patrol, run: () => { c.patrol = !c.patrol; c.attackMove = false; if (c.patrol) say(c, 'Click the other end of the patrol'); } });
      out.push({ ...base, key: 'Q', name: 'Always ram', hint: `Three times the damage from the side or behind. Sinks a ship with everything on it. Without this or the other button, captains board whoever has less than half as many men and ram the rest.`, icon: null, active: () => told('ram'), run: () => tell('ram') });
      out.push({ ...base, key: 'E', name: 'Always board', hint: 'Lie alongside and fight man against man. Whoever has men left takes both ships, with their goods. Soldiers on board fight too.', icon: null, active: () => told('board'), run: () => tell('board') });
    }
    if (dock) RESOURCES.forEach((r, i) => out.push({ ...base, key: KEYS[i]!, name: `Load ${r}`, hint: `Up to ${LOAD} from the town of this harbor`, icon: null, run: () => { const have = Math.min(LOAD, this.store()[r], roomOn(w, s)); if (have <= 0) return say(c, roomOn(w, s) <= 0 ? 'No room left on board' : `No ${r} in this town`); c.send({ type: 'stow', ship: s.id, goods: { [r]: have } }); } }));
    if (dock && s.load) out.push({ ...base, key: 'X', name: 'Unload goods', hint: 'Into the store of the town of this harbor', icon: null, run: () => c.send({ type: 'unstow', ship: s.id }) });
    out.push({ ...base, key: 'C', name: 'Stop', hint: war.length ? 'Right-click the sea to sail there and stand guard, an enemy ship to attack it, or a Transport of yours to escort it.' : 'Right-click the sea to sail, or a shore to land. Chosen people board with a right-click on the ship.', icon: null, run: () => c.send({ type: 'stop', units: myUnits(c, w).map(u => u.id) }) }); return out;
  }
  /** Buttons for selling and buying at a Market. */
  private stall(out: Action[], f: Building): void {
    const { c } = this, w = this.loop.sim.world; for (const buy of [false, true]) for (const r of WARES) out.push({
      key: KEYS[out.length]!, name: `${buy ? 'Buy' : 'Sell'} ${r}`, hint: buy ? `Pays gold for ${r}. The price rises with every ${MARKET.lot} and recovers in time.` : `Gives ${r} for gold. The price falls with every ${MARKET.lot} and recovers in time.`, cost: null, level: 1, icon: icon(({ food: 'berries', wood: 'tree', stone: 'stoneOutcrop' } as const)[r], 0), active: () => false,
      gold: () => { const d = deal(w, c.me, this.store(), r, c.batch, buy); return d.lots ? { goods: d.lots * MARKET.lot, gold: d.gold, short: false } : { goods: MARKET.lot, gold: goldFor(priceOf(w, c.me, r), buy, spreadOf(w, c.me)), short: true }; }, run: () => c.send({ type: 'swap', market: f.id, ware: r, lots: c.batch, buy }),
    });
  }
  /** What a Trader is doing. */
  private trip(u: Unit): string {
    const w = this.loop.sim.world, o = u.order, name = (id: number): string => { const b = getBuilding(w, id), t = b && townOf(w, b); return t?.town ? placeName(t.town.place) : 'another town'; }; if (o?.kind !== 'trade') return `${o ? 'on the way' : 'without a route'}${u.load ? `, with ${u.load.gold} gold` : ''}`;
    const home = getBuilding(w, o.home), away = getBuilding(w, o.away); if (u.state === 'idle') return `waits another ${Math.max(1, Math.ceil((waryUntil(w, away) - w.tick) / TICK_RATE))} seconds, because a Trader was struck down on the way`; return u.load ? `brings ${u.load.gold} gold home to ${name(o.home)}` : `trades with ${name(o.away)} for ${name(o.home)}${home && away ? `, ${fare(w, home, away)} gold each time` : ''}`;
  }
  private list(): Action[] {
    const { c } = this, w = this.loop.sim.world, us = myUnits(c, w), f = selected(c, w)[0], none = (): boolean => false;
    const era = w.players[c.me].level - 1, name = (t: BuildingType): string => (t === 'wall' && tierOf(w, 'wall', c.me) ? 'Tufa Wall' : t === 'honos' ? 'Honor and Virtue' : BUILDINGS[t].name); // The full name is too long for a button.
    if (us.some(u => u.type === 'villager')) return [...(this.more && w.europe ? [...MORE, ...greats(w, c.me)] : BUILD.filter(t => !BUILDINGS[t].europe || w.europe)).map((t, i) => ({
      key: KEYS[i]!, name: name(t), hint: w.europe && t === 'townCenter' ? `Founds a new town with a store of its own, at least ${FOUNDING.apart} tiles from any other Forum. The closest town pays.` : greatEra(t) ? `${BUILDINGS[t].blurb} ${w.europe!.great.some(g => g.type === t) ? 'You chose it, so you can build it again.' : `A great building: one for your whole empire. You can have this or the ${BUILDINGS[rivalOf(t)].name}, not both.`}` : BUILDINGS[t].blurb, cost: buildCost(w, c.me, t), level: levelOf(w, t), icon: icon(t, tierOf(w, t, c.me)), active: () => c.placing === t,
      run: () => {
        if (levelOf(w, t) > w.players[c.me].level) return say(c, levelOf(w, t) > w.maxEra ? 'Not available in this match' : `Advance to the ${ERAS[levelOf(w, t) - 1]} era at the Forum first`);
        const lack = missing(this.store(), buildCost(w, c.me, t)); if (lack) return say(c, `Not enough ${lack}`);
        c.placing = c.placing === t ? null : t; c.wallFrom = null; c.attackMove = c.patrol = false; if (isRun(c.placing)) say(c, 'Drag to draw a line. Right-click when done.'); if (c.placing && greatEra(c.placing) && !w.europe!.great.some(g => g.type === c.placing)) say(c, `This or the ${BUILDINGS[rivalOf(c.placing)].name}. Once it stands, the choice is final`); if (c.placing === 'gate') say(c, 'Click a fence piece or open ground'); if (c.placing === 'harbor') say(c, 'Click flat ground on the shore of the open sea'); if (c.placing === 'townCenter' && w.europe) say(c, `Click open ground at least ${FOUNDING.apart} tiles from any other Forum`);
      },
    })), ...(w.europe ? [{ key: 'J', name: this.more ? 'Back' : 'More buildings', hint: this.more ? 'The first page' : `${MORE.map(t => BUILDINGS[t].name).join(', ')}, great buildings`, cost: null, level: 1, icon: this.more ? null : icon('temple', Math.max(1, era)), active: none, run: () => { this.more = !this.more; c.placing = null; c.wallFrom = null; this.signature = ''; } }] : [])];
    const heavy = us.filter(u => UNITS[u.type].heavy), raised = (): boolean => { const h = myUnits(c, w).filter(u => UNITS[u.type].heavy); return h.length > 0 && h.every(u => u.shield); };
    if (us.length && us.every(afloat)) return this.shipActions(us);
    if (us.length && !us.some(bears)) return [{ key: 'G', name: 'Stop', hint: us.every(u => u.type === 'trader') ? 'Right-click a Market in another of your towns. They go to and fro by themselves and bring the gold to their own town.' : 'Right-click a Forum of yours to send the load there', cost: null, level: 1, icon: null, active: none, run: () => c.send({ type: 'stop', units: myUnits(c, w).map(u => u.id) }) }];
    if (us.length) return [{ key: 'F', name: us.every(u => u.type === 'healer') ? 'March and heal' : 'Attack-move', hint: us.every(u => u.type === 'healer') ? 'Then click a destination. They heal wounded soldiers on the way and wait while enemies are close. Right-click a wounded friend to send one there.' : 'Then click a destination', cost: null, level: 1, icon: null, active: () => c.attackMove, run: () => { c.attackMove = !c.attackMove; c.patrol = false; } }, { key: 'G', name: 'Stop', hint: 'Drop current orders', cost: null, level: 1, icon: null, active: none, run: () => c.send({ type: 'stop', units: myUnits(c, w).map(u => u.id) }) }, ...(heavy.length ? [{ key: 'X', name: 'Shield wall', hint: 'Missiles from the front do 30% damage, from behind 150%. Half speed, slower blows.', cost: null, level: 1, icon: icon('shieldWall', era), active: raised, run: () => c.send({ type: 'stance', units: myUnits(c, w).map(u => u.id), shield: !raised() }) }] : [])];
    if (f?.kind !== 'building' || f.owner !== c.me) return [];
    const out: Action[] = [];
    if (f.complete) {
      if (f.type === 'market') this.stall(out, f); for (const t of trainsAt(w, f.type)) if (knows(w, c.me, t) && UNITS[t].level <= Math.min(w.maxEra, era + 2)) out.push({ key: KEYS[out.length]!, name: UNITS[t].name, hint: `${UNITS[t].blurb}${alone(t) ? '' : ' Right-click to auto-train.'}`, cost: queueCost(w, c.me, t), level: UNITS[t].level, icon: icon(t, era), active: () => w.players[c.me].auto.units.includes(t), ...(alone(t) ? {} : { unit: t }), run: () => c.send({ type: 'train', building: f.id, unit: t, count: c.batch }) });
      const busy = new Set([...buildings(w, c.me)].flatMap(b => b.queue.map(q => q.type)));
      for (const t of techsAt(w, c.me, f.type)) if (!busy.has(t)) out.push({ key: KEYS[out.length]!, name: TECHS[t].name, hint: TECHS[t].blurb, cost: techCost(w, c.me, t), level: TECHS[t].level, icon: icon(t, era), active: none, ...(eraOf(t) ? { early: () => unearned(this.loop.sim.world, c.me, t) !== null } : {}), run: () => c.send({ type: 'research', building: f.id, tech: t }) });
    }
    if (f.town && f.complete && [...forums(w, c.me)].length > 1) out.push({ key: 'N', name: 'Move', hint: 'People and goods to another town', cost: null, level: 1, icon: icon('cart', era), active: () => this.carts.from === f.id, run: () => this.carts.open(f.id) });
    if (f.type !== 'townCenter' || !f.complete) out.push({ key: '', name: f.complete ? 'Demolish' : 'Cancel site', hint: f.complete ? (greatEra(f.type) ? 'No refund. What it does stops, and you can only build the same one again' : 'No refund') : 'Full refund', cost: null, level: 1, icon: null, active: none, run: () => c.send({ type: 'demolish', building: f.id }) });
    return out;
  }
}
