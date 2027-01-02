# Fordhold

Original RTS about the growth of Rome. The Italy chapter and four famous battles are built. TypeScript, 2D canvas, no runtime dependencies.

## Layers (imports point downward only)
- `src/main.ts` composition root
- `src/client/` input, HUD, sound, fixed-timestep loop, per-viewer state
- `src/render/` camera, sprites, terrain, fog, minimap, debug overlay. Reads the world, never writes it
- `src/sim/` headless engine. Compiled by `tsconfig.sim.json` without DOM types

## Determinism contract (`src/sim`)
- Positions are integers, 1024 per tile. 20 ticks per second.
- Use `randInt(world, n)`. No `Math.random`, clocks, trig, `hypot` or `pow`. `Math.sqrt` is fine.
- Iterate entities in id order. Every sort that feeds a decision needs a tiebreak by id.
- New state read by a later tick must be added to `hashWorld`.
- The world changes only through `Command` objects passed to `Sim.tick`. The AI uses the same type.
- Add and remove entities only with `addUnit`, `addBuilding`, `addNode` and `removeEntity`. They keep `World.actors` and the occupancy grids in step.
- A map is `World.size` tiles wide. `TOWN_SIZE` (64) belongs only to the makers of town, scenario and battle maps.
- A match has 2 to 16 sides in `World.players`. Ask `hostile`, `foes` and `foeBuildings` who is an enemy, never `1 - me`. `defeat` takes a side out.
- Roads change only through `setRoad`, which keeps `World.paved` in step.
- Viewer state (selection, camera, debug, speed) must never reach the sim. `World.events` flows outward only.

## Big armies
- There is no limit on people. Only goods and room in houses count (`DOMUS_ROOM`). Never add a loop over all entities to something every person does each tick: look around with `near.ts`, `World.sites` or `occupancy`.
- Ways come from `route` (`sim/routes.ts`), which shares one search among all who ask for the same goal in a tick, and cuts long ways on big maps into legs. What it remembers follows from the terrain or lives for one tick, so it is neither hashed nor saved. Keep it that way.
- A group order gives everyone a place in rows (`sim/ranks.ts`). `via` keeps the group on one shared way until it is close.

## Scenarios
- `sim/scenario.ts` owns the format. Codes come from strangers: everything goes through `parseScenario`, and names reach the page as text, never HTML.
- `client/editor.ts` edits its own World directly because no match is running. A match only ever sees the exported `Scenario`, which is part of `SimConfig` and so of every replay.
- Prep time is `World.truceUntil`. Damage, targeting and AI raids all respect it.

## Campaign
- `sim/provinces.ts` lists the provinces as a graph. Any province next to land you hold can be attacked. A new chapter adds entries, a map and a region in `render/campaignMap.ts`. Functions in `client/campaign.ts` take the list as an argument, so tests can try a longer one.
- `client/campaign.ts` holds the rules and the save, without any page code. Progress stores province ids. Rewards and lessons are derived from them, never stored. Treat a loaded save as stranger input: everything goes through `readProgress`, copies from a file or text too (`fromProgressCode`). Replaced progress is set aside, never deleted.
- What Rome brings along is `SimConfig.campaign`, so replays and saved matches contain it. `sim/veterans.ts` places it in the world.
- Player 0 is Rome and player 1 the rival, everywhere. `SIDES`, `SIDE_OF` and `UnitDef.side` decide who trains what.

## Famous battles
- `sim/battles.ts` holds the battles. Only `FamousBattle.field` (a `Battlefield`) reaches the sim, as `SimConfig.battle`, so replays and saves carry it. The rest is text for the page.
- 1 figure is 100 men, or 5 elephants (`UnitDef.beasts`). `men()` must give the numbers on the card. Difficulty never changes them, nor any other number of an army: it sets only how the computer's general leads, `REACTION` and `SKILL` in `sim/battleAi.ts`.
- **No hidden bonuses.** A kind of soldier is equally strong in every battle and on both sides, and both armies break at the same losses (`BATTLE.breaks`). If a battle is lopsided, the page says so (`odds`, `harder`).
- Soldiers belong to a `Block` in `World.battle`. `systems/blocks.ts` moves blocks, keeps ranks and says where everyone belongs (`postOf`). `systems/soldiers.ts` is one soldier's tick: strike, throw, step out, or go to that place. Nobody walks through an enemy. A march fights only who stands in the way, a charge looks for the enemy.
- `sim/battleAi.ts` opens with each block's `plan`, then judges the field: covers flanks, goes round, relieves worn blocks. It gives the same `Command`s as a person, and may read only what a person sees: never an enemy block's `target`, `goal`, `path` or `mode`. What it remembers is `Battle.minds`.
- Soldiers with `UnitDef.battle` exist only here, and in the living Europe if they have `peoples`. `TOWNSPEOPLE` lists the others, for scenarios and the campaign.
- `client.me` is 1 when a person plays the enemy. It comes from `SimConfig.ai` (`sideOf`), never from a setting of its own.

## Living Europe
- `sim/europeMap.ts` is generated by `scripts/europe.py` from Natural Earth data. Change the script, never the file. North lies toward tile (0, 0), so it is up on the screen. Italy is drawn about twice its size.
- `sim/europe.ts` places the towns, woods and mines, a little different for every seed. Every town must stay reachable on foot (`trails`, `clearings`). Side 0 is Rome, side i + 1 is `World.europe.peoples[i]`.
- The world has no winner. It ends for you when your last finished Forum falls. Computer sides on it have no `vis`.
- `PEOPLES` gives each people its side and how well it is led. Soldiers with `UnitDef.peoples` are the ones of the famous battles that a people may train here, at a price. Their strength is the same as in the battles.
- **Towns:** every Forum of the living Europe has `Building.town` with its own store, and the closest finished Forum pays. Elsewhere `Player.stock` is the one store of a side. Never read either directly: ask `storeAt`, `storeOf`, `larder` or `wealth` in `sim/towns.ts`.
- `sim/systems/towns.ts` moves goods (carts, robbers, Forums that change hands). Goods only ever change places there, `tests/towns.test.ts` counts them. A Forum that a person beats down is taken over, computer sides raze it.
- A cart is a unit that nobody trains. It is no person and no soldier: ask `bears` for everyone who fights, never `type !== 'villager'`.
- **Standing orders:** `Town.keep` is what a town should always have. `refill` in `sim/systems/towns.ts` sends it every 5 seconds from the closest towns that can spare it. Nobody gives below its own target, the reserve in `KEEPING`, or while enemies are at the gate, and what is on its way counts. Only for sides that a person leads.
- Someone who moves to a town has `to` in the move order, and `census` counts them there. If the town is lost, `astray` sends them to the closest one left. Carts wait beside a Forum that is still being built.
- `render/empireMap.ts` draws all of Europe, `client/empire.ts` is the view around it, `client/movePanel.ts` the panel for people and goods. What they tell a person (needs, rates, safety of a way) is worked out in `client/realm.ts`, without page code. It may tell only what that person can see: pass `sees`.
- Numbers in these panels change in place (`put` in `client/dom.ts`), so that a click never lands on a button that was just replaced. Orders that wait in `loop.queue` while the game is paused count as given.
- `flow` events say what is gathered and eaten in each town. The rates come from them. They never reach the sim.
- Names of towns are an index into `PLACES`, or from `OVERSEAS_FROM` on into `OVERSEAS`, which `scripts/europe.py` writes. Saves hold these numbers: names may only be added at the end of `OVERSEAS`.
- `sim/rivals.ts` chooses whom each people goes for: the nearest, at most `PEOPLE.foes` at one side. Ask `prey` (which buildings), `spares` (villagers) and `minding` (guards) in `world.ts` before anyone strikes unasked. Peoples never raze each other's Forum, and a raid between them ends (`ai.recall`). Rome gets no such mercy.
- Raids on Rome begin `PEOPLE.later` ticks later than in other matches, and with at most `PEOPLE.extra` more soldiers than `raidSize`, one more for each raid before. Since eras are earned the neighbors have about 15 soldiers by minute 8 instead of 10, and half of that would be too much for a Rome that still builds for its Kingdom. After any change to the early game compare the first raids (minute and size) with `docs/balance.md`.
- Computer sides build, gather and answer alarms on their own land only (`abroad`). Without it neighbors fight from the first minute and Rome loses its villagers.
- `sim/warbands.ts` leads the Gauls from beyond the Alps, side `World.europe.warband.side`. They have no Forum, no `vis` and never fall. They are the only soldiers nobody pays for, so their number must follow the wealth of Rome (`bandSize`), and `gathering` must warn ahead. They have no ships: whoever picks a goal for people on foot has to compare `landOf` first.
- **A people that is worn down is left in peace** (`worth` in `sim/rivals.ts`) until it has half an army again, counted by the villagers it has now (`fullArmy`), not by the army it began with. Without that it rebuilds and burns until its land holds no more wood, and stands idle for good. Rome gets no such mercy.
- Every search for a way in Europe needs a limit (`effort` in `sim/routes.ts`). Someone cut off by water would otherwise look at the whole continent.
- Who works where comes from `workersAt` in `near.ts`, so every new order must go through `setOrder`.
- **Saves:** `client/worldCopy.ts` says which saves are kept (`Shelf`: the last, one 5 to 10 minutes earlier, the world set aside) and checks copies from files. `client/vault.ts` puts them into IndexedDB. The save on closing the page (`keepAtOnce`) must write from memory without reading first, because the page is gone before a read answers. `Sim.restart` begins the order log again at each save, and a replay starts from there.
- Seasons and weather are looks, for every match but the famous battles: see below.
- Drawing looks only at tiles in view (`tilesIn`), and the ground is painted in pieces (`render/terrain.ts`). Never loop over all tiles or trees for a picture.

## Ships
- Only the living Europe has a sea. `seaOf` in `world.ts` is the one body of water at least 2 tiles wide that joins the coasts, never a river or lake. A ship is a unit with `UnitDef.sea`: ask `afloat`. Ask `barred` or `barredAt` whether a tile is shut for someone, never `isBlocked` alone, which knows only land.
- Every way has a `sea` flag (`route`, `footway`, `wayOf`, `ashore`, `around`). Land and sea keep separate charts. `beach` finds where a ship and people meet.
- People on board live in `Unit.aboard` and nowhere else, so nothing that walks over `units` sees them. Whoever counts or feeds people has to look there (`population`, `feedCrew`, `stranded`, `hashWorld`, `sim/snapshot.ts`). They come ashore under a **new id**, because entities stay in id order. The `landed` event carries the old one as `was`, so that saved groups can follow.
- Goods go on board and ashore only at a harbor (`dockOf`), people on any flat beach. A sunk ship takes everything with it and says so (`sunk`).
- On land one can only strike a ship in range, and the other way round. Nobody runs after a ship.
- **Crossing by itself** (`sim/systems/crossings.ts`): every order to people goes through `cross` when `overseas` says that the sea lies between. They get the order `cross`, which carries in `then` what they do on the other side. Once a second `conduct` sends free Transports to those who wait (`ferry`), then to goods at a quay (`freight`). There is no list of crossings anywhere, only orders. Only for sides that a person leads.
- **Nobody and nothing may wait for good**: they wait as long as any ship is at work, then `CROSSING.patience`. Whatever new case comes up, give it an end and a message, and a test in `tests/crossings.test.ts` or `tests/cargo.test.ts`.
- People who cross set off over 5 ticks (`later`), because 1,000 searches for a way in one tick make the game stutter.
- Ships of one group lie side by side (`alongShore`). When all of them met at one tile, 2,000 people crowded there and a tick took three times as long.
- Goods for another land leave the store at once and lie in `Town.quay` until a ship takes them. `census` counts them as on their way, `clearQuay` gives them back when a town falls. Whatever takes in goods needs a Forum on the same land (`outpost`), or goods would jump over the sea.
- `voyage` is the exact way over the sea, kept for one tick (`forgetVoyages`). `overWater` and `reach` are rough and cheap, for comparing many.
- **Warships** (`warship`, `UnitDef.marines`) are led by `sim/systems/seafight.ts`: ram, board, watch, patrol, escort. They are `afloat` but no `bears`, so armies, `census` and standing orders do not count them. `capture` is the only place where a ship changes sides: people on board, goods and orders must follow.
- A warship on watch stays within `SEAFIGHT.guard` of its post, and twice that while an enemy is `close`. When it broke off in the middle of a fight, it was struck from behind and the side that stood further west won 6 of 10 duels.
- After any change to `SEAFIGHT` or a warship, play a few hundred duels with swapped sides, different ids and different places in the rhythm of `think`. The same ships must win half of them, and ramming and boarding must stay about equal, apart from the boarding bridge. A Quinquereme should be worth its price in Triremes in fights of 3 against 6.
- **Winter counts at sea and nowhere else.** `sim/calendar.ts` is the clock of the year, for the sim and `render/season.ts`. In the sim only ships ask for it, through `stormy`. `wear` never takes the last `WINTER.least` percent.
- Harbors and ships must never get into a scenario or the campaign (`TOWNSPEOPLE`, `placeable`, `knows`).

## Carthage
- `sim/fleets.ts` leads whatever the computer has at sea and returns `Command`s, once a second. Its people and goods cross by the same crossings as a person's: ask `seafaring`, never `ai`, whether a side crosses by itself.
- It exists only in worlds with 11 peoples. `config.ai` says how many a world has (`peopling`), so older worlds start and load as before. New peoples go at the end of `PEOPLES`, and into `TOWNS` in `scripts/europe.py`.
- `World.europe.punic` (`PunicWar`) is its memory, hashed and checked in `readSnapshot`. A `Venture` is a raid or a landing. Every one is told of `FLEET.gather` ticks ahead by a `fleet` event, and nothing may set out without it.
- **It pays for everything.** Sizes follow the wealth of Rome (`raidSize`, `landingSize`), but never exceed what it has: one warship and half of the army stay at home. `tests/carthage.test.ts` checks that nobody appears whom nobody trained.
- A landing takes a cross-section of the army (`some`). In order of age it would be hardly anything but slingers. An elephant counts as `FLEET.beast` men. While an army gathers, `conduct` sends no goods, so that its ships are there.
- `sim/ai.ts` leads only those on the land of its first Forum. Colonies, crossings and ventures belong to `fleets.ts`. Peoples go for each other only on the same land (`chooseRivals`).
- Its city has woods and finds of its own, so every change to `createEurope` has to be checked over 100 worlds or more: in one of 50 a vein of gold closed its gate. `trails` with `past` goes around mines, which cannot be felled.

## Richer towns
- Everything here belongs to the living Europe alone. `BuildingDef.europe` keeps a building out of town maps, scenarios and the campaign (`canPlace`, `placeable`).
- Who trains whom depends on the match: ask `trainsAt(w, type)`, never `BUILDINGS[t].trains`. What research costs a side: ask `techCost(w, p, t)`, never `TECHS[t].cost`.
- **Healers and Temples** (`sim/systems/healing.ts`) are the only thing that gives people health back. A healer `bears`, so he eats, marches and counts in an army's size, but he does not fight: ask `fights` for guards, danger and gear. Nobody is healed by two at once (`workersAt`). On an aggressive move he waits while enemies are close, and gives up when his army is gone.
- **Market** (`sim/market.ts`): `World.europe.prices` holds one row for each side. All swaps go through `swap`, and `deal` says beforehand what it will be, for the button and for the computer. Beside `sim/systems/towns.ts` together with Traders it is the only place where goods change, and only against gold. After any change to `MARKET` or to who gets better prices, no way round may pay (`tests/market.test.ts` tries them all).
- **Traders** (`sim/systems/trade.ts`) are the one thing beside mines that makes gold. What a trip brings is the straight distance between the two Markets (`fare`), never the length of the way, and every route begins at home. So nobody can earn faster than on a straight road, whatever he orders (`tests/trade.test.ts` tries at random). They count in `population`, but are no villagers, no soldiers and no carts: ask `drives` for both kinds that only follow the road. `census` leaves them out.
- A Trader whose Market is gone takes the closest other one, brings home what he carries, or stops with a `route` event. After one was struck down the others wait in town until `waryUntil`, the date that carts keep to. Computer sides do not trade, because they have one town on their land.
- `tradeRoutes` in `client/realm.ts` says what a route earns, measured on the last trips. The empire view asks once a second (`Empire.trade`).
- Prices on the buttons change in place (`Action.gold`), like all numbers that move by themselves.
- Computer sides swap by `bargain` once every 5 seconds. Whoever finds no work goes to the fields, and new ones are laid out while more than one waits. Without it long worlds ended with peoples of 29 and more idle villagers. Whoever lost the last Castra saves wood for a new one (`bare` in `sim/ai.ts`) before fields and towers, or the town stays without soldiers for good. While people wait for work nobody builds towers, and no price is too low to sell at or too high to buy wood at. Without the wood for a field they put nothing aside (`stuck`), or soldiers eat up the gold before it is enough, and 41 of 51 people stand idle for good. The same holds while the last Castra is gone and cannot be paid for. `seat` keeps a whole crowd from going to the same field. The Market must cost nothing but food, the one thing that fields never stop giving: with a price in wood, a people whose Market burned down had no way back.
- **Eras are earned** (`sim/eras.ts`, numbers in `EARN`): `eraNeeds` is the one list for the rule, the computer and the checklist at the Forum. Ask `earned` or `unearned`, never `p.level + 1` alone. It counts when the research begins, and an era once reached is kept. Everywhere else the list is empty.
- **Great buildings** (`sim/great.ts`, pairs in `GREAT`, effects in `BOUNTY`): Rome alone, one of two for each era. `World.europe.great` lists the choices that were finished, with the building that stands or 0 once it is lost. Ask `stands` for an effect and `chosen` for the choice, both in `sim/upgrades.ts`, never the list. `raise` and `topple` are called by `addBuilding`, `construct` and `removeEntity`, so nothing else has to. Whatever a great building makes cheaper must come back through `refund`, or ordering, pulling it down and cancelling makes goods. A hold is `holdOf(w, ship)`, never `UNITS.transport.hold`, and a ship may be fuller than it after the Porticus is lost.
- No people but Rome has them, so its list for the Punic Wars is one line longer (`EARN[4].great`).
- Computer sides build what the next era lacks first, then raise villagers if only people are missing. Those extra villagers bring no larger army (`kept` in `sim/ai.ts`), or Gentle peoples would grow twice as strong.
- Where `settle` finds no spot with a gap on all sides, a building may stand wall to wall if it is `harmless`: the open tiles around it hang together, so it closes no way. Without that the Latins waited 7 minutes for a Stable.
- The Workshop adds a step of work every `WORKSHOP` ticks (`construct`). `buildTicks` stays what the page promises.
- `sim/ai.ts` puts the first building that is still missing (`wanted`) before second Castra and towers. `settle` looks at every tile in turn, because narrow land has a handful of free spots that chance rarely hits. All of it runs only for `w.europe`, or the chance numbers of every other match would change.
- Buttons for these buildings are on the second page of the build menu (`MORE` in `client/hud.ts`, key J).

## Seasons and nature
- `render/season.ts` works everything out from `World.tick`: season, snow, leaves, crops, weather. Nothing of it is saved, and `src/sim` must never ask it. The length of the year comes from `sim/calendar.ts`. Winter as a rule exists only at sea, see above. Any other needs the user's word first.
- `client.look` (`all`, `calm`, `summer`) is what a person chose. Battles and the builder always show `SUMMER`.
- The year moves in `STEPS`. `Ground.turn` starts a step, paints the new pieces one at a time and shows them all at once, so that no edges appear.
- `render/nature.ts` paints trees, mines, stumps, logs and trodden earth. Each picture is made once for each kind, shape and stage. Keep stages few: a stage more for snow or leaves multiplies all trees. Which tree stands where follows from climate and tile (`treeAt`).
- `World.stumps` lists where trees were felled and `World.felled` when, always the same length. In the living Europe `systems/woods.ts` lets the wood grow back there after `WOODS.regrow`, so both are hashed for it. A tree never comes back where it would close a way or stand beside people and buildings. Without this rule central Italy had no tree left after an hour and a half.
- Look at pictures of all four seasons, north and south, after any change here.

## Eras and saves
- `ERAS` names seven eras. `LAST_ERA` is the last one in towns, scenarios and the campaign, `EUROPE_ERA` the last one in the living Europe. Raising `LAST_ERA` changes every campaign match, so it needs balancing of its own.
- `TechDef.side` marks research that only one side can do. Older worlds get a new era in `readSnapshot`. `UnitDef.level` says when a unit appears, `World.maxEra` caps the climb.
- Research that was carried over waits in `Player.known` until the town reaches its era. `Player.lessons` lists the research that provinces taught.
- `sim/snapshot.ts` saves a match between ticks. New World fields that are typed arrays or Maps need handling there. Raise its version when old matches can no longer continue.
- History: nothing appears before Rome had it. Every new item gets a source and a date in `docs/history.md`, or an honest note that it is an assumption.

## Checks
- `npm test` rules, pathfinding, determinism, replay round trip
- `npm run build:single` typechecks both configs and writes `dist/fordhold.html`
- Reproduce bugs with a fixed seed: `new Sim({ seed, ai: [true, true] })`. In the game, F3 then V replays the log and compares hashes.

## Adding things
- Unit or building: extend the union in `sim/types.ts`, the table in `sim/data.ts`, and the painter in `render/sprites.ts`. The compiler flags what is missing.
- Province: add to `ITALY` (or a later chapter's list) with a map, a `BoonId` and a lesson. Play 20 seeded AI games and compare with the others.
- Famous battle: add to `BATTLES` with plans, numbers, real losses and sources, and the promised numbers to `tests/famous.test.ts`. Never tune a battle toward its real winner. Play 40 computer games at Even, enter the result as `odds`, and aim for 6 to 15 minutes. Toughness (`BATTLE`) may change, but only for all battles and both sides alike.
- Upgrade: add to `TechId` and `TECHS`, then apply its effect in `sim/upgrades.ts`. Systems never read techs directly.
- Player action: add a `Command` variant and its case in `sim/commands.ts`. Validate ownership there.
