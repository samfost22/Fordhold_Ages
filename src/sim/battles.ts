import type { Battlefield, BlockDef, Step } from './battlefield';
import type { PlayerId, UnitType } from './types';

/** Everything the page says about a battle. Only `field` reaches the rules. The first of each pair is Rome, the second the enemy. */
export interface FamousBattle {
  field: Battlefield; name: string; date: string; place: string;
  sides: [string, string]; leaders: [string, string]; winner: PlayerId;
  /** Shown before the battle, and what really happened. */ intro: string; story: string;
  /** Where the size of each army comes from, and what we had to assume. */ numbers: [string, string]; assumed: string;
  /** The real losses, as told. */ losses: [string, string];
  sources: { name: string; url: string }[];
}
/** Tiles right of the middle and up from it, as the player sees the field, to map tiles in steps of an eighth. */
const at = (right: number, up: number): [number, number] => [Math.round((31.5 + (right - up) * 0.7071) * 8) / 8, Math.round((31.5 - (right + up) * 0.7071) * 8) / 8];
/** Rome stands at the bottom and looks up, the enemy at the top looks down. */
const UP = 5, DOWN = 1;
const block = (owner: PlayerId, name: string, ranks: [UnitType, number][], right: number, up: number, files: number, plan: Step[], o: Partial<BlockDef> = {}): BlockDef => ({ owner, name, ranks, at: at(right, up), heading: owner ? DOWN : UP, files, plan, ...o });
const HORSE = { gap: 800 };

const SENTINUM: FamousBattle = {
  name: 'Sentinum', date: '295 BC', place: 'Umbria, near today\'s Sassoferrato', winner: 0,
  sides: ['Rome', 'Samnites and Gauls'], leaders: ['Fabius Rullianus and Decius Mus', 'Gellius Egnatius'],
  intro: 'Samnites and Gauls have joined forces to stop Rome. Whoever wins here will lead Italy.',
  story: 'Fabius on the right held back and let the Samnites tire. On the left Decius attacked at once, until Gallic chariots scattered his horsemen. He gave his life in a sacred vow to save the day. Then Fabius sent riders around the enemy, and both armies broke.',
  numbers: ['Livy names four legions, 1,000 Campanian horsemen, and allies who outnumbered the citizens. The total of 40,000 is a modern estimate.', 'Livy counts 25,000 dead, 8,000 captured and 5,000 who got away: 38,000. He himself does not believe the 1,000,000 that others reported.'],
  assumed: 'How the armies split into units is our assumption. Livy gives no numbers for that.',
  losses: ['8,700 dead: 7,000 under Decius, 1,700 under Fabius', '25,000 dead, 8,000 captured'],
  sources: [{ name: 'Livy 10.26 to 10.30', url: 'https://www.perseus.tufts.edu/hopper/text?doc=Liv.+10.27' }, { name: 'Overview', url: 'https://en.wikipedia.org/wiki/Battle_of_Sentinum' }],
  field: { id: 'sentinum', breaks: [50, 50], ground: [{ kind: 'trees', from: at(-22, 20), to: at(-12, 27), wide: 5 }, { kind: 'trees', from: at(14, -27), to: at(24, -20), wide: 5 }], blocks: [
    block(0, 'Decius\' horse', [['rider', 15]], -28, -8, 8, [{ when: { after: 0 }, do: 'charge', target: 'Gallic horse' }], HORSE),
    block(0, 'Legions V, VI', [['veles', 24], ['hastatus', 24], ['princeps', 24], ['triarius', 12]], -14.5, -8, 24, [{ when: { after: 6 }, do: 'charge', target: 'Right Gauls' }]),
    block(0, 'Left allies', [['hastatus', 36], ['princeps', 36]], -21, -14, 18, [{ when: { after: 30 }, do: 'charge', target: 'Right Gauls' }]),
    block(0, 'Reserve', [['princeps', 24], ['triarius', 24]], 0, -18, 16, [{ when: { after: 150, lost: ['Legions V, VI', 25] }, do: 'charge', target: 'Left Gauls' }]),
    block(0, 'Right allies', [['hastatus', 36], ['princeps', 36]], 3, -9, 18, [{ when: { after: 150, fighting: 'Right allies' }, do: 'charge', target: 'Right Samnites' }]),
    block(0, 'Legions I, III', [['veles', 24], ['hastatus', 24], ['princeps', 24], ['triarius', 12]], 15, -9, 24, [{ when: { after: 150, fighting: 'Legions I, III' }, do: 'charge', target: 'Left Samnites' }]),
    block(0, 'Fabius\' horse', [['rider', 15]], 28, -10, 8, [{ when: { after: 120 }, do: 'march', to: at(32, 8) }, { do: 'charge', target: 'Left Samnites' }], HORSE),
    block(0, 'Campanians', [['rider', 10]], -17, -22, 5, [{ when: { after: 130, lost: ['Legions V, VI', 30] }, do: 'march', to: at(-38, -4) }, { do: 'march', to: at(-38, 4) }, { do: 'march', to: at(-25, 16) }, { do: 'march', to: at(-19, 15) }, { do: 'charge', target: 'Right Gauls' }], HORSE),
    block(1, 'Gallic horse', [['rider', 20]], -28, 9, 10, [{ when: { after: 4 }, do: 'charge', target: 'Decius\' horse' }], HORSE),
    block(1, 'Chariots', [['chariot', 6]], -21, 15, 6, [{ when: { after: 40, lost: ['Gallic horse', 25] }, do: 'charge', target: 'Decius\' horse' }, { when: { lost: ['Decius\' horse', 85] }, do: 'charge', target: 'Legions V, VI' }], { gap: 1200 }),
    block(1, 'Right Gauls', [['gaul', 75]], -16, 9, 20, [{ when: { after: 5 }, do: 'charge', target: 'Legions V, VI' }]),
    block(1, 'Left Gauls', [['gaul', 75]], -4, 9, 20, [{ when: { after: 5 }, do: 'charge', target: 'Left allies' }]),
    block(1, 'Right Samnites', [['hillman', 80], ['javelineer', 14]], 8, 9, 20, [{ when: { after: 5 }, do: 'charge', target: 'Right allies' }]),
    block(1, 'Left Samnites', [['hillman', 80], ['javelineer', 14]], 20, 9, 20, [{ when: { after: 5 }, do: 'charge', target: 'Legions I, III' }]),
    block(1, 'Samnite horse', [['rider', 16]], 30, 10, 8, [{ when: { after: 20 }, do: 'charge', target: 'Fabius\' horse' }], HORSE),
  ] },
};

export const BATTLES: readonly FamousBattle[] = [SENTINUM];
/** Men of one kind of soldier or of a whole army. Elephants are not men, so they do not count. */
export const men = (f: Battlefield, p: PlayerId, t?: UnitType): number => f.blocks.reduce((n, b) => n + (b.owner === p ? b.ranks.reduce((k, [r, c]) => k + (r !== 'elephant' && (t === undefined || r === t) ? c * 100 : 0), 0) : 0), 0);
