import type { SimEvent } from '../sim/types';
let ctx: AudioContext | null = null, last = 0;
export function unlock(): void { try { ctx ??= new AudioContext(); void ctx.resume(); } catch { /* no audio device */ } }
function tone(f: number, d: number, type: OscillatorType, v: number, delay = 0): void { if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + delay; o.type = type; o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + d); }
export function hear(events: SimEvent[], me: number): void {
  for (const e of events) {
    if (e.type === 'trained' && e.owner === me) tone(440, 0.1, 'triangle', 0.05);
    if (e.type === 'built' && e.owner === me) { tone(523, 0.12, 'triangle', 0.06); tone(784, 0.2, 'triangle', 0.05, 0.1); }
    if (e.type === 'researched' && e.owner === me) [392, 494, 587, 784].forEach((f, i) => tone(f, 0.25, 'triangle', 0.05, i * 0.1));
    if (e.type === 'truceOver') { tone(196, 0.9, 'sawtooth', 0.05); tone(294, 0.9, 'sawtooth', 0.04, 0.25); }
    if (((e.type === 'raid' || e.type === 'gathering' || e.type === 'fleet') && e.on === me) || (e.type === 'punicWar' && me === 0)) { tone(147, 0.5, 'sawtooth', 0.05); tone(147, 0.5, 'sawtooth', 0.05, 0.6); }
    if (e.type === 'rammed') tone(e.hard ? 90 : 130, 0.35, 'sawtooth', 0.05);
    if (e.type === 'captured' && e.by === me) { tone(392, 0.15, 'triangle', 0.05); tone(587, 0.25, 'triangle', 0.05, 0.12); }
    if (e.type === 'rejected' && e.owner === me) tone(140, 0.1, 'square', 0.03);
    if (e.type === 'hit' && performance.now() - last > 70) { last = performance.now(); tone(260 + (e.id % 7) * 25, 0.05, 'square', 0.015); }
  }
}
