# Fordhold

Original RTS vertical slice. TypeScript, 2D canvas, no runtime dependencies.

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
- Viewer state (selection, camera, debug, speed) must never reach the sim. `World.events` flows outward only.

## Scenarios
- `sim/scenario.ts` owns the format. Codes come from strangers: everything goes through `parseScenario`, and names reach the page as text, never HTML.
- `client/editor.ts` edits its own World directly because no match is running. A match only ever sees the exported `Scenario`, which is part of `SimConfig` and so of every replay.
- Prep time is `World.truceUntil`. Damage, targeting and AI raids all respect it.

## Eras and saves
- Seven eras. `ERA_NAMES` renames soldiers, `UnitDef.level` and `until` bound when a unit can be trained, `World.maxEra` caps the climb.
- `sim/snapshot.ts` saves a match between ticks. New World fields that are typed arrays or Maps need handling there.

## Checks
- `npm test` rules, pathfinding, determinism, replay round trip
- `npm run build:single` typechecks both configs and writes `dist/fordhold.html`
- Reproduce bugs with a fixed seed: `new Sim({ seed, ai: [true, true] })`. In the game, F3 then V replays the log and compares hashes.

## Adding things
- Unit or building: extend the union in `sim/types.ts`, the table in `sim/data.ts`, and the painter in `render/sprites.ts`. The compiler flags what is missing.
- Upgrade: add to `TechId` and `TECHS`, then apply its effect in `sim/upgrades.ts`. Systems never read techs directly.
- Player action: add a `Command` variant and its case in `sim/commands.ts`. Validate ownership there.
