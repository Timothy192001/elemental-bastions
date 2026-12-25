# Hit feel and sound polish

Crisper blows in the Duel (Duel, Trial, Trial 2) and in attacking or defending a base (the base siege, the raid on the
walkable city), and a game that comes back whole after the app was left or the phone locked. `registry.ts` finds it by
`register.ts`; nothing outside this folder knows it. No button, nothing on the page, no file to download.

## What is heard and felt

| | Sound | The picture |
| --- | --- | --- |
| One on one | a short edge of the striker's element on every clean blow; a clack on a guard, a ring on a parry. At half level: the game has longer sounds of its own there | left to the game, which knocks it already |
| Base siege | the hero's blows on soldiers, gates and turrets; blows and guards on the hero | the hero's blows, through the game's own spring |
| City raid | the hero's blows, throws and cannons from the wall (quieter with distance), blows on the hero, their guard | blows near the hero, blows on them, their guard |

Six sounds in two takes each (`cues.ts`), made on the device in 0.16 to 0.36 s of samples, one a frame before the fight.

## Caps (`rules.ts`)

- Sounds: 5 at once, 2 of a kind, one place kept for a guard or a parry, 0.07 s between two of a kind, 10 a second. Each one
  that still sounds makes the next quieter. All go through the game's Effects bus: its slider, mute and limiter.
- Picture: one jolt in 0.1 s unless the next is harder, 2 to 5 cm, never past 7 cm. Screen shake, its intensity, Reduce motion
  and the phone's share hold.
- Sixty raiders struck in one frame are one sound and one jolt. That costs under 400 bytes and 0.01 ms a frame.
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
`onPlayerHurt`, `AudioBus.impact`, `Stage3.strike`, `CityStand.step`, and from the first raid on `GuardParryController.receive`
(fetched then, with the part it belongs to). Anything that throws switches the hits off with one line in the console.

## Limits

- The city raid does not say who struck: a blow counts from 28 damage up, which is more than the garrison's.
- The Harmonist's blows sound of the side they play, not of the element in hand.
- Sound stops behind another tab on a computer too.
- Tried in Chromium with a phone's screen and touch, **not on a real iPhone**.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/combat-hit-feel-audio-polish/combat-hit-feel-audio-polish.test.ts
```

It is not in `npm test` yet: `package.json` is not this folder's to edit. In the running game (`npm run dev` first), with
`PART=duel`, `siege` or `raid`:

```bash
PART=duel node src/features/combat-hit-feel-audio-polish/lab/check.cjs
```
