# War drums and soundscape

Drums that grow with a siege, a breath of the element behind every move, a ring on the player's parry, and somebody busy
in the city's streets. All of it is made while it plays, with Web Audio nodes: no files, no samples, no borrowed tunes.
`src/features/registry.ts` finds it; nothing outside this folder was changed.

## What is heard

| | When | Slider and switch |
| --- | --- | --- |
| **War drums**: great drum, frame drum, sticks | Bastion Siege, Combat Depth, Last Stand, Fortress Siege, the base siege, and the raid in the walkable city | Music |
| **Cast**: flame and embers, a tide coming in, a stone set down with gravel after it, a whistling gale | the player's bending moves and their follow-ups in every mode; the duel foe's, quieter with distance; throws from the city wall | Effects |
| **Parry**: one bar of metal, struck once | the player parries, or is parried | Effects |
| **Street**: handcart, broom, pail, shutter, washing, latch; one every 6 to 15 s | walking about a city or a visit, not in a raid | Ambience |

Master, its switch and the mute button hold for everything. The game has sounds of its own for casts, parries and the
city, so these lie under them (`TRIM` in `engine.ts` is where to make them louder).

## How fierce

A match: the state and tension of the game's own music (`matchIntensity`). The city's raid: the wave, how many raiders,
and how much of the gate is left (`raidIntensity`). A fiercer siege brings louder drums, more hands and more notes.

The game's music has drums too, so these play **on its beat**: `MusicBeat` works it out from the step count in
`musicInfo()`, to about a frame. Without music they keep their own time.

## Worth knowing

- A feature cannot reach the game's AudioContext, so there is a second one. It is made at the first tap, by the game's own
  rule for iPhones (`src/audio/unlock.ts`), and sleeps behind another tab. It has a limiter of its own; the game's
  ducking does not reach it. A hook that hands out the mixer's buses would let it go.
- No hook says that a move began or a blow was parried. `trial2Info` and the counts in `mixInfo` are read 32 times a second
  in a fight, so a sound may come up to 31 ms late, and a frame.
- The older kit (hook `openBending(false)`) and the bots' moves outside a duel have no cast sound here.

## Files

`register.ts` the plugin · `runtime.ts` reads the game, joins the rest · `engine.ts` Web Audio · pure: `recipes.ts` every
sound as numbers, `drums.ts` patterns, intensity, beat, `listen.ts` moves, counts, the street

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/soundscape-wardrums/soundscape-wardrums.test.ts
npm run dev    # then, in another terminal
PART=match node src/features/soundscape-wardrums/lab/check.cjs    # also PART=city, PART=render
```

The test is **not in `npm test`** yet: `AGENTS.md` leaves `package.json` to whoever merges the wave.
