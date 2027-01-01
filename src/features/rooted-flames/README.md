# Fire that stands on the ground

A tall flame used to end in one straight line above the ground: Flame's Fire Wall hung over the paving as if cut along a ruler. Now
each tongue comes down to the ground and is torn at its foot.

![Before (left) and now (right): the Fire Wall going up, and burning](preview.jpg)

- **Where:** every flame made of the game's soft cards (`src/game/plume-visuals.ts`): Fire Walls, fireballs, traps, burning walls, in
  every match and in the raid on the walkable base. The taller and slower the flame, the more it shows; in a fireball, which flies
  apart at once, hardly at all.
- **Looks only.** No button, nothing on the page. Reach, damage and timing are the game's.

## Why

A flame's card is laid out from 0.3 of its length, but its height above the ground was reckoned from the middle, 0.5. So a fifth of
its length too much counted as buried, and was cut off: about 50 cm of a flame 2.5 m tall.

| | |
| --- | --- |
| `shading.ts` | Three lines of the shader's text: the height put right, a torn foot, a narrower fade at the very ground. Every number in `FOOT` |
| `register.ts` | The plugin: the field's cards as it is mounted, the raid's as they are made |
| `lab/check.cjs` | The built game: PASS / FAIL, and a picture |

The cards keep the name of their program (`eb-plume`): other features find them by it. If the shader's own lines ever change, this
says so in the console and leaves it alone.

**Cost:** a few sums a pixel. No draw call, texture or program more; nothing runs in a frame. The shader is made behind the loading
screen.

## Checks

```bash
npx vitest run tests/rooted-flames.vitest.ts   # in `npm test`
npm run build && node src/features/rooted-flames/lab/check.cjs   # OUT=<folder>, SIZE=390x844, RAID=1
```

The lowest place where one 2.5 m flame can be seen: 54 cm above the ground before, about 19 cm now. Looked at in a software-rendered
browser, not on a phone.
