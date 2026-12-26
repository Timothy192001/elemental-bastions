# Steadier touch in fights

For the duels and sieges, and for the orders and throws of a raid on the player's own base. No button is added. Walking and
looking in the base are not touched: nothing here listens to them.

| What went wrong | What happens now |
| --- | --- |
| Charge and Hold & Fire did nothing while the other thumb was on the stick: a phone makes a click for a lone finger only, and those buttons wait for a click | any finger's tap gives the order, once, also when the thumb rolls up to 24 px; dragged off or cancelled gives none |
| a second finger or the palm on a charging move started it anew, and its lift threw it | the first finger keeps the button until it lifts |
| a shaking thumb pressed twice | 40 ms after a lift is no press; Dodge again within 0.22 s (it is still cooling then) and the same order again within 0.25 s are not either. Block and Punch take every tap |
| a tap on Block shorter than one of the game's frames was never seen | it guards for the whole parry window (0.18 s), unless another button is pressed |
| a tap on Block while a blow held the world was over before the game looked | it waits for the world to move, and has its window then |
| Block tapped again while the last tap was still up was no new press | the game sees it up for a frame, then down again |
| the button's drawing changed under the finger, a finger was lost by the browser, the app was put away: the button stayed held | it is let go of; a charge lost like that throws nothing |
| one of two thumbs left Punch or Jump: let go | held until the last one leaves |

While a move charges, a ring wider than the thumb goes round its button, white when full; the phone ticks as it begins and
as it is full, and for an order (Vibration in Settings; an iPhone's browser cannot). Reduce Motion: the full ring does not pulse.

- `fingers.ts` pure: which finger holds what, which presses count; all numbers are in `PRESS`
- `touches.ts` the listeners: on the window, ahead of the controls' own, and only in the modes `controlsIn` names.
  A new button that waits for a click in a raid goes into `BASE.order`; one that acts on `pointerdown` must not
- `ring.ts` the ring (`ebtp-` CSS), `register.ts` the plugin

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/mobile-combat-touch-polish/mobile-combat-touch-polish.test.ts
PART=duel SIZE=844x390 node src/features/mobile-combat-touch-polish/lab/check.cjs   # the built game, several real fingers; also PART=base, 390x844
```
