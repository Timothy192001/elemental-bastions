# Mobile playtest

A check, not a feature: nothing of it is on the page and nothing runs in a frame. It plays the one-player way through the
game and holds it to a phone's budgets, so that a wave that breaks one of them is caught before it is merged.

| Way | What | When |
| --- | --- | --- |
| `mobile-playtest-smoke.test.ts` | node, a few seconds | every `npm test`, once its line is in `package.json` (below) |
| `lab/playtest.cjs` | the built game in headless Chromium, as a phone | before a wave is merged |

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/mobile-playtest-smoke/mobile-playtest-smoke.test.ts
npm run build && node src/features/mobile-playtest-smoke/lab/playtest.cjs   # PART=base,gate,arena,plugins SIZE=390x844 JOBS=2 OUT=<folder>
```

## What is checked

| | In node | In the browser |
| --- | --- | --- |
| The way: base, War Gate (attack, defend), Arena (1v1, 2v2, 3v3), end, base | by the rules: what is asked for, paid and saved | played by touch through the real doors; the modes the plugins were told of are compared |
| Base controls | | left thumb walks, right thumb looks, let go stands, a screen over the walk takes the hands and gives them back |
| Plugins | all mounted by the real registry, through ten modes, taken off, twice: no error, none switched off, no element, listener, timer or scene object left; every hook they name exists | the same on the live page, and after each screen all of them still run |
| Buttons | no plugin shows one by itself | per screen against the list in `rules.ts` |
| Budgets | motion graph under 6,000 bytes a tick (both sets of clips), particle pools never over their caps | draw calls a picture; pictures (WebGL), listeners and memory after one more lap |
| Words | every text in `src`, the page and the manifest against `docs/elemental-bases/ip-audit/safe.mjs` | what each screen shows and reads out |

A failing line says what it found. `LIST=1` prints the buttons and numbers of every screen. If a new button or a higher
budget is meant to be, change it in `rules.ts`, in the PR that brings it, so that it is seen.

## Files

`rules.ts` every number and list · `register.ts` with `?smoke=1` only: `window.__smoke` (the modes so far, the running
plugins, all plugins off and on again) · `stand-in-page.ts` the small page for node · `screen-words.ts` what of a source
file a player can read.

## Known

- **Every visit to the walkable base leaves 70 to 100 MB behind** (heap and buffers, measured on Low), about 70 of them
  with all plugins taken away too. `Game.skyUniforms.uNoise` is a texture the game and the city share. It is never freed, so each city
  renderer's own `dispose` listener stays on it and holds that renderer, its canvas, the city's page layer, and through
  the layer's click listener the whole closed city. The playtest prints it as `KNOWN` and fails above
  `LIMITS.cityLapKnown`.
- The motion graph is close to its limit already (about 5,700 to 5,900 of 6,000 bytes).

## Limits

- Matches are ended by a hook (`forceEnd`, `siegeMatch().end`): whether they can be won is not asked here.
- Chromium draws in software: frame rates say nothing, so draw calls are held instead. No real phone, no Safari.
- The stand-in page lays nothing out. A button that a style sheet hides counts as shown there.
- The build notes that `registry.ts` is imported in two ways (here only when `?smoke=1` asks for it). That is meant.

## For whoever merges

One line in `package.json`, at the end of `test`:

```
&& node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/mobile-playtest-smoke/mobile-playtest-smoke.test.ts
```

No CSS prefix, no new `VERSION`.
