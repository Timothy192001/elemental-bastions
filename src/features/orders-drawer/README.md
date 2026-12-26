# Orders drawer

One **Orders** button in Attack and Defend. It opens a small drawer; a tap on an order gives it and shuts the drawer. If the
order cannot be given yet, the drawer stays open and says why. It shuts by itself after 9 seconds.

| Tile | Defending the base (the raid) | Attacking a base | Defending in a base siege |
| --- | --- | --- | --- |
| Charge | out of the gate, with the horn | Attack Wall | stance Sally, everybody called back first |
| Hold Line | shields at the gate (Lockdown) | Regroup | stance Lockdown; posted squads stay |
| Flank | **the rams first** (the garrison has no order to go round) | Flank Left / Right, where the wall is weaker | one squad onto the weaker side's road |
| Rally | back to the wall | Follow Hero | all squads to the gate |
| the toggle | Wall cannons: crews on the guns | (none) | Man the walls: a squad on each stretch |

Nothing is lost: gate, traps, mending, sound and "End raid" are small buttons in the raid's drawer; "Squad by squad" in a siege
brings back the squad cards, roads, traps and stances until Close.

Keys: raid Q and 1-5; siege O, then 1-5. I, `[`, `]` and `\` open the squad view.

Also, on phones only: settings, sound and help leave the fight's top row (they are in the pause menu), and the base's bar shows
Stone and Army first, without trophies (they are on the War Gate's card) and shards (shown under Looks).

- `rules.ts` pure: what each tile means. Test: `orders-drawer.test.ts`.
- `drawer.ts` the button and drawer (`ebod-`). `fronts.ts` lays it over a raid or a siege. `styles.ts` CSS.
- On a phone, while the raid's drawer is open (`ebod-out` on the base's page), what lies under it is out of sight and cannot be
  pressed beside it: the throws, the raid's card (upright), the bottom row and the surge's button (sideways). In a siege held
  upright the drawer opens under the siege's card. Checked in `tests/mobile-hud-cleanliness.vitest.ts`.
- It writes to the page only what changed and searches it a few times a second, never every frame.
- The older buttons are only hidden (`ebod-on`) and pressed from here, so cool-downs, voices and horns are theirs. Without this
  feature they are all back. It writes no combat numbers and does not touch walking.
