import { describe, expect, it, vi } from 'vitest';
import { copyName, earlier, EMPTY, GAP, losesAside, readCopy, shelve, swap, type Kept, type Shelf } from '../src/client/worldCopy';
import { PEOPLES } from '../src/sim/europe';
import { Sim } from '../src/sim/sim';
import { takeSnapshot } from '../src/sim/snapshot';
import { addUnit, units } from '../src/sim/world';
import { rough } from '../src/sim/routes';
import { ONE } from '../src/sim/types';

const looked = vi.hoisted(() => ({ most: 0 }));
vi.mock('../src/sim/pathfind', async load => { const real = await load<typeof import('../src/sim/pathfind')>(); return { ...real, findPath: (...a: Parameters<typeof real.findPath>) => { const r = real.findPath(...a); looked.most = Math.max(looked.most, r.expanded); return r; } }; });

const save = (seed: number, minutes: number): Kept => ({ text: `{"version":5,"config":{"seed":${seed}},"at":${minutes}}`, era: 1, minutes });
const at = (s: Shelf): (string | null)[] => [s.now, earlier(s), s.aside].map(k => k && `${/seed":(\d+)/.exec(k.text)![1]}@${k.minutes}`);

describe('the saves of a world', () => {
  it('keeps an earlier save that is really earlier, however often the world is saved', () => {
    let s = EMPTY; expect(at(s = shelve(s, save(1, 1)))).toEqual(['1@1', null, null]);
    for (let m = 2; m <= 60; m++) for (let k = 0; k < 3; k++) { s = shelve(s, save(1, m)); expect(s.now!.minutes).toBe(m); const age = m - earlier(s)!.minutes; expect(age).toBeLessThanOrEqual(2 * GAP); if (m > 12) expect(age).toBeGreaterThanOrEqual(GAP); }
  });
  it('sets a world aside when another one takes its place, and brings it back whole', () => {
    let s = shelve(shelve(EMPTY, save(1, 30)), save(1, 41)); expect(at(s = shelve(s, save(2, 0)))).toEqual(['2@0', null, '1@41']);
    s = shelve(s, save(2, 1)); expect(at(s)).toEqual(['2@1', '2@0', '1@41']); expect(losesAside(s)).toBe(false);
    // Two tries for a better start must not push out the good world.
    s = shelve(s, save(3, 0)); expect(at(s)).toEqual(['3@0', null, '1@41']); s = swap(s, 'aside'); expect(at(s)).toEqual(['1@41', null, '3@0']);
    // An older one does, and the page says so first.
    s = shelve(swap(s, 'aside'), save(3, 25)); expect(losesAside(s)).toBe(true); expect(at(shelve(s, save(4, 0)))).toEqual(['4@0', null, '3@25']);
  });
  it('a copy of the same world sets the current one aside too', () => expect(at(shelve(shelve(EMPTY, save(1, 50)), save(1, 20), true))).toEqual(['1@20', null, '1@50']));
  it('going back loses nothing', () => {
    let s = shelve(shelve(EMPTY, save(1, 30)), save(1, 41)); expect(at(s = swap(s, 'before'))).toEqual(['1@30', '1@41', null]); expect(at(swap(s, 'before'))).toEqual(['1@41', '1@30', null]);
    for (let m = 31; m < 50; m++) { s = shelve(s, save(1, m)); if (m < 42) expect(earlier(s)!.minutes).toBe(41); } expect(earlier(s)!.minutes).toBeLessThanOrEqual(49 - GAP); expect(swap(EMPTY, 'aside')).toBe(EMPTY);
  });
});

describe('copies of a world as a file', { timeout: 60000 }, () => {
  const s = new Sim({ seed: 5, ai: [false, ...PEOPLES.map(() => true)], europe: true }); for (let i = 0; i < 1300; i++) s.tick();
  const text = JSON.stringify(takeSnapshot(s.world, s.config, [])), changed = (f: (s: any) => void): string => { const c = JSON.parse(text); f(c); return JSON.stringify(c); }, refused = (t: string): boolean => 'refused' in readCopy(t);
  it('come back exactly as they were', () => { const k = readCopy(text) as Kept; expect(k).toEqual({ text, era: 1, minutes: 1 }); expect(copyName(k, 'Early Republic')).toBe('fordhold-world-early-republic-1-min.json'); });
  it('are refused when they are damaged, something else or tampered with', () => {
    for (const t of ['', 'x', '{}', 'null', '[]', 'FHC1.e30=', text.slice(0, -1), text.slice(0, text.length / 2)]) expect(refused(t)).toBe(true);
    const town = new Sim({ seed: 1, ai: [false, true] }); expect(refused(JSON.stringify(takeSnapshot(town.world, town.config, [])))).toBe(true);
    for (const f of [(c: any) => { c.version = 4; }, (c: any) => { c.config.europe = undefined; }, (c: any) => { c.config.ai[0] = true; }, (c: any) => { c.config.ai.pop(); }, (c: any) => { c.config.seed = '5'; }, (c: any) => { c.config.difficulty = 7; }, (c: any) => { c.world.players[0].level = 9; }, (c: any) => { c.world.players[0].out = true; }]) expect(refused(changed(f))).toBe(true);
    expect(refused(changed(c => { c.world.entities.find((e: any) => e.kind === 'unit').type = 'wizard'; }))).toBe(true);
    // Text that a page could take for HTML never gets in, wherever it stands.
    expect(refused(changed(c => { c.world.entities[0].hp = '<img src=x onerror=alert(1)>'; }))).toBe(true); expect(refused(changed(c => { c.world['<b>'] = 1; }))).toBe(true);
  });
  it('someone cut off by water does not search all of Europe', () => {
    const w = s.world, r = rough(w), N = w.size, from = [...units(w, 0)][0]!, hx = Math.floor(from.x / ONE), hy = Math.floor(from.y / ONE), home = r.land[r.piece[hy * N + hx]!];
    // The closest land that nobody can walk to, so that he soon stands at the shore.
    let isle = -1, near = Infinity; r.piece.forEach((p, t) => { const d = (t % N - hx) ** 2 + (Math.floor(t / N) - hy) ** 2; if (p >= 0 && r.land[p] !== home && !w.occupancy[t] && d < near) { near = d; isle = t; } });
    const foe = addUnit(w, 'villager', 1, (isle % N) * ONE + 512, Math.floor(isle / N) * ONE + 512), me = addUnit(w, 'militia', 0, from.x, from.y);
    w.players[1]!.ai = null; me.order = { kind: 'attack', target: foe.id, resume: null }; looked.most = 0; for (let i = 0; i < 900 && me.order; i++) s.tick(); expect(me.order).toBeNull(); expect(looked.most).toBeGreaterThan(1000); expect(looked.most).toBeLessThanOrEqual(40000);
  });
});
