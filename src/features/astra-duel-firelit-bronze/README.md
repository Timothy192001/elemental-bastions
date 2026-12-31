# Firelight on the duel ring's bronze bowls

The twelve fire bowls round the duel ring burned above bronze that never saw them: inside, the bowl was as dull as its foot.
Now each bowl catches its own fire. The bronze inside glows warm with the fire's reflection, a narrow amber line runs along the
rolled rim where it mirrors the fire to the eye, and each bowl breathes with its own fire, out of step with the next. Collar,
stem and foot keep their cool shade: the bowl itself stands between them and the fire.

- **Lit only where the fire can reach.** Inside wall, floor and the top of the rim. The outside of the bowl faces down and away,
  the collar, stem and foot are under it: not a pixel of them changes (`lit` in `rules.ts`, checked facet by facet in the test).
- **The bronze's own reflection.** The fire is a ball of light just above the bowl, reflected by the same GGX model three.js
  gives its own lights, with the bronze's colour and roughness, the lobe widened for so large a source and falling off with
  distance. The scene's sun and sky on the bowl are as before; fog and tone mapping come after, as for everything else.
- **The rolled rim.** Its ten facets are too coarse to hold a narrow highlight, so its surface direction is worked out from where
  on the roll a point is (`rimAngle`): from inward at the inner edge, over the crown, down the lip. The line is a few
  centimetres wide and a little brighter here and there round the rim, as worn metal is.
- **Each fire its own.** The brightness wanders by three waves; the main one is the fire sprite's own (`Effects.torch`:
  `sin(11 t + 2.9 i)`), on the fires' own clock, so the bronze brightens as its fire does and stands still when the game does.
- **With `fire-bowls-aside`.** When the camera backs into a bowl that feature leaves the bowl out of the picture. Its cut
  throws the bowl's fragments away before any of this is worked out, so the reflection goes with the metal, pixel for pixel, and
  comes back with it: no ghost of a glint, no flash.
- **Settings.** Low quality keeps the inside's reflection and drops the rim's glint and the embers' warmth under the fire;
  'auto' does the same while the game's frame budget runs at its low tier (read every two seconds, a uniform only). Less
  motion: each fire's reflection holds steady.
- **To look at only.** No light, pass, mesh, texture or button. One shader layer, added as the duel is set up, before the bowls
  are first drawn; every frame after that only three shared uniforms change, so nothing is built in the fight.

## How

| File | What |
| --- | --- |
| `rules.ts` | Pure: what of a bowl its fire reaches (`lit`), the rolled rim's direction (`rimPlace`, `rimAngle`), each fire's breath (`flicker`), what the settings leave (`look`) |
| `bronze.ts` | The same in the bowls' shader (`compose`, `addFirelight`, `removeFirelight`) and the shared uniforms (`FIRELIT`) |
| `register.ts` | The plugin: gives the bowls the layer as a duel is set up and keeps the uniforms on the fires' clock and the settings |
| `lab/check.cjs` | In the built game: the pictures and the checks below |

- The bowls and their fires belong to `astra-combat-realism` (`Court` in `stage.ts`, `Effects` in `effects.ts`). This reads the
  mesh `combat-braziers`, the fires' mesh `combat-sparks` and its `acTime` uniform. If those change,
  `tests/astra-duel-firelit-bronze.vitest.ts` fails; in the game the bowls would be dull again (and the plugin keeps its own
  clock when the fires are not there).
- It is added in `onModeChange`, after `astra-combat-realism` has built the ring and before `fire-bowls-aside` adds its cut
  (folders run in name order). Either one keeps what the other put in; the program's key carries both.

## Checks

```bash
npx vitest run tests/astra-duel-firelit-bronze.vitest.ts
npm run build && OUT=<folder outside the repo> node src/features/astra-duel-firelit-bronze/lab/check.cjs
```

The lab check renders each view twice in the same moment, firelight on and off: a low view along the ring at 844×390 and 390×844,
close and at rim height; two bowls' insides over a second of the fires' clock; the camera backing out of a bowl with the cut on;
and the game's list of shader programs before and after.

## Limits

- Duels only (1v1, 2v2, 3v3), which is where these bowls are.
- The fire lights its own bowl only. A neighbour's fire, twelve metres along the ring, would add too little to see.
- No shadow from a fighter falls on the inside of a bowl (the fire is not a real light).
