# Vibrant arena atmosphere

A clear, bright day over the walkable base and the one-on-one arenas, and a glowing ring with a burst of pieces where a
heavy skill meets the ground. No button, nothing on the page, no edit outside this folder.

## What is seen

| Where | What |
| --- | --- |
| Duel, Trial, Trial 2 | A pale blue sky, clean air, sun from the side, full colours. Round white clouds and rolling green hills stand round the arena (the game's plain mountains make room for them; each faction's own horizon stays behind, pale). Green turf round the ring; its middle stays bare stone. |
| The walkable base, also visited or defended | The same sky, hills and clouds by day, green land outside the walls, turf in the yard. The hour is still the player's: full at midday, most of it in the golden hour, half-way at dawn, nothing from twilight on. |
| Every match, and City Defense | Impact rings: Flame licks outward, Tide ripples, Stone breaks into plates, Gale winds in. With each up to fourteen chunks and sparks. Gone after 1.25 seconds. |

## What is left alone

- **Sieges keep their hours.** They run from sunset into the night on purpose; only the impacts are new there.
- **An hour somebody picked** (Settings: dawn, dusk, night), **rain** and **mist** stay as they are.
- Punches and kicks make no ring: `rules.ts` `burstSize` and `happening` say what counts as heavy.

## How it works

- `field-day.ts` asks for the midday with the game's own hook (`timeOfDay`) and stands its look in the midday's place for
  the length of that one call. So sun, haze, exposure, mirrored light and grade follow, and nothing is changed for good.
  When a setting or the weather sets the sky anew, it asks again, at most twice a second.
- `city-day.ts` lays the day over the base's sky whenever the hour's look changes, and lends the lights, the haze and the
  land their colours for the length of a draw (`world-realism-v2` `aroundDraw`, `Loan`).
- `backdrop.ts`: one mesh of hills, one instanced mesh of clouds, always round the eye and behind everything. They read the
  sky's own uniforms, so an hour's change needs no work here.
- `turf.ts`: all patches are one mesh with the game's standard shader, so shadows and haze fall on it.
- `impacts.ts` and `pool.ts`: twelve places, two draw calls while something lives and none otherwise. A blow writes its own
  place; everything after that moves on the graphics card. The oldest gives way when all twelve are taken.
- `sources.ts` only listens: the game's one place for element bursts, the happenings of the player's moves, and where
  shots from the walls come down. A burst told of twice is one ring.

Low quality, a crowded frame and Reduce Motion throw up fewer pieces; with Reduce Motion the ring does not run either. No light
is added and no shader is made during a fight: its few are compiled behind the loading screens.

## Checks

```bash
npx vitest run tests/ref-vibrant-arena-atmosphere.vitest.ts
```

In the built game (`MODE`, `FACTION`, `SIZE`, `QUALITY`, `OUT`: see its head):

```bash
node src/features/ref-vibrant-arena-atmosphere/lab/check.cjs
```

The four impacts at an exact moment: `npm run dev`, then `/src/features/ref-vibrant-arena-atmosphere/lab/`.
