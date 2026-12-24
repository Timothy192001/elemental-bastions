# City soundscape (EB OV-47)

What a faction's city sounds like on foot, and when war comes to it. All of it is made in the browser as it plays:
no files, no recordings, and every call, chime and drum part was written for this. **Nothing in the game uses it yet.**

- **Ambience:** Tide icy surf and wind chimes; Stone canyon breeze and a far, low resonance; Flame forge rumble and
  crackle; Gale alpine wind and wooden flutter. Another city's bed fades in over 2.5 s.
- **Stations:** the anvil, the market's murmur and coins, blades in the training yard. Loudness, side and dullness
  follow the player. Only the nearest of a kind sounds.
- **War:** the faction's horn, answered from a far tower, then drums that rise under it over 4 s. With the tension come
  more hands, more notes and a quicker beat (78 to 126 a minute). Ambience sinks to 45%, the stalls shut, the smith works on.

## Wiring

```ts
// from src/game/
import { createCitySoundscape } from '../bases/city-expansion/city-soundscape/index.ts'

const city = createCitySoundscape({
  faction, seed: layout.seed,
  output: (bus) => audio.output(bus === 'sfx' ? 'effects' : 'ambience'),
})
city.update({ x: player.x, z: player.z, yaw: camYaw }) // each frame; yaw 0 = +z
city.startSiege({ wave: 1, horn: attackers })          // each wave; horn left out = the city's own, null = none
city.setSiegeIntensity(0.8)                            // 0..1 at any time, e.g. as a wall gives way
city.endSiege()
city.dispose()                                         // on leaving
```

- **With `output`** it plays through the game's mixer: the player's sliders, mute and the first tap are the game's own.
  Until the mixer exists `output` may return null.
- **Without it** it opens its own AudioContext on the first gesture (and again after a call or a locked iPhone), sleeps
  while the page is hidden, and closes it on `dispose`. `unlock()` in a click handler does it at once.
- `setVolumes({ master, ambience, sfx })` (0..1; stations, horn and drums are `sfx`) and `setMuted(on)` go on top.
- `setStations([{ kind: 'blacksmith' | 'marketplace' | 'training', x, z }])` for a larger or rebuilt city. Left out, they
  are the starter base's. `setFaction(faction, stations)` on walking into another city.

## Beside other sound

- **`city-audio` (EB OV-16, PR #142)** also has ambience and stations. Play one of the two: for only the horn and drums of
  this one, pass `ambience: false, stations: []`.
- The game's `Soundscape` has wind of its own: turn it down in a city.
- `siege/audio` plays the game's horn and drums as a phase begins, and `siegeMood` its battle music. Choose one set of drums.

## Files

`citySoundscape.ts` (the one to hold: buses, volumes, unlock, end), `factionAmbienceSynth.ts` (`CITY_AIR`),
`stationProximityAudio.ts` (`STATION`), `siegeWarDrums.ts` (`WAR`, `HORNS`, `DRUM_PART`), `synth.ts` (short sounds and
the limit on voices: 12 on touch devices, 20 elsewhere, 12 more for horn and drums), `types.ts`.

Test (not in `npm test` yet: add it to `package.json`):

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/city-soundscape/city-soundscape.test.ts
```

To listen: `npm run dev`, then `/src/bases/city-expansion/city-soundscape/lab/index.html`. There
`lab.measure({ faction, seconds })` gives loudness in numbers.
