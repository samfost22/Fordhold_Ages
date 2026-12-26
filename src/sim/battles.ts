import type { Battlefield, BlockDef, Step } from './battlefield';
import { UNITS } from './data';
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

const HERACLEA: FamousBattle = {
  name: 'Heraclea', date: '280 BC', place: 'Lucania, on the river Siris', winner: 1,
  sides: ['Rome', 'Pyrrhus of Epirus'], leaders: ['Valerius Laevinus', 'King Pyrrhus'],
  intro: 'A Greek king has landed to help Tarentum. For the first time Romans meet the pike, and an animal they have never seen.',
  story: 'The Roman infantry crossed by a ford, the horsemen at many places. Pyrrhus charged at once, then brought up his pikemen. The fight went back and forth seven times. When he sent in the elephants, the Roman horses bolted, and Thessalian riders finished the day. After his next victory over Rome he said that one more like it would ruin him.',
  numbers: ['No ancient author gives a number. Modern estimates run from 20,000 to 45,000. This is one consul\'s army.', 'Plutarch lists what Pyrrhus shipped: 20,000 foot, 3,000 horse, 2,000 archers, 500 slingers and 20 elephants.'],
  assumed: 'A storm scattered some of the ships and 3,000 men had gone ahead. The army stands here in full, without the men of Tarentum, who are not counted anywhere.',
  losses: ['15,000 dead by one ancient account, 7,000 by another', '13,000 dead by the first account, under 4,000 by the other'],
  sources: [{ name: 'Plutarch, Pyrrhus 15 to 17', url: 'https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Plutarch/Lives/Pyrrhus*.html' }, { name: 'Overview', url: 'https://en.wikipedia.org/wiki/Battle_of_Heraclea' }],
  field: { id: 'heraclea', breaks: [50, 50], ground: [{ kind: 'water', from: at(-50, -13), to: at(50, -13), wide: 4 }, { kind: 'ford', from: at(0, -16.5), to: at(0, -9.5), wide: 13 }, { kind: 'ford', from: at(-25, -16.5), to: at(-25, -9.5), wide: 6 }, { kind: 'ford', from: at(25, -16.5), to: at(25, -9.5), wide: 6 }, { kind: 'trees', from: at(-20, 23), to: at(-10, 29), wide: 5 }], blocks: [
    block(0, 'Left horse', [['rider', 14]], -25, -5, 7, [{ when: { after: 3 }, do: 'charge', target: 'Thessalians' }], { ...HORSE, skill: 115 }),
    block(0, 'Left allies', [['hastatus', 24], ['princeps', 24]], -14.5, -5, 16, [{ when: { after: 6 }, do: 'charge', target: 'Right phalanx' }], { skill: 115 }),
    block(0, 'First legion', [['veles', 12], ['hastatus', 12], ['princeps', 12], ['triarius', 6]], -5, -5, 16, [{ when: { after: 4 }, do: 'charge', target: 'Royal phalanx' }], { skill: 115 }),
    block(0, 'Second legion', [['veles', 12], ['hastatus', 12], ['princeps', 12], ['triarius', 6]], 5, -5, 16, [{ when: { after: 4 }, do: 'charge', target: 'Royal phalanx' }], { skill: 115 }),
    block(0, 'Right allies', [['hastatus', 24], ['princeps', 24]], 14.5, -5, 16, [{ when: { after: 6 }, do: 'charge', target: 'Left phalanx' }], { skill: 115 }),
    block(0, 'Right horse', [['rider', 14]], 25, -5, 7, [{ when: { after: 3 }, do: 'charge', target: 'King\'s horse' }], { ...HORSE, skill: 115 }),
    block(0, 'Second line', [['princeps', 24], ['triarius', 18]], 0, -18, 14, [{ when: { after: 90, lost: ['First legion', 30] }, do: 'charge', target: 'Royal phalanx' }], { skill: 115 }),
    block(1, 'Thessalians', [['rider', 15]], -25, 12, 8, [{ when: { after: 3 }, do: 'charge', target: 'Left horse' }, { when: { lost: ['Left horse', 85] }, do: 'charge', target: 'Left allies' }], HORSE),
    block(1, 'Right phalanx', [['pikeman', 66]], -13, 11, 16, [{ when: { after: 10 }, do: 'charge', target: 'Left allies' }], { skill: 66 }),
    block(1, 'Royal phalanx', [['pikeman', 68]], 0, 11, 17, [{ when: { after: 10 }, do: 'march', to: at(0, 4) }, { when: { after: 60, fighting: 'Royal phalanx' }, do: 'charge', target: 'First legion' }], { skill: 66 }),
    block(1, 'Left phalanx', [['pikeman', 66]], 13, 11, 16, [{ when: { after: 10 }, do: 'charge', target: 'Right allies' }], { skill: 66 }),
    block(1, 'King\'s horse', [['rider', 15]], 25, 12, 8, [{ when: { after: 3 }, do: 'charge', target: 'Right horse' }, { when: { lost: ['Right horse', 85] }, do: 'charge', target: 'Right allies' }], HORSE),
    block(1, 'Archers', [['archer', 20], ['slinger', 5]], 0, 7, 25, [{ when: { fighting: 'Royal phalanx', after: 25 }, do: 'back', to: at(0, 18) }], { gap: 700 }),
    block(1, 'Elephants', [['elephant', 4]], 7, 22, 4, [{ when: { after: 120, lost: ['Royal phalanx', 30] }, do: 'march', to: at(25, 12) }, { do: 'charge', target: 'Right horse' }, { do: 'charge', target: 'Second legion' }], { gap: 1800 }),
  ] },
};

const CANNAE: FamousBattle = {
  name: 'Cannae', date: '216 BC', place: 'Apulia, beside the river Aufidus', winner: 1,
  sides: ['Rome', 'Hannibal'], leaders: ['Terentius Varro and Aemilius Paullus', 'Hannibal Barca'],
  intro: 'Rome has raised the largest army in its history to crush Hannibal. He has little more than half as many men, and a plan.',
  story: 'Hannibal pushed his weakest men forward and let them give ground. The legions pressed after them, closer and closer together, until his Libyans turned in from both sides. Hasdrubal had meanwhile destroyed the Roman horse by the river. He rode around the whole army and closed the ring from behind.',
  numbers: ['Polybius: 80,000 foot and a little over 6,000 horse. Livy knew smaller numbers too.', 'Polybius: about 40,000 foot, Celts included, and 10,000 horse.'],
  assumed: 'Neither author says how many Gauls, Spaniards and Libyans there were. The 10,000 men who guarded the Roman camp are on the field here, because Polybius does not say if he counted them.',
  losses: ['About 70,000 dead (Polybius) or 48,200 (Livy)', '5,700 dead (Polybius) or about 8,000 (Livy)'],
  sources: [{ name: 'Polybius 3.107 to 3.117', url: 'https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Polybius/3*.html' }, { name: 'Livy 22.45 to 22.49', url: 'https://www.perseus.tufts.edu/hopper/text?doc=Liv.+22.47' }, { name: 'Overview', url: 'https://en.wikipedia.org/wiki/Battle_of_Cannae' }],
  field: { id: 'cannae', breaks: [45, 55], ground: [{ kind: 'water', from: at(35, -30), to: at(35, 30), wide: 6 }, { kind: 'trees', from: at(-30, 12), to: at(-38, 3), wide: 4 }], blocks: [
    block(0, 'Light infantry', [['veles', 100]], 0, -5, 50, [{ when: { after: 3 }, do: 'charge', target: 'Slingers' }], { gap: 700 }),
    block(0, 'Left legions', [['hastatus', 93], ['princeps', 93], ['triarius', 47]], -13.5, -10, 26, [{ when: { after: 25 }, do: 'charge', target: 'Right Gauls' }], { skill: 67 }),
    block(0, 'Center legions', [['hastatus', 94], ['princeps', 94], ['triarius', 46]], 0, -10, 26, [{ when: { after: 20 }, do: 'charge', target: 'Center' }], { skill: 67 }),
    block(0, 'Right legions', [['hastatus', 93], ['princeps', 93], ['triarius', 47]], 13.5, -10, 26, [{ when: { after: 25 }, do: 'charge', target: 'Left Spaniards' }], { skill: 67 }),
    block(0, 'Roman horse', [['rider', 24]], 26, -8, 10, [{ when: { after: 4 }, do: 'charge', target: 'Hasdrubal' }], HORSE),
    block(0, 'Allied horse', [['rider', 36]], -27, -8, 14, [{ when: { after: 8 }, do: 'charge', target: 'Numidians' }], HORSE),
    block(1, 'Slingers', [['slinger', 40], ['veles', 40]], 0, 4, 40, [{ when: { after: 28, lost: ['Slingers', 15] }, do: 'back', to: at(0, 19) }, { when: { after: 120 }, do: 'charge' }], { gap: 700 }),
    block(1, 'Right Gauls', [['gaul', 44], ['spaniard', 26]], -11, 7, 18, [{ when: { after: 80, lost: ['Right Gauls', 20] }, do: 'back', to: at(-11, 13) }, { do: 'hold' }], { skill: 125 }),
    block(1, 'Center', [['gaul', 50], ['spaniard', 30]], 0, 9, 20, [{ when: { after: 70, lost: ['Center', 15] }, do: 'back', to: at(0, 16) }, { do: 'hold' }], { skill: 125 }),
    block(1, 'Left Spaniards', [['gaul', 44], ['spaniard', 26]], 11, 7, 18, [{ when: { after: 80, lost: ['Left Spaniards', 20] }, do: 'back', to: at(11, 13) }, { do: 'hold' }], { skill: 125 }),
    block(1, 'Right Libyans', [['libyan', 50]], -24, 13, 10, [{ when: { after: 110, lost: ['Center', 30] }, do: 'march', to: at(-23, -3) }, { do: 'charge', target: 'Left legions' }], { skill: 170 }),
    block(1, 'Left Libyans', [['libyan', 50]], 25, 14, 10, [{ when: { after: 110, lost: ['Center', 30] }, do: 'march', to: at(26, -3) }, { do: 'charge', target: 'Right legions' }], { skill: 170 }),
    block(1, 'Hasdrubal', [['rider', 65]], 26, 9, 13, [{ when: { after: 3 }, do: 'charge', target: 'Roman horse' }, { when: { lost: ['Roman horse', 85] }, do: 'march', to: at(20, -20) }, { do: 'march', to: at(-10, -24) }, { do: 'charge', target: 'Allied horse' }, { when: { lost: ['Allied horse', 80] }, do: 'charge', target: 'Center legions' }], { ...HORSE, skill: 140 }),
    block(1, 'Numidians', [['numidian', 35]], -28, 7, 12, [{ when: { after: 5 }, do: 'charge', target: 'Allied horse' }, { when: { lost: ['Allied horse', 85] }, do: 'charge', target: 'Left legions' }], { ...HORSE, skill: 130 }),
  ] },
};

const ZAMA: FamousBattle = {
  name: 'Zama', date: '202 BC', place: 'Inland from Carthage, in today\'s Tunisia', winner: 0,
  sides: ['Rome and Numidia', 'Hannibal'], leaders: ['Scipio, Laelius and King Masinissa', 'Hannibal Barca'],
  intro: 'Scipio has carried the war to Africa. Hannibal is called home to save Carthage. This battle decides the war.',
  story: 'Scipio left lanes between his units, and light infantry drew the elephants through them. Laelius and Masinissa chased the enemy horse off the field. Hannibal\'s first two lines broke one after the other, but his veterans stood firm against tired Romans. Then the horsemen came back and struck them from behind.',
  numbers: ['Appian: 23,000 foot and 1,500 horse. Polybius: Masinissa brought 6,000 foot and about 4,000 horse. Appian adds 1,600 more riders under Dacamas, who are not here.', 'Appian: 50,000 men and 80 elephants. Polybius: 12,000 hired soldiers in front. Many historians today prefer 40,000 men in all.'],
  assumed: 'How large the second and third lines were is our assumption. In the real battle many elephants panicked and ran. Here they fight until they fall.',
  losses: ['Over 1,500 dead (Polybius) or 2,500 and more Numidians (Appian)', 'Over 20,000 dead and nearly as many captured (Polybius), 25,000 dead and 8,500 captured (Appian)'],
  sources: [{ name: 'Polybius 15.5 to 15.14', url: 'https://penelope.uchicago.edu/Thayer/E/Roman/Texts/Polybius/15*.html' }, { name: 'Appian, Punic Wars 40 to 48', url: 'https://www.perseus.tufts.edu/hopper/text?doc=App.+Pun.+8.40' }, { name: 'Overview', url: 'https://en.wikipedia.org/wiki/Battle_of_Zama' }],
  field: { id: 'zama', breaks: [50, 45], ground: [{ kind: 'trees', from: at(-6, 34), to: at(6, 36), wide: 4 }], blocks: [
    block(0, 'Velites', [['veles', 40]], 0, -4, 40, [{ when: { after: 3 }, do: 'charge', target: 'Elephants' }], { gap: 700, skill: 145 }),
    block(0, 'Left hastati', [['hastatus', 38]], -8, -8, 19, [{ when: { after: 45 }, do: 'charge', target: 'Gauls' }], { skill: 146 }),
    block(0, 'Right hastati', [['hastatus', 37]], 8, -8, 19, [{ when: { after: 45 }, do: 'charge', target: 'Moors' }], { skill: 146 }),
    block(0, 'Left principes', [['princeps', 38]], -8, -13, 19, [{ when: { after: 100, lost: ['Left hastati', 40] }, do: 'charge', target: 'Gauls' }], { skill: 146 }),
    block(0, 'Right principes', [['princeps', 37]], 8, -13, 19, [{ when: { after: 100, lost: ['Right hastati', 40] }, do: 'charge', target: 'Libyans' }], { skill: 146 }),
    block(0, 'Triarii', [['triarius', 40]], 0, -18, 20, [{ when: { after: 200, lost: ['Left principes', 40] }, do: 'charge', target: 'Carthaginians' }], { skill: 146 }),
    block(0, 'Numidian foot', [['veles', 60]], 21, -9, 15, [{ when: { after: 50 }, do: 'charge', target: 'Moors' }], { gap: 600 }),
    block(0, 'Laelius', [['rider', 15]], -26, -8, 8, [{ when: { after: 8 }, do: 'charge', target: 'Punic horse' }, { when: { lost: ['Punic horse', 85] }, do: 'march', to: at(-22, 19) }, { do: 'charge', target: 'Right veterans' }], { ...HORSE, skill: 180 }),
    block(0, 'Masinissa', [['numidian', 40]], 29, -5, 12, [{ when: { after: 5 }, do: 'charge', target: 'Tychaeus' }, { when: { lost: ['Tychaeus', 85] }, do: 'march', to: at(24, 18) }, { do: 'charge', target: 'Left veterans' }], { ...HORSE, skill: 140 }),
    block(1, 'Elephants', [['elephant', 16]], 0, 5, 16, [{ when: { after: 2 }, do: 'charge', target: 'Velites' }, { when: { lost: ['Velites', 70] }, do: 'charge', target: 'Left hastati' }], { gap: 1800, skill: 60 }),
    block(1, 'Gauls', [['gaul', 80]], -8, 10, 24, [{ when: { after: 25 }, do: 'charge', target: 'Left hastati' }], { skill: 80 }),
    block(1, 'Moors', [['veles', 20], ['slinger', 20]], 9, 10, 20, [{ when: { after: 25 }, do: 'charge', target: 'Right hastati' }], { gap: 700, skill: 80 }),
    block(1, 'Carthaginians', [['militia', 100]], -7, 15.5, 25, [{ when: { after: 130, lost: ['Gauls', 60] }, do: 'charge' }], { skill: 60 }),
    block(1, 'Libyans', [['libyan', 60]], 9, 15.5, 20, [{ when: { after: 130, lost: ['Moors', 60] }, do: 'charge' }], { skill: 80 }),
    block(1, 'Right veterans', [['libyan', 90]], -8, 23, 22, [{ when: { after: 230, lost: ['Carthaginians', 50] }, do: 'charge' }], { skill: 115 }),
    block(1, 'Left veterans', [['libyan', 90]], 8, 23, 22, [{ when: { after: 230, lost: ['Libyans', 50] }, do: 'charge' }], { skill: 115 }),
    block(1, 'Punic horse', [['rider', 20]], -27, 9, 8, [{ when: { after: 8 }, do: 'charge', target: 'Laelius' }], HORSE),
    block(1, 'Tychaeus', [['numidian', 20]], 28, 9, 8, [{ when: { after: 8 }, do: 'charge', target: 'Masinissa' }], HORSE),
  ] },
};

export const BATTLES: readonly FamousBattle[] = [SENTINUM, HERACLEA, CANNAE, ZAMA];
export const beasts = (f: Battlefield, p: PlayerId): number => f.blocks.reduce((n, b) => n + (b.owner === p ? b.ranks.reduce((k, [r, c]) => k + c * (UNITS[r].beasts ?? 0), 0) : 0), 0);
/** Men of one kind of soldier or of a whole army. Elephants are not men, so they do not count. */
export const men = (f: Battlefield, p: PlayerId, t?: UnitType): number => f.blocks.reduce((n, b) => n + (b.owner === p ? b.ranks.reduce((k, [r, c]) => k + (r !== 'elephant' && (t === undefined || r === t) ? c * 100 : 0), 0) : 0), 0);
