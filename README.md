# Fordhold

An original browser RTS about the growth of Rome. You lead one town on the Tiber and take Italy a province at a time, or fight its famous battles from either side.

    npm install
    npm run dev          # play at the printed address
    npm test
    npm run build:single # one self-contained file: dist/fordhold.html

Controls are on the start screen under How to play.

## What is in it
- **A campaign, chapter one: Italy.** Latium first, then Etruria and Samnium in either order. Each province is one match, about 15 to 25 minutes
- **Things that carry over:** a reward and a lesson from each province, all your research, and up to 10 surviving soldiers of your choice. Losing costs nothing
- **Living Europe:** one world without an end, 512 by 512 tiles with real coasts, rivers and mountains, from Spain to the Black Sea. Eleven peoples live in it, several with soldiers of their own. They fight their neighbors, at most two go for you at a time, and Gauls come over the Alps, more of them the richer you are. Felled woods grow back after two years of the game, and a people that was worn down is left in peace until it has an army again. Bring your campaign veterans, research and rewards along if you like. The world saves itself
- **Towns with stores of their own:** in the living Europe villagers found further towns, and a Forum you beat down becomes yours with its goods and villagers. What is gathered in a town stays there. Ox carts bring goods to another one, faster on roads, and whoever strikes a cart down drives off with the load. You are out only when your last Forum falls
- **A view of the whole empire (M):** all of Europe on one screen, your towns in a list with the neediest first. From there you move people and goods, found towns, call for help, and tell each town what it should always keep. Other towns then send what is missing by themselves, but never below their own target. All orders also work while the game is paused
- **Buildings of their own for riders, rams and healers:** in the living Europe the Castra trains soldiers on foot. A Stable trains everyone who rides, a Workshop builds Rams and speeds up new buildings of its town by 25%, and a Temple slowly heals whoever is near. From the Early Republic on it trains Healers, who walk with an army and look after the wounded. All peoples build them by the same rules
- **Market:** in the living Europe you swap food, wood and stone for gold, or gold for those. Every swap moves the price, which recovers within a few minutes, and going round in circles always loses. Each people has prices of its own. Computer sides trade too, so a people on used-up land goes over to fields instead of standing idle for good
- **Traders:** two of your towns with a Market can trade with each other. A Trader leads his mule to and fro by himself and brings gold home, more for a longer way and faster on roads. He needs room like everyone else, and enemies can rob him. The empire view shows every route, what it earns and how safe it is
- **Great buildings:** in each era of the living Europe Rome chooses one of two, once for the whole empire, and the choice is final. Kingdom: a Senate House (research costs a quarter less) or the Circus Maximus (villagers a quarter faster). Early Republic: the Campus Martius (soldiers a quarter faster) or the Temple of Saturn (better prices, a quarter more gold from trade). Punic Wars: the Temple of Honor and Virtue (soldiers have a tenth more health) or the Porticus Aemilia (ships a fifth cheaper, Transports hold half as much again). If one is destroyed its effect stops until you build it again. Only Rome has them, and it needs one before the Punic Wars
- **Harbors and ships:** in the living Europe a harbor on the coast builds Transports. One takes 30 people or 1,500 goods to the islands, Britain or Africa. Click a far shore and free ships fetch your people, land them and go back for the rest. Moving, settling, standing orders and calls for help work across the sea too. People go ashore on any flat beach, goods need a harbor in both towns. New worlds have grain in Sicily, gold and stone in Sardinia. If a ship sinks, everyone on board is lost
- **Warships:** from the Early Republic on harbors build Triremes. They guard a place, patrol or escort transports. They ram, which hurts three times as much from the side or behind, or board and win the ship with everything on it. In the Punic Wars the big Quinquereme joins them. Both sides have the same chances with the same ships
- **Carthage:** the eleventh people, across the sea, with Libyans, Numidian riders, Spanish swordsmen and elephants. It settles on Sicily and Sardinia, and its ships bring the goods home, where you can rob them. Once you enter the Early Republic or set foot on its shores, its fleets raid your ships and later land armies on your coast. You are told 90 seconds ahead where. The richer you are, the more of them come, but it builds and pays for every ship and soldier. Break its fleet and you have peace for a while, or land in Africa and take the city. Only in worlds begun since it came. Etruscans, Greeks, Illyrians and Macedonians keep two or three Triremes near their harbors
- **Winter at sea:** for the last 4 minutes of each year ships are a quarter slower and wear down away from the coast. The sea alone never sinks one, and you are warned a minute ahead
- **Seasons and weather:** a year lasts 16 minutes. Trees turn and shed their leaves, fields go from shoots to stubble, snow comes from the north and the mountains, and fronts of rain pass over the land. On land it changes the picture and nothing else. Under Nature in the menu you can turn off the weather or the seasons
- **As many people as you can feed and house.** No rule sets a limit
- **Famous battles:** Sentinum 295 BC, Heraclea 280 BC, Cannae 216 BC and Zama 202 BC. Play Rome or its enemy with the troop numbers of the ancient authors, 1 figure for every 100 men. No towns, only two armies in blocks. At the end your losses stand beside the real ones
- **Three eras, and a fourth in the living Europe:** Village, Kingdom and Early Republic, each with its own buildings, soldiers and research. In the living Europe eras are earned: the Forum shows which buildings, and later how many people or towns, the next one still needs. All peoples earn them in the same way. The Punic Wars follow there: Quinqueremes for everyone, and for Rome Light Infantry, the Spanish sword, silver coins, trained rowers and the boarding bridge. Three later eras exist by name only
- **Two different sides:** Rome fights in three lines, Hastati, Principes and Triarii. The peoples of Italy fight from the forest with hill fighters and javelin throwers
- **Roads:** everyone moves 40% faster on them, 60% once paved. The enemy can use yours
- **Supply:** soldiers far from home eat from your stores. Roads, Granaries and Castra extend the land where they eat nothing
- **Shield wall:** strong against missiles from the front, weak from behind, slow
- Four resources, fields, fences, gates, Watchtowers, town-wide auto-train, optional prep time, three enemy strengths
- Single matches, and a scenario builder with shareable codes
- One saved campaign match, one single match, one battle and one living world per browser
- **Your world is safe:** it is saved every minute, when you pause and when you close the page. An earlier save, 5 to 10 minutes older, is kept too, and a world you replace is set aside. You can store a copy as a file and load it on another device
- **Copies of your campaign progress:** as a file or as text, for another device or in case the browser data gets cleared. Starting over can be undone
- Deterministic simulation with a replay check and a pathfinding overlay (F3)

What the history rests on, and where the game bends it, is in [docs/history.md](docs/history.md). Architecture and rules for contributors are in [CLAUDE.md](CLAUDE.md).

## Older scenario codes
Codes from the seven-age version still load. Footmen become Spear Militia, bowmen become Slingers and lancers become Light Riders. Codes that contain cannons, gliders or striders are refused by name, because nothing in the new game stands in for them.

## Known limits
- The enemy is scripted and knows the map layout. It gets no bonus income, but it calls up 8 extra fighters once you hold a province and 20 once you hold two. The map shows how many. It advances, researches and builds towers, but not walls.
- A match ends when a Forum falls, or when a side has lost all its people and cannot pay for anyone new. There are no other ways to win.
- In the living Europe the peoples weaken each other but never wipe each other out, by rule. The Gauls from beyond the Alps come from outside the map's towns, so nobody pays for them. Carthage pays, but it knows where your ships and towns are, as every rival does, and it chooses its goals by chance. Standing orders send ships only while some are free. Carts cannot board. Mines never fill up again, so a people in a small corner can run out of work. On Ruthless this happened in 7 of 8 worlds within 40 minutes, mostly to the Samnites and the Greeks of Tarentum.
- Touch controls are basic.
- Balance has been measured by the computer playing both sides, not by people. The numbers are in [docs/balance.md](docs/balance.md).
- Rewards add up without a limit. That is fine for three provinces, but a longer campaign will need a cap or a choice.
- In a famous battle elephants never panic, there are no hills, and nobody is chased down after an army breaks. How well each kind of soldier fights is an assumption, the same for both sides. Some battles are therefore much harder from one side, and the battle page says which.

## Roadmap
1. Better soldiers: formations, hold or chase, patrols, experience, and panic in the famous battles
2. Richer towns: more kinds of buildings, a market, eras that are earned
3. World setup: kinds and sizes of maps, starting goods, choice of side
4. More famous battles, such as Trebia, Trasimene, Carrhae, Alesia and Pharsalus, or a sea battle like Mylae. A battle on land is an entry in `src/sim/battles.ts`. Blocks at sea would be new
5. Claude as the enemy leader: names its civilization, sets the plan, adapts and sends messages, with the scripted AI carrying out orders
6. Heroes, and upgrade points per unit type
7. Custom win conditions for scenarios
