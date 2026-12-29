# A beaten fighter comes to rest

Whoever was beaten turned white as chalk and stayed so until they were gone, both hands and a boot held up in the air. Now the
flash of the last blow goes out as every other flash does, and they lie on the ground in their own colours.

![Before (left) and now: Flame beaten by Tide, and Tide by Stone](preview.jpg)

For everybody drawn as a full fighter, foes, allies and the player, in every match mode. No button, nothing on the page, no light,
shader or draw call. Who is beaten, when, and for how long they lie there is the game's and not touched.

| In a Duel in the built game, Tide beaten by Stone | before | now |
| --- | --- | --- |
| white light on the edges, half a second after the last blow | 1.1 (all of it) | 0 |
| pale tint of the cloth | 0.28 (all of it) | 0 |
| hands over the ground, lying | 17 and 16 cm | 9 and 7 cm |
| the higher boot's ankle over the ground | 19 cm | 8 cm |

## Why

- **The colours.** `Game.updateFighters` leaves out the dead, and with them the clocks their looks go by: `hitT` (the white edge, 0.14 s),
  `hurt` (the pale tint, 0.14 s), `burnT`, `heatT` and `frostT`. They stood still at the moment of the last blow.
- **The pose.** The clip of the fall ends with hands and one boot in the air, and half way through lifts the whole body by 6 cm
  and lets it down again.

## How

- `rest.ts` (pure): `wearOff` lets those clocks run on. `Slack` takes over from the clip once the back is on the ground: the hips
  only sink, arms and legs are turned down until their joints lie as high as a limb is thick, and the head rolls to one side (the
  other way for the next one to fall).
- `register.ts`: wraps `MotionBody.update` and `write` for the pose, and looks at the fighters once a picture
  (`ContactShadows.begin`). Their clocks go by `deadT`, the one the game keeps for the dead, so a pause holds them too, and they run
  on after the last blow of a match, when the rest of the fight stands still.
- It reads what is private to `KitRunner` (`host`, the fighters), as well as the names of those clocks.
- About 500 bytes of garbage a tick for each of them in the second they settle, next to nothing after that.

## Not touched

- A knockdown that is got up from: its lying pose is where the kip-up begins.
- The dust, soot and damp of the blows stay on the cloth. Soldiers of a siege's armies have falls of their own.
- They lie level: on a slope a hand can still be a little over the ground, or in it.

## Checks

```bash
npx vitest run tests/fallen-fighter-rest.vitest.ts   # in `npm test`
npm run build && OUT=<folder> node src/features/fallen-fighter-rest/lab/check.cjs   # FOE=fire EL=water, SIZE=390x844, MODE=siege
```
