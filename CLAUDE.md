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
- Viewer state (selection, camera, debug, speed) must never reach the sim. `World.events` flows outward only.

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
- 1 figure is 100 men, or 5 elephants (`UnitDef.beasts`). `men()` must give the numbers on the card. Difficulty never changes them: it sets `NERVE` (losses the computer's army bears) and `REACTION`.
- Soldiers belong to a `Block` in `World.battle`. `systems/blocks.ts` moves blocks and keeps ranks. A march fights only who stands in the way, a charge looks for the enemy. An army breaks at `breaks` percent losses.
- `sim/battleAi.ts` follows each block's `plan`, then hunts the nearest enemy. It gives the same `Command`s as a person. What it remembers is `Battle.minds`.
- Soldiers with `UnitDef.battle` exist only here. `TOWNSPEOPLE` lists the others, for scenarios and the campaign.
- `client.me` is 1 when a person plays the enemy. It comes from `SimConfig.ai` (`sideOf`), never from a setting of its own.

## Eras and saves
- `ERAS` names seven eras, `LAST_ERA` marks the last one with units, art and balance. `UnitDef.level` says when a unit appears, `World.maxEra` caps the climb.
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
- Famous battle: add to `BATTLES` with plans, numbers, real losses and sources, and the promised numbers to `tests/famous.test.ts`. Tune `skill` and `breaks`, never the numbers of men. The real winner should win 60 to 85% of 20 computer games, in 6 to 15 minutes.
- Upgrade: add to `TechId` and `TECHS`, then apply its effect in `sim/upgrades.ts`. Systems never read techs directly.
- Player action: add a `Command` variant and its case in `sim/commands.ts`. Validate ownership there.
