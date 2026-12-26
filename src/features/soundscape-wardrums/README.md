# War drums and soundscape

Drums that grow with a siege, a breath of the element behind every move, and somebody busy in the city's streets. All of it is made while it plays, with Web Audio nodes: no files, no samples, no borrowed tunes.
`src/features/registry.ts` finds it; nothing outside this folder was changed.

## What is heard

| | When | Slider and switch |
| --- | --- | --- |
| **War drums**: great drum, frame drum, sticks | Bastion Siege, Combat Depth, Last Stand, Fortress Siege, the base siege, and the raid in the walkable city | Music |
| **Cast**: flame and embers, a tide coming in, a stone set down with gravel after it, a whistling gale | the player's element moves and their follow-ups in every mode; the duel foe's, quieter with distance; throws from the city wall | Effects |
| **Street**: handcart, broom, pail, shutter, washing, latch; one every 6 to 15 s | walking about a city or a visit, not in a raid | Ambience |

Master, its switch and the mute button hold for everything. The game has sounds of its own for casts and the
city, so these lie under them (`TRIM` in `engine.ts` is where to make them louder).

## How fierce

A match: the state and tension of the game's own music (`matchIntensity`). The city's raid: the wave, how many raiders,
and how much of the gate is left (`raidIntensity`). A fiercer siege brings louder drums, more hands and more notes.

The game's music has drums too, so these play **on its beat**: `MusicBeat` works it out from the step the
soundtrack plans next, to about a frame. Without music they keep their own time.

## Worth knowing

- **One AudioContext, one limiter.** These sounds once had a context and a limiter of their own. Two limited sounds added
  together go past full scale, and an iPhone had one context more to put to sleep. Now they join the game's mixer where its
  groups meet (`mixer['pre']`, private there: TypeScript tells if it goes), ahead of the limiter. They do not go through
  the Music group, for `city-sound-mixer` gives the drums a level of their own. `TRIM` was measured anew: about 1 dB quieter than before.
- The parry's ring (`RING`) is no longer played in a fight: the game, `combat-hit-feel-audio-polish` and `warrior-audio`
  each answer a parry in the same moment, and this came up to 31 ms after them. `city-sound-mixer` plays it as its sample.
- No hook says that a move began. `trial2Info` answers with a few kilobytes made anew, so it is asked only when one of the
  two bodies has begun something (`BodyWatch`), in that very frame. Counts are read straight from `AudioBus.tally`.
- The older kit and the computer's moves outside a duel have no cast sound here.

## Files

`register.ts` the plugin · `runtime.ts` reads the game, joins the rest · `engine.ts` Web Audio · pure: `recipes.ts` every
sound as numbers, `drums.ts` patterns, intensity, beat, `listen.ts` moves, counts, the street

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/soundscape-wardrums/soundscape-wardrums.test.ts
npm run dev    # then, in another terminal
PART=match node src/features/soundscape-wardrums/lab/check.cjs    # also PART=city, PART=render
```

`npm test` runs it through `tests/audio-foley-polish.vitest.ts`.
