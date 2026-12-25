# Hero boot grounding

The hero of the walkable city wears leather boots that stand on the paving instead of hovering over it. The same holds on
the walls (Defend) and on visits, where other walkers have it too. No buttons, no page elements, nothing stored.

| File | What |
| --- | --- |
| `rules.ts` | pure: how far a sole is set down (`SETTLE`, `settle`, `settleSole`) |
| `leather.ts` | the leather: a last layer in the shader the boots have already |
| `boots.ts` | one hero's boots: finds them, measures the soles, draws the contact shadow |
| `register.ts` | the plugin |
| `lab/check.cjs` | the check in the running city |

## What it does

- **Leather.** Grain, folds over the toes' joint and round the ankle, rubbed toecap and heel, a stacked sole with its seam
  and thread, dust low down, a waxed gleam in place of an even gloss, less sky near the floor. Each fighter's own leather
  colour, dye and lighting stay below it. No texture and no extra draw call; the bracers share the material and are left
  as they are.
- **Contact shadow.** `src/game/contact-shadow.ts`, which match fighters have had all along and the city had not: dark
  under heel and toes, gone as a boot lifts, and a soft shade between the feet. One draw call a hero, also on Low.
- **Foot placement.** A standing sole's edge was drawn 7 mm over the floor; now it is under 1 mm. A sole within 22 mm of the floor is
  drawn at most 9 mm lower, less the further off it is, on the floor's real height (streets, kerbs, ramparts).

## What it leaves alone

No bone is moved, so walk cycle, timing, arms, speed and camera are what they were. The setting down happens in the vertex
shader and depends only on the height a boot has now, not on time. Shapes shared between fighters are not written to.

## How it joins the city

No hook hands out the hero, so `BaseHero.update` and `.dispose` are wrapped while the plugin is mounted; unmounting puts both
back, and the material. A hero is first met in the loading screen, before the city's shaders are compiled. One whose boots
cannot be done is left as it was, with a line in the console.

## Limits

- Match fighters keep their boots: they have the contact shadows, and a new shader there would have to join the warm-up.
- Shin wraps (Gale), straps and buckles are other materials and keep their look.
- The sun's own shadow does not know of the setting down (9 mm at most).

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-boot-grounding/hero-boot-grounding.test.ts
```

```bash
FACTIONS=gale OUT=/tmp/boots node src/features/hero-boot-grounding/lab/check.cjs
```
