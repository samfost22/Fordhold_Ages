# Balance report: Italy

The computer played both sides with seeded games. This shows whether the two sides are close to each other, not how often a person will win.

## Method
- Enemy strength Even for both sides, unless noted. Each seed is a different game.
- Etruria and Samnium were played with real progress: research and soldiers taken from the games the computer won before.
- A game still running after 60 minutes counts as undecided.

## Results
| Province | Games | Rome won | Undecided | Median length | Shortest and longest | Inside 15 to 25 minutes |
|---|---|---|---|---|---|---|
| Latium, first | 84 | 47 (56%) | 0 | 18.6 min | 11.5 and 37.1 | 59 |
| Etruria, second | 84 | 52 (62%) | 0 | 16.8 min | 7.9 and 47.0 | 38 |
| Samnium, second | 84 | 53 (63%) | 0 | 15.0 min | 8.1 and 48.1 | 32 |
| Etruria, third | 84 | 53 (63%) | 0 | 17.4 min | 8.8 and 41.0 | 46 |
| Samnium, third | 84 | 47 (56%) | 0 | 16.6 min | 7.5 and 37.0 | 37 |

None of the 420 games was undecided, no side wins more than 65%, and all five medians are inside the 15 to 25 minute target. Single games vary more than the target: 212 of 420 were inside it, 145 were shorter and 63 longer.

With 84 games, a win rate can be off by about 10 points either way.

## When the eras arrive
Median minute in which Rome reaches the Early Republic. Latium starts in the Village era, the later provinces in the Kingdom.

| Latium | Etruria, second | Samnium, second | Etruria, third | Samnium, third |
|---|---|---|---|---|
| 11.0 | 5.8 | 5.5 | 5.6 | 5.3 |

## Arriving weak
These are second provinces, 24 games each. The numbers are games won by Rome.

| Rome brings | Etruria, rival Even | Samnium, rival Even | Etruria, rival Gentle | Samnium, rival Gentle |
|---|---|---|---|---|
| All research, no soldiers | 8 | 15 | 24 | 24 |
| 4 pieces of research, 4 soldiers | 4 | 6 | 24 | 24 |
| Nothing | 0 | 0 | 23 | 18 |

In the Gentle columns only the rival is on Gentle, as in a real match. So a player who barely won Latium will struggle at Even, but can go on by choosing Gentle. The defeat screen says so.

## What these games changed
- **The rival's call-up no longer depends on your soldiers.** It is 8 fighters when you hold one province and 20 from the second on. It used to match the soldiers you brought, and then, with Etruria as third province, Rome won 28 of 28 games without soldiers but only 18 of 28 with ten. Leaving the army at home was the best plan.
- **Eras take longer.** The Early Republic used to come after 6 of about 16 minutes in Latium, so the Kingdom hardly mattered.
- **A computer town that cannot recover makes a last attack.** One game sat still for 45 minutes because 3 rams on each side waited for soldiers who could never be trained.
- **The computer's army grows after 8 raids that decided nothing.** One game never ended because a rich town kept sending the same small army.
- **Etruria's rival starts with 8 villagers instead of 10**, because it now stops at 15 and the head start counted for more.
- **Samnium's rival has 1 more Watchtower**, because its games were a little short.

Kept from the report before:
- **Soldiers reach buildings from a corner.** 60 of 576 melee soldiers stopped at a corner, never hit and then stood idle.
- **A side that has lost everyone and cannot pay for anyone new is defeated.**
- **A nearly beaten rival gathers food first**, instead of cutting wood with its last villager.

# Famous battles
372 games with the computer on both sides, each with its own seed. The goal was that the real winner wins 60 to 85% of the games at Even, that a battle takes 6 to 15 minutes, and that none stays undecided.

| Battle, both at Even | Games | Real winner | Won by the real winner | Median length | Shortest and longest | Median losses, Rome and enemy |
|---|---|---|---|---|---|---|
| Sentinum | 45 | Rome | 31 (69%) | 6.7 min | 6.0 and 7.6 | 19,300 and 19,000 |
| Heraclea | 45 | Pyrrhus | 29 (64%) | 8.7 min | 7.6 and 9.8 | 12,500 and 11,900 |
| Cannae | 45 | Hannibal | 38 (84%) | 9.8 min | 7.9 and 11.5 | 38,700 and 23,300 |
| Zama | 45 | Rome | 35 (78%) | 7.5 min | 6.8 and 8.4 | 15,600 and 23,300 |

With 45 games, a win rate can be off by about 14 points either way.

## Difficulty
Wins of the side at Even against an enemy at Gentle or Ruthless, 12 games each. Troop numbers are always the same. Difficulty changes how fast the enemy reacts and how many losses his army bears.

| Battle | Rome against Gentle | Enemy side against Gentle | Rome against Ruthless | Enemy side against Ruthless |
|---|---|---|---|---|
| Sentinum | 12 | 12 | 0 | 1 |
| Heraclea | 11 | 12 | 1 | 2 |
| Cannae | 11 | 12 | 1 | 4 |
| Zama | 12 | 12 | 0 | 0 |

- **Gentle is for learning.** A very simple player, who only sends each block at the nearest enemy, won all eight battles on Gentle and five of eight on Even, one game each. Games on Gentle are shorter, some under 5 minutes.
- **Ruthless is hard.** The computer at Even almost never beats it. Whether a person can has not been measured.

## What was tuned
Only how hard each block hits (`skill`), when an army breaks, and the plans. At equal skill Hannibal won 9 of 9 at Zama, Pyrrhus 9 of 9 at Heraclea, and Rome won the one game at Cannae.

## Speed
Cannae has 1,360 figures. A step of the rules takes 1.2 ms on average, 33 ms at worst in these games, with 50 ms available. In Chromium without a graphics card the battle ran at 60 frames a second.
