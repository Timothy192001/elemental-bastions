# Hit feel and sound polish

Crisper blows in the Duel (Duel, Trial, Trial 2) and in attacking or defending a base (the base siege, the raid on the
walkable city), footsteps that go with the feet, and a game that comes back whole after the app was left or the phone locked. `registry.ts` finds it by
`register.ts`; nothing outside this folder knows it. No button, nothing on the page, no file to download.

## What is heard and felt

| | Sound | The picture |
| --- | --- | --- |
| One on one | a short edge of the striker's element on every clean blow; a clack on a guard, a ring on a parry. At half level: the game has longer sounds of its own there | left to the game, which knocks it already |
| Base siege | the hero's blows on soldiers, gates and turrets; blows and guards on the hero | the hero's blows, through the game's own spring |
| City raid | the hero's blows, throws and cannons from the wall (quieter with distance), blows on the hero, their guard | blows near the hero, blows on them, their guard |

| A move let go (every match, the raid) | a short push with the element's edge on it, once a move, as its first sound sets off (`LET_GO` in `rules.ts`) | |

Ten sounds in two takes each (`cues.ts`), made on the device in 0.13 to 0.36 s of samples, one a frame before the fight.

## Footsteps (`footfalls.ts`, `steps.ts`, `foley.ts`)

The game asks for a step at every 0.8 m of ground. The feet do not fall that often:

| Gale in a match, 60 frames a second | m/s | Steps a second before | Now, and the boots |
| --- | --- | --- | --- |
| slow walk | 1.7 | 2 | 2.3 |
| jog | 4.4 | 5.5 | 3 |
| run | 5.9 | 7.4 | 3 |
| sprint | 10.4 | 13 | 4 |

- **The player's** steps are heard when a boot of the body on the screen comes down (`Contact`), at the loudness of that
  speed: a swinging boot is faster than the body, one that has come down stands still.
  A slow walk is a soft heel and the toes 0.1 to 0.2 s after it; faster, the toes close up and go, until a run is one
  crisp fall; a sprint adds the push of the toes. The game's own layers for each ground stay under it.
- No body to look at, or legs that do not step: every so many prints instead (`Prints`).
- **Everybody else's** prints are thinned to the stride of a person that fast. Nobody says whose a print is: one that
  lies a stride from another is the same walker's. In a crowd that is a guess, and a harmless one.
- **The walkable city** has steps on real contacts already (`hero-impact-weight`, asked for by its path): it gets the softer
  slow walk, the toes and the crisp edge.
- Landings, rolls and turns on the spot are the game's, untouched.
- At most 3 of these sounds at once, beside the game's own six for feet. A frame leaves
  nothing worth counting behind (the test counts it).

## Caps (`rules.ts`)

- Sounds: 5 at once, 2 of a kind, one place kept for a guard or a parry, 0.07 s between two of a kind, 10 a second. Each one
  that still sounds makes the next quieter. All go through the game's Effects bus: its slider, mute and limiter.
- Picture: one jolt in 0.1 s unless the next is harder, 2 to 5 cm, never past 7 cm. Screen shake, its intensity, Reduce motion
  and the phone's share hold.
- Sixty raiders struck in one frame are one sound and one jolt. That costs about 200 bytes and 0.001 ms a frame.
  The motion graph is not touched.

## Leaving and coming back (`recovery.ts`)

| On `visibilitychange` / `pagehide` | On `visibilitychange` / `pageshow` / `focus` |
| --- | --- |
| sticks, keys and buttons are let go of (a `blur` on the window, which every reader of them hears) | let go of once more |
| a running match is paused | it stays paused: going on is the player's |
| the sound is put to sleep | asked for at once and after 0.3, 1 and 2.5 s; if it says it runs and its clock stands still, off and on again |

What a phone still refuses then comes with the next tap, by `src/audio/unlock.ts`. A call that takes the sound while the game
is in sight is answered the same way. While the sound is not running no sound of ours is started, so none pile up.

## How it joins

No hook tells of a blow, so these are wrapped while the plugin is mounted and put back when it goes: `GameFeel.onHit` /
`onPlayerHurt`, `AudioBus.impact` / `element` / `footstep`, `WeightSound.step`, `Stage3.strike`, `CityStand.step`, and from the first raid on `GuardParryController.receive`
(fetched then, with the part it belongs to). Anything that throws switches the hits off with one line in the console.

## Limits

- The city raid does not say who struck: a blow counts from 28 damage up, which is more than the garrison's.
- The Harmonist's blows sound of the side they play, not of the element in hand.
- Sound stops behind another tab on a computer too.
- Tried in Chromium with a phone's screen and touch, **not on a real iPhone**.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/combat-hit-feel-audio-polish/combat-hit-feel-audio-polish.test.ts
```

`npm test` runs it through `tests/one-player-loop.vitest.ts` and `tests/audio-foley-polish.vitest.ts`. In the running game
(`npm run dev` first), with `PART=duel`, `steps`, `siege` or `raid`:

```bash
PART=duel node src/features/combat-hit-feel-audio-polish/lab/check.cjs
```
