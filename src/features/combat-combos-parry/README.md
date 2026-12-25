# Three-blow chains, counters and what they look like

Plugin `combat-combos-parry` (`register.ts`). It works for the player, in the Duel (and the Arena's team fights, which run
in it), Trial, Trial 2, the base siege behind the War Gate (`siege`) and Fortress Siege (`assault`). No button, no setting,
nothing on the page: Punch, Heavy and Block are the ones there are.

## What it does

**The chain.** Press Punch three times, or hold it: opener, link, finisher. They are the game's own first, second and fifth
blows (`combo.ts`), with their own clips, reach and damage; the third and fourth are left out. So the finisher, with its
knock-back, is three presses away and not five. A blow counts on for as long as it did before; wait longer and the next
press is an opener.

- Two blows and Heavy is still the Breaker, one and Heavy still the Rising launch.
- With Combo assist on (the default on touch phones) the third press becomes the assist's own ender where that suits the
  foe, in the modes that have enders.

**The counter.** The parry is the game's (Block within 0.18 s of the blow, `guard.ts`), and so is what happens to a shot
that meets the guard: it glances off. New is what comes after: for 0.9 s the next Punch begins at the link, already on its
way (0.07 s sooner), and the one after it is the finisher.

**What is seen.** Sparks that fly the way the blow went: 4, 8, then 18; the finisher adds crescents in the element's shape
and a ring on the ground, the counter a few more sparks. The striking fist or foot of a finisher and of a counter leaves a
glow behind. A parry throws sparks back at whoever struck. Flame rises in threads, Tide falls in drops, Stone in heavy
chips, Gale goes in long lines (`looks.ts`).

**What is felt.** The least hold of the world on a landed blow: none, 0.045 s, 0.11 s; 0.07 s for a counter. The game takes
the longer of its own hold and this one; they never add up, and its rule for many blows in a row still holds.

Reduce motion: half the sparks, one crescent, no ring, half the glow.

## Beside what was there

- `combat-hit-sparks-debris`, `faction-weapon-trails`, `combat-feel-hitstop`, `elemental-guard-parry` and the game's own
  strike marks go on as they were; this one adds the chain and what marks its beats.
- The raid in the walkable city (Defend) already has a chain of three, a guard and a counter (`combat-siege`). It is left
  alone, and so are the bots, the foe in a Duel, online matches and every mode not named above: they strike five.

## How it is wired

Nothing hands a feature the player's chain, so the places where the game passes it by are wrapped on mounting and put back
on leaving: `Input.sample` (Heavy), `KitRunner.update` (once a tick, before anybody strikes), `GameFeel.hitStop` / `onHit`,
`StrikeVisuals.blow` / `trail`. Each calls the game's own first. An error switches this feature off, not the match.

| file | |
| --- | --- |
| `chain.ts` | pure: which blow comes next, the counter's window |
| `looks.ts` | pure: every number of the looks and the holds |
| `strokes.ts` | the strokes on the screen |
| `register.ts` | the wiring |

## Cost

One instanced mesh, one program (compiled behind the loading screen), one draw call while something flies and none
otherwise; at most 64 / 112 / 160 strokes on Low / Medium / High, fewer when frames run late. No lights. Everything is made
at the start: the test holds a tick of chain, looks and strokes under 600 bytes, which with the motion graph's own 5,100 stays under
6,000.

## Balance

In Trial 2, where every blow counts whole, a chain does 93 to 97% of the damage a second that five blows did. In the other
modes the game marks down the third light in a row and those after it (`tactical-combat.ts`, the word SPAM): there a first
chain does 13 to 18% more a second than five blows did, and mashing on 93 to 98%. That rule also meets the finisher, for it
is the third light: 22% off, in the modes that have it, as it took 50% off the fifth blow before.

## Checks

```bash
node --experimental-transform-types --expose-gc --disable-warning=ExperimentalWarning src/features/combat-combos-parry/combat-combos-parry.test.ts
```

In the built game, two or three minutes each on software rendering:

```bash
MODE=duel SIDE=fire OUT=/tmp/pics node src/features/combat-combos-parry/lab/check.cjs
```

`MODE` duel / trial / trial2 / siege, `SIDE`, `PHONE=1` (844x390), `UPRIGHT=1` (390x844), `QUALITY`.
