# Arena combat feel

Makes the Arena's fights (mode `duel`: 1v1, 2v2 and 3v3) crisper, weightier and easier to read. For everybody in the ring
alike. No buttons, nothing that stays on the page, no other mode touched, no edit to any game file. Every number is in `rules.ts`.

Glints before a move, signs on the ground, turn-taking, energy and the meter that keeps all holds short were there already
(`arena-combat-balance`, `foe-fight-rhythm`, `combat-feel-hitstop`, `combat-impact-polish`). This adds what none of them did.

- **Throws fly at once** (`FLIGHT`, `dials.ts`). A straight throw slower than 30 m/s makes up 40% of what it lacks: 17 becomes
  22, 20 becomes 24, 25 becomes 27. Aim that leads its target knows the new speed. Heavy things (waves, boulders, rolling stone, wheels,
  twisters, walls) and arcs keep their pace: slow is how weight reads.
- **A move is always shown** (`SHOWN`). The computer's element moves show their glint for at least 0.42 s at every skill. Two
  were shorter: a team's fighters on Master (0.36) and the Duel's least (0.32). So a quicker throw takes nothing from its reader.
- **Something heavy lands** (`PAUSE`). A blow that nearly staggers or more holds the world for 0.06 s, or 0.045 s when the player takes
  it; only the player's own blows and those on the player. It asks the game's own `hitStop`, which takes the longer of two and
  never adds them up. In a team fight everybody has two to three times a duellist's health, and the weight of a blow is its
  share of that, so the hardest came out as light: here they are weighed against a duellist's health too.
- **Shoves end where they should** (`SHOVE`). Two at once carry 15% further than the stronger alone, not as far as both; nobody
  is thrown faster than 20 m/s; and a stunned body stops at the end of its slide in place of skating on.
- **No stun for ever** (`POISE`). Three blows in one unbroken run that has held somebody for a second are enough: they come free
  (STEADY floats up over them), and for 1.2 s blows hurt as ever but only check them for 0.1 s and shove them half as far. One
  great stun runs its course, a knock-down is never cut short, and a broken guard stays the reward it is.

## How it works

`register.ts` listens beside a few of the game's own methods (`elemental-surge-ult/beside.ts`) and looks at every fighter once a
tick, before anybody moves. `Dials` swaps 42 numbers in the game's move tables as an arena fight begins and puts them back after
it, except one that somebody else has set since. An error in the tick is logged and switches the feature off; the
match goes on. It keeps its numbers in fixed arrays: nothing is allocated a tick.

## Checks

- `npx vitest run tests/claude-ref-arena-combat-feel.vitest.ts`: the rules, the tables turned and restored, mounting and
  leaving, an error, bytes a tick.
- `lab/check.cjs` against `npm run dev`: plays a hammered fight and prints how long each fighter was held, how fast they were
  shoved and the health they lost (`N`, `SIDE`, `FOE`, `LEVEL`, `SEEDS`, `SPAN`, `PLAY=mash|calm`, `SIZE`); `OFF=1` plays the same fight without
  the feature. Do not save files under `src` meanwhile: the page would load anew.
- `lab/built.cjs` against the built game: a team fight begun with two fingers on a phone's page, PASS / FAIL.
