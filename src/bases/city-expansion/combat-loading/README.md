# Combat loading screen (EB OV-33)

The four factions fight over a shattered rampart at dusk while the city loads: Flame's arc meets Tide's wave in the air,
Stone's monoliths break out of the breach, Gale's spiral crosses the field, lightning over the citadel. In front of it the
title, the bar, the stage and the tips. Everything is made from numbers (no picture, model, font or sound files).

![The clash, the burst, Gale's spiral, the painted sky without WebGL2, and upright on a phone](preview.jpg)

## Wiring

The game does not use it yet. It needs one place that loads the walkable city:

```ts
import { mountCombatLoading } from '../bases/city-expansion/combat-loading/index.ts'

const loading = mountCombatLoading()              // up at once, over everything (z-index 81)
loading.setProgress(0.35)                         // 0..1, never goes back; the screen names the stage itself
loading.setProgress(0.6, 'Raising the citadel')   // or say what is being done
await loading.unmount()                           // fills the bar, fades onto the city, removes everything
```

(The path is as seen from `src/game/`.) `unmount()` lets input through from the start of its fade and resolves when it is
gone. Mounting while one is up gives the same one back. Options: `parent`, `tips`, `worker`. Keys and pointers do not
reach what is underneath while it is up.

**It does not replace `#boot`.** That screen is in `index.html` and paints before any script arrives; this one can only
appear once the game's script has run. To make it the first thing a player sees, mount it at the top of `src/main.ts`,
hide `#boot`, and send `bootStage`'s progress here. Until then its place is the way into the city.

Add to the `test` script in `package.json` (this step may not touch it):

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/combat-loading/combat-loading.test.ts
```

## How it works

| File | What |
| --- | --- |
| `index.ts` | The door |
| `combatLoadingOverlay.ts`, `loadingStyles.ts` | The page's part (`ebcl-`): title, bar, stage, tips, the fade. All motion is transform and opacity |
| `titleLockup.ts` | The carved letters, as SVG facets (pure). Only the letters of the title exist |
| `tips.ts` | Tips, stage lines, the bar's rules (pure) |
| `sceneHost.ts`, `sceneWorker.ts` | Where the fight is drawn: in a worker, else on the page's thread, else a painted sky |
| `combatLoadingScene.ts`, `sceneShaders.ts` | The renderer: WebGL2 without Three.js, glow, god-rays, shock, grading |
| `choreography.ts` | The 9 s loop: who is where, in which pose, what each element does (pure). Timing is `FIGHT` |
| `sceneGeometry.ts` | Warriors, rampart, city, splinters, noise (pure) |

- **A worker**, because building a city blocks the page. There the fight goes on regardless.
- **Slow devices lose pixels**, down to 55% (`PIXELS`), and get them back if pixels were not the trouble. Phones start with
  fewer particles.
- **Reduced motion**: slowed, no shake, shock or lightning, no glint.

## Looking at it

`npm run dev`, then `/src/bases/city-expansion/combat-loading/lab/`. `?hold=0.6` stays at 60%, `?at=2.1` holds the fight at
that second, `?worker=0` draws on the page's thread.
