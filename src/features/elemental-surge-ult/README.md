# Elemental surge finisher

Combos and parries fill a thin gold line at the foot of the stamina bar. When it is full, the next move held to its full
charge takes the faction's finisher along with it. No button, no key.

| Faction | Finisher | What it does |
| --- | --- | --- |
| Tide | Maelstrom | a whirlpool opens under the foe (up to 7 m off), draws in for about a second, then flings out |
| Stone | Quake | the ground breaks in rings round the hero and its plates rear up |
| Flame | Nova | a small sun is driven into the ground and bursts all round |
| Gale | Cyclone | a whirlwind round the hero draws in, then flings out |

**Where:** Duel, Trial, Bastion Siege, Combat Depth and Fortress Siege (`MODES`). Not in Trial 2 (`combat-siege` has a gauge
there), nor in the walkable city's Defend.

**What fills it** (`SURGE`, of 100): a blow that is the second or a later one in a row 5, the last of a chain 10, a parry 14.
Blows less than 0.12 s apart are one, and a finisher's own hits fill nothing. It is empty at the start of every match, and
kept from one round to the next.

**What it costs a foe:** about 28 to 44 health, on top of the charged move it came with. Walls take the blow for whoever is
behind them; friends are never hurt.

## Files

- `rules.ts`: every number (pure). `finisher.ts`: one finisher under way, on the game's own field of moves.
- `looks.ts`, `whirlpool.ts`, `patch.ts`: what is seen. Stone, Flame and Gale are `elemental-ultimate-surge`'s effects; the
  whirlpool is one mesh of its own. No lights; every program is made behind the first seconds of a match.
- `line.ts`: the line and its words (`ebzu-`). `register.ts`, `beside.ts`: how it listens to the game.
- It leans on `charged-techniques` (`seam.ts`, `release.ts`) and `arena-combat-balance` (`listen.ts`).

## Good to know

- Duel, Trial and Combat Depth's own Surge meter and button are another thing and stay as they are: this line is filled and
  spent apart from them.
- Memory: the motion graph with this feature at work in every tick, a finisher every fifteen seconds, stays under 6,000
  bytes a tick (an average over the fifteen seconds; the Quake is the dearest). While a finisher is out, single ticks take more.
- An error in it switches it off, never the fight.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/elemental-surge-ult/elemental-surge-ult.test.ts
```

`tests/elemental-surge-ult.vitest.ts` runs it in `npm test`. In the built game (`npm run build` first):

```bash
MODE=duel SIDE=water VIEW=844x390 OUT=/tmp/surge node src/features/elemental-surge-ult/lab/check.cjs
```
