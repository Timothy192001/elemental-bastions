# Hit sparks and debris

Small pieces fly off every blow in one-on-one matches (Duel, Trial, Trial 2) and in the raid on the walkable city ("Defend"),
in the element of whoever struck. `registry.ts` finds it by `register.ts`; nothing outside this folder knows it. It adds no
button and nothing else to the page.

| | |
| --- | --- |
| Flame | white-hot sparks that cool to red as they bounce, charred flakes of ash that float down |
| Tide | ice crystals that break on the ground, water spray that splashes on it |
| Stone | tumbling chunks of rock, puffs of dust |
| Gale | leaves whirled round and let fall, bright streaks of torn air |

## How it moves

Every piece falls at 9.81 m/s², is slowed by the air (so ash and leaves drift and rock drops) and bounces off the ground it is
really over: the drawn field and its slope in a match, the road or the ramparts in a raid. Fall and air are solved together, so
it goes the same way at any frame rate. A piece that has come to rest lies there for a moment and shrinks away.

## How a blow weighs

- A hard blow throws more pieces, faster and up to half as big again as a tap does.
- **Driven back.** One on one, whoever a hard blow drives over the ground scrapes dust off it along the way they slide, with a
  little of the striker's element in it: at most nine scrapes a blow, none in the air, and none once they walk by themselves
  again (`SKID`). Not with Reduce motion.
- **Seen on a phone.** A chip 3 cm wide is a pixel or two there. The shader makes what would be too small on the page bigger, at
  most 2.4 times and less the bigger it is already (`legible.ts`, `SEEN`); a large screen shows everything about as it is.

## What it costs

- **One draw call while something flies, none otherwise.** All eight kinds are one 20-sided stone in one `InstancedMesh`,
  pulled into shape by one shader; solid pieces and sparks share the draw by premultiplied blending.
- 96 / 192 / 320 pieces at most on Low / Medium / High (6,400 triangles), in one array made up front. When it is full the
  oldest of a few give way. Fewer are thrown while frames run late or with a smaller Particles setting (`LOAD_SHED`), and half
  with Reduce motion.
- About 400 bytes of garbage a frame while blows rain down (it was 3,200: fractions handed from function to function, and three
  upload ranges made anew each frame). `tests/combat-impact-polish.vitest.ts` holds this, the trails, the guard, the counter ring
  and the motion graph to 6,000 bytes a tick together.
- No light is added. The scene's own sun and sky are read as uniforms. The mesh is in the scene from the match's intro on, so
  its one program is compiled then and not at the first blow.
- Leaving the mode, the match or the raid takes the mesh out and frees geometry, material and buffers.

## Files

`register.ts` the plugin · `rules.ts` numbers · `pool.ts` flight and bounce (pure) · `mesh.ts` the draw · `legible.ts` no smaller than can
be seen · `fights.ts` where a blow landed, and who is driven back by it.

## Limits

- A blow is read from health lost, so one that is parried throws nothing.
- The raid does not say who struck: a raider hit within 6.5 m of the hero out in the field was hit by them, any other from the wall.
- Pieces bounce off the ground only, not off walls or bodies.
- The game's fog does not reach them; they are never far enough away for it to show.
- Not tried on a real phone.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/combat-hit-sparks-debris/combat-hit-sparks-debris.test.ts
```

`npm test` runs it through `tests/combat-impact-polish.vitest.ts`. In the built game, `npm run build` first:

```bash
FACTION=tide OUT=/tmp/debris node src/features/combat-hit-sparks-debris/lab/check.cjs
```

`PART=duel` or `PART=raid` for one of the two, `MODE=trial` / `trial2`, `PHONE=1` for 844x390.
