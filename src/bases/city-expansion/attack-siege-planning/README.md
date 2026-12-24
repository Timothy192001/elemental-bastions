# Attack siege planning (EB OV-69)

The map before an attack on an enemy base. The player puts squads and siege engines on the three roads, says which part of
the wall each road breaks and how it marches, picks what to take first inside, and presses Attack.

It is **not in the game yet**: nothing outside this folder was changed. "Putting it in" below is what is left.

The siege code it is built on is `src/bases/siege/` and `src/bases/integration/stage3/` (there is no `src/siege/`). The map
is made from the same seed and the same functions as the match, so its roads, turrets and wall are the ones fought over.

| File | What it does |
| --- | --- |
| `deploymentZones.ts` | Pure. The ground: where each road forms up, catapult posts, how many turrets reach each point, the three breach targets. |
| `plan.ts` | Pure. The plan: who goes where, targets, march, inner goal; what is wrong with it, how a road looks, `suggestPlan`, reading a saved plan. |
| `deployment.ts` | Pure. `deploy` makes a plan into the match's options; `PlanOrders` gives its orders during the siege. |
| `planningMap.ts`, `mapArt.ts`, `styles.ts` | The screen (`ebap-`, z-index 40). |
| `lab/` | The screen on its own, and its check in a browser. Not in the build. |

## The two stages

- **Outer walls.** A road breaks its own part of the wall (High Road: Left Wall, Gate Road: War Gate, Low Gully: Right Wall)
  or the one next to it; then the whole road turns off together shortly before the wall. Shields march slower and safer.
- **Inner castle.** Through the breach, everybody goes for the Barracks, the Workshop or straight for the Citadel.

Four squads fight at once, as in the match; more than that wait as the reserve.

## Playing it

Tap a squad or an engine, then a road (on the map or its panel), or drag it there. A tap on a part of the wall aims the chosen
road at it. Keys: 1 2 3 send the chosen piece to a road, 0 back to camp, Escape puts it down or goes back. Suggest makes a
sound plan, Clear starts again.

## Putting it in

```ts
import { PlanOrders, createPlanningMap, planningSite, toWorldZ } from '../../city-expansion/attack-siege-planning/index.ts'
import { orderUnit } from '../../siege/inner/index.ts'
import { FACE } from './ground.ts'

let orders: PlanOrders | null = null
const map = createPlanningMap({
  onConfirm(d, plan) {
    orders = new PlanOrders(d, toWorldZ(planningSite(options), 0, FACE))
    start({ ...options, attackers: d.attackers }) // `options`: the MatchOptions of the siege
    // `plan` is plain JSON: hand it to `map.open(options, plan)` next time
  },
  onCancel() { /* back to the War Gate */ },
})
map.open({ ...options, baseName })

// a few times a second while the siege runs, `m` being the SiegeMatch
if (m.stage === 'outer') orders.outside(m.scene.squads, (r) => m.command(r))
else if (m.inner) orders.inside(m.inner.zones, m.inner.units.filter((u) => u.side === 'attacker'), (id, to) => orderUnit(m.inner!, id, to))
// when the player gives an order themselves
orders.takeOver(result.squads)
```

Two things need more than that:

- **Siege engines have no rules in the match yet.** A deployment says which ram or catapult goes where (`engines`: start, post,
  target), and that is all it does today. How many come (`engineTrain`) is a first guess.
- **Starting places.** The match lines its squads up in one row (`SiegeMatch.join`); `Deployment.squads` has each one's own spot.

With fewer than four squads sent, the match still lets four out of camp, and the others follow its own rules.

"Strong", "Fair" and "Thin" are a guide, set against real matches. They are no promise: a road sent against its neighbour's
target is the riskier plan.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/attack-siege-planning/attack-siege-planning.test.ts
```

```bash
node src/bases/city-expansion/attack-siege-planning/lab/check.cjs
```

The first plays plans in real matches. It is not in `npm test` yet, because `package.json` was off limits here: add it to the
`test` script when this goes in. The second needs `npm run dev`; it goes over ten phone screens, touch, drag and keys.
Look at it by hand at `/src/bases/city-expansion/attack-siege-planning/lab/?own=tide&foe=flame&level=8`.
