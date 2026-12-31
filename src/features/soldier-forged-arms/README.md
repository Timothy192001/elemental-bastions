# Forged soldier arms

In a base siege (Attack and Defend at the War Gate) the breachers carried a near-white cube on a stick, and the shields were
plain blue plastic with a white stripe. In an attack the soldiers of the big army carried everything twice: once in the fist, and
once more as a larger, gold-edged copy that floated beside them. Now each has one weapon, in the hand, and it looks made. No
button, nothing on the page, no rule changed.

![Before (left) and now](preview.jpg)

- **Maul:** an oak head bound in iron hoops, strapped to its haft.
- **Shield:** painted planks in two tones of the side's colour, worn at the edges, in an iron rim with an iron boss.
- **Spear, sword, bow, quiver:** the same shapes, but wood has grain, hide is wound, and metal is dark iron with a little rust.
- **Shield wall** (Hold, or the tight formation): the big army still brings its shields before it and its spears level.

## How

`siege-soldier-arms` decides who carries what and puts it into their fists; `astra-siege-grand-army-tactics` drew the second set.

- `shapes.ts`: maul and shield, each under 200 triangles; `dress` tells what an older shape is made of by its colours.
- `surface.ts`: the shader. Grain and wear come from the place on the thing: no texture, no light, nothing sent in a frame. Fine
  detail fades from 7 to 16 m, where it would only glitter.
- `register.ts`: the plugin, around `Stage3`'s `init` and `draw` and `Arms`' `carry`; all is given back. The second set is made
  invisible, not taken away: `siege-bf-crowd-soldiers` copies its shapes for the ranks far off. Its arrows still fly.

Where one of the two features is missing, the other's weapons are left as they are. In an attack that makes four draws fewer.

## Checks

```bash
npx vitest run tests/soldier-forged-arms.vitest.ts
npm run build && OUT=shots/forged node src/features/soldier-forged-arms/lab/check.cjs   # SIDE=defender OWN=stone FOE=gale
```

## Limits

- Every shield is worn in the same places.
- The scenery ranks far off keep their gold-edged shields.
- Weapons still cast no shadow.
