# Arena modifiers

Four optional changes to a duel's arena, in any mix. **Arena** beside Start in the match setup of Duel, Trial and Trial 2
opens the sheet; the choice is kept on the device and also holds for a rematch. Everything works on both fighters alike.

| Modifier | In the fight | What shows it | Coins |
| --- | --- | --- | --- |
| High Wind | gusts carry whoever runs (up to 1.15 m/s) or is off the ground (up to 3.4 m/s); planted feet hold; less steering in the air | streaks that swell with the gust, grass and cloth leaning | +25% |
| Molten Floor | every 2.4 s the ground opens under one fighter, then the other: 1.5 s of warning, 4.2 s molten (2.2% of full health every half second, half for a Flame player), then it goes dark; a jump clears it; it never takes the last 8% | glowing cracks and an edge that shows its reach, crust on lava, embers | +50% |
| Frost Slick | slow starts, long stops, wide turns | ice, rime and white veins on the ground, snow | +25% |
| Heavy Gravity | jumps about a third lower, harder landings, a shorter air dash, riding comes back slower | rings drawn inward over the ground, grit that falls fast | +25% |

Small signs under the round's marks say which are on.

## Coins

A duel with modifiers has a purse: 5 Mastery Coins for each round a win takes (5 / 10 / 15), 2 for a loss played to its
end, times the multiplier (up to ×2.25). Coins the same match pays for bounties, ranks or the first match are multiplied
too. Ten purses a day; practice, the Dojo and a duel that is left pay nothing. Without modifiers nothing changes.

## Files

| File | What |
| --- | --- |
| `register.ts` | the plugin: starts and ends a run, pays it out |
| `rules.ts` | pure: every number, the coins, `lace` (the feet), the wind's push, `MoltenFloor` |
| `run.ts` | the modifiers in one duel, through the game's hooks |
| `ground.ts` / `motes.ts` | what is drawn: one sheet on the drawn ground, one instanced card for the air |
| `picker.ts` / `hud.ts` / `icons.ts` / `styles.ts` | the button, the sheet, the signs, the end screen's line (`ebam-`) |
| `store.ts` | the choice and today's purses (`elemental-bases-arena-modifiers-v1`) |

At most two draw calls, two materials and no lights; both are compiled as the duel is set up, behind the loading screen.
A frame writes uniforms and the pools' numbers.

## How it reaches the match

- Frost Slick, Heavy Gravity and the wind's air steering change numbers of `MOVE` (`src/game/move.ts`) for the length of
  the duel; `lace` returns what puts them back. `MOVE` is one table for everybody, which is why both fighters feel it.
- Wind goes through the hooks `warp` / `warpFoe`, burns through `hurtPlayer` / `labStrike`. A burn on the foe therefore
  counts as the player's hit; the foe's burns come 1.65 s apart (and are as much bigger), so that they never make a combo
  by themselves.

## Limits

- The opponent does not read the floor: it fights on over a warning. It is burned as the player is.
- A duel started from the base or the city has no setup of ours before it and is never changed. Nor is Online 1v1.

## Checks

    node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/duel-arena-modifiers/duel-arena-modifiers.test.ts
    SIZE=844x390 MODE=duel node src/features/duel-arena-modifiers/lab/check.cjs    # `npm run dev` first; also 390x844, trial, trial2
    ON=frost-slick OUT=/tmp/pics node src/features/duel-arena-modifiers/lab/check.cjs    # one modifier, with pictures
