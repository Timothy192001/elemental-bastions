# Stone's rock looks like rock

The slabs of Stone's guard glittered black and white like sequins, with gold stripes and white squiggles. Now they look like rock,
and so do the boulders, chunks and spikes that wear the same material. A plugin (`AGENTS.md`); nothing outside this folder was
changed. No button, nothing on the page, no mesh, light, picture or program more, and nothing runs in a frame.

![The guard from both sides, Stone Wall and the spikes: before (left of each pair) and now](preview.jpg)

| Share of the pixels on the guard's slabs that glitter (Duel, built game) | Before | Now |
| --- | --- | --- |
| 844x390 | 0.192 / 0.065% | 0.012 / 0.012% |
| 390x844 | 0.161 / 0.072% | 0.002 / 0.000% |

A pixel glitters when it is far lighter than at least seven of its eight neighbours (`lab/check.cjs`).

## Why it glittered

All these stones share one text, `src/game/stone-shade.ts`.

- **The dots:** the relief takes its slope from how much a height differs from one pixel to the next. The scan's grain is finer
  than a pixel, so that was noise. The relief comes from the normal map alone now; seams keep theirs, never steeper than
  `ROCK.steep`, and lose it before a pixel is as wide as they are.
- **The gold:** the light round a fresh split was added as a colour of its own, whatever it fell on. It is multiplied now.
- **The tortoise shell:** seams ran right round. They pinch out, as beds do, and are less dark; quartz is a trace, not paint.
- **The stretch:** a slab is a round stone pulled tall, and its scan was pulled with it. It keeps its shape now.

**Stone Wall and Splitstone** have a shader of their own on the same text. They lose the dots and the white veins; their coloured
beds, turf and cracks are as they were.

## How

`shading.ts` pure: every number (`ROCK`) and each piece of text that is changed · `register.ts` lays it round
`rockMaterial()` and its copies: those already in the scene at the start, and later ones by the rock's own `clone`, whatever look they
are given after. All are there before the warm-up, and copies keep one name for one program, so none is made in the fight.

## Limits

- The field boulders of a base siege have a look of their own (`siege-field-boulders`) and are not touched.
- The flat grey-green blocks that whirl round a cast are another effect's, not this rock.
- Checked in a software-rendered browser, not on a phone.

## Checks

```bash
npx vitest run tests/stone-moves-rock.vitest.ts     # runs in npm run test:features
npm run build && SIZE=390x844 OUT=<folder> node src/features/stone-moves-rock/lab/check.cjs   # 844x390 by itself; about a minute
```
