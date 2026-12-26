# Combat impact polish

A short, sharp answer to every blow, landing and throw of the player's fights, in the way of the faction it came from: flame
spits, water splashes and beads, stone cracks and throws grit, wind whips round. In Practice, the Duel and both Trials, in a
base siege (Attack and Defend) and in the raid on the city's walls (Defend). `registry.ts` finds it by `register.ts`; nothing
outside this folder knows it. No button, nothing on the page, no CSS prefix, nothing stored, no file to download.

## What it adds, and what was there

A dozen features and the game itself draw, hold, shake and sound a blow already, and two of one kind on top of each other
read as noise and cost twice. So `DOES` in `rules.ts` says for each fight and each moment what this one does, and what is
missing there is missing on purpose.

| | Practice, Duel, Trial, Trial 2 | Base siege | Raid on the city |
| --- | --- | --- | --- |
| A light blow | **a star of thin sparks at the contact, a tick** | **a tick** (sparks: `combat-vfx-polish`) | **star, tick, a hold of a frame** |
| A hard one: heavy, held, the last of a chain | **a shock front that tears open, a snap, a knock and a tail, a tremble** (sparks: `combat-vfx-polish`, `combat-hit-sparks-debris`) | **the same** | **the same, with sparks** (its hold: `combat-feel-hitstop`) |
| A parry | **a ring where they meet, a tick** | **the same** | there already: `elemental-guard-parry` |
| The hero is struck | **star and tick, or front, layers and tremble** | **tick, or front, layers and tremble** | **star, tick, a small tremble** |
| Something lands | **a knock with a tail under a burst, and under Tide's and Gale's a ring on the ground** (Flame's and Stone's have the game's; on the Duel's own field all have: `astra-battlefield-fx-v6`, `astra-combat-realism`) | **a soldier's or a tower's bolt: a splash and a snap** (it had neither); **a turret's shot: a knock, a tremble** (its own was too small for the game to let through) | **a fire pot: a spill, a knock, a tremble; a shell, the ram on the gate: a knock, a tremble** |
| A move is let go | **a snap with a short tail** | **the same, from the hero's own hands** | **the same** |

**Hold.** In a match a blow holds 25, 45, 70 or 110 ms by how hard it is, and one meter keeps all of them short
(`combat-feel-hitstop`). None is added to that. The raid's lighter blows had none: they get 18 ms, at most five a second.

**Tremble.** Only hard blows and what lands heavily near by: a hard blow moves the picture by about two pixels, a turret's shot
beside you by three, on a phone as on a desk. (The game's own goes by the square of how hard a blow is: beside its knock of two
pixels a heavy one shakes a phone's picture by less than one.) It is still again within a quarter of a second, never adds up,
and rests 0.24 s before the next. The view turns and does not move, so no wall is ever in its way. Screen shake, its intensity
and Reduce motion are obeyed.

**Sound.** Made on the device: ten short layers in two takes each, one every 50 ms in the menu and behind the loading screen.
They play through the game's Effects bus, so its slider, mute and limiter hold, and there is no second `AudioContext`. All four
factions are equally strong to the ear (the test holds that).

## What comes out of the mixer

Recorded in the built game behind its limiter, the same blows with and without (Stone; the mean of 4 to 22 of them): how much
more there is of each pitch in the first 15 ms, and in the tail (30-130 ms) where that differs, in dB.

| | the game's own sounds in it | 400-1200 Hz | 2.5-5 kHz | 5-10 kHz | 10-16 kHz | highest peak |
| --- | --- | --- | --- | --- | --- | --- |
| Duel, a light blow | 10 | 0 | +1 | +4 | +10 | 0.74, now 0.66 |
| Duel, the last of a chain | 19 | +1 | 0, tail +4 | +1, tail +4 | +7, tail +3 | 0.83, now 0.87 |
| Siege, a light blow | 11 | 0 | +1 | +3 | +4 | 0.81, now 0.81 |
| Siege, the last of a chain | 12 | 0, tail +2 | +1, tail +3 | +2, tail +4 | +3, tail +5 | 0.81, now 0.78 |
| Raid, a light blow | 1 | 0 | +3 | +8 | +17 | 0.25, now 0.27 |
| Raid, a hard one | 2 | +8 | +5 | +9 | +18 | 0.29, now 0.46 |
| A throw one on one: Tide, Flame, Gale | 2-19 | 0, +5, +3 | +3, +1, +4 | +4, +2, +8 | +1, +2, +8 | 0.25, 0.79, 0.80, now 0.33, 0.83, 0.79 |

So it gets sharper and not louder: one on one and in a siege the peaks stay where they were (the limiter holds them), before
the city's gate there was room.

## What it costs

- One mesh in the match's scene, one in the city's during a raid: one draw call while something shows, none else. One program,
  made behind the loading screen. No light, no texture of its own, no new material.
- 36 places in one buffer, written when something lands; the graphics card moves it from there. Blows have twelve of them, so a
  barrage never takes a blow's place. Fewer sparks on Low and Medium and while frames run late (`LOAD_SHED`).
- The motion graph is not touched. With a hard blow three times a second and two dozen bolts in the air beside it, graph and
  plugin together leave about 5,100 bytes a tick on Node 22 (graph alone 4,900; the test holds them under 6,000).

## How it joins

No hook tells of a blow, so these are wrapped while the plugin is mounted and put back after: `GameFeel.kick` / `onHit` /
`onPlayerHurt` / `apply` / `remove`, `HitConfirm.show` (where the player's blow landed), `ReactionWords.show` (parries),
`ImpactVisuals.blast` (the game's own one, where three other features listen too), `AudioBus.element` (a move's own cue as it
goes off), `Stage3.strike` / `draw`, `SiegeTurretVisuals.impact`, `CityStand.step`. An error in any of it switches the plugin
off with one line in the console; the game goes on.

Files: `register.ts` the plugin · `rules.ts` every number and the pure rules · `match.ts` what a match and a siege tell ·
`raid.ts` what the raid shows from one step to the next · `pool.ts`, `mesh.ts` the picture · `layers.ts`, `sound.ts` the
sounds · `wrap.ts` the wrapping.

## Limits

- Practice is the Practice setting of the Duel and of Trial 2. The dummies in the city's yard have effects of their own.
- A raid does not say who struck: what costs a raider 28 health or more at once is taken for the hero's (the garrison's
  arrows and spears take 24 at the most).
- A siege's bolts are read from a list that is private to its world. The test fails if its fields are renamed.
- One on one an opponent's throw close beside the player gets its snap too, and the Harmonist's are of the side they play.
- In a siege a wall, a whip or a stream, which go off a few steps ahead, get no snap: turrets have the same sounds there.
- Not tried on a real phone.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/combat-impact-polish/combat-impact-polish.test.ts
```

`npm test` runs it through `tests/combat-impact-polish-plugin.vitest.ts`. In the built game, `npm run build` first:

```bash
MODE=attack FACTION=stone FOE=gale PHONE=1 OUT=/tmp/impacts node src/features/combat-impact-polish/lab/check.cjs
```

`MODE=duel` / `practice` / `trial` / `attack` / `defend` / `raid`, `PHONE=1` (844x390) or `PHONE=upright` (390x844). Each look by
itself, for all four factions, with `npm run dev`: `/src/features/combat-impact-polish/lab/?look=starfront` (`star`, `front`,
`clash`, `splash`, `spill`, `floor`; `&night=1`, `&from=side`).
