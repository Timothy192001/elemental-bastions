# Balance simulator

```bash
node --experimental-strip-types tools/sim/balance-sim.ts            # 500 duels, 100 raids, about 10 s on four cores
node --experimental-strip-types tools/sim/balance-sim.ts --seed 7   # other dice
node --experimental-strip-types tools/sim/balance-sim.ts --check-space
```

Exit code 1 when mashing beats tactical play or a win rate has left its range (`GATES` in `balance-sim.ts`). "Worth a look"
marks what is weak but fails nothing.

**Duels** (`duel.ts`) use the game's own rules: chains, heavies, guard, staggers and `src/game/combat/tactical-combat.ts`.
`flow` parries, dodges, chains Light, Light, Heavy and rests, with a person's reaction time and aim; the three `spam-`
players press without looking. Both obey the tactical rules (in the game only the player does). 480 duels are flow against
mashing, 20 flow against flow. The two stand on a line, and casts, Surge, Balance, auras and Shed Step are left out: good
for flow against mashing, **not** for one element against another, since a light element's room to move is missing.

**Raids** (`siege.ts`) are the walkable city's Defend (`src/bases/integration/city-defense/`): its raiders, garrison,
cannons, gate and repair crews. **No player fights in them**, so a real defense does better. A city that holds its five waves
then meets a level 1 Siege Champion: a rehearsal, for no mode sends one at a city yet. `fast-space.ts` is the ramparts' own
collision, sorted so that it is quick; `--check-space` asks it and the original the same 80,000 questions.
