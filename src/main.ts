import './style.css';
import { companions, loadCampaign, provinceOf } from './client/campaign';
import { BattleScreen, outcome, sideOf } from './client/battleScreen';
import { CampaignScreen } from './client/campaignScreen';
import { Editor } from './client/editor';
import { confirmSkip, Hud } from './client/hud';
import { Input } from './client/input';
import { clearMatch, deleteScenario, listSaved, loadDraft, loadMatch, randomMap, samples, saveMatch, staleMatch, type Slot } from './client/library';
import { Empire, GATE } from './client/empire';
import { Loop } from './client/loop';
import { MovePanel } from './client/movePanel';
import { townNear } from './client/realm';
import { keepAtOnce, keepWorld, swapWorld, worlds } from './client/vault';
import { hear, unlock } from './client/sound';
import { createClient, report, say } from './client/state';
import { persist, read, write } from './client/storage';
import { copyName, earlier, EMPTY, losesAside, readCopy, type Kept, type Shelf } from './client/worldCopy';
import { Camera } from './render/camera';
import { debugText } from './render/debug';
import { Minimap } from './render/minimap';
import { Renderer } from './render/renderer';
import type { Look } from './render/season';
import { download } from './client/dom';
import { AI_LEVELS, BUILDINGS, ERAS, TECHS, UNITS } from './sim/data';
import { PEOPLES, sideName } from './sim/europe';
import { scenarioProblems, type Scenario } from './sim/scenario';
import { Sim, type Replay, type SimConfig } from './sim/sim';
import { readSnapshot, takeSnapshot } from './sim/snapshot';
import { forums, placeName } from './sim/towns';
import { eraOf } from './sim/upgrades';
import { ONE, type Difficulty, type Era, type SimEvent } from './sim/types';
import { afloat, buildings, centerX, centerY, getUnit, stormy, units } from './sim/world';

/** Where the browser remembers whether someone wants seasons and weather. */
const NATURE = 'fordhold.nature';

/** Composition root: the only file that knows about every layer. */
const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
/** Where a match was started, which is also where leaving it leads. */
type Origin = Slot | 'edit' | 'world';
interface Saved { match?: unknown; from?: Origin; editing?: boolean }
interface HotHost { snapshot?(f: () => unknown): void; ready?(f: (d: Saved) => void): void; data?: Saved }
const hot = (window as unknown as { claude?: { hot?: HotHost } }).claude?.hot;
const newSeed = (): number => Math.floor(Math.random() * 1e6);
const time = (s: number): string => (s ? `${s / 60} min prep` : 'no prep');

function boot(saved: Saved): void {
  let from: Origin = saved.from ?? 'menu', ended = false, check = 'press V', fps = 60, uiClock = 1; const lastWarn = new Map<number, number>();
  const held = readSnapshot(saved.match);
  const loop = new Loop(held ? new Sim(held.config, held) : new Sim({ seed: newSeed(), ai: [false, true] }), events => { const now = performance.now(); view.consume(events, now); empire.consume(events); hear(events, client.me); for (const e of events) announce(e, now); });
  const client = createClient(loop.queue), cam = new Camera(), view = new Renderer(el<HTMLCanvasElement>('view'), loop, client, cam), map = new Minimap(el<HTMLCanvasElement>('mini'), loop, view, cam), carts = new MovePanel(loop, client, view), hud = new Hud(loop, client, () => { const [x, y] = cam.toTile(innerWidth / 2, innerHeight / 2); return [Math.floor(x), Math.floor(y)]; }, () => { if (client.empire) empire.key('KeyH'); else input.nextTown(); }, carts);
  const empire = new Empire(loop, client, view, map, carts, (x, y) => cam.lookAt(x, y), () => { el('empire').hidden = !client.empire; el('dock').hidden = client.empire || client.mode !== 'play'; el('auto').hidden = true; });
  const editor = new Editor(loop, view, cam, client, { test: s => start({ seed: newSeed(), ai: [false, true], scenario: s }, 'edit'), leave: () => menu() });
  const campaign = new CampaignScreen({ start: c => { unlock(); start(c, 'campaign'); }, resume: () => { const m = loadMatch('campaign'); if (m) { unlock(); enter(new Sim(m.config, m), 'campaign'); } }, menu: () => menu(), seed: newSeed });

  const wars = new BattleScreen({ start: c => { unlock(); start(c, 'battle'); }, resume: () => { const m = loadMatch('battle'); if (m) { unlock(); enter(new Sim(m.config, m), 'battle'); } }, menu: () => menu(), seed: newSeed });

  /** People on board who were chosen when they stepped onto the ship. */
  const riders = new Set<number>();
  const rerouted = new Map<string, number>();
  function announce(e: SimEvent, now: number): void {
    if (e.type === 'researched') { const era = eraOf(e.tech) > 0, name = TECHS[e.tech].name; if (e.owner === client.me) say(client, era ? `Your people enter the ${name} era` : `${name} ready`); else if (era && !loop.sim.world.europe) say(client, `The enemy enters the ${name} era`); }
    if (e.type === 'great' && e.owner === client.me) { const b = BUILDINGS[e.building], at = [...buildings(loop.sim.world, e.owner)].find(o => o.type === e.building); tell(e.lost ? `The ${b.name} is lost, and what it did for you. You can build it again` : `The ${b.name} stands. ${b.blurb}`, at ? [at.tx + 2, at.ty + 2] : null, e.lost); }
    if (e.type === 'truceOver') say(client, 'Prep time is over. Fighting is now allowed');
    if (e.type === 'raid' && e.on === client.me) { if (loop.sim.world.europe) tell(`The ${sideName(loop.sim.world, e.owner)} are marching against you`, null, true); else say(client, 'An enemy raid is on its way'); }
    if (e.type === 'gathering' && e.on === client.me) tell('Gauls are gathering beyond the Alps. Strengthen the north', null, true);
    if (e.type === 'punicWar' && client.me === 0) tell('Carthage is at war with you. Its fleets will raid your ships and land armies on your coast', null, true);
    if (e.type === 'fleet' && e.on === client.me) tell(`${e.kind === 'raid' ? `Carthage ${e.ticks ? 'gathers' : 'has sent'} ${e.size} warships against your ships` : `Carthage ${e.ticks ? 'gathers' : 'has sent'} an army of ${e.size} to land on your coast`} near ${placeName(e.place)}`, [e.x, e.y], true);
    if (e.type === 'broken' && client.me === 0) tell('The fleet of Carthage is broken. It will stay at home for a while', null);
    if (e.type === 'fallen' && loop.sim.world.europe && e.owner !== client.me) tell(`The ${sideName(loop.sim.world, e.owner)} have fallen`, null);
    if (e.type === 'built' && e.owner === client.me && e.building === 'townCenter' && loop.sim.world.europe) { const f = [...forums(loop.sim.world, client.me)].at(-1); if (f?.town) tell(`${placeName(f.town.place)} is founded`, [f.tx + 2, f.ty + 2]); }
    if (e.type === 'taken') { const town = placeName(e.place), mine = e.owner === client.me, f = [...buildings(loop.sim.world)].find(b => b.town?.place === e.place), at: [number, number] | null = f ? [f.tx + 2, f.ty + 2] : null; if (e.by === client.me) tell(`${town} is yours, with its stores${e.people ? ` and ${e.people} people` : ''}`, at); else if (mine) tell(`${town} is lost. The ${sideName(loop.sim.world, e.by)} carry off its stores`, at, true); }
    if (e.type === 'robbed' && e.trader) { const at: [number, number] = [e.x / ONE, e.y / ONE], gold = e.goods ? ` with ${e.goods} gold` : ''; if (e.owner === client.me) { if (loop.sim.world.tick - (rerouted.get('struck') ?? -1e9) > 200) { rerouted.set('struck', loop.sim.world.tick); tell(`The ${sideName(loop.sim.world, e.by)} have struck down a Trader${gold}. The others wait before they set out again`, at, true); } } else if (e.by === client.me && e.goods) tell(`You have taken ${e.goods} gold from a Trader`, at); }
    else if (e.type === 'robbed') { const at: [number, number] = [e.x / ONE, e.y / ONE]; if (e.owner === client.me) tell(`The ${sideName(loop.sim.world, e.by)} have robbed a cart with ${e.goods} goods`, at, true); else if (e.by === client.me) tell(`You have taken a cart with ${e.goods} goods`, at); }
    // Many Traders share a route, so one message has to do for all of them.
    if (e.type === 'route' && e.owner === client.me && loop.sim.world.tick - (rerouted.get(e.what) ?? -1e9) > 200) { rerouted.set(e.what, loop.sim.world.tick); tell({ moved: 'A Market is gone. Its Traders go to your closest other one', over: 'Trade has stopped. The Traders cannot reach a Market in another of your towns', shut: 'A Trader finds no way through and has stopped' }[e.what], [e.x / ONE, e.y / ONE], e.what !== 'moved'); }
    if (e.type === 'swapped' && e.owner === client.me) say(client, e.buy ? `Bought ${e.goods} ${e.ware} for ${e.gold} gold` : `Sold ${e.goods} ${e.ware} for ${e.gold} gold`);
    if (e.type === 'delivered' && e.owner === client.me) say(client, `${e.goods} goods have reached ${placeName(e.place)}`);
    if (e.type === 'crossing' && e.owner === client.me) say(client, `${e.people} ${e.people > 1 ? 'people go' : 'person goes'} to the shore. ${e.ships ? 'Ships come for them' : 'They wait for a free ship'}${stormy(loop.sim.world) ? '. In winter ships are slower and wear down out at sea' : ''}`);
    if (e.type === 'quayed' && e.owner === client.me) say(client, `${e.goods} goods wait at the harbor of ${placeName(e.place)} for a ship`);
    if (e.type === 'captured') { const at: [number, number] = [e.x / ONE, e.y / ONE], what = `a ${UNITS[e.ship].name}${e.people || e.goods ? ` with ${[e.people ? `${e.people} people` : '', e.goods ? `${e.goods} goods` : ''].filter(Boolean).join(' and ')}` : ''}`; if (e.by === client.me) tell(`You have taken ${what} from the ${sideName(loop.sim.world, e.owner)}`, at); else if (e.owner === client.me) tell(`The ${sideName(loop.sim.world, e.by)} have taken ${what} from you`, at, true); }
    if (e.type === 'winter' && [...units(loop.sim.world, client.me)].some(afloat)) tell({ near: 'Winter comes in a minute. Bring your ships near the coast or into a harbor', here: 'Winter at sea: ships are a quarter slower and wear down away from the coast. The sea alone sinks none', over: 'Winter is over, the sea is calm again' }[e.phase], null, e.phase !== 'over');
    if (e.type === 'sunk') { const at: [number, number] = [e.x / ONE, e.y / ONE], lost = [e.people ? `${e.people} people` : '', e.goods ? `${e.goods} goods` : ''].filter(Boolean).join(' and '); if (e.owner === client.me) tell(`A ship has sunk${lost ? ` with ${lost}` : ''}`, at, true); }
    if (e.type === 'boarded' && e.owner === client.me && client.selection.includes(e.id)) { riders.add(e.id); client.selection = [...new Set(client.selection.map(i => (i === e.id ? e.ship : i)))]; }
    if (e.type === 'landed' && e.owner === client.me) {
      input.landed(e.was, e.id); // Whoever was chosen when they went on board is chosen again ashore.
      if (riders.delete(e.was) && client.selection.includes(e.ship)) { const s = getUnit(loop.sim.world, e.ship), rest = s?.aboard?.some(u => riders.has(u.id)); client.selection = [...client.selection.filter(i => i !== e.ship || rest), e.id]; }
    }
    if (e.type === 'rejected' && e.owner === client.me) say(client, e.reason);
    if (e.type === 'hit' && e.owner === client.me && !loop.sim.world.battle) {
      const w = loop.sim.world, o = w.entities.get(e.id); if (!o || o.kind === 'node') return; const x = centerX(o), y = centerY(o), town = w.europe && townNear(w, client.me, x, y, o.kind === 'unit' ? GATE : 20), key = town ? town.id : 0; if (now - (lastWarn.get(key) ?? -Infinity) < (w.europe && !town ? 45000 : 14000)) return; lastWarn.set(key, now);
      if (w.europe) tell(town ? `${placeName(town.town!.place)} is under attack` : o.kind === 'unit' && afloat(o) ? 'Your ships are under attack' : 'Your people in the field are under attack', [x / ONE, y / ONE], true); else say(client, 'You are under attack', [x / ONE, y / ONE]);
    }
  }
  hud.eaten = id => empire.food(id); hud.routes = () => empire.trade();
  const tell = (text: string, place: [number, number] | null, bad = false): void => report(client, loop.sim.world.tick, text, place, bad);
  const visit = (place: [number, number] | null | undefined): void => { if (!place) return; empire.close(); cam.lookAt(...place); client.messageUntil = 0; };
  const home = (): void => { const own = loop.sim.world.battle ? [...units(loop.sim.world, client.me)] : []; if (own.length) { cam.zoom = Math.max(0.5, Math.min(1, innerWidth / 2300)); return cam.lookAt(own.reduce((n, u) => n + u.x, 0) / own.length / ONE, own.reduce((n, u) => n + u.y, 0) / own.length / ONE); } const tc = [...buildings(loop.sim.world, client.me)].find(b => b.type === 'townCenter'); if (tc) cam.lookAt(tc.tx + 2.5, tc.ty + 4); };
  const mode = (m: 'menu' | 'play' | 'edit'): void => {
    empire.close();
    client.mode = m; client.selection = []; client.placing = null; client.wallFrom = null; client.attackMove = client.patrol = false; client.stamp = null; client.blocks = []; client.aim = null; client.message = ''; el('toast').textContent = '';
    for (const id of ['top', 'dock']) el(id).hidden = m !== 'play'; for (const id of ['guide', 'dbg', 'truce', 'auto', 'send']) if (m !== 'play') el(id).hidden = true; el('edit').hidden = m !== 'edit'; if (m !== 'play') client.debug = false; client.paused = m !== 'play'; resize();
  };
  /** The living world goes to the large store. Its log starts again at each save. */
  let kept: Shelf = EMPTY, saving = false;
  const keepEurope = (closing = false): void => {
    const { sim } = loop, w = sim.world; if (saving && !closing) return; const text = JSON.stringify(takeSnapshot(w, sim.config, [])); sim.restart(text); saving = true;
    const k = { text, era: w.players[0]!.level, minutes: Math.floor(w.tick / 1200) }; void (closing ? keepAtOnce(kept, k) : keepWorld(k)).then(s => { saving = false; if (s) { kept = s; if (client.mode === 'menu') showWorld(); } else say(client, 'Your browser could not save this world'); });
  };
  const openWorld = (): void => {
    for (const k of [kept.now, kept.mid, kept.before]) {
      let m: ReturnType<typeof readSnapshot> = null; try { m = k && readSnapshot(JSON.parse(k.text)); } catch { /* damaged, so the one before it gets its turn */ }
      if (k && m) { const sim = new Sim(m.config, m); sim.restart(k.text); unlock(); persist(); enter(sim, 'world'); if (k !== kept.now) say(client, `Your last save was damaged. This is an earlier one, after ${k.minutes} minutes`); return; }
    }
    el('wcont').textContent = 'This world is damaged and cannot be opened';
  };
  const keep = (closing = false): void => { if (client.mode === 'play' && !ended && from === 'world') keepEurope(closing); else if (client.mode === 'play' && !ended && from !== 'edit' && from !== 'world') saveMatch(takeSnapshot(loop.sim.world, loop.sim.config, loop.sim.log), from); };
  function start(config: SimConfig, origin: Origin): void { enter(new Sim(config), origin); }
  function enter(sim: Sim, origin: Origin): void { from = origin; loop.sim = sim; client.me = sideOf(sim.config); el('result').hidden = true; client.speed = 1; el('speed').textContent = 'Speed 1×'; loop.queue.length = 0; loop.previous.clear(); view.reset(); map.reset(); hud.reset(); empire.reset(); lastWarn.clear(); riders.clear(); ended = false; check = 'press V'; mode('play'); el('panel').hidden = true; home(); }
  function edit(s: Scenario): void { mode('edit'); el('panel').hidden = true; editor.open(s); home(); if (innerWidth > 700) cam.x -= 162 / cam.zoom; else cam.y += innerHeight * 0.2 / cam.zoom; }
  const again = (): void => start({ ...loop.sim.config, seed: newSeed() }, from);
  const leave = (): void => { keep(); if (from === 'edit') edit(loadDraft() ?? randomMap()); else if (from === 'campaign') { mode('menu'); campaign.open(); } else if (from === 'battle') { mode('menu'); wars.open(); } else menu(); };

  function menu(): void { mode('menu'); showWorld(); show('Fordhold', 'Lead Rome from a village on the Tiber to master of Italy. Gather, build, lay roads and raze the enemy Forum.', true); list(); const m = loadMatch('menu'); el('resume').hidden = !m; el('stale').hidden = !staleMatch('menu'); el('spoils').hidden = el('result').hidden = true; if (m) { const t = Math.floor(m.world.tick / 1200); el('resume').textContent = `Continue match (${ERAS[m.world.players[0].level - 1]}, ${t} min)`; } }
  let sure = -Infinity;
  const nameOf = (k: Kept): string => `${ERAS[k.era - 1]}, ${k.minutes} min`;
  function showWorld(note = ''): void {
    sure = -Infinity; const p = loadCampaign().progress, n = p.veterans.length, { now, aside } = kept, before = earlier(kept); el('wbring').hidden = !p.won.length; el('wvetn').textContent = `Bring your campaign along: ${n ? `${n} veteran${n > 1 ? 's' : ''}, ` : ''}research and rewards`;
    el('wcont').hidden = !now; if (now) el('wcont').textContent = `Continue your world (${nameOf(now)})`; el('wnew').textContent = 'New world'; el('wnew').classList.toggle('hot', !now);
    el('wfile').hidden = !now; el('wback').hidden = !before; if (before) el('wback').textContent = `Switch to your ${now && before.minutes > now.minutes ? 'later' : 'earlier'} save (${nameOf(before)})`; el('waside').hidden = !aside; if (aside) el('waside').textContent = `Switch to your other world (${nameOf(aside)})`; el('wsaid').textContent = note;
  }
  const change = (to: 'before' | 'aside'): void => { void swapWorld(to).then(s => { if (s) kept = s; showWorld(s?.now ? `Now it is ${nameOf(s.now)}. The other save is kept too.` : 'Your browser could not change this.'); }); };
  const loadCopy = (text: string): void => { const k = readCopy(text); if ('refused' in k) { el('wsaid').textContent = k.refused; return; } void keepWorld(k, true).then(s => { if (s) kept = s; showWorld(s ? `Loaded: ${nameOf(k)}.${s.aside ? ' The world you had is set aside.' : ''}` : 'Your browser could not store this world.'); }); };
  function show(title: string, lead: string, main: boolean): void {
    el('panel').hidden = false; el('title').textContent = title; el('lead').textContent = lead; el('setup').hidden = !main; el('mid').hidden = main;
    if (!main) { el('go').hidden = el('look').hidden = ended; el('leave').textContent = { edit: 'Back to builder', campaign: 'Back to the map', battle: 'All battles', menu: 'Leave to menu', world: 'Leave to menu' }[from]; el('fresh').textContent = !ended ? 'Restart' : from === 'campaign' || from === 'battle' ? 'Try again' : 'Play again'; }
  }
  const result = (rows: [string, string, string][]): void => { const t = el<HTMLTableElement>('result'); t.textContent = ''; t.hidden = false; rows.forEach((r, i) => { const tr = document.createElement('tr'); r.forEach((c, k) => { const d = document.createElement(i && k ? 'td' : 'th'); d.textContent = c; tr.append(d); }); (i ? t : t.createTHead()).append(tr); }); };
  const toggle = (): void => { if (client.mode !== 'play' || ended) return; if (client.paused) { client.paused = false; el('panel').hidden = true; } else { client.paused = true; keep(); if (!client.empire) show('Paused', from === 'edit' ? 'Test matches are not saved.' : 'Your match is saved in this browser.', false); } };
  function list(): void {
    const box = el('scen'); box.textContent = '';
    const row = (s: Scenario, own: boolean): void => {
      const d = document.createElement('div'), t = document.createElement('span'), b = document.createElement('b'), i = document.createElement('small'); b.textContent = s.name; i.textContent = `${AI_LEVELS[s.difficulty].name}, ${time(s.prepSeconds)}, ${s.era === s.maxEra ? ERAS[s.era - 1] : `${ERAS[s.era - 1]} to ${ERAS[s.maxEra - 1]}`}`; t.append(b, i); d.append(t); const bad = scenarioProblems(s)[0]; if (bad) i.textContent = `Not playable yet. ${bad}`;
      const btn = (label: string, f: () => void, off = false): void => { const x = document.createElement('button'); x.textContent = label; x.setAttribute('aria-label', `${label} ${s.name}`); x.onclick = f; x.disabled = off; d.append(x); };
      btn('Play', () => { unlock(); start({ seed: newSeed(), ai: [false, true], scenario: s }, 'menu'); }, bad !== undefined); btn('Edit', () => edit(s)); if (own) btn('Delete', () => { deleteScenario(s.name); list(); }); box.append(d);
    };
    for (const s of samples()) row(s, false); for (const { name, parsed } of listSaved()) {
      if (parsed.scenario) { row(parsed.scenario, true); continue; }
      const d = document.createElement('div'), t = document.createElement('span'), b = document.createElement('b'), i = document.createElement('small'), x = document.createElement('button'); b.textContent = name; i.textContent = parsed.refused; x.textContent = 'Delete'; x.setAttribute('aria-label', `Delete ${name}`); x.onclick = () => { deleteScenario(name); list(); }; t.append(b, i); d.append(t, x); box.append(d);
    }
  }
  const verify = (): void => { const live = loop.sim.hash(), t = performance.now(), copy = Sim.fromReplay(JSON.parse(JSON.stringify(loop.sim.replay())) as Replay).hash(); check = `${copy === live ? 'match' : 'MISMATCH'} at ${loop.sim.world.tick} (${Math.round(performance.now() - t)} ms)`; };
  const input = new Input(view.canvas, loop, view, map, cam, client, { hotkey: k => hud.hotkey(k), togglePause: toggle, autoTrain: () => hud.openAuto(), verifyReplay: verify, empireKey: k => !!loop.sim.world.europe && empire.key(k), empirePan: (x, y) => empire.pan(x, y), zoomedOut: () => empire.show(), lastNews: () => visit(client.news.filter(n => n.place).at(-1)?.place ?? client.place), edit: (p, e) => editor.pointer(p, e), editKey: e => editor.key(e) });
  function resize(): void { view.resize(); map.resize(); empire.resize(); }
  addEventListener('resize', resize); resize(); cam.zoom = Math.max(0.85, Math.min(1.35, innerWidth / 1000));

  el('play').onclick = () => { unlock(); start({ seed: newSeed(), ai: [false, true], difficulty: Number(el<HTMLSelectElement>('qdiff').value) as Difficulty, prepSeconds: Number(el<HTMLSelectElement>('qprep').value), startEra: Number(el<HTMLSelectElement>('qstart').value) as Era, maxEra: Math.max(Number(el<HTMLSelectElement>('qstart').value), Number(el<HTMLSelectElement>('qend').value)) as Era }, 'menu'); };
  el('resume').onclick = () => { const m = loadMatch('menu'); if (m) { unlock(); enter(new Sim(m.config, m), 'menu'); } };
  el('wcont').onclick = openWorld;
  el('wnew').onclick = () => { if (kept.now && performance.now() - sure > 4000) { sure = performance.now(); el('wnew').textContent = losesAside(kept) ? 'Click again. The other world you set aside is then lost' : 'Click again. Your world is set aside'; return; } unlock(); persist(); start({ seed: newSeed(), ai: [false, ...PEOPLES.map(() => true)], europe: true, difficulty: Number(el<HTMLSelectElement>('wdif').value) as Difficulty, ...(el<HTMLInputElement>('wvets').checked && companions(loadCampaign().progress)) }, 'world'); };
  const pick = el<HTMLInputElement>('wpick'); el('wload').onclick = () => pick.click(); pick.onchange = () => { const f = pick.files?.[0]; pick.value = ''; if (f) void f.text().then(loadCopy, () => { el('wsaid').textContent = 'This file could not be read.'; }); };
  el('wfile').onclick = () => { if (kept.now) { download(copyName(kept.now, ERAS[kept.now.era - 1]!), kept.now.text, 'application/json'); el('wsaid').textContent = 'Saved as a file. It is in your downloads.'; } };
  el('wback').onclick = () => change('before'); el('waside').onclick = () => change('aside');
  void worlds().then(k => { kept = k; if (client.mode === 'menu') showWorld(); });
  el('campaign').onclick = () => { unlock(); campaign.open(); };
  el('battles').onclick = () => { unlock(); wars.open(); };
  el('qstart').onchange = () => { const a = el<HTMLSelectElement>('qstart'), b = el<HTMLSelectElement>('qend'); if (Number(b.value) < Number(a.value)) b.value = a.value; };
  document.addEventListener('visibilitychange', () => { if (document.hidden) keep(true); }); addEventListener('pagehide', () => keep(true));
  el('build').onclick = () => { unlock(); edit(loadDraft() ?? randomMap()); };
  el('go').onclick = toggle; el('fresh').onclick = again; el('leave').onclick = leave; el('ready').onclick = () => { if (confirmSkip()) client.send({ type: 'endTruce' }); };
  el('pause').onclick = toggle; el('map').onclick = () => empire.toggle(); el('toast').onclick = () => visit(client.place); el('look').onclick = () => { el('panel').hidden = true; say(client, 'Paused. You can give orders, and P goes on'); }; el('idle').onclick = () => input.nextIdle(); el('debug').onclick = () => { client.debug = !client.debug; };
  const sky = el<HTMLSelectElement>('sky'), asked = read(NATURE); if (asked === 'calm' || asked === 'summer') client.look = asked; sky.value = client.look; sky.onchange = () => { client.look = sky.value as Look; write(NATURE, client.look); };
  el('speed').onclick = () => { client.speed = client.speed === 4 ? 1 : client.speed * 2; el('speed').textContent = `Speed ${client.speed}×`; };
  document.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('button'); if (b && client.mode === 'play' && el('panel').hidden) b.blur(); });
  hot?.snapshot?.((): Saved => (client.mode === 'edit' ? { editing: true } : client.mode === 'play' && !ended ? { match: takeSnapshot(loop.sim.world, loop.sim.config, loop.sim.log), from } : {}));
  if (held) { client.me = sideOf(held.config); mode('play'); el('panel').hidden = true; home(); } else if (saved.editing) edit(loadDraft() ?? randomMap()); else { menu(); home(); }

  let last = performance.now(), saveClock = 0;
  const frame = (now: number): void => {
    requestAnimationFrame(frame); const dt = Math.max(0, now - last) / 1000; last = now; if (dt > 0) fps += (1 / dt - fps) * 0.05;
    input.pan(Math.min(dt, 0.1)); loop.advance(dt, client.speed, client.paused); if (client.mode !== 'edit' && !loop.sim.world.battle) view.fog.update(loop.sim.world.players[client.me].vis); if (client.empire) empire.draw(now); else view.draw(now, dt);
    if ((saveClock += dt) > (from === 'world' ? 60 : 15)) { saveClock = 0; if (!client.paused) keep(); }
    if ((uiClock += dt) > 0.1) {
      uiClock = 0; if (client.mode === 'edit') el('toast').textContent = now < client.messageUntil ? client.message : '';
      if (client.mode === 'play') { hud.update(); if (client.empire) empire.update(); else map.draw(); carts.update(); const d = el('dbg'); d.hidden = !client.debug; el('debug').classList.toggle('hot', client.debug); if (client.debug) d.textContent = debugText(loop, fps, check) + '\n\nN step   V verify replay   F3 close'; }
    }
    if (client.mode === 'play' && !ended && loop.sim.world.europe && loop.sim.world.players[client.me]!.out) { ended = true; client.paused = true; empire.close(); const s = loop.sim.world.players[client.me]!.stats; show('Rome has fallen', `Your last Forum is lost, after ${Math.floor(loop.sim.world.tick / 1200)} minutes. You trained ${s.trained}, lost ${s.lost} and defeated ${s.killed}. From the menu you can go back to your last save, or to an earlier one.`, false); }
    const winner = loop.sim.world.winner;
    if (client.mode === 'play' && winner !== null && !ended) { ended = true; client.paused = true; empire.close(); const s = loop.sim.world.players[client.me].stats, id = loop.sim.config.campaign?.province, at = provinceOf(id), won = winner === client.me, loser = client.me === winner ? (client.me === 0 ? 1 : 0) : client.me, stood = [...buildings(loop.sim.world, loser)].some(b => b.type === 'townCenter' && b.complete), sum = `${stood ? (won ? 'The enemy has nobody left and cannot train anyone. ' : 'Nobody is left, and you cannot pay for anyone new. ') : ''}You trained ${s.trained}, lost ${s.lost} and defeated ${s.killed}.`; if (from !== 'edit' && from !== 'world') clearMatch(from); const fought = outcome(loop.sim.world, client.me); if (fought) { result(fought.rows); return show(fought.title, fought.lead, false); }
      show(won ? (at ? `${at.name} is yours` : 'Victory') : 'Defeat', won || !at ? sum : `${sum} Nothing is lost: your veterans and research are as they were.${loop.sim.config.scenario?.difficulty ? ' To make it easier, go back to the map and set the enemy to Gentle.' : ''}`, false); if (won && id && from === 'campaign') { el('mid').hidden = true; campaign.spoils(loop.sim.world, id); }
    }
  };
  requestAnimationFrame(frame);
  if (import.meta.env.DEV || location.hash === '#test') Object.assign(window, { game: { loop, client, cam, view, start, empire, carts } });
}
if (hot?.ready) hot.ready(boot); else boot(hot?.data ?? {});
