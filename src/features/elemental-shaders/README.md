# Elemental shaders

Puts the shader pack of `src/vfx/astra-shaders/` on the screen. A feature plugin (`AGENTS.md`): the registry finds
`register.ts`, nothing else in the game knows about it. No page elements, no CSS prefix, nothing stored.

| Where | What shows |
| --- | --- |
| Duel, Trial, Trial 2 | A disc of their element under each fighter, brighter after a blow of theirs lands; a burst at the feet of whoever was hit |
| The walkable city, also when visited | Round the plaza's centrepiece, before the War Gate and before the Citadel |
| Defend in the city | A flash at a wall cannon's mouth, a burst where a shell or a throw comes down |

## Files

- `looks.ts`: every number, and which of the eight looks a faction shows where.
- `stage.ts`: `ShaderStage`, one pack in one scene: discs that stay (`Glow`), discs that come and go (`Bursts`). Everything
  is made up front; a frame writes uniforms and positions and allocates nothing in here.
- `duel.ts` (hook `duelInfo`), `city.ts` (hooks `cityInfo`, `cityRaid`, `visitInfo`): what is shown there.
- `scene-watch.ts`: no hook gives the city's scene or renderer. It listens on `THREE.Scene.prototype.onBeforeRender` until
  the city's first picture, then takes itself off again. A hook that hands them over would take its place.
- `quality.ts`: `high` on a computer; `low` on phones, on the game's Low, and after 1.2 s of slow frames. Back up after 10 s
  of good ones, and twice as long after each failed try. Both are compiled before they are needed; phones compile `low` only.

Leaving a mode disposes of the whole stage: meshes, materials, the pool. With Reduce motion the waves are off and what
stays is fainter.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/elemental-shaders/elemental-shaders.test.ts
npm run build && PART=city FACTION=stone node src/features/elemental-shaders/lab/check.cjs
```

`PART` duel / city / raid; `FACTION`, `FOE`, `MODE`, `QUALITY`, `PHONE=1`, `OUT` (pictures).
