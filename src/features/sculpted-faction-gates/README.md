# Sculpted faction gates

The War Gate of the walkable city, in the Military Outpost and in the Giant City, on a visit too, as a carved fortress
entrance. No button, no setting, nothing on the HUD.

![Flame, Tide, Stone and Gale](preview.jpg)

| | Doors | Iron and arch | Alcoves |
| --- | --- | --- | --- |
| Flame | dark red planks, crossed braces, spiked studs | black iron with barbed points | a horned sentinel with an axe-headed spear |
| Tide | weathered planks, scalloped straps, domed studs | bars that sway like water, under pale bronze | a crested sentinel with a trident |
| Stone | heavy frames set with square bronze plates | thick square iron | a broad sentinel leaning on a maul |
| Gale | red planks under a lattice of diamonds | light iron braced corner to corner in gold | a winged sentinel with a spear |

On every gate the faction's emblem is on the doors (half on each leaf, so it parts as they open), on the iron over the
way and on four bosses in the arch. A guard alcove and a brazier lantern stand on either side.

## How

- `register.ts` meets each `CityWorld` as it has been built, behind its loading page, and hands it to `gates.ts`.
- `gates.ts` hangs the new leaves on the gate's own hinges, so they swing as the old ones did and nothing about when the
  gate opens has changed. The plain leaves and the plain portcullis are hidden, not removed.
- `grate.ts`: the portcullis goes up on a ratchet (1.3 s) as the doors begin to open and is up before they let anybody
  through; it comes down once they are shut. With Reduce motion it rises evenly.
- `doors.ts`, `arch.ts`, `alcoves.ts`, `braziers.ts` and `signs.ts` draw the parts, `sculpt.ts` merges them, `looks.ts`
  holds the numbers.

## Cost

- Nine draw calls for the gate in sight, in place of the seven to ten of the plain one.
- At most 31,000 triangles at Medium and High (Tide, Giant City; the others less), 12,500 at Low.
- No light. Wood, stone, glow and flames wear the walls' own materials; the metal is the one new material, with a dent
  map of 64 pixels.
- A frame leaves under 400 bytes of garbage (about 140 measured on Node 22), the iron moving or not. It does not touch the
  motion graph.

## Going away

The gates go with their city, when the mode is no longer `city`, `visit` or `base`, and on unmount. Geometry, metal and
dent map are freed once, the plain gate is shown again, and the city's `update`, `colliders` and `dispose` are its own.

## Limits

- **Defend** has ramparts with a gate of their own, so nothing is drawn there. The base siege has its own walls too.
- The sentinels are statues. Alcoves and braziers are solid; the road between them is as wide as it was.
- The braziers light nothing but themselves: a new light would compile every shader of the city again.
- It knows the gate by the names of its parts (`war-gate-leaf-left`, `war-gate-portcullis`, `fort-timber` ...). If those
  change, the test fails, and in the game the plain gate stays with one warning in the console.

## Checks

```bash
node --expose-gc --experimental-strip-types --disable-warning=ExperimentalWarning src/features/sculpted-faction-gates/sculpted-faction-gates.test.ts
npm run build    # then pictures: FACTION=flame|tide|stone|gale [VIEW=city] [QUALITY=low] [TIME=night] [SIZE=844x390 HUD=1]
FACTION=gale OUT=/tmp/gates node src/features/sculpted-faction-gates/lab/shots.cjs
```

`npm test` runs it through `tests/faction-gates.vitest.ts`, with `faction-gate-arches`' own.
