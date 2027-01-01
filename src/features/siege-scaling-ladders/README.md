# Scaling ladders

An order for an attack at the War Gate. The squad at the wall carries two ladders to gaps in the battlements, raises them and
climbs. Until now the garrison on the wall could only be shot at: no blade reached them from below.

![The tray, the climb, and the wall from some way off](preview.jpg)

## For the player

- **Orders, More, Ladders** (the `-` key while the tray is open). No button is added to the screen, and the tray is no longer than it was.
- It goes to the squad nearest the wall (18 m at the most) with two blades or more. Its archers stay at the foot and shoot.
- Ladders stand beside the gate, or at the wall's end, wherever the squad is nearer.
- Up there the blades strike the guards, then the works of the turrets on either side. With nobody left they come down again.
- **What it costs:** they batter no wall meanwhile, guards strike back, and the next ladders can go up 30 s later.
- **Nobody of theirs on top:** guards at a ladder push it over in 6.5 s, with everybody on it.
- Any other order to that squad calls them down. Attack the Wall lets them go on.
- While they go up they do not run: the squad's nerve holds until they are down. No turret fires at its own wall.

## Files

`register.ts` the plugin · `rules.ts` pure: every number, where ladders stand and how they move, the words · `siege.ts` pure:
one siege's ladders and the squad on them (`Escalade`, by `joinSieges`) · `looks.ts` the ladders, one instanced mesh ·
`tile.ts` the tile (`ebzl-` CSS) · `lab/check.cjs` the built game · `lab/balance.ts`, `lab/duel.ts` sieges without a picture

It wraps private parts of `SiegeMatch` (`held`, `takePlaces`, `breach`, `shoot`, `wound`), and `figures` and `command`, on that one
siege's own object. If one is renamed the test fails, and in the game the order is simply not there. The guards' places are read from
`figures`, so they are where `siege-wall-stairs` shows them.

## Limits

- Only the player's own attack. The computer sends nobody up when you defend.
- The stretch right over the gate cannot be climbed: towers cut the walk on either side of it.
- Your hero cannot climb. The crowd has no climbing clip, so soldiers go up with their running stride.

## Checks

```bash
npx vitest run tests/siege-scaling-ladders.vitest.ts
npm run build && OUT=<folder> node src/features/siege-scaling-ladders/lab/check.cjs   # OWN=stone FOE=tide SIZE=390x844
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-scaling-ladders/lab/balance.ts wall ladders 3   # or none
```
