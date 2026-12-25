# Warrior score and fight sounds

A deep drum pulse on the beat of the game's own music, with the voice of the player's faction in it, and weight under the
big moments of a fight. Everything is made on the device from numbers (`voices.ts`): no files, no recordings, no borrowed
tunes. `src/features/registry.ts` finds it; nothing outside this folder was changed, and nothing is added to the page.

## What is heard

| | When | Slider and switch |
| --- | --- | --- |
| **Pulse**: low drum and frame drum, more hands as the fight heats up | matches without war drums of their own (Duel, Trial, Trial 2, Conquest, ...) | Music |
| **Voice**: Gale a long flute, Stone a struck stone that hums, Tide a water bowl and drops, Flame low brass stabs and sparks | every match, on the same beat, in the scale of the game's music | Music |
| **Bed**: wind, ground hum, water hall, embers | quietly in the menus and the city, more in a fight | Music |
| **Charge hum** | while a move or a throw from the city's wall is charged; climbs to the full charge | Effects |
| **Heavy impact** | the player's heavy and finishing blows, charged moves going off | Effects |
| **Parry clang** | the player parries, or is parried | Effects |
| **Cannon** | a wall cannon fires (the player's own at full, the garrison's quieter) | Effects |
| **Horn** | a match begins, a wave comes | Effects |
| **Victory** | a match is won, a raid on the city is held | Effects |

In Bastion Siege, Combat Depth, Last Stand and Fortress Siege `soundscape-wardrums` already drums on this beat, so there
only the voice and the bed play. The game has sounds of its own for blows and parries; `TRIM` in `band.ts` keeps these
under them, and is where to make anything louder.

## Mute, Settings, first touch

All of it goes through the game's own mixer. So the mute button, Master, Music and Effects with their On / Off switches,
the ducking and the limiter hold with no switch of ours, and the game's unlock on the first touch (`src/audio/unlock.ts`,
iPhones too) is the only one. Muted, cues and notes are not even started. Behind another tab it is silent.

## Cost

- A frame makes **no audio node** and about 70 bytes: it only looks whether something has changed. The motion graph is not touched.
- The pulse is planned in the timer of the game's music, not in a frame. A charge plans its whole climb once, as it begins.
- Web Audio's sources play once, so each note or cue that sounds makes one source and one gain; at most 8 notes and 5 cues at once.
- Sounds are made in a worker after the first touch; a faction's voice and bed only when it is played. 5 MB of samples if all four are.

## How it joins

No hook tells of these moments, so while it is mounted it listens behind `Soundtrack.step`, `GameFeel.onHit`,
`Stage3.strike`, `AudioBus.impact` / `event` / `victory` and `WallCannons.fire`, and puts them back when it goes. If
anything of ours throws, it goes silent with one line in the console and the game goes on.

## Files

`register.ts` the plugin · `runtime.ts` reads the game · `band.ts` Web Audio · `bake.ts`, `bake-worker.ts` · pure:
`voices.ts` every sound, `pattern.ts` the pulse

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/warrior-audio/warrior-audio.test.ts
npm run dev    # then, in another terminal
node src/features/warrior-audio/lab/check.cjs
```

The test is not in `npm test` yet: `AGENTS.md` leaves `package.json` to whoever merges. Tried in Chromium with a phone's
screen and touch, not on a real phone.
