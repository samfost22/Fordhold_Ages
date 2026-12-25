import type { Sim } from '../sim/sim';
import type { BuildingType, PlayerId, ResourceKind, World } from '../sim/types';
import { buildings, units } from '../sim/world';

interface Step { title: string; text: string; done(w: World, me: PlayerId): boolean }
const working = (r: ResourceKind) => (w: World, me: PlayerId): boolean => [...units(w, me)].some(u => (u.order?.kind === 'gather' || u.order?.kind === 'return') && u.order.resource === r);
const has = (t: BuildingType, complete = true) => (w: World, me: PlayerId): boolean => [...buildings(w, me)].some(b => b.type === t && (b.complete || !complete));
const STEPS: readonly Step[] = [
  { title: 'Gather food', text: 'Drag a box around 2 villagers, then right-click a berry bush. They carry it home on their own.', done: working('food') },
  { title: 'Gather wood', text: 'Select the other 2 villagers and right-click a tree. Wood pays for every building.', done: working('wood') },
  { title: 'Train villagers', text: 'Click the Town Center and press Q, or press Y and switch on Villager to keep training on its own. New villagers find work by themselves.', done: (w, me) => [...units(w, me)].length >= 6 },
  { title: 'Plant a field', text: 'Select a villager, press E, then click open ground beside the Town Center. It costs 60 wood, feeds 2 villagers and never runs out.', done: has('farm', false) },
  { title: 'Build a house', text: 'Select a villager and press Q. Each house makes room for 6 more people.', done: has('house') },
  { title: 'Mine stone', text: 'Right-click the pale grey rocks near your base. A Barracks needs 60 stone.', done: (w, me) => w.players[me].stock.stone >= 60 || has('barracks', false)(w, me) },
  { title: 'Build a Barracks', text: 'Select a villager and press X. It costs 140 wood and 60 stone.', done: has('barracks') },
  { title: 'Fence your base', text: 'Select a villager, press C and drag a line across the open side. Then press V and click a piece to make a gate. 2 wood per piece.', done: has('wall') },
  { title: 'Mine gold', text: 'Right-click the rocks with yellow veins. Slingers and riders cost gold.', done: working('gold') },
  { title: 'Raise an army', text: 'Click the Barracks. Press Y and switch on the soldiers you want. Every Barracks follows. Have 5 before the first raid.', done: (w, me) => [...units(w, me)].filter(u => u.type !== 'villager').length >= 5 },
  { title: 'Enter the Kingdom era', text: 'Click the Town Center and choose Kingdom, 200 food and 100 wood. Your whole town upgrades, and Light Riders and Watchtowers unlock.', done: (w, me) => w.players[me].level >= 2 },
  { title: 'Fortify', text: 'Select a villager. B places a Watchtower. The Town Center can turn every fence to stone.', done: has('tower') },
  { title: 'Upgrade your sites', text: 'Click a Mill, Lumber Camp, Mining Camp or Barracks to research its upgrades.', done: (w, me) => w.players[me].techs.length >= 4 },
  { title: 'Enter the Early Republic', text: 'Costs 400 food and 150 gold. It unlocks Rams and the best gear.', done: (w, me) => w.players[me].level >= w.maxEra },
  { title: 'Raze the enemy Town Center', text: 'It stands across the river to the east. Press F, then click there to march and fight on the way. Bring Rams for walls and towers.', done: () => false },
];
/** Walks a new player through the opening. Steps only move forward within one match. */
export class Guide {
  private sim: Sim | null = null; private step = 0;
  current(sim: Sim, me: PlayerId): Step | null {
    if (sim !== this.sim) { this.sim = sim; this.step = 0; }
    while (STEPS[this.step]?.done(sim.world, me)) this.step++;
    return STEPS[this.step] ?? null;
  }
}
