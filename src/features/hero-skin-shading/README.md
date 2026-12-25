# Hero skin shading

Skin that looks like skin on the hero's face, neck, wrists and hands. A feature plugin (`AGENTS.md`): the registry finds
`register.ts`, nothing outside this folder was changed. No page elements, no CSS prefix, nothing stored.

| What | Where |
| --- | --- |
| Warm where the blood is near | cheeks, nose, ears, chin, knuckles, fingertips, palms |
| Light through thin skin, only from the sun or moon behind it | ears, nostrils, fingers |
| Uneven colour and roughness, never one flat gloss | all of it |
| Soft shade | under brow, nose, lower lip and chin, down the throat, between the fingers |
| The shade of cloth that is really there | under the hood's rim, along the collar, at cuffs and hand wraps |

Who: the hero of the walkable city, of its raid and its rooms, heroes on a visit, and in a match the player's own fighter.
Foes, soldiers and the menu's fighter are as they were.

## Files

- `rules.ts`: pure. The numbers (`SKIN_RULES`), and what a point of the face or hand is: `shade`, `blush`, `thin`.
- `bake.ts`: works the rules out once per skin, for each vertex, from the fighter's own eyes, joints and cloth, so every
  fighter and outfit gets its own. `ToneShapes` keeps the result on shapes of its own.
- `shade.ts`: the layer in the skin's shader (`SKIN_LOOK` has the numbers of the look).
- `wearers.ts`: whose skin it is and when it is looked at again. `register.ts`: the plugin.

## How it fits in

- **On top of what was there.** `hero-face.ts` and `hero-skin.ts` give the skin pores and complexion, then come the chosen
  skin tone, marks, rim, arena light and moonlight. Each still runs; this layer is called last. `src/character/` turns
  bones only and is not touched.
- **No light of its own.** It colours the skin and scales what the scene's lights give, so noon, dusk, night and each arena
  show by themselves, and nothing glows in the dark.
- **Shared shapes are never written to.** Others bake and merge the fighters' shapes; ours borrow their vertices and add
  four bytes each. They let go of what is borrowed before they are freed.
- **No stall.** The layer is on before the city and the match compile their shaders behind the loading screen. The one new
  shader is the same for every fighter; levels of detail, day and night change numbers only.
- **Away again.** With the hero, the match or the plugin gone, shapes, shader hooks and `BaseHero` are what they were. If
  another feature has put a layer over ours since, theirs stays and ours is switched off by its uniform.

## Limits

- The shade is that of the pose the body was made in: it does not move when the head turns deep into the hood.
- Accessories from the character designer (mask, headband) cast none.
- The fighters have no skin under their bracers and sleeves, so there is no bare forearm to shade; a skin that has one
  is shaded by the same rules.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-skin-shading/hero-skin-shading.test.ts
```

In the running game (`npm run dev`, started after the last edit), with pictures with and without it:

```bash
PART=city FACTION=gale TIMES=midday,night OUT=/tmp/skin node src/features/hero-skin-shading/lab/check.cjs
```
