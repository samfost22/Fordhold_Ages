import { drawBattleMap } from '../render/battleMap';
import { icon } from '../render/icons';
import { BATTLES, beasts, harder, men, type FamousBattle } from '../sim/battles';
import { MEN, UNITS } from '../sim/data';
import type { SimConfig } from '../sim/sim';
import type { Difficulty, PlayerId, UnitType, World } from '../sim/types';
import { units } from '../sim/world';
import { loadMatch, staleMatch } from './library';

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
function make<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = ''): HTMLElementTagNameMap[K] { const e = document.createElement(tag); e.textContent = text; e.className = className; return e; }
const count = (n: number): string => n.toLocaleString('en-US');
/** The side a person plays: the one the computer does not. */
/** What the page says about the odds of a battle. It gives no side a bonus, so it says openly who has the harder day. */
export function chances(b: FamousBattle): string {
  const [r, e] = b.odds, hard = harder(b), won = `With the computer leading both armies equally well, ${b.sides[0]} won ${r} of ${r + e} games and ${b.sides[1]} ${e}.`;
  if (hard === null) return `${won} Either side can win this.`;
  return `${won} The harder side is ${b.sides[hard]}.${b.odds[hard] ? '' : ' The computer never found a way to win from there, so you would have to lead better than it does.'}`;
}
export const sideOf = (c: SimConfig): PlayerId => (c.battle && c.ai[0] && !c.ai[1] ? 1 : 0);
export const battleOf = (id: string | undefined): FamousBattle | undefined => BATTLES.find(b => b.field.id === id);
export const battleConfig = (b: FamousBattle, side: PlayerId, difficulty: Difficulty, seed: number): SimConfig => ({ seed, difficulty, ai: [side === 1, side === 0], battle: b.field });

/** What the end screen says: your result in men, and the real one beside it. */
export function outcome(w: World, side: PlayerId): { title: string; lead: string; rows: [string, string, string][] } | null {
  const b = battleOf(w.battle?.id); if (!b || w.winner === null) return null; const won = w.winner === side, foe = side ? 0 : 1, lost = (p: PlayerId): string => { const had = men(b.field, p), herd = beasts(b.field, p), dead = (t: boolean): number => { let n = 0; for (const u of units(w, p)) if (!!UNITS[u.type].beasts === t) n += UNITS[u.type].beasts ?? MEN; return (t ? herd : had) - n; }; return `${count(dead(false))} of ${count(had)}${herd ? `, ${dead(true)} of ${herd} elephants` : ''}`; };
  return { title: won ? 'Victory' : 'Defeat', lead: `${b.name}, ${b.date}. Victory goes to ${b.sides[w.winner]}${w.winner === b.winner ? ', as it really happened' : ', and history takes another course'}. The fight ends when an army breaks, so nobody is chased down here.`,
    rows: [['Lost', 'In your battle', 'In the real one'], [b.sides[side], lost(side), b.losses[side]], [b.sides[foe], lost(foe), b.losses[foe]]] };
}

/** The list of famous battles and what is known about each. Nothing here touches a running match. */
export class BattleScreen {
  private picked = BATTLES[0]!; private side: PlayerId = 0;
  constructor(go: { start(c: SimConfig): void; resume(): void; menu(): void; seed(): number }) {
    el('wmenu').onclick = () => { this.close(); go.menu(); }; el('wresume').onclick = () => { this.close(); go.resume(); };
    el('wstart').onclick = () => { this.close(); go.start(battleConfig(this.picked, this.side, Number(el<HTMLSelectElement>('wdiff').value) as Difficulty, go.seed())); };
    addEventListener('resize', () => { if (!el('wars').hidden) this.map(); });
  }
  open(): void {
    const m = loadMatch('battle'), b = battleOf(m?.config.battle?.id); el('wresume').hidden = !b;
    if (m && b) { this.picked = b; this.side = sideOf(m.config); el('wresume').textContent = `Continue ${b.name} as ${b.sides[this.side]} (${Math.floor(m.world.tick / 1200)} min)`; }
    el('wnote').textContent = staleMatch('battle') || (m && !b) ? 'Your unfinished battle is from an older version and cannot be continued.' : ''; el('wwarn').hidden = !b;
    el('wars').hidden = false; el('panel').hidden = true; this.draw();
  }
  close(): void { el('wars').hidden = true; }
  private map(): void { drawBattleMap(el<HTMLCanvasElement>('wmap'), this.picked.field, this.side); }
  private draw(): void {
    const b = this.picked, hard = harder(b), list = el('wlist'), sides = el('wsides'), box = el('wcard'); list.textContent = sides.textContent = box.textContent = '';
    for (const o of BATTLES) { const x = make('button'); x.append(make('b', o.name), make('small', o.date)); x.setAttribute('aria-pressed', String(o === b)); x.onclick = () => { this.picked = o; this.draw(); list.querySelectorAll('button')[BATTLES.indexOf(o)]?.focus(); }; list.append(x); }
    for (const p of [0, 1] as const) { const x = make('button'); x.append(make('b', b.sides[p]), make('small', `${count(men(b.field, p))} men${beasts(b.field, p) ? `, ${beasts(b.field, p)} elephants` : ''}`)); if (hard !== null) x.append(make('small', p === hard ? 'The harder side' : 'The easier side')); x.setAttribute('aria-pressed', String(p === this.side)); x.onclick = () => { this.side = p; this.draw(); sides.querySelectorAll('button')[p]?.focus(); }; sides.append(x); }
    el('wintro').textContent = `${b.place}. ${b.intro}`; el('wstart').textContent = `Fight as ${b.sides[this.side]}`;
    for (const p of [0, 1] as const) {
      const col = make('section'), rows = make('ul'), kinds = [...new Set(b.field.blocks.filter(o => o.owner === p).flatMap(o => o.ranks.map(r => r[0])))]; col.append(make('h3', b.sides[p]), make('p', `Led by ${b.leaders[p]}`));
      for (const t of kinds) { const li = make('li'), n = b.field.blocks.filter(o => o.owner === p).flatMap(o => o.ranks).filter(r => r[0] === t).reduce((s, r) => s + r[1], 0); li.append(icon(t as UnitType, 2, p), make('b', count(n * (UNITS[t].beasts ?? MEN))), make('span', UNITS[t].name)); rows.append(li); }
      col.append(rows, make('p', b.numbers[p], 'src')); box.append(col);
    }
    const real = make('section'), links = make('p', 'Sources: ', 'src'); b.sources.forEach((s, i) => { const a = make('a', s.name); a.href = s.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; links.append(i ? ', ' : '', a); });
    const told = make('details'); told.ontoggle = () => this.map(); told.append(make('summary', 'What really happened'), make('p', b.story), make('p', `${b.sides[0]}: ${b.losses[0]}. ${b.sides[1]}: ${b.losses[1]}.`)); real.append(make('h3', 'History'), told, make('p', `${b.assumed} How well each kind of soldier fights is our assumption too. The same soldier is equally strong in every battle, and nobody gets a bonus, so the day can end differently than it did.`, 'src'), links); real.append(make('h3', 'Your chances'), make('p', chances(b))); box.append(real); this.map();
  }
}
