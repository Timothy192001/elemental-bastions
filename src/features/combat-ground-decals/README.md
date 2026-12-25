# Combat ground decals

Hard blows leave their faction's mark on the ground in one-on-one matches (Duel, Trial, Trial 2) and in City Defense
("Defend" in the walkable city). `registry.ts` finds it by `register.ts`; nothing outside this folder knows it. No page
elements, no buttons, no CSS prefix, nothing stored.

| Faction | Mark |
| --- | --- |
| Flame | a burnt ring round an ashen middle; coals along its cracks that cool from orange to dull red and go out |
| Tide | a sheet of ice shattered into plates, white along every seam, that catches the light |
| Stone | a bowl struck into the ground with a thrown-up lip, cracks running outward, split earth round it |
| Gale | dust swept into a ring of long curved strokes; it turns a little as it settles |

A mark lies there 10 s (the smallest) to 14 s (the largest): whole for the first 30%, then fading without a step.

## Where they come from

- **One on one** (`duel.ts`): at the feet of whoever loses health to a blow, in the striker's element (hook `duelInfo`, ten
  times a second), and where an element bursts near the ground. For those the running `ImpactVisuals` is listened to while
  the match lasts; the game's own burst is called first, unchanged, and the listener is taken off with the match.
- **City Defense** (`raid.ts`): cannon shells and throws where they come down, the raiders' fire pots at the foot of the wall,
  and every raider who loses 60 health at once. All of it is read from the raid's public state (hook `cityRaid`).

A row of blows in one place makes one mark. Burns, arrows, splinters and what strikes masonry high up make none.

## Cost

- One `InstancedMesh`, one material, one draw call; none while the ground is clean.
- A ring of 24 / 40 / 64 places (Low / Medium / High). Three places ahead of the next one a mark is let go over half a second,
  so an old one never pops. A frame in which nothing lands uploads nothing: growth, cooling and fade are worked out on the
  graphics card from one clock.
- The picture (512 px, all four marks) is painted once, four rows a frame, behind the loading screen.
- The program is made before the first blow. No lights.
- Everything is disposed of when the match ends, the mode changes or the walls are left.

Files: `register.ts` the plugin · `rules.ts` numbers, fade and the ring (pure) · `paint.ts` the picture (pure) · `field.ts` the mesh
and its shader · `duel.ts`, `raid.ts` read a fight. Reduce motion: coals do not flicker and dust does not turn.

## Limits

- Earth and water moves that miss in a match leave only the game's own cracks and wet ground: they set off no burst to hear.
- Not measured on a real phone.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/combat-ground-decals/combat-ground-decals.test.ts
```

(`--experimental-transform-types`, for `src/game/ground-decals.ts` has a parameter property.) It is not in `npm test` yet:
`package.json` is not this folder's to edit. In the built game, `npm run build` first:

```bash
PART=duel FACTION=stone FOE=gale OUT=/tmp/marks node src/features/combat-ground-decals/lab/check.cjs
```

`PART=raid` for City Defense; `PHONE=1`, `UPRIGHT=1`, `QUALITY`, `MODE`, `MAP`, `TIME`.
