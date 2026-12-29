# A clear view in a siege

In a base siege (Attack and Defend at the War Gate) the camera stands among the player's own army. A soldier beside it was
drawn twice as large as the hero, over the buttons, and one in front of the hero hid the fight. Now whoever is in the way is
seen through for as long as they are there. No button, nothing on the page.

| Who | What is left out |
| --- | --- |
| one's own soldier, well nearer to the camera than the hero (drawn 1.3 to 1.8 times as large) | up to 84% |
| one's own soldier right before the hero | up to 84% |
| an enemy in the same places | up to half, so they are always seen coming |
| anybody at the lens (within 2 m, all of it by 1.2 m) | all of them |
| a squad leader's pennant in the same places | it is drawn in, down to nothing |
| beside the hero, or past them | nothing |

In the built game at 844x390, attacking (`lab/check.cjs`, eight stops, two of them with the hero put right before their soldiers):
soldiers and pennants hid 7.8% of the picture and up to 41.7% of the hero; now 1.4% and up to 5.8%.

Shadows stay on the ground. Nobody's health, blows, places or pace are touched.

![The same moments before (top) and now](preview.jpg)

## How

- `Stage3.draw` puts the soldiers into the crowd, `Crowd.end` sends them off: between the two `register.ts` reads each one's place
  and writes the share to leave out. The crowd's shader has had such a share all along (`aFade`, for its cross-fade with the full
  captains), so there is no new mesh, material, light, shader or draw call.
- The camera and the hero come from `SEE` (`src/game/see-through.ts`), which makes the hole in walls and rocks. While that is off (the
  walk-up, a pinned camera, photo mode) this is off as well.
- `rules.ts` is pure and goes by where a body stands alone, softly at every edge: nobody pops, nobody has to be followed.
- The pennants are `squad-formations`' own mesh, found by its name; without that feature there is nothing to do.

## Limits

- Base sieges only. The raid on the walkable city and the other modes draw their soldiers in other ways.
- Champions are in the crowd too and are treated like any soldier of their side.
- What other features draw beside a soldier (the horn's banners, weapons once #530 is in) is not seen through.

## Checks

```bash
npx vitest run tests/siege-clear-view.vitest.ts     # in `npm test`
npm run build && node src/features/siege-clear-view/lab/check.cjs   # SIZE=390x844, SIDE=defender, OUT=<folder>; ROOT and BEFORE=1 for an older build
```
