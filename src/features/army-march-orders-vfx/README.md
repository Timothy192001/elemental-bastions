# Army march orders

When **Charge** or **Hold & Fire** is given in the raid at the War Gate ("Defend"), the army is seen and heard to answer. It
only shows: it steers nobody, changes no fight and puts nothing on the page.

| | Charge | Hold & Fire |
| --- | --- | --- |
| **Heard** | galloping drums at once, then the squads' horns, climbing, from both sides | three slow strokes, shields set down on the last, then one long open fifth |
| **Standards** (four, with the order's sign) | on the flanks of spears and bows: three quick sweeps, then all point at the enemy | two over the gate, two behind it: raised, one slow sweep, set down |
| **On the ground** | a mark for every man, a frame round each squad, arrows out of the gate | a mark at every cannon, battlement and shield; the field of fire ahead of the gate, with lines that run out over it |

A mark is an outline while its man is on his way and full once he stands there. When four of five are in place the marks
flash with two drum strokes and fade; after 22 s they fade anyway. Another order, or the raid's end, takes them away.

## How it fits the others

- `war-gate-army-orders` gives these orders, blows the captain's call and carries one rally banner. This is the reply: its
  horns wait until that call is over (1.5 s). Without that feature this one still works, for the order is read from the walls
  (`walls.order`, `walls.posts`), whoever gave it: the switch, the command bar, a key.
- The army lays an order out anew a frame after it was given; that is not taken for a second order (`DRILL.settle`).
- Sound: Effects slider and mute hold. A feature cannot reach the game's mixer, so the raid's horns share one context
  (`war-gate-army-orders/horn-air.ts`).
- Reduce motion: standards stand still, arrows and lines lie still, nothing beats or flashes.
- Cost: two draw calls while something shows, no light, no allocation of its own in a frame. Both meshes are in the scene
  from the raid's start, so no shader is made at the first order.

## Files

`register.ts` the plugin · `rules.ts` pure: what lies where, when it goes, how a standard is waved (`DRILL`) · `marks.ts`,
`standards.ts` the two meshes · `horn.ts` drums and horns · `show.ts` one raid's answers

## Limits

- Only the raid on the walkable city. The base siege (Attack at the War Gate) has commands and squads of its own and neither
  of these two orders.
- Frame rates on a real phone have not been measured.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/army-march-orders-vfx/army-march-orders-vfx.test.ts
npm run build && SIZE=390x844 FACTION=gale node src/features/army-march-orders-vfx/lab/check.cjs   # OUT=<folder> for pictures
```

The test is not in `npm test` yet: `package.json` is not this folder's to edit.
