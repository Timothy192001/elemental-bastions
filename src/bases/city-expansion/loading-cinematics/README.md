# Base entry loading cinematics (EB OV-60)

What is on screen while the walkable city loads: a short fight on the ramparts in the player's own faction's style, the
city's name, a bar, and tips about walking the city and holding its upper walls. Everything is made from numbers (no
picture, model, font or sound files).

| Faction | Scene | What happens |
| --- | --- | --- |
| Flame | The Ember Breach | a leap over the lava breach, and an arc of fire brought down on the other side |
| Tide | The Winter Tide | a wave rises out of the harbour, breaks over the wall and freezes where it stands |
| Stone | The Waking Wall | one stomp, and monoliths walk across the breach |
| Gale | The Sky Rampart | a spiral of wind over a sea of cloud, with leaves and rubble in it |

![The four scenes, and two on a phone](preview.jpg)

## Wiring

**The game does not use it yet.** Where the Base button is handled:

```ts
import { playLoadingCinematic } from '../bases/city-expansion/loading-cinematics/index.ts'

const loading = playLoadingCinematic({
  faction,                                  // 'flame' | 'tide' | 'stone' | 'gale'
  title: cityName,                          // optional; the scene has its own
  reduceMotion: this.reduceMotion,          // optional; the device's setting counts anyway
  onReveal: () => city.start(),             // it begins to open: the city is seen and takes input
  onComplete: ({ faction, seconds }) => {}, // it is gone
})
try {
  await city.load((share, line) => loading.setProgress(share, line)) // 0..1; without a line the scene names the stage
  await loading.finish()                    // the same as setProgress(1)
} catch (e) {
  loading.cancel()                          // away at once, onComplete is not called
}
```

- **`onComplete` is called exactly once**, after the bar has filled and the screen has faded and been removed, and never
  after `cancel()`. `loading.done` settles at the same moment, with the result, or with `null` after `cancel()`.
- Share 1 is what completes it. The bar never goes back; calls after that do nothing.
- It stays up at least 1.2 s (`minSeconds`), so that a quick load is not a flash.
- Playing one while another is up cancels the first.
- Keys and pointers do not reach what is underneath until `onReveal`. Controllers are polled by the game itself: do not
  act on them until then.

The walkable city's own veil (`integration/city-details/in-game.ts`) reports `(done, what)` while it builds: that is the
progress to pass on, and the veil it replaces.

Add to the `test` script in `package.json` (this step may not touch it), and the prefix `eblc-` (z-index 81) to `CLAUDE.md`:

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/loading-cinematics/loading-cinematics.test.ts
```

**Beside OV-33** (`combat-loading/`, one scene with all four factions): neither needs the other. Use OV-33 where the
faction is not known yet, this one once it is; not both at once, for they lie on the same layer.

**Tips about cannons, orders and the upper wall** describe OV-32 (`wall-defense/`). Until that is in the game, pass `tips`.

## How it works

| File | What |
| --- | --- |
| `index.ts` | The door |
| `loadingCinematic.ts`, `cinematicStyles.ts` | The page's part: name, tips, the way out and its callbacks |
| `progressBarEpic.ts` | The bar. It glides by CSS transition, so it moves while the page is busy |
| `cinematicScenes.ts` | The four scenes as data: titles, colours, beats, stage lines (pure) |
| `cinematicTips.ts` | The tips, and their order (pure) |
| `choreography.ts` | The two fighters: poses, keys, framing for any screen (pure) |
| `cinematicShaders.ts` | The pictures: a shared kit, and one element each |
| `cinematicRenderer.ts` | One triangle, one shader (only the faction's own is compiled), WebGL2 without Three.js |
| `cinematicStage.ts`, `cinematicWorker.ts` | Drawn in a worker, else on the page's thread, else a painted sky |

- **Slow devices lose pixels**, down to 40% (`PIXELS`); phones start with fewer.
- **Reduced motion**: slowed, no shake, no flash, a still bar.

## Looking at it

`npm run dev`, then `/src/bases/city-expansion/loading-cinematics/lab/?faction=tide`. `&hold=0.6` stays at 60%, `&at=4.4`
holds the scene at that second, `&worker=0` draws on the page's thread, `&calm=1` is reduced motion.
