# Siege squads (EB 3.7)

Attackers and defenders in squads of up to six that march in formation, keep clear of each other, answer hits and lose heart.
Pure rules: no DOM, no Three.js. Import from `index.ts`.

```ts
const squads = new SiegeSquads({ collide: (s) => pushOutOfWalls(s) }) // change s.x and s.z
const q = squads.add({ side: 'attack', faction: 'tide', size: 6, x: 0, z: -70, shape: 'wedge' })
squads.march(q, route, { yaw: 0 })      // route: { x, z, width? }[]
squads.step(dt)                         // once a tick
squads.hit(soldierId, { damage, knock, fromX, fromZ, faction })
```

- **Formation.** `wedge` and `line` are the slots of `src/game/squad.ts`; `column` is two files behind the leader that walk in
  the leader's footsteps, 2.5 m wide in all. A wedge opens into a line on the last stretch. A route point with a `width`
  under 12 m is passed in a column, so give gates, breaches and rock-lined roads one (`3.2` for the siege field's walks).
- **Slots** are shared out so that everybody walks little (`assignSlots`), again when someone falls or the squad turns about.
- **Leader.** `q.members[0]`. Waits for stragglers (`leaderPace`); when they fall, the nearest takes over.
- **Morale**, 0 to 1 (`moodOf`: steady, shaken, broken). Broken squads go back the way they came to `home`, and on again when
  they have rallied. An order given meanwhile is carried out then.
- **Hits** use the game's rules (`hurt.ts`, `react.ts`) and `src/combat/hit-reactions` (`soldier.reaction`: phase, beats, pose).
  The fields on a soldier are named as on the game's `Fighter`. `soldierLook` fills what `crowdPose` reads for the crowd; for
  a full captain copy them into `CaptainState` and `animateWithReactions` does the rest.
- **Not in here:** choosing targets, attacking, drawing, sound. A soldier who falls stays in `q.fallen` until `bodyGone`.
- The player's hero is not in the crowd here. Put them and `squads.soldiers` through `separatePairs` (`src/game/sim.ts`)
  together, so that they do not walk through each other.

## Yuka

Dependency to add: **`yuka`** (0.7.8, MIT) and, for its types, `@types/yuka`. Until then the built-in steering is used; it has
the same numbers and behaves the same. To switch:

```ts
import * as YUKA from 'yuka'
new SiegeSquads(host, yukaSteering(YUKA))
```

## Test

`src/bases/siege/squads/squads.test.ts`, to add to the `test` script:

```
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/siege/squads/squads.test.ts
```

It runs all movement tests with the built-in steering, and again with Yuka once that is installed (or with `YUKA=` set to the
path of a `yuka.module.js`). `VERBOSE=1` prints how well a squad holds together and what a step costs.
