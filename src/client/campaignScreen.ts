import { drawCampaignMap, framing, type Standing } from '../render/campaignMap';
import { icon } from '../render/icons';
import { BOONS, ERAS, MAX_VETERANS, TECHS, UNITS } from '../sim/data';
import { callUp, ITALY, type ProvinceDef } from '../sim/provinces';
import type { SimConfig } from '../sim/sim';
import type { Difficulty, TechId, UnitType, World } from '../sim/types';
import { eraOf } from '../sim/upgrades';
import { afterWin, available, clearCampaign, configFor, earlierCampaign, fromProgressCode, loadCampaign, lessonsOf, progressCode, provinceOf, restoreCampaign, saveCampaign, survivors, type Progress } from './campaign';
import { clearMatch, loadMatch, staleMatch } from './library';
import { persist } from './storage';

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
function make<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = ''): HTMLElementTagNameMap[K] { const e = document.createElement(tag); e.textContent = text; e.className = className; return e; }
const PERIODS = ['to about 625 BC', 'about 625 to 509 BC', '509 to 264 BC'];
const many = (list: readonly UnitType[]): [UnitType, number][] => [...new Set(list)].map(t => [t, list.filter(u => u === t).length]);

/** The map between matches, and the spoils after a victory. Nothing here touches a running match. */
export class CampaignScreen {
  private picked = 'latium'; private progress: Progress = loadCampaign().progress; private sure = false;
  constructor(go: { start(c: SimConfig): void; resume(): void; menu(): void; seed(): number }) {
    el('cmenu').onclick = () => { this.close(); go.menu(); }; el('cresume').onclick = () => { this.close(); go.resume(); };
    el('cmarch').onclick = () => { const c = configFor(this.progress, this.picked, go.seed(), Number(el<HTMLSelectElement>('cdiff').value) as Difficulty); if (c) { this.close(); go.start(c); } };
    el('creset').onclick = () => { if (!this.sure) { this.sure = true; el('creset').textContent = 'Click again to start over'; return; } clearCampaign(); clearMatch('campaign'); this.picked = 'latium'; this.open(); };
    addEventListener('resize', () => { if (!el('camp').hidden) this.draw(); });
    const code = el<HTMLTextAreaElement>('ccode'), pick = el<HTMLInputElement>('cpick'), tell = (t: string): void => { el('ckept').textContent = t; };
    el('cfile').onclick = () => { this.toFile(); tell('Saved as a file. It is in your downloads.'); };
    el('cload').onclick = () => pick.click(); pick.onchange = () => { const f = pick.files?.[0]; pick.value = ''; if (f) void f.text().then(t => this.restore(t), () => tell('This file could not be read.')); };
    el('ccopy').onclick = () => { code.value = progressCode(this.progress); code.select(); const done = (): void => tell('Copied. Paste it somewhere safe.'), by = (): void => tell('Press Ctrl+C to copy the marked text.'); try { navigator.clipboard.writeText(code.value).then(done, by); } catch { by(); } };
    el('cback').onclick = () => { const p = earlierCampaign(); if (p) this.restore(progressCode(p)); };
    el('cpaste').onclick = () => this.restore(code.value);
  }
  open(): void {
    const { progress, lost } = loadCampaign(), next = available(progress); this.progress = progress; this.sure = false; el('creset').textContent = 'Start over'; el('creset').hidden = !progress.won.length; const back = earlierCampaign(); el('cback').hidden = !back; el('ckept').textContent = ''; if (back) el('cback').textContent = `Bring back earlier progress (${back.won.length} of ${ITALY.length} provinces)`;
    if (!next.some(p => p.id === this.picked)) this.picked = next[0]?.id ?? this.picked;
    const m = loadMatch('campaign'), at = provinceOf(m?.config.campaign?.province); el('cresume').hidden = !m; if (m) el('cresume').textContent = `Continue the fight for ${at?.name ?? 'a province'} (${Math.floor(m.world.tick / 1200)} min)`;
    if (m && at && next.includes(at)) this.picked = at.id;
    el('cnote').textContent = lost ? 'Your saved campaign could not be opened, so this is a new one. The old data is kept in this browser.' : staleMatch('campaign') ? 'Your unfinished match is from an older version and cannot be continued.' : next.length ? '' : 'All of Italy stands with Rome. Your soldiers and research are kept for the next chapter.';
    el('camp').hidden = false; el('panel').hidden = true; this.draw();
  }
  close(): void { el('camp').hidden = true; }
  private toFile(): void { const a = make('a'), url = URL.createObjectURL(new Blob([progressCode(this.progress) + '\n'], { type: 'text/plain' })); a.href = url; a.download = `fordhold-campaign-${this.progress.won.length}-provinces.txt`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000); }
  private restore(text: string): void {
    const p = fromProgressCode(text); if (!p) { el('ckept').textContent = 'This is not a copy of a campaign. Nothing was changed.'; return; }
    const kept = restoreCampaign(p); this.open(); el('ckept').textContent = `${p.won.length} of ${ITALY.length} provinces loaded.${kept ? '' : ' This browser does not store data, so keep your copy.'}`;
    if (!kept) { this.progress = p; this.draw(); }
  }
  private standing = (p: ProvinceDef): Standing => (this.progress.won.includes(p.id) ? 'held' : available(this.progress).includes(p) ? 'open' : 'locked');
  private draw(): void {
    this.card(); this.timeline(); // Text first: it decides how much room the map gets.
    const canvas = el<HTMLCanvasElement>('cmap'); drawCampaignMap(canvas, ITALY, this.standing, this.picked);
    const r = canvas.getBoundingClientRect(), at = framing(ITALY, r.width, r.height), box = el('cpins'); box.textContent = '';
    for (const p of ITALY) {
      const b = make('button', '', this.standing(p)), [x, y] = at(p.at); b.append(make('b', p.name), make('small', { held: 'Yours', open: 'Can be attacked', locked: 'Out of reach' }[this.standing(p)])); b.style.left = `${x}px`; b.style.top = `${y}px`;
      b.setAttribute('aria-pressed', String(p.id === this.picked)); b.onclick = () => { this.picked = p.id; this.draw(); box.querySelectorAll('button')[ITALY.indexOf(p)]?.focus(); }; box.append(b);
    }
  }
  private card(): void {
    const p = provinceOf(this.picked)!, s = this.standing(p), box = el('ccard'), lesson = TECHS[p.lesson], extra = callUp(this.progress.won.length); box.textContent = '';
    const row = (head: string, title: string, text: string): void => { const d = make('div', '', 'gain'); d.append(make('small', head), make('b', title), make('span', text)); box.append(d); };
    box.append(make('h2', p.name), make('p', `${p.people}. ${p.blurb}`));
    row(s === 'held' ? 'Your reward' : 'Reward', BOONS[p.reward].name, BOONS[p.reward].blurb); row(s === 'held' ? 'You learned' : 'You learn', `${lesson.name}, ${lesson.date}`, `${lesson.blurb} Research it once in a later match and keep it.`);
    if (s === 'open' && extra) row('Defenders', `${extra} extra fighters`, 'The more provinces you hold, the more fighters the others call up against you.');
    if (s === 'open') { const v = many(this.progress.veterans).map(([t, n]) => `${n} ${UNITS[t].name}`).join(', '); if (v) row('Marching with you', v, ''); }
    if (s === 'locked') box.append(make('p', `Win ${p.borders.map(b => provinceOf(b)?.name).filter(Boolean).join(' or ')} first.`));
    el('cgo').hidden = s !== 'open'; el('cmarch').textContent = `March on ${p.name}`; el('cwarn').hidden = el('cresume').hidden;
  }
  /** What Rome knew and when, and where the rest is learned. */
  private timeline(): void {
    const box = el('cline'), taught = lessonsOf(this.progress); box.textContent = '';
    PERIODS.forEach((period, i) => {
      const col = make('div'), head = make('h3', ERAS[i]); head.append(make('small', period)); col.append(head); const list = make('ul');
      for (const t of (Object.keys(TECHS) as TechId[]).filter(t => TECHS[t].level === i + 1 && !eraOf(t))) {
        const known = this.progress.known.includes(t), from = ITALY.find(p => p.lesson === t), state = known ? 'known' : from && !taught.includes(t) ? 'away' : '', li = make('li', '', state);
        li.title = TECHS[t].blurb; li.append(make('b', TECHS[t].name), make('small', known ? 'Known' : state === 'away' ? `From ${from!.name}` : TECHS[t].date)); list.append(li);
      }
      col.append(list); box.append(col);
    });
  }

  /** Saves the win at once with the best soldiers chosen, so closing the page loses nothing. The player can then change the choice. */
  spoils(w: World, id: string): void {
    const p = provinceOf(id), before = loadCampaign().progress; if (!p) return;
    const pool = survivors(w), have = many(pool), take = new Map(many(pool.slice(0, MAX_VETERANS))), chosen = (): UnitType[] => [...take].flatMap(([t, n]) => Array<UnitType>(n).fill(t));
    let kept = true; const save = (): void => { this.progress = afterWin(before, id, w, chosen()); kept = saveCampaign(this.progress); }; save(); persist(); clearMatch('campaign');
    const box = el('spoils'); box.textContent = ''; box.hidden = false;
    for (const [head, title, text] of [['Reward', BOONS[p.reward].name, BOONS[p.reward].blurb], ['You learn', TECHS[p.lesson].name, TECHS[p.lesson].blurb]] as const) { const d = make('div', '', 'gain'); d.append(make('small', head), make('b', title), make('span', text)); box.append(d); }
    const title = make('h3'), rows = make('div', '', 'vets'), full = (): number => [...take.values()].reduce((a, b) => a + b, 0), show: (() => void)[] = [];
    for (const [t, n] of have) {
      const d = make('div'), count = make('output'), step = (by: number, label: string): HTMLButtonElement => { const b = make('button', by > 0 ? '+' : '−'); b.setAttribute('aria-label', `${label} ${UNITS[t].name}`); b.onclick = () => { take.set(t, (take.get(t) ?? 0) + by); save(); show.forEach(f => f()); }; return b; }, less = step(-1, 'Fewer'), more = step(1, 'More');
      show.push(() => { const k = take.get(t) ?? 0; count.textContent = `${k} of ${n}`; less.disabled = k === 0; more.disabled = k === n || full() >= MAX_VETERANS; }); d.append(icon(t, w.players[0].level - 1), make('b', UNITS[t].name), less, count, more); rows.append(d);
    }
    show.push(() => { title.textContent = have.length ? `Who marches on? ${full()} of ${Math.min(MAX_VETERANS, pool.length)} chosen` : 'No soldiers survived to march on'; }); show.forEach(f => f());
    const on = make('button', 'Continue to the map', 'hot big'); on.onclick = () => { box.hidden = true; this.open(); }; const note = make('p', kept ? 'Saved in this browser.' : 'This browser does not store data. Save your progress as a file, or it is lost when you close the page.', 'kept'), file = make('button', 'Save progress as file'); file.onclick = () => this.toFile(); box.append(title, rows, note, file, on); on.focus();
  }
}
