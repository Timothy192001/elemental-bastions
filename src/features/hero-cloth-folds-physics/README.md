# Hero cloth: folds, weave and wind

The hero's hooded robe, sleeves, sash and cloak: threads in the cloth, shade in its folds, raised stitches on the trim, and
cloth that trails a run, drags in a turn and flutters in the wind. In the walkable city, on visits and in every match.
`src/features/registry.ts` finds it by its folder; nothing outside this folder was changed.

![Flame before and after, then Tide and Gale](preview.jpg)

| File | What it does |
| --- | --- |
| `register.ts` | The plugin: meets the heroes where the game poses them, gives everything back when it goes |
| `rules.ts` | Pure: every number, which material is which cloth, `creases` (valleys and tops of a shape), `stitchAt`, thread colours |
| `cloth-shader.ts` | The layer on a cloth's own material: `weaveInto`, `unweave` |
| `cloth-shape.ts` | Crease, top and looseness per corner, worked out once a shape and shared by its levels of detail |
| `robe.ts` | One hero's cloth: dressing, moving, undressing |
| `sleeves.ts` | Sleeves, cuffs and a cloak's bones on springs |
| `lab/check.cjs` | The real thing in the running game |

## How it works

- **Who.** No hook hands a hero over, so three methods are wrapped: `BaseHero.update` / `dispose` (city and visits) and
  `CharacterFlair.body` (matches; the one who stands where `ctx.player()` is). Foes and soldiers keep what they had. At
  most four robes at once.
- **Threads.** The woven picture of `src/art/astra-3d` as a small tilt of the light and a little roughness. Where
  `astra-visual-upgrade` has woven the coat already, only the folds are added.
- **Folds.** Creases are read from the figure's own shape, soft vertical folds are added where cloth hangs loose. They take
  sun, sky light and sheen away and give back some of the cloth's own colour. No shadow map, light or draw call.
- **Stitches.** The trim's painted dashes stand up, in the faction's thread. They were measured in the pictures (66 a
  repeat). Stone's ribbon has none painted, so it gets them here.
- **Motion.** `SecondaryRig` would swing this body; its `update` gives way to `RobeMotion`
  (`src/bases/city-expansion/robe-secondary-physics`, not used by the game until now), which keeps coat, hem and sash out
  of the legs. `sleeves.ts` adds what that does not move. Wind, gusts and blows are the ones the game had for this body.
- **Reduce motion** makes the wind 0.4 of itself. On the game's **Low** the robe moves and keeps its plain shader; that is
  decided once a hero, so no shader changes in a fight.
- **Gone.** On every change of mode, and on unmount, materials, shapes and bones are as they were. Under another feature's
  layer ours stays in the chain and does nothing.

## Limits

- Much less cloth in the legs, not none. Share of the coat's corners inside a leg, before and now, over the four
  factions (`robeLab.measure` in the preview of `robe-secondary-physics`): walking 0.01-0.94% and 0-0.30%; a sprint with a
  turn and a stop 0.44-0.97% and 0.35-0.52%.
- No fighter in the game has a cloak with bones today: a cape from the Wardrobe gets threads and folds if its material has
  a cloth's name, and swings only with bones called `cloak` or `cape`.
- Built armour and gauntlets of the character designer are left alone.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-cloth-folds-physics/hero-cloth-folds-physics.test.ts
```

It is not in `npm test` yet: `package.json` is not this folder's to edit. In the game, with `npm run dev` freshly started
(an edit while it runs leaves the page with two copies of the plugin):

```bash
MODE=trial2 FACTION=gale PHONE=1 OUT=/tmp/cloth node src/features/hero-cloth-folds-physics/lab/check.cjs
```
