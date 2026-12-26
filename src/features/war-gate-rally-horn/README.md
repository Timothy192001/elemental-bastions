# War Horn

One more tile, **War Horn**, in the Orders drawer of Attack and Defend. The hero blows the faction's horn, a wave of light runs
out over the ground, and every squad it reaches rallies for ten seconds. No button is added to the screen: the tile is there
only while the drawer is open.

| | |
| --- | --- |
| Who | squads within 28 m of the hero (in the raid: each soldier within 28 m), as far as the wave runs |
| For 10 s | pace x1.35, blows x1.3 |
| Again after | 45 s from the call, on the battle's own clock (it stands still when the battle does) |
| Seen | the wave; over each squad a hanging banner with a glowing trim |
| Heard | a short lift and a long chord: Stone two octaves and a fifth, Tide minor, Flame major after a double call, Gale open fourths |

The tile says *Rally near me*, then *Rally 7 s*, then *Ready in 31 s*, with a thin bar that empties and fills again. With nobody
near it says so and nothing is spent. Keys: open the drawer (O in a siege, Q in the raid), then **R**.

## What is stronger

- Blows of a rallied squad on soldiers, thrown and shot ones too; inside the walls all its unit does.
- Not: blows on walls, turrets and the enemy's champion, breaching, the wall's cannons, the hero's own moves.
- A squad that is broken and running does not answer. The enemy has no horn.

## Files

| File | |
| --- | --- |
| `register.ts` | the plugin: finds the siege or the raid, the key R |
| `rules.ts` | pure: every number (`HORN`), the clock, the words, the wave |
| `siege.ts` | pure: a base siege, told by `joinSieges`; laid over `army.step`, `army.hit` and a shield's `step` |
| `raid.ts` | pure: the raid; laid over the garrison's `step` and `hit` and `shots.fire` |
| `look.ts` | the wave and the banners: two draw calls, no light, in the scene from the battle's start |
| `sound.ts` | the chords, made with Web Audio in a context of its own that sleeps between calls; Effects slider and mute hold |
| `tile.ts` | the tile (`ebrh-`) |

All that is laid over a battle is taken away by `dispose`. The motion graph is not touched; the horn's own part of a tick is
180-620 bytes, 1,823 before the browser has optimised it (the test fails at 2,500). Reduce motion: the wave does not run but fades, banners hang still.

## Checks

- `war-gate-rally-horn.test.ts`, run by `npm test` through `tests/war-gate-rally-horn.vitest.ts`.
- The built game: `PART=attack` (`defend`, `raid`) `SIZE=390x844 EL=tide OUT=<folder> node src/features/war-gate-rally-horn/lab/check.cjs`

## Limits

- Frame rates on a real phone have not been measured, and the horn has not been listened to on one.
- It relies on the drawer's `.ebod-tiles`. Without the `orders-drawer` feature there is no way to blow the horn.
