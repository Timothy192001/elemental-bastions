# No black screens in a siege

In a siege the whole picture could go black for a moment, for instance as you walked past your own medic tents. Now it cannot.

![The same moment past the medic tent: before, and now](preview.jpg)

- **Where:** every match on Medium and High. Low has no bloom, so there a broken pixel was only ever one dark pixel.
- **Looks only.** No buttons, nothing on the HUD, and no rule, speed or movement is touched. Whatever is not broken is drawn as before.

## What was wrong

A flat-shaded side (the tents' cloth) takes its slope from how it changes across the picture. Seen exactly edge-on it has none,
and that pixel is no number (NaN). The sun shafts and the bloom then mix each pixel with those round it, and anything mixed
with NaN is NaN: one pixel made up to all of the picture black. A light without end (`Infinity`) does the same.

The turrets (PR #565), a house (#558) and planks (#562) were each mended at the source for this. Here it is caught where it
would spread instead, whatever it came from. Those fixes are still good: they keep the pixel itself right.

## How

`HeatHazeShader` (`src/game/surfaces.ts`) is the first pass over the drawn scene, before the sun shafts and the bloom. A few
lines at its end ask each pixel's bits whether it is a number; one that is not takes the mean of its sound neighbours.

| File | |
| --- | --- |
| `rules.ts` | the guard as shader text, and where it goes (pure) |
| `register.ts` | puts it in, as the file is loaded: the first pipeline is made before the features are mounted |
| `lab/check.cjs` | the built game: a place that went black, places in the plane of a tent's side, a triangle broken on purpose |

It rests on the last line of that pass (`LAST` in `rules.ts`). If that is changed, the guard stays out, the console says so,
and the test fails. `src/game/post.ts` must keep the shimmer ahead of the shafts and the bloom; the test looks at that too.
