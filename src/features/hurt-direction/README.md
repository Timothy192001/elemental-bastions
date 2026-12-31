# hurt-direction

The mark on the side a blow came from. It was a wide red smear that lay over the ground and the scenery, and it stayed where it
was put when the camera turned. Now it is a slim, sharp crescent with a point, and it goes on pointing at who struck.

![Before (left) and now: a siege, a duel](preview.jpg)

- `rules.ts` (pure): how strongly a mark shows, which way it points once the camera has turned.
- `register.ts`: the marks on the page (class prefix `ebhm`). When one shows and for how long is still decided by
  `src/game/hurt-overlay.ts`; its own arcs are hidden (`.ebh-arcs`) but go on being counted, so whatever changes them (a feature
  that gathers small wounds, say) changes these marks too.
- They stand on an oval about the middle of the picture, clear of the names, the clock and the stamina bar.
- A light blow has a small mark, a heavy one a longer mark with a pale line behind it.
- `lab/check.cjs`: the built game. A duel, struck from six sides, then the camera turns.

It wraps `hit`, `update` and `clear` of `HurtOverlay` and reads its `arcs`; `tests/hurt-direction.vitest.ts` fails if they change.

## Not mended here

Three blows hand the game a place on the map instead of a direction, so their mark points at the wrong side, as it did before:
an opponent's ultimate, an opponent's ending move, and a lost standoff (`this.playerHurt(0.8, f.x, f.z)` in `src/game/game.ts`,
where it should be `f.x - v.x, f.z - v.z`; in the standoff `v` is `p`). That file belongs to the integrator.
