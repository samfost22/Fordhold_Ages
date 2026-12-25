# Fordhold: Italy chapter plan

## Context
Fordhold is a deterministic browser RTS with seven eras, ending in walking machines. The game becomes fully Roman: the old eras are scrapped, not kept beside the new ones, and survive only in the `v1-seven-ages` tag. The long-term goal is a campaign that keeps expanding outward from Rome, chapter after chapter. This work builds the first chapter on the same engine: a campaign map with three provinces (Latium, Etruria, Samnium), one match each, and rewards, research and soldiers that carry forward. Only the Italy chapter gets built. PR 1 is merged, so `main` (b49f189) already holds the raid, scenario and hash fixes this work relies on.

Approved before any game code was written. Steps a to f each end with a short summary.

**Title ideas** (one web search each found no game with the name; that is not a trademark check): *Tiberward*, *Hearths of Latium*, *Tufa and Iron*. "Fordhold" stays until you choose.

## Decisions made
- **Roman only:** Ember to Signal, their units, art, techs, text and sample maps are all deleted. Single matches and the scenario builder become Roman too.
- **Built to expand:** adding a province or chapter later should mean adding data, a map and art, not changing the engine (see "Room to expand").
- **Era:** Latium starts in Village. The 2nd and 3rd provinces start in Kingdom. All cap at Early Republic. Gear and site research carries and wakes when you reach its era again; era does not carry.
- **Soldiers:** after a win you choose up to 10 survivors, with the 10 most valuable already ticked.
- **Old codes:** v1 and v2 convert (footman to spear militia, bowman to slinger, lancer to light rider, eras above 3 to Early Republic). Codes with cannons, gliders or striders are refused by name.
- **My defaults, say if you disagree:**
  - You always play Rome; the rival is always the peoples of Italy, in every province and in single matches.
  - Rewards are fixed per province and stack.
  - Losing or leaving costs nothing.
  - Campaign and single matches have separate save slots.

## Data model (`src/sim`)
| Thing | Shape | Notes |
|---|---|---|
| Eras | `ERAS` keeps 7 names, new `LAST_ERA = 3` | Eras 4 to 7 are names only: no techs, units or art. UI and parser clamp to `LAST_ERA` |
| Units | villager, militia, slinger, rider, ram, hastatus, princeps, triarius, hillman, javelineer | `UnitDef` gains `side`, `heavy`, `bonusVs`, `forest`; loses `flies`, `until`, `splash` |
| Sides | `Player.side: SideId`, today `'rome' \| 'italic'` | A key into a table, so more rivals can be added. `canTrain` and `BUILDINGS.trains` filter on it |
| Heading | `Unit.heading` 0 to 7 | Today `facing` is only left or right, which cannot tell front from behind |
| Shield wall | `Unit.shield: boolean`, new command `stance` | The name `wall` is already the fence command |
| Roads | `World.roads: Uint8Array` | One byte per tile, like `fields` |
| Rewards | `Player.boons: BoonId[]` | Read only through `upgrades.ts`, like techs |
| Campaign start | `SimConfig.campaign?: { province, boons, known, lessons, veterans }` | Part of the config, so replays and match saves carry it. Not part of shareable codes |

All new match state goes into `hashWorld` and the snapshot. The hash also gains projectile origin (`x`, `y`), because the shield wall will read it. Snapshot becomes version 2; an old saved match is declined with a message.

## How the mechanics work
**Three lines, three jobs** (all numbers are starting points, to be tuned)
- **Hastati:** throw one javelin volley on contact, then sword. Cheap; best at opening a fight.
- **Principes:** best armor and staying power in melee. Win long fights.
- **Triarii:** long spears, strong against riders and when holding still. Expensive and slow.
- Militia cost food and wood only. Fields never run out, so a side with no gold can always raise troops. This targets the remaining stalemates (6 of 72 games).

**Shield wall** (hastati, principes, triarii). Missiles from the front half do 30% damage, from behind 150%. Speed 50%, attack slower. Front or behind is the sign of an integer dot product between heading and the shot's origin, so no trigonometry.

**Roads.** Villagers drag them like fences. A road segment is a site while being built, then becomes a flag on the ground: nothing to attack, both sides can use it, fords allowed, stays under gates. Units move 40% faster. In `findPath` a road step costs 714 instead of 1000, and the distance estimate is scaled to match only when the map has roads, so paths stay optimal and road-free maps cost no more than today.

**Supply: the cost of pushing outward.** One rule covers both ideas, tiredness and resource use. It depends on where soldiers are, not how far they have walked, so it can be seen on the map and planned for.
- **In supply** (about 12 tiles from your Forum, Granary or Castra, or 3 tiles from a road connected to one): no cost, full strength.
- **Out of supply:** each soldier eats 1 food every 15 seconds from your stores. Ten men away for 5 minutes cost 200 food.
- **Out of supply and no food:** they turn hungry: 20% less damage and speed. They never die or desert from it, and recover on returning to supply or when food arrives.
- **How you push further:** extend a road or build a Granary near the front. This gives roads a second job and makes the enemy's roads worth taking.
- Villagers are exempt. Hill fighters live off the land in forest, so Samnium feels different to invade. Rome's and the rival's soldiers otherwise follow the same rule.
- **Shown clearly:** supplied land is outlined while soldiers are selected, a small bread icon marks soldiers eating or hungry, and the top bar shows food use.
- **In code:** `Player.supply: Uint8Array`, refilled every 20 ticks by a flood along roads in tile order; `Unit.hungry: boolean`. Both hashed and in snapshots. Effects are read through `upgrades.ts`. The AI checks its food before a raid and builds toward the front.

**Forest.** A tile counts as forest when 3 or more trees stand within 2 tiles. Hill fighters and javelin throwers gain damage and armor there. It is worked out from the trees, so no new state, and cutting the wood down is a real counter. The HUD shows the bonus.

**Rival AI.** Same `think()` in `ai.ts`, split into a shared economy and a per-side army plan. The rival gathers in the nearest forest, prefers forest routes, and pulls back to the trees when outnumbered. The Roman plan (needed for AI-against-AI tests) mixes the three lines, uses shield wall under fire, and builds one road toward its rally point.

## How technology grows: following Roman history
**Rule:** nothing appears before Rome had it, and every item has a source and date in `docs/history.md`. Where the evidence is thin or disputed, the entry says so. Gameplay sets costs and effects, history sets what exists and when.

**1. During a match: eras.** Research the next era at the Forum. The whole town changes when it finishes: buildings are redrawn and toughened, soldiers re-equip, new units and research appear (`completeTech` already works this way).
| Era | Period | What Rome gains |
|---|---|---|
| Village | to about 625 BC | Huts, villagers, spear militia, slingers, fields, fences |
| Kingdom | about 625 to 509 BC | Terracotta roofs, tufa bases, light riders, Watchtowers, dirt roads, round bronze shields |
| Early Republic | 509 to 264 BC | Three-line infantry, oblong shields and shield wall, rams, paved roads |

**2. During a match: research at buildings.**
| Item | Era | Effect | Basis |
|---|---|---|---|
| Iron axes; ard plough; pit props | Village | Wood; food; gold and stone | Names and dates still to be checked |
| Drained fields | Kingdom | Food | Great Drain (Cloaca Maxima), traditionally about 600 BC |
| Iron spearheads | Kingdom | Weapons | To be checked |
| Bronze armor | Kingdom | Armor | Greek-style kit in Etruria by about 650 BC; its date at Rome is debated |
| Soldiers' pay | Early Republic | Faster training | 406 BC in Livy, disputed |
| Bronze heart-guards | Early Republic | Armor | Polybius 6.23, to be confirmed |
| Paved roads | Early Republic | Faster road travel | Via Appia, 312 BC; older unpaved roads existed |
| Aqueduct | Early Republic | More people per Domus | Aqua Appia, 312 BC |

**3. Between matches: Rome learns from those it defeats.** This is an ancient idea, not mine: a Greek text, the *Ineditum Vaticanum*, has a Roman say exactly that. Each province teaches one item, researched once in a later match and then kept:
| Province | Lesson | Basis |
|---|---|---|
| Etruria | **Grotta Oscura tufa:** much stronger walls and towers | Quarries taken with Veii in 396 BC; the great wall followed, traditionally 378 BC |
| Samnium | **Heavy javelins:** stronger opening volley for hastati | Samnite or Etruscan origin, disputed |
| Latium | **Latin allies:** cheaper, faster-trained riders | Settlement after the Latin War, 338 BC, to be checked |

- The lesson is on top of the reward, and the province card shows both with its date. The last province's lesson waits for the next chapter.
- **Carried research is remembered, then wakes with its era**, so you start ahead but not overpowered.
- The enemy researches by the same rules, with no free upgrades.
- A technology timeline on the campaign map shows what you know, what is next, its date and which province teaches the rest.

**Kept for later chapters because they come later:** mail armor (3rd century BC), artillery, concrete, professional legions. Those chapters add entries to `TECHS`, not new systems. None is started now.

**Known stretches to list openly:** rams this early have little direct evidence, the shield wall and supply are simplifications, and a match squeezes centuries into minutes.

**In code:** `TechDef` gains `lesson?: ProvinceId`; `Player.known: TechId[]` holds carried research that has not woken yet (hashed and in snapshots). `techsAt` and `completeTech` in `upgrades.ts` apply both, so no other system reads technology directly.

## Provinces (`src/sim/provinces.ts`)
| Province | Map idea | Reward |
|---|---|---|
| Latium | The Tiber with fords, open farmland | Every later match starts with +200 food |
| Etruria | Walled hilltop town, rich gold and stone | Buildings go up 25% faster |
| Samnium | Dense forest, narrow passes | Soldiers cost 15% less |

Each is a `Scenario` built from a fixed seed with the existing `emptyWorld`, `addNode`, `fits` and `exportScenario`, the way `samples()` already works. `Scenario` becomes version 3, adding `roads` as base-36 gaps cleaned by the existing `cleanGaps`. Maps are original layouts inspired by the geography, not tracings.

`parseScenario` returns either a scenario or a reason. **Existing hazard to fix here:** saved scenarios that fail to parse are dropped from the list, and the next save then deletes them for good. Refused ones will stay listed with their reason.

## Campaign (`src/client/campaign.ts`, `src/render/campaignMap.ts`)
- Progress is `{ version, won, known, veterans }` in `fordhold.campaign`, parsed as untrusted input like scenarios.
- Pure functions (`available`, `afterWin`, `configFor`) hold the rules and are tested without a browser.
- The map is a drawn canvas of central Italy with real HTML buttons over it, so it works by keyboard. Choosing a province shows its reward before you commit.
- Flow: map, province card, match, victory, choose soldiers, map.

## Room to expand
The structure allows for later chapters; none of their content is started.
- **Provinces are a graph.** Each entry has an id, chapter, neighbors, map position, start and last era, rival, scenario and reward. You can attack any province next to land you hold. For Italy: Latium borders Rome, and both Etruria and Samnium border Latium, which gives exactly the order you asked for.
- **Rivals are data:** `RIVALS` holds name, colors, unit list and AI habits. The peoples of Italy are the only entry. A later rival is a new entry plus its units and art.
- **Last era belongs to the province**, not to one global limit. `LAST_ERA` only marks how far art and balance are finished.
- **Campaign saves last.** They store province ids, not positions, so a finished Italy save carries on when new provinces appear. Unknown ids are ignored, never a crash.
- **The map canvas scrolls and zooms from province positions**, so it can grow past Italy without a redesign.
- **Known limit for later:** stacking rewards forever would break balance. A long campaign will need a cap or a choice of active rewards. Three provinces do not, so I only note it.

## Reused, removed, rewritten
- **Reused unchanged or nearly:** `Sim`, replay, fixed-step loop, fog, vision, gathering, camera, `Pen`, sprite cache, auto-train, prep time, difficulty, fences and gates.
- **Removed:** cannon, glider, strider, muskets, beams, shell splash, flying, their techs, art, sounds and tests, plus the third tier of site and gear upgrades.
- **Rewritten:** building and unit painters in `sprites.ts`, guide steps, `index.html` text, both sample scenarios.

**Look.** Village: wattle huts with thatch. Kingdom: timber and tufa with terracotta tiles. Early Republic: plastered walls, tufa bases, low-pitched terracotta roofs. Renames: Forum, Domus, Granary, Castra, Watchtower. Internal ids (`townCenter` and so on) stay, so old codes keep loading. Rome is red and the rival a light blue; today the player is blue and the enemy red, so this swaps. Banner and shield shapes also differ (oblong for Rome, round for the rival), and I will check screenshots through simulated protan, deutan and tritan vision.

## Files
- **New:** `sim/provinces.ts`, `client/campaign.ts`, `render/campaignMap.ts`, `docs/roman-plan.md`, `docs/history.md`, `tests/roman.test.ts`, `tests/campaign.test.ts`
- **Heavy changes:** `sim/{types,data,upgrades,ai,scenario}.ts`, `render/{sprites,icons}.ts`, `client/{hud,guide,library,editor}.ts`, `main.ts`, `index.html`, `style.css`
- **Small, careful changes:** `sim/{math,snapshot,pathfind,commands,world,mapgen}.ts`, `sim/systems/{movement,combat,construction,production}.ts`, `render/{renderer,minimap}.ts`

## Milestones
0. Tag `main` as `v1-seven-ages` and push the tag. Create `roman-italy` from it. Commit this plan.
   - a. Remove late eras and machines, rename eras, convert old codes. Tests green.
   - b. Roman units, buildings and art for three eras. Start `docs/history.md`.
   - c. Roads, then supply, then shield wall, as separate commits.
   - d. Rival units and AI.
   - e. Provinces, rewards, carry-over, campaign map and saves.
   - f. Guide, README, CLAUDE.md, balance report, screenshots, PR to `main` for you to merge.

## Risks
| Risk | Plan |
|---|---|
| Balance is the largest unknown: new units, two different sides, 15 to 25 minutes | Reuse the equal-cost arena and seeded batches from the last round after steps b, c, d and e, not only at the end |
| Carry-over snowballs and makes the last province trivial | Carried research sleeps until its era. Test Etruria and Samnium with and without full carry-over; strengthen the later rivals by map and difficulty, never by hidden income |
| AI win rate is not human win rate | Report both sides plainly. You are the only human playtester |
| Supply favors the defender, which could bring stalemates back | Run the same 20 seeds with supply on and off. If undecided games rise or the median passes 25 minutes, soften the numbers, and tell you if it still hurts |
| Roads slow down pathfinding | Measure before and after on the same seeds |
| A hash or snapshot gap | A test for each new field: change it, expect a different hash; save, load, keep playing, expect the same hash |
| Building for expansion grows into building later chapters | Only the structures listed under "Room to expand"; every one is used by Italy itself |
| History | Early Rome is thinly and partly unreliably sourced. The date of the three-line army is disputed (roughly 315 to 300 BC), and one label for Latins, Etruscans and Samnites is a simplification. All of it gets listed in `docs/history.md`. Any item I cannot support from a reliable source by step b is renamed or dropped |

## Verification
- `npm test` and `npm run build:single` before every commit. New tests: carried research wakes only with its era, lessons appear only after their province, a made-up fourth province added in a test becomes available and playable without engine changes, an Italy save survives it, roads (built, faster, preferred only when they save time), supply (cost, hunger, recovery, road link cut or extended), shield wall (front, behind, speed), forest bonus, rewards, carry-over, campaign saves (damaged and tampered), v1 and v2 codes, side restrictions. I break each new rule on purpose to prove its test catches it.
- Replay check and save, load, continue on full matches in every province.
- **Balance report:** 20 seeded AI games per province at Even, plus the later two with carry-over. Win rate, median and range of length, stalemates. Targets: median 15 to 25 minutes, no game undecided at 40 minutes, neither side above 65%. If a target is missed I say so and show the numbers.
- **Browser playthrough** of `dist/fordhold.html` in Chromium with screenshots: campaign map, win Latium, reward, choose soldiers, start the next province, reload, continue. Menus are clicked for real; the match itself is played by the game's own Roman AI sending normal commands at high speed.
- Final check that no later-chapter content exists.
