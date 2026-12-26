# Siege rams and trebuchets

Wooden battering rams and trebuchets that stand on the field, in the War Gate's sieges (Attack and Defend) and in the raid on
the walkable city ("Defend" there). Nothing is added to the page.

- **Rams** belong to the attackers, on either side of the screen. They roll up the gate road with a crew of four, stop before
  the gate and take 5% of it with every blow (every 2.8 s) until it falls or they are broken. One comes with the first wave, one
  with the third.
- **Trebuchets** belong to the player's enemy. When the player defends, one rolls in with the first wave and one with the third.
  When the player attacks, two stand before the wall: one throws from the start, the other from the second wave on. They throw 9 to 80 m, at the hero, and every
  third shot at a squad.
- **A shot is told first.** The ground is marked with a ring in the element's colour, which fills from the middle; 3.7 s later,
  when it is full, the glowing shot lands. The mark does not follow anybody: whoever walks out of it is safe. Stone hits
  hardest, Flame burns on for 3 s, Tide breaks widest, Gale throws furthest.
- **How they are beaten.** Fists and moves; the base's turrets and wall cannons, which fire on them by themselves; squads sent
  out, who break what they reach. The Orders drawer that is there already does all of that ("Focus" in the raid makes the
  gunners take them first). A trebuchet broken before it lets go does not throw. Half broken, an engine smokes.
- Once the wall is open nobody serves them any more, and they break down.

## In the raid on the city

The raid already has rams that march on the gate (`city-defense/raid.ts`), so only trebuchets are added: one in each wave after
the first, two in the last. Four of the wave's own men stay behind to serve each, so a raid weighs what it did. With nobody
else left, the crew goes home after 10 s: no wave hangs on an engine.

## Files

| File | What |
| --- | --- |
| `rules.ts` | Every number; an engine's road, the ram's swing (from `siege-engines-props/rules.ts`), the trebuchet's cycle, the shots (pure) |
| `siege.ts` | `SiegeTrain`: the engines of one War Gate siege, through `joinSieges`; its numbers for the siege are `TRAIN` |
| `raid.ts` | `RaidTrain`: the trebuchets of one raid, each with a stand-in among the raiders; `RAID_TRAIN` |
| `looks.ts` | `EngineLooks`: eight instanced meshes, four materials, no light; loaded with the first fight |
| `register.ts` | The plugin |

Neither fight has a door for engines. `SiegeTrain` lays `heroTargets` and `strikeAt` over the one match, `RaidTrain` `update`
and the drawing over the one raid, and both put them back; standing engines are solid through `Stage3.prototype.circles`.
Hook: `siegeInfo().followers`, the entry `siege-ram-catapult`.

The models of `siege-engines-props` are not used: each engine there is eleven to thirteen draw calls and paints its textures as
it is made. Here all engines together are at most eight calls, compiled before the first of them comes.

## Tests

- `siege-ram-catapult.test.ts`: the warning, dodging, intercepting, both sieges, the raid, what is left behind, bytes a tick.
- `balance.test.ts [faction] [before] [five]`: whole raids without a picture.
- `lab/balance.ts <attacker> [seeds] [trophies]`: whole sieges, with and without the engines, left alone and fought.
- `lab/check.cjs`: the built game (`WHERE=attacker | defender | raid`, `SIZE=390x844`, `OUT=<folder>` for pictures).

Both tests run in `npm test` through `tests/siege-ram-catapult.vitest.ts`.

## Limits

- A campaign siege's plan has engines of its own without a body (`campaign-flow/engines.ts`); these come in addition.
- In the raid the men who serve a trebuchet are not drawn.
- The hero of a siege loses at most 18% of their health to one blow, whatever strikes them: so with these shots too.
