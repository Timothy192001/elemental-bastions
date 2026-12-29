# Archers in the trenches

In an Attack siege the trenches (`siege-bf-trench-lines`) were manned by jointed dolls in neon cloth and cone hats, behind banks
that looked like orange blocks. Now the two armies' own soldiers stand in them, and the banks are earth.

![Before (left) and now, attacking Stone; below, one shot, and a Tide archer](preview.jpg)

- **They shoot:** down behind the bags to nock, up, draw to the cheek, loose, down again, everybody in their own time. The
  string goes with the hand, the limbs give, and the arrow flies and sticks in the field.
- **They notice the hero:** a defender within 15 m turns to aim at them, and whoever is in their way makes room along the trench.
- **They can be struck:** a defender falls to the punches and kicks of the hero that meet them.
- **Looks only.** Their arrows hurt nobody, as before; who falls is counted nowhere. No button, nothing on the page.
- With "Reduce motion", and once the wall is through, they stand with the bow half raised.

## How

- `bake.ts` puts 15 pictures of the shot behind those the crowd's soldier has (`crowd.ts`), as `siege-ranks-at-ease` does with
  its own, whose `partsOf`, `takeSkin`, `takeGrips`, `lay` and `modelFor` it uses. So the archers are drawn with the army.
- `register.ts` draws them from `SiegeWorld.update`, which `Stage3.draw` calls while the crowd takes its soldiers in. For the one
  call that takes an archer in, the crowd's `punch` is the archer's shot.
- `pose.ts` pure: the shot, over the element's own guard. Who stands lower (Stone) rises further, to shoot over the bags.
- `rules.ts` pure: posts, times, the arrow, the colour of soil · `trench.ts` one siege's archers · `gear.ts` bow, arrow, quiver ·
  `earth.ts` soil and boards.
- Trenches and dolls are found by name and given back at the end. Without the trenches nothing happens; if a soldier cannot be
  taught the shot, the dolls are shown again.

## What it costs

Three draw calls of its own, one small shader and one of the engine's own for the soil. No light. Attacking Stone on Medium,
before the enemy's trench: 211 draws and 1,084k triangles before, 230 and 1,230k now. 18 bytes of garbage a tick.

## Limits

- Special moves do not fell them, only punches and kicks. They throw no soft shadow, for that would lie on the uncut ground.
- Checked in a software-rendered browser, not on a phone.

## Checks

```bash
npx vitest run tests/siege-trench-archers.vitest.ts     # runs in npm run test:features
npm run build && OUT=shots/archers node src/features/siege-trench-archers/lab/check.cjs   # its head says the rest
```
