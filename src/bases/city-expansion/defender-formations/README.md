# Garrison formations (EB OV-48)

Five formations under the Orders button while the base is defended, light marks on the ground where everybody goes, and a
banner that drops in over the place. Everything is in this folder. **Nothing in the game uses it yet**: `game.ts` and the
page were off limits for this step.

Try it: `npm run dev`, then `/src/bases/city-expansion/defender-formations/lab/` (`?faction=stone|tide|flame|gale`,
`&men=0..`, `&calm`). Pictures: `preview.jpg`.

| Key | Formation | Who goes where | Gate |
| --- | --- | --- | --- |
| 1 | Hold the Ramparts | bows and casters along the upper wall, from the gate outwards; shields in reserve behind the gate | shut |
| 2 | Shield-Wall Gatehouse | shields across the gap, their ends drawn round it; casters behind them, bows straight above the gate | shut |
| 3 | Sally Forth Charge | a wedge outside, turned toward the enemy; casters behind it, bows cover from the wall | open |
| 4 | Focus Siege Engines | the wall nearest the engines is manned; rams, then towers, before any man (`pickTarget`) | shut |
| 5 | Reserve Rally | rings round the plaza, the worst hurt inmost; 5% of full health a second, not with an enemy near | shut |

| File | What |
| --- | --- |
| `formationPresets.ts` | pure: words, signs and colours; `planFormation` (a post for each soldier); `pickTarget`; `siteFromLayout`; `FORMING` |
| `garrisonOrderBridge.ts` | pure: `GarrisonOrderBridge`, orders in and events out; closes gaps after losses, binds wounds; `toWallDefense`, `stanceFor` |
| `formationGroundPreview.ts` | the marks, grounds, ring and banner (four draw calls, no lights) |
| `formationMenu.ts` | the menu (`ebgf-` CSS, z-index 8): takes over an Orders button, or makes its own |

## Wiring

```ts
const bridge = new GarrisonOrderBridge(siteFromLayout(layout), {
  men: () => soldiers,                     // { id, role: 'archer' | 'caster' | 'guard', x, y, z, health? 0..1 }
  foes: () => enemies,                     // { id, x, z, y?, engine?: 'ram' | 'tower' }
  carryOut: (plan, again) => { send(plan.posts); setGate(plan.gate); preview.show(plan, again) },
  heal: (id, share) => mend(id, share),    // share of full health
  ready: () => !cutscene,
})
const preview = new FormationGroundPreview({ ground, calm: reduceMotion })
scene.add(preview.group)
await preview.warm(renderer, scene, camera)   // in the loading screen
const menu = new FormationMenu({ bridge, parent: hud, button: ordersButton, active: () => !paused })

bridge.on('ordered', ({ info }) => audio.bark(info.shout, captain))   // info.call: the words
bridge.on('formed', ({ plan, seconds }) => {})
bridge.on('cleared', () => preview.hide())

// each tick
bridge.update(dt)
menu.update(dt)
preview.update(dt, camera, bridge.arrived, enemies)
```

- **A HUD of its own** needs no `FormationMenu`: draw `bridge.items()` and call `bridge.order(id)`.
- **Events**: `ordered`, `refused` (`not-ready`, `nobody-left`, `too-soon`), `reflowed`, `formed`, `healed`, `cleared`.
  `on` returns the function that stops listening.
- `carryOut` comes again with `again: true` when men fell or came, or an engine did: same order, no shout.
- Everything is in the base's own frame (War Gate at +z). In a scene that turns the base, as `integration/stage3` does
  (attackers from -z), put `preview.group` in the turned group and turn the posts with it.

## With the upper-wall defense (EB OV-32, PR #155)

Not on `main` when this was written, so nothing here imports it. Checked against its branch: its `Garrison` brings all 20
soldiers to their posts in every formation and faction, and the menu takes over its Orders button.

1. `WallDefense` needs one more public method, since `gateWait` is private:

   ```ts
   carryOut(plan: OrderPlan): void {
     this.order = plan.order
     this.posts = plan
     this.gateWait = 0
     this.cannons.breachersFirst = plan.breachersFirst
     this.space.gateWay = plan.gate === 'open' || this.outside().length > 0
     this.garrison.carryOut(plan)
   }
   ```

2. `carryOut: (plan, again) => { defense.carryOut(toWallDefense(plan)); preview.show(plan, again) }`, and the real places on the
   wall: `siteFromLayout(layout, { wall: defense.space.plan.embrasures, ground: defense.space.ground })`.
3. Q: whoever listens first gets it. Make the menu **before** `WallDefense`, with `key: 'KeyQ'`, then
   `menu.bindButton(document.querySelector('.ebwd-open'))`. Made after it, Q still opens the old bar.
4. The old bar's Man Cannons is not one of the five. Keep it with `extras: [{ name: 'Man Cannons', does, icon, run: () => defense.give('man-cannons') }]`,
   and call `bridge.clear()` in `run`, or the bridge sends the crews back at the next loss.

The base siege on `main` has squads and two stances instead of single posts: `match.setStance(stanceFor(id))` is the nearest.

## Test

`package.json` was off limits, so this is not in `npm test` yet. Add:

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/defender-formations/defender-formations.test.ts
```
