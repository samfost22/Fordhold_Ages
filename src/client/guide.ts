import { landOf } from '../sim/routes';
import { BUILDINGS, FOUNDING, HEALING, UNITS } from '../sim/data';
import { needsText } from '../sim/eras';
import { techCost } from '../sim/upgrades';
import type { Sim } from '../sim/sim';
import { RESOURCES, type BuildingType, type Cost, type PlayerId, type ResourceKind, type TechId, type World } from '../sim/types';
import { forums, sum, wealth } from '../sim/towns';
import { bears, buildings, centerX, centerY, units, warship } from '../sim/world';

type Text = string | ((w: World, me: PlayerId) => string);
interface Step { title: string; text: Text; done(w: World, me: PlayerId): boolean }
const working = (r: ResourceKind) => (w: World, me: PlayerId): boolean => [...units(w, me)].some(u => (u.order?.kind === 'gather' || u.order?.kind === 'return') && u.order.resource === r);
/** Read from the table, so the guide never quotes an old price. */
const bill = (c: Cost): string => RESOURCES.filter(r => c[r]).map(r => `${c[r]} ${r}`).join(' and ');
export const price = (w: World, me: PlayerId, t: TechId): string => bill(techCost(w, me, t));
/** What an era has to be earned with, where it has to be earned. */
const earn = (w: World, me: PlayerId, era: number): string => { const all = needsText(w, me, era); return all ? `It has to be earned with ${all}. The Forum shows what is still missing. ` : ''; };
const has = (t: BuildingType, complete = true) => (w: World, me: PlayerId): boolean => [...buildings(w, me)].some(b => b.type === t && (b.complete || !complete));
/** Where the enemy Forum lies on the minimap, which shows the map turned by 45 degrees. */
function enemySide(w: World, me: PlayerId): string {
  const at = (p: PlayerId) => [...buildings(w, p)].find(b => b.type === 'townCenter'), a = at(me), b = at(me === 0 ? 1 : 0); if (!a || !b) return 'far side';
  const dx = centerX(b) - centerX(a), dy = centerY(b) - centerY(a), x = dx - dy, y = dx + dy; return Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'bottom' : 'top';
}
/** Steps for the living Europe alone count as done everywhere else. */
const europe = (done: Step['done']): Step['done'] => (w, me) => !w.europe || done(w, me);
const STEPS: readonly Step[] = [
  { title: 'Gather food', text: 'Drag a box around 2 villagers, then right-click a berry bush. They carry it home on their own.', done: working('food') },
  { title: 'Gather wood', text: 'Select the other 2 villagers and right-click a tree. Wood pays for every building.', done: working('wood') },
  { title: 'Train villagers', text: 'Click the Forum and press Q, or press Y and switch on Villager to keep training on its own. New villagers find work by themselves.', done: (w, me) => [...units(w, me)].length >= 6 },
  { title: 'Plant a field', text: 'Select a villager, press E, then click open ground beside the Forum. It costs 60 wood, feeds 2 villagers and never runs out.', done: has('farm', false) },
  { title: 'Build a Domus', text: 'Select a villager and press Q. Each Domus makes room for 6 more people, later for 10 and 15. Nothing else limits how many you can have.', done: has('house') },
  { title: 'Mine stone', text: 'Right-click the pale grey rocks near your base. A Castra needs 60 stone.', done: (w, me) => wealth(w, me).stone >= 60 || has('barracks', false)(w, me) },
  { title: 'Build a Castra', text: 'Select a villager and press X. It costs 140 wood and 60 stone.', done: has('barracks') },
  { title: 'Fence your base', text: 'Select a villager, press C and drag a line across the open side. Then press V and click a piece to make a gate. 2 wood per piece.', done: has('wall') },
  { title: 'Mine gold', text: 'Right-click the rocks with yellow veins. Slingers and riders cost gold.', done: working('gold') },
  { title: 'Raise an army', text: 'Click the Castra. Press Y and switch on the soldiers you want. Every Castra follows. Have 5 before the first raid.', done: (w, me) => [...units(w, me)].filter(bears).length >= 5 },
  { title: 'Build a Granary', text: `Select a villager, press R and click open ground beside your fields or berries. It costs ${bill(BUILDINGS.mill.cost)}, saves long walks, and the Kingdom era asks for one.`, done: europe(has('mill')) },
  { title: 'Trade at a Market', text: `Select a villager, press J and then T. A Market costs ${bill(BUILDINGS.market.cost)}. Click it to sell food, wood or stone for gold, or to buy what you lack. Each sale lowers the price, and within a few minutes it recovers.`, done: europe(has('market')) },
  { title: 'Enter the Kingdom era', text: (w, me) => `${earn(w, me, 2)}Click the Forum and choose Kingdom, ${price(w, me, 'era2')}. Your whole town upgrades, and Light Riders and Watchtowers unlock.`, done: (w, me) => w.players[me].level >= 2 },
  { title: 'Fortify', text: 'Select a villager. B places a Watchtower. The Forum can turn every fence to stone.', done: has('tower') },
  { title: 'Build a Stable', text: `Select a villager, press J for more buildings and then Q. It costs ${bill(BUILDINGS.stable.cost)}. Everyone who rides is trained there, not in the Castra.`, done: europe(has('stable')) },
  { title: 'Build a Temple', text: `Select a villager, press J and then R. It costs ${bill(BUILDINGS.temple.cost)}. It slowly heals your people within ${HEALING.around} tiles, so bring the wounded home.`, done: europe(has('temple')) },
  { title: 'Choose a great building', text: 'Select a villager and press J. In each era Rome can build one of two great buildings, once for the whole empire: in the Kingdom a Senate House for cheaper research, or a Circus Maximus for more villagers sooner. Once it stands the choice is final.', done: europe(w => w.europe!.great.length > 0) },
  { title: 'Lay a road', text: 'Select a villager, press Z and drag from your Forum toward the enemy. Everyone walks 40% faster on it. Needs the Kingdom era, 1 wood and 1 stone per piece.', done: (w, me) => w.roads.includes(me + 1) },
  { title: 'Feed your army', text: 'Far from home, each soldier eats 1 food every 15 seconds. Near a road that starts at your Forum, or near a Granary or Castra, they eat nothing. Click a soldier to see the land you can feed.', done: (w, me) => [...units(w, me)].filter(bears).length >= 8 && w.roads.filter(r => r === me + 1).length >= 8 },
  { title: 'Found a second town', text: `Select a villager, press F and click good land at least ${FOUNDING.apart} tiles from any other Forum. The closest town pays, ${bill(BUILDINGS.townCenter.cost)}. A new town has a store of its own, and that starts empty. You can also take the Forum of another people: beat it down and it is yours.`, done: europe((w, me) => [...forums(w, me)].length >= 2) },
  { title: 'Send people and goods', text: 'Click a Forum and press N. Choose villagers, soldiers and goods for another town. Everyone is faster on roads. Whoever strikes a cart down drives off with the load, so guard the way.', done: europe((w, me) => [...units(w, me)].some(u => u.type === 'cart')) },
  { title: 'Send Traders out', text: `Once two of your towns have a Market, click one and press C for a Trader. It costs ${bill(UNITS.trader.cost)} and needs room in a Domus. He goes to the other Market and back by himself and brings gold each time: 1 for every tile between the two. A road makes him faster. Right-click another Market to change his route, and guard the way.`, done: europe((w, me) => [...units(w, me)].some(u => u.type === 'trader')) },
  { title: 'Build a harbor', text: `Select a villager, press U and click flat ground on the shore, where the open sea is. It costs ${bill(BUILDINGS.harbor.cost)}. Ships do not sail on rivers.`, done: europe(has('harbor')) },
  { title: 'Cross the sea', text: 'Click the Harbor and press Q for a Transport. Then select people and right-click a far shore, such as Sicily to the south. They walk to the beach, free ships fetch them, 30 at a time, and they go on to where you clicked. You can also lead a ship yourself: right-click it with people chosen, then the sea or a shore.', done: europe((w, me) => [...units(w, me)].some(u => u.aboard || u.load && u.type !== 'cart')) },
  { title: 'Guard your ships', text: 'In the Early Republic a Harbor builds Triremes. Right-click a Transport with one to escort it, or press V and click the sea to patrol. Strike from the side or behind: that hurts three times as much. In winter ships are slower and wear down out at sea.', done: europe((w, me) => [...units(w, me)].some(warship)) },
  { title: 'Settle overseas', text: 'Sicily has grain, Sardinia gold and stone, but both have little wood. Press M, click Rome, then Found a town, and click land across the sea that you have seen. The settlers bring their goods along. After that, goods need a Harbor in both towns.', done: europe((w, me) => { const [a, ...more] = [...forums(w, me)]; return a !== undefined && more.some(b => landOf(w, (b.ty + 2) * w.size + b.tx + 2) !== landOf(w, (a.ty + 2) * w.size + a.tx + 2)); }) },
  { title: 'Look at your empire', text: 'Press M, or zoom all the way out. Click a town and set under Keep what it should always have. Your other towns send whatever is missing by themselves.', done: europe((w, me) => [...forums(w, me)].some(b => b.town!.keep.soldiers || sum(b.town!.keep.goods))) },
  { title: 'Upgrade your sites', text: 'Click a Granary, Lumber Camp, Mining Camp or Castra to research its upgrades.', done: (w, me) => w.players[me].techs.length >= 4 },
  { title: 'Enter the Early Republic', text: (w, me) => `${earn(w, me, 3)}Costs ${price(w, me, 'era3')}. It unlocks the three battle lines, Rams and the best gear.`, done: (w, me) => w.players[me].level >= 3 },
  { title: 'Build a Workshop', text: `Select a villager, press J and then E. It costs ${bill(BUILDINGS.workshop.cost)}. It builds Rams, and new buildings of its town go up 25% faster.`, done: europe(has('workshop')) },
  { title: 'Choose again', text: 'The Early Republic offers two more great buildings. The Campus Martius trains soldiers faster, the Temple of Saturn gives better prices and richer trade. Press J with a villager selected. If one is destroyed, what it does stops until you build it again.', done: europe(w => w.europe!.great.length > 1) },
  { title: 'Take a Healer along', text: `Click the Temple and press Q, or switch Healers on under Auto-train. Send them along with your army: they look after the wounded by themselves and stay out of the fight. One for every ${HEALING.per} soldiers is enough.`, done: europe((w, me) => [...units(w, me)].some(u => u.type === 'healer')) },
  { title: 'Beware of Carthage', text: 'Carthage is at war with you now. It raids your ships, and later it lands armies. You are told 90 seconds ahead which coast it will be. Send your soldiers there at once: together they beat a landing, but one by one in town they do not. Half of your people under arms is enough, a quarter often is not. It pays for every ship, so sink its fleet and you have peace for a while. Or cross over to Africa and take the city.', done: europe(w => { const c = w.europe?.punic; return !c || c.gone > 0 || w.players[c.side]!.out; }) },
  { title: 'Raise the shield wall', text: 'Select Hastati, Principes or Triarii and press X. Missiles from the front do 30% of their damage, but from behind 150%, and they walk at half speed. Press X again to lower shields.', done: (w, me) => [...units(w, me)].some(u => u.shield) },
  { title: 'Prepare for the Punic Wars', text: (w, me) => `${earn(w, me, 4)}Costs ${price(w, me, 'era4')} at the Forum. Light Infantry, the Spanish sword and silver coins make your army stronger and cheaper. The Harbor then builds Quinqueremes and can fit your warships with a boarding bridge.`, done: europe((w, me) => w.players[me].level >= 4) },
  { title: 'Raze the enemy Forum', text: (w, me) => w.europe ? 'The Latins live to the southeast, the Etruscans to the north across the Tiber. Press F, then click the map to march and fight on the way. Never send everyone: at most two peoples go for you at a time, and Gauls come over the Alps, more of them the richer you are. You are warned 90 seconds ahead.' : `It stands toward the ${enemySide(w, me)} of the minimap. Press F, then click there to march and fight on the way. Bring Rams for walls and towers, and keep out of the trees, where hill fighters hit harder.`, done: () => false },
];
/** Walks a new player through the opening. Steps only move forward within one match. */
export class Guide {
  private sim: Sim | null = null; private step = 0;
  current(sim: Sim, me: PlayerId): { title: string; text: string } | null {
    if (sim !== this.sim) { this.sim = sim; this.step = 0; }
    while (STEPS[this.step]?.done(sim.world, me)) this.step++;
    const s = STEPS[this.step]; return s ? { title: s.title, text: typeof s.text === 'string' ? s.text : s.text(sim.world, me) } : null;
  }
}
