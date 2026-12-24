# City audio (OV-16)

The sound of a faction's city, made in code: no audio files.

| Faction | Its own air | Passing sounds |
| --- | --- | --- |
| Tide | water currents, ripples, a crisp high wind | lapping, ice creaks, drips |
| Stone | a warm breeze, a low mountain hum | masons' chisels, far drums, blocks set down |
| Flame | a volcanic rumble, a hearth's breath | braziers crackling, forge bellows, tremors |
| Gale | highland wind and two whistles in it | bamboo and brass chimes in the gusts, flags |

Every city also has three districts that come and go with distance: the **Marketplace** (wordless talk, coins, crates),
the **Blacksmith** (rounds on the anvil, now and then a quench) and the **Training Ground** (a squad marching to a drum,
halting, shouting, crossing staves).

```ts
const city = createCityAudio({ faction, seed: layout.seed, output: () => audio.output('ambience') })
city.update(dt, { x, z, yaw }) // each frame; yaw as in the game (0 = +z)
setCityAudioZone('marketplace') // on entering a zone; null = none; 'blacksmith' = 'workshop'
city.setVolume(0.8)
city.setMuted(true)
city.dispose()
```

- **`output`** plugs the city into the game's Ambience bus, so the game's sliders, mute and limiter hold. It is asked for
  until it is there. Without it the city opens its own AudioContext at the first tap; prefer the game's on iPhone.
- **`seed`**: the same faction and seed give the same city. Another seed shifts pitches, tempi and the order of things.
- **Places** default to `starterBaseLayout(faction, seed)`. For a larger or duplicated city pass `places` (or call
  `setPlaces` when it grows), as many of each cue as there are; only the nearest of a kind sounds, so ten markets cost one.
- **Zones** set the mix: a district's own sound comes forward, the Citadel's walls dull everything. Without an `ear` the
  city is heard from the zone's middle.
- **A drawn smith** can keep his own time: `timedOutside: ['forge']`, then `city.play('forge', 'anvil')` on each blow.
- `setCityAudioZone(zone)` and `dispose()` act on every city that is up, or on the engine given as last argument.

## How it is built

`sounds.ts` recipes on `src/audio/dsp.ts` · `voices.ts` syllables · `rhythm.ts` when things sound · `presets.ts` each
faction · `space.ts` distance, side, zones · `maker.ts` / `make-worker.ts` sounds made in a worker (in small steps on the
page if there is none) · `engine.ts` the Web Audio graph. All but the last three are pure.

Levels, winds and pans move on the audio thread ten times a second. At most 12 short sounds at once, 8 on touch devices.

## Checking it

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/city-audio/city-audio.test.ts
```

To listen: `npm run dev`, then `/src/bases/city-expansion/city-audio/lab/index.html`; pick a faction and drag the dot.
