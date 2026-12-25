# Fordhold

An original browser RTS about the growth of Rome. You lead one town on the Tiber and take Italy a province at a time.

    npm install
    npm run dev          # play at the printed address
    npm test
    npm run build:single # one self-contained file: dist/fordhold.html

Controls are on the start screen under How to play.

## What is in it
- **A campaign, chapter one: Italy.** Latium first, then Etruria and Samnium in either order. Each province is one match, about 15 to 25 minutes
- **Things that carry over:** a reward and a lesson from each province, all your research, and up to 10 surviving soldiers of your choice. Losing costs nothing
- **Three eras:** Village, Kingdom and Early Republic, each with its own buildings, soldiers and research. Four later eras exist by name only
- **Two different sides:** Rome fights in three lines, Hastati, Principes and Triarii. The peoples of Italy fight from the forest with hill fighters and javelin throwers
- **Roads:** everyone moves 40% faster on them, 60% once paved. The enemy can use yours
- **Supply:** soldiers far from home eat from your stores. Roads, Granaries and Castra extend the land where they eat nothing
- **Shield wall:** strong against missiles from the front, weak from behind, slow
- Four resources, fields, fences, gates, Watchtowers, town-wide auto-train, optional prep time, three enemy strengths
- Single matches, and a scenario builder with shareable codes
- One saved campaign match and one saved single match per browser
- Deterministic simulation with a replay check and a pathfinding overlay (F3)

What the history rests on, and where the game bends it, is in [docs/history.md](docs/history.md). Architecture and rules for contributors are in [CLAUDE.md](CLAUDE.md).

## Older scenario codes
Codes from the seven-age version still load. Footmen become Spear Militia, bowmen become Slingers and lancers become Light Riders. Codes that contain cannons, gliders or striders are refused by name, because nothing in the new game stands in for them.

## Known limits
- The enemy is scripted and knows the map layout. It gets no bonus income, but it calls up extra fighters to match the soldiers who march with you, 1 each for every province you hold. The map shows how many. It advances, researches and builds towers, but not walls.
- A match ends when a Forum falls, or when a side has lost all its people and cannot pay for anyone new. There are no other ways to win.
- Touch controls are basic.
- Balance has been measured by the computer playing both sides, not by people. The numbers are in [docs/balance.md](docs/balance.md).
- Rewards add up without a limit. That is fine for three provinces, but a longer campaign will need a cap or a choice.

## Roadmap
1. Chapters beyond Italy, with rivals of their own. A province is an entry in `src/sim/provinces.ts` plus a map and art
2. Claude as the enemy leader: names its civilization, sets the plan, adapts and sends messages, with the scripted AI carrying out orders
3. Heroes, and upgrade points per unit type
4. Custom win conditions for scenarios
