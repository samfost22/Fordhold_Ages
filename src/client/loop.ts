import type { Command } from '../sim/commands';
import type { Sim } from '../sim/sim';
import { TICK_RATE, type SimEvent } from '../sim/types';
import { units } from '../sim/world';

/**
 * Fixed-timestep driver. Wall time decides how many whole ticks run; the leftover fraction is only
 * used to interpolate drawing, so frame rate can never influence the simulation.
 */
export class Loop {
  readonly queue: Command[] = [];
  readonly previous = new Map<number, { x: number; y: number }>();
  alpha = 0; tickMs = 0;
  private bank = 0;
  constructor(public sim: Sim, private readonly onEvents: (e: SimEvent[]) => void) {}

  advance(seconds: number, speed: number, paused: boolean): void {
    if (paused) { this.alpha = 1; return; }
    this.bank += Math.min(seconds, 0.25) * speed * TICK_RATE;
    for (let n = 0; this.bank >= 1; n++) { if (n >= 20) { this.bank = 0; break; } this.bank--; this.step(); }
    this.alpha = this.bank;
  }
  step(): void {
    this.previous.clear();
    for (const u of units(this.sim.world)) this.previous.set(u.id, { x: u.x, y: u.y });
    const t = performance.now();
    this.sim.tick(this.queue.splice(0));
    this.tickMs += (performance.now() - t - this.tickMs) * 0.08;
    this.onEvents(this.sim.world.events);
  }
}
