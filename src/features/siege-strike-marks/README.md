# Siege strike marks

The marks on the ground of a base siege (War Gate, Attack and Defend) and of the raid on the walkable city, drawn as something
that happens to the ground. Both were thick flat bands in one bright colour, the largest thing on the picture whenever a
trebuchet aimed at the hero.

![Before (left) and now](preview.jpg)

**Where a trebuchet's shot will land.** A slim line shows the reach that hurts. Inside it the ground gives way from the middle
outward, and has given way to the line as the shot lands (3.7 s). In the last 2.2 s the shot's shadow draws together.

| | |
| --- | --- |
| **Flame** | chars and splits, with embers in the cracks; stays while the ground burns on (3 s) |
| **Stone** | splits into slabs |
| **Tide** | freezes over in ferns |
| **Gale** | the dust is drawn round |

A trebuchet broken before it lets go: its mark fades, and the ground is whole.

**A place to take inside the base.** A slim ring of twelve stones in the owner's colour. It fills round with the attackers' colour
as the place is taken (the old one shrank), and beats while it is fought over, which was not to be seen on the ground.

- **Looks only.** Who is struck, when, how hard and how wide is the fight's own. No button, nothing on the HUD.
- Reduce motion: what moves by itself goes at a fifth of its speed. What tells the time (the filling) is the same.
- Traps, orders and champions have marks of their own and are as they were.

## Cost

One draw call for all shots (it was two) and one for all places (it was one each), only while there are any. No light, no texture
of its own. The one program is made behind the loading screen (in the raid with the first engine, as the old ones were). About
30 bytes a picture; a mark is laid on the ground once.

## Files

`register.ts` the plugin · `rules.ts` pure: what a mark shows when (`MARK`) · `marks.ts` the mesh and its shader · `shots.ts` which
mark lies where · `lab/` the marks by themselves (dev server: `/src/features/siege-strike-marks/lab/`, `?near=0..3`, `?ground=stone`)

It lays itself over two methods that are private elsewhere, and only hides the old marks once its own are drawn:
`SiegeWorld.zones` and `update` of `siege-ram-catapult`'s `EngineLooks`. If they go, the test fails and the old marks are back; so
they are if anything in here throws.

## Checks

```bash
npx vitest run tests/siege-strike-marks.vitest.ts   # in `npm test`
npm run build && SIZE=390x844 SIDE=defender EL=tide FOE=flame OUT=<folder> node src/features/siege-strike-marks/lab/check.cjs
```

## Limits

- Frame rates on a real phone have not been measured.
- A place counts everybody in its whole yard, not only in the ring. That is the siege's rule and was so before.
- On a wall's walk a mark is as wide as the shot strikes, so it reaches out over the wall's edge, as the old one did.
