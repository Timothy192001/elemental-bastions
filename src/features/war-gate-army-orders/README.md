# War Gate and army orders

Two things for the walkable base ("Walk your city"). Nothing is added to the page while the hero only walks about.

**At the War Gate** the base's own prompt ("War Gate": tap, E, or the controller) opens a small popup instead of the full
screen: **Attack** or **Defend**.

- Attack is the big Attack button of the full screen: a new player's practice siege first, then the search for a base, with
  the usual rewards. With no soldiers the tile says so and opens the Training Ground.
- Defend starts the raid on your own walls ("Defend" in the city).
- "All siege options" opens the full screen as before (ranked defence, stances).

**In the raid** one switch lies beside the Orders button. H swaps it.

| Order | What the garrison does | What the switch says |
| --- | --- | --- |
| **Charge** (Send Out) | rallies behind the gate until it is free, sallies out by it, spears in front and bows behind. The line moves onto the nearest raiders and back again. A badly wounded spear comes in, mends and goes out again. | Gate opening, Out 9/20, In the fight, Holds the road |
| **Hold & Fire** (Defensive Tactic) | everybody is called in (the gate waits for them), crews man the cannons that reach the road, bows line the wall over the gate, spears stand behind its doors. A crew that falls is replaced. | Coming in 5, Crews 1/3, 3 guns ready, 3 guns firing |

With Hold & Fire one cannon is kept free for the player: up on the wall, "Your cannon" (O) walks the hero to it. Every
cannon throws the element of the player's faction, the player's too.

Each order sounds the city's horn (Effects slider and mute hold), plants the rally banner with a ring that runs out over
the ground, and makes the switch beat. Every cannon shot bursts out of its mouth in the city's element.

## Files

| File | |
| --- | --- |
| `register.ts` | the plugin; all that runs until the player is in the base |
| `gate-link.ts`, `gate.ts` | the popup in the game (it stands in front of `stage2.open('war-gate')`), and the popup |
| `rules.ts` | pure: who goes where, the phases, the line in the field; every number is in `ARMY` |
| `army.ts` | one raid's garrison under the two orders |
| `command.ts` | army, switch, horn, banner and cannon fire together |
| `panel.ts`, `styles.ts`, `icons.ts` | the switch (`ebga-`) |
| `look.ts`, `horn.ts` | banner, ring, muzzle bursts; the horn |
| `raid-watch.ts` | what everybody who commands the raid asks each frame, worked out once: its clock (`RaidClock`), whether a base screen lies over it (`raidShown`), who still waits behind the gate (`leaveByGate`). Also used by `siege-commander-orders`, `squad-formations` and `army-march-orders-vfx` |
| `horn-air.ts` | the one AudioContext of the raid's three horns (this one, `army-march-orders-vfx`, `siege-boss-intro`) |
| `one-raid.test.ts` | all of them on one raid: bytes a frame (limit 6,000), one champion, a sally given on the other bar. Run by `tests/consolidate-siege-plugins.vitest.ts` |

## How it fits the others

- The orders are the wall's own `forward-sally` and `man-cannons`, so `siege-commander-orders` shows them too, and an order
  given there lights the switch here, or puts it out.
- The switch lies in the free cells of that bar's drawer and gives way while the drawer is open. If that bar moves, the
  numbers in `styles.ts` have to follow.
- Balance: with the garrison left entirely alone, Hold & Fire holds all five waves for Stone, Tide and Flame and falls in
  the fourth for Gale; Charge alone falls in the third or fourth. The player's cannon, throws, timber and portcullis are
  on top of that.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/war-gate-army-orders/war-gate-army-orders.test.ts
SIZE=844x390 node src/features/war-gate-army-orders/lab/check.cjs   # the built game; also 390x844, 1280x800, NOTCH=1
```
