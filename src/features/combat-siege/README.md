# Combat & Siege

Lays the combat and defence modules of `src/bases/city-expansion/` (merged in #240, unused until now) over two fights:
the one-on-one matches and the raid on the walkable city ("Defend"). `registry.ts` finds it by `register.ts`; nothing
outside this folder knows it.

| Adapter | One on one (Trial 2, Trial, Duel) | The raid |
| --- | --- | --- |
| `combo-chains` | the finisher's burst behind the fifth blow, the player's and the foe's | Strike (J): a chain of three on the gate road, the third a finisher |
| `counter-guard` | the burst of a parry (Trial, Duel: a perfect one) | Guard (K): held it takes most of a blow, just in time all of it, and the next strike is a counter |
| `surge-ultimates` | **Trial 2 only**: a gauge that fills with blows and parries, then U or a tap. Trial and Duel have a Surge of their own, so ours stays away | the same, and from the battlements a leap down on the road |
| `flips-and-cloth` | dust under the player's landed flip | Flip (C), dust, and wind in the hero's robe |
| `trails-and-sparks` | sparks where a finisher or a parry lands | sparks, ribbons, and a tremble of the camera (not with Reduce motion) |
| `defense-traps` | | two traps on the road at the start, two more to lay between waves (T) |
| `siege-champion` | | a champion leads the last wave; it can be stopped, or it breaks the gate |
| `wave-director` | | decides who comes in each wave and how long the rest is, by how the raid goes |

## Rules it keeps

- **A match's bodies are the game's.** No bone, position, height or `mv` of a fighter is written, so Trial 2 stays upright
  and on its feet as it was. An ultimate deals its damage through the hook `labStrike` and pushes at most 12 m/s
  through `knockFoe` (22 floors somebody).
- **Nothing before a fight.** `register.ts` is all of it in the first download; the rest comes by `import()` with the first
  fight. Then one adapter is built a frame, and its shaders are compiled before it is seen. It adds no light.
- **It gives way on a slow device.** `pace.ts` lowers its own effects (high, medium, low, then nothing that is only pretty)
  when frames stay slow, never above medium on a phone, and follows the game's own quality down.
- **One that breaks goes alone**: it is taken down, named in the console, and the fight goes on.
- Everything is put back at the end: the scene, the page, the keys, `BaseHero.prototype.update`, and the two methods of
  the raid's own objects it wraps while a raid is on.

## Files

`register.ts` the plugin · `runtime.ts` the stage of one fight · `adapters/` one file each · `arena-duel.ts`,
`arena-defense.ts` a fight as the adapters see it · `match-view.ts` a match read through `ctx` and the game's hooks ·
`hero-seat.ts` who moves the city's hero · `controls.ts` keys and buttons (`ebsx-`) · `pace.ts` · `host.ts`, `types.ts` ·
`testing.ts` stand-ins for the tests.

## Limits

- No hook tells which way a foe faces, when a foe flips, or gives the game's sounds and particle pools: foes are taken to
  face the player, their flips have no ribbon, and in a match an ultimate has particles of its own and no sound.
- `arena-defense.ts` reads a few private fields of `CityDefense` (`looks`, `owed`, `manStruck`).
- Balance of the raid (`balance.test.ts`): well defended, every faction holds and beats the champion, the gate at 0.89 (flame),
  0.79 (tide), 0.59 (stone) and only 0.08 (gale) of its strength; left alone, every city falls in wave 3 of 5.
- Frame rates on a real phone have not been measured.

## Tests

`package.json` is not this folder's to edit, so these are not in `npm test` yet (the first three take
ten seconds together; `balance.test.ts` plays whole raids, one faction by its name):

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/combat-siege/combat-siege.test.ts
```

The same for `match-view.test.ts`, `pace.test.ts` and `balance.test.ts [stone|tide|flame|gale]`.
