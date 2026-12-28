import { icon } from '../render/icons';
import { TEAMS } from '../render/sprites';
import { MEN, UNITS } from '../sim/data';
import { HEADINGS } from '../sim/math';
import { filesOf, holdup, manner, musters } from '../sim/systems/blocks';
import { ONE, TICK_RATE, type Block, type PlayerId, type Unit, type UnitType, type World } from '../sim/types';
import { unitArmor, unitDamage } from '../sim/upgrades';
import type { Loop } from './loop';
import { say, type ClientState } from './state';

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const add = <K extends keyof HTMLElementTagNameMap>(to: HTMLElement, tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); e.textContent = text; e.className = cls; to.append(e); return e; };
/** How many a group stands for: men, or the animals themselves if it has nobody else. */
export function people(us: Iterable<{ type: UnitType }>): string { let men = 0, beasts = 0; for (const u of us) { const b = UNITS[u.type].beasts; if (b) beasts += b; else men += MEN; } return (men || beasts).toLocaleString('en-US'); }
/** My blocks in the order of their numbers, as indices into Battle.blocks. */
export const mine = (w: World, me: PlayerId): number[] => w.battle!.blocks.flatMap((b, i) => (b.owner === me ? [i] : []));
/** How far a block goes when told to fall back, in tiles. */
const BACK = 7;

interface Deed { key: string; name: string; hint: string; run(): void; on(): boolean }
/** Bottom and top of the screen in a famous battle: two armies, my blocks, and the few orders a block takes. */
export class BattleHud {
  private sig = ''; private deeds: Deed[] = [];
  constructor(private readonly loop: Loop, private readonly c: ClientState) {
    const send = (type: 'halt'): void => { if (c.blocks.length) c.send({ type, blocks: [...c.blocks] }); };
    this.deeds = [
      { key: 'Q', name: 'Whole army', hint: 'Choose every block', on: () => c.blocks.length === this.living().length, run: () => { c.blocks = this.living(); } },
      { key: 'G', name: 'Hold', hint: 'Stay here and fight whoever comes close', on: () => false, run: () => send('halt') },
      { key: 'F', name: 'Fall back', hint: 'Step back slowly, facing the enemy', on: () => c.blocks.length > 0 && c.blocks.every(i => this.blocks()[i]!.mode === 'withdraw'), run: () => this.fallBack() },
      { key: 'X', name: 'Shield wall', hint: 'Missiles from the front do 30% damage, from behind 150%. Slower to march and to strike', on: () => this.walled(), run: () => { const shield = !this.walled(), units = this.chosen().filter(u => UNITS[u.type].heavy).map(u => u.id); if (units.length) c.send({ type: 'stance', units, shield }); else say(c, 'Only soldiers with large shields can do this'); } },
    ];
    el('card').addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (!b || !loop.sim.world.battle) return; if (b.dataset['deed']) this.deeds[Number(b.dataset['deed'])]!.run(); else if (b.dataset['block']) this.choose(Number(b.dataset['block']), (e as MouseEvent).shiftKey); b.blur(); });
  }
  reset(): void { this.sig = ''; }
  hotkey(letter: string): boolean { const d = this.deeds.find(d => d.key === letter); d?.run(); return !!d; }
  choose(i: number, more: boolean): void { const c = this.c; c.blocks = more ? (c.blocks.includes(i) ? c.blocks.filter(b => b !== i) : [...c.blocks, i]) : [i]; }
  private blocks(): Block[] { return this.loop.sim.world.battle!.blocks; }
  private living(): number[] { const w = this.loop.sim.world, all = musters(w); return mine(w, this.c.me).filter(i => all[i]!.length); }
  private chosen(): Unit[] { const all = musters(this.loop.sim.world); return this.c.blocks.flatMap(i => all[i] ?? []); }
  private walled(): boolean { const h = this.chosen().filter(u => UNITS[u.type].heavy); return h.length > 0 && h.every(u => u.shield); }
  /** Every block straight back from the way it faces, so that a line stays a line. */
  private fallBack(): void { for (const i of this.c.blocks) { const b = this.blocks()[i]!, [hx, hy] = HEADINGS[b.heading]!, k = hx && hy ? 0.7 : 1; this.c.send({ type: 'march', blocks: [i], x: b.x / ONE - hx * BACK * k, y: b.y / ONE - hy * BACK * k, heading: null, mode: 'withdraw' }); } }

  update(): void {
    const { c } = this, w = this.loop.sim.world, all = musters(w), t = w.battle!, foe: PlayerId = c.me === 0 ? 1 : 0, s = Math.floor(w.tick / TICK_RATE);
    c.blocks = c.blocks.filter(i => all[i]?.length && t.blocks[i]!.owner === c.me);
    el('clock').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; el('toast').textContent = performance.now() < c.messageUntil ? c.message : '';
    const ids = mine(w, c.me), sig = `${t.id}/${c.me}/${ids.map(i => (all[i]!.length ? 1 : 0)).join('')}/${c.blocks.join()}`; if (sig !== this.sig) { this.sig = sig; this.rebuild(all, ids); }
    for (const p of [c.me, foe]) {
      const left = t.start[p] - w.players[p].stats.lost, edge = 100 - t.breaks[p], box = el(p === c.me ? 'army-me' : 'army-foe'); box.style.setProperty('--team', TEAMS[p].base); box.style.setProperty('--left', `${(left * 100) / t.start[p]}%`); box.style.setProperty('--edge', `${edge}%`);
      box.querySelector('b')!.textContent = people(all.flatMap((us, i) => (t.blocks[i]!.owner === p ? us : []))); box.title = `This army runs when fewer than ${edge}% of its men are left`;
    }
    for (const b of el('card').querySelectorAll<HTMLElement>('[data-block]')) { const i = Number(b.dataset['block']), n = all[i]!.length; b.querySelector('small')!.textContent = n ? people(all[i]!) : 'Gone'; b.querySelector('em')!.textContent = n ? this.doing(i, all)[0] : ''; b.querySelector<HTMLElement>('i')!.style.width = `${(n * 100) / t.blocks[i]!.start}%`; }
    for (const b of el('card').querySelectorAll<HTMLElement>('[data-deed]')) b.classList.toggle('act', this.deeds[Number(b.dataset['deed'])]!.on());
    const f = c.blocks[0]; if (f !== undefined && c.blocks.length === 1) { el('hp').style.width = `${(all[f]!.length * 100) / t.blocks[f]!.start}%`; el('deeds').textContent = this.doing(f, all)[1]; }
  }
  /** What a block is doing: a word for its button, and a sentence where there is room for one. */
  private doing(i: number, all: readonly Unit[][]): [string, string] {
    const w = this.loop.sim.world, b = this.blocks()[i]!, us = all[i]!, held = holdup(w, i, us), f = filesOf(w, i), as = manner(b);
    if (f.hemmed) return ['trapped', 'Trapped between two enemies. Every blow against them does more'];
    if (!b.goal) return f.fighting ? ['fighting', 'Fighting where they stand'] : ['holding', 'Holding this place'];
    if (as === 'withdraw') return f.fighting ? ['pressed', 'Falling back, the enemy follows'] : ['falling back', 'Falling back, facing the enemy'];
    if (held === 'enemy') return as === 'march' ? ['blocked', 'The enemy stands in the way'] : ['fighting', 'Fighting'];
    if (as === 'march' && this.pressed(b.owner, us, all)) return ['leaving', 'Breaking away, with the enemy at their backs'];
    if (held === 'late') return f.fighting ? ['fighting', 'Fighting on the way'] : ['waiting', 'Waiting for stragglers'];
    if (held === 'friends') return ['waiting', 'Waiting for friends to clear the way'];
    return as === 'march' ? ['marching', b.round ? 'Marching round their friends' : 'Marching'] : f.fighting ? ['fighting', 'Fighting'] : ['charging', b.round ? 'Going round their friends to charge' : 'Charging'];
  }
  /** Whether an enemy is close enough to strike at people who are leaving. */
  private pressed(owner: PlayerId, us: readonly Unit[], all: readonly Unit[][]): boolean { return all.some((them, k) => this.blocks()[k]!.owner !== owner && them.some(e => us.some(u => Math.abs(e.x - u.x) < 1.5 * ONE && Math.abs(e.y - u.y) < 1.5 * ONE))); }
  private rebuild(all: Unit[][], ids: number[]): void {
    const { c } = this, w = this.loop.sim.world, card = el('card'), info = el('info'), t = w.battle!; card.textContent = ''; info.textContent = '';
    ids.forEach((i, n) => {
      const b = add(card, 'button', '', 'blk'), d = t.blocks[i]!; b.dataset['block'] = String(i); b.classList.toggle('act', c.blocks.includes(i)); b.setAttribute('aria-pressed', String(c.blocks.includes(i))); b.disabled = !all[i]!.length;
      b.append(icon(all[i]![0]?.type ?? d.lines[0]!, 2, c.me)); const s = add(b, 'span'); add(s, 'b', d.name); const line = add(s, 'span', '', 'does'); add(line, 'small'); add(line, 'em'); add(add(s, 'span', '', 'bar'), 'i'); if (n < 9) add(b, 'kbd', String(n + 1));
    });
    this.deeds.forEach((d, i) => { const b = add(card, 'button', '', 'deed'); b.dataset['deed'] = String(i); b.title = d.hint; add(add(b, 'span'), 'b', d.name); add(b, 'kbd', d.key); });
    if (!c.blocks.length) { add(info, 'h2', 'No block chosen'); add(info, 'p', matchMedia('(pointer: coarse)').matches ? 'Tap your soldiers or a block below. Then tap the ground to march or an enemy to charge.' : 'Click your soldiers, a block below, or press its number. Then right-click the ground to march or an enemy to charge. Drag with the right button to choose which way they face.'); return; }
    const us = this.chosen(), kinds = [...new Set(us.map(u => u.type))], one = c.blocks.length === 1 ? t.blocks[c.blocks[0]!]! : null;
    add(info, 'h2', one ? one.name : `${c.blocks.length} blocks`); if (one) { add(add(info, 'div', '', 'bar'), 'i').id = 'hp'; add(info, 'p').id = 'deeds'; }
    add(info, 'p', kinds.map((k: UnitType) => `${people(us.filter(u => u.type === k))} ${UNITS[k].name}`).join(', '));
    const f = us[0]!; if (one && kinds.length === 1) add(info, 'p', `${unitDamage(w, f, false)} attack, ${unitArmor(w, f)} armor. ${UNITS[f.type].blurb}`);
  }
}
