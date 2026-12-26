# Combat feel

Crisp feedback for blows and parries in one-on-one matches (Duel, Trial, Trial 2) and in the raid on the walkable city
("Defend"). `registry.ts` finds it by `register.ts`; nothing outside this folder knows it.

| | City Defense (had none of this) | One on one (the game has a feel of its own) |
| --- | --- | --- |
| Hold | heavy blow 33 ms, parry 42 ms | only where the game makes none or a shorter one: a foe's parry, a heavy blow right after a jab; a perfect parry 50 ms |
| Edge of the picture | the raiders' element when the hero is struck; the city's own at a parry, a row of ten and a wave beaten | the foe's element when struck; the player's own at a parry and while awakened |
| Words | damage (one number for all one blow struck, gold when heavy), PARRY, 3 / 5 / 10 ... HITS | COUNTER, for a blow within 1.2 s of your own parry. Damage, PARRY and the hits in a row are the game's already and are not said twice |
| Flash | where a parry meets the blow | the same, for both fighters |

## Rules it keeps

- **Holds never add up.** Ours runs beside the game's, so the longer one counts. It is a whole number of frames, waits 0.3 s
  after the last (a parry 0.12 s), and is left out on frames longer than 45 ms.
- **One account for everybody's holds** (`meter.ts`, one-on-one and team matches). The game's own, the chain's, the counter's and the
  Arena's words each kept a gap of their own, so blows from several sides could run into one long standstill. Now the
  world is never held for more than 0.15 s without a break, and blow upon blow for about a quarter of the time at most. A
  blow alone, or a whole chain of the player's, is held as before. `holds.still` tells others that the game takes no step.
- **What others hold stays held.** The world is stopped through `freezeSim` and `cityHold`, which the city's stations and the
  scripts in `tools/` use too. `hold.ts` listens to both while mounted. A press made in a hold of a match waits for its end.
- **Nothing is made in a fight.** Six words, two flashes and three edges are made once, each with one animation that is played
  again by the compositor. A frame in which nothing lands touches nothing on the page. (The hooks a match is read through
  make a few small objects a frame; that is the game's side of them.)
- **Off the controls.** Everything lies under the HUD and takes no touch, and words stay in a box no control uses (`safeBox`).
- **Settings.** Damage numbers off: no words. Reduce motion: nothing jumps, edge and flash are dimmer. Team colours: the
  colour-blind set is used. Flashes are never more than three a second.

## Files

`register.ts` the plugin · `rules.ts` numbers and pure rules · `duel.ts`, `raid.ts` read a fight · `feel.ts` what is made of it ·
`overlay.ts` the page (`ebhf-` CSS) · `hold.ts` · `meter.ts` the account of all holds.

## Limits

- The raid does not say who struck: a blow counts as the hero's within 6.5 m of them, and a number is told from 28 damage up,
  which is more than any arrow, spear or staff of the garrison takes.
- `raid.ts` reads one private field of `CityDefense` (`hero`). Were it gone, numbers would go on; holds, rows and parries not.
- The raid's own Surge (combat-siege) tells nobody of itself, so the edge does not swell for it.
- Not measured on a real phone.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/combat-feel-hitstop/combat-feel-hitstop.test.ts
```

`tests/combat-feel-fairness.vitest.ts` runs it in `npm test`, and lets every side ask for holds at once. In the built game, `npm run build` first:

```bash
PART=raid PHONE=1 OUT=/tmp/feel node src/features/combat-feel-hitstop/lab/check.cjs
```

`PART=duel` with `MODE=duel|trial|trial2`, `UPRIGHT=1` for a phone held upright, neither for 1280x800.
