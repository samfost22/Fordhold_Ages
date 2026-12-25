# Fordhold

An original browser RTS. Two towns share one river, and climb seven eras from campfires to walking machines.

    npm install
    npm run dev          # play at the printed address
    npm test
    npm run build:single # one self-contained file: dist/fordhold.html

Controls are on the start screen under How to play.

## What is in it
- Four resources, fields, drop-off camps and site upgrades
- Seven eras: Ember, Timber, Stone, Iron, Powder, Engine, Signal. Matches can start and stop at any of them
- Fences, gates, stone and reinforced walls, guard towers
- Town-wide auto-train, optional prep time, three enemy strengths
- Scenario builder with shareable codes
- One saved match per browser
- Deterministic simulation with a replay check and a pathfinding overlay (F3)

Architecture and rules for contributors are in [CLAUDE.md](CLAUDE.md).

## Known limits
- The enemy is scripted and knows the map layout. It gets no bonus income. It advances, researches and builds towers, but not walls.
- The only way to win is razing the enemy Town Center.
- Touch controls are basic.
- Late-era balance has mostly been tested by the computer playing itself.

## Roadmap
1. Claude as the enemy leader: names its civilization, sets the plan, adapts and sends messages, with the scripted AI carrying out orders
2. Civilizations that differ in more than color
3. Heroes, and upgrade points per unit type
4. Custom win conditions for scenarios
