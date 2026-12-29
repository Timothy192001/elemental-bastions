# One robe a body

In the raid on the walkable base ("Defend"), the hero's coat grew into a sheet of cloth: 6 m long after ten seconds, 27 m
after forty, right across the picture. It stayed like that after the raid, for as long as the player walked their base.

![In the raid and after it: before (left) and now](preview.jpg)

**Cause.** Two features each hang a `RobeMotion` on that hero: `hero-cloth-folds-physics` always, and the flips of
`combat-siege` over it while there is a raid. Each frame a robe first takes back what it did the frame before, and it knows
that by its own numbers. Neither knew the other's, so each took what the other had left for the clip's own pose and swung on
from there. The clips write how a hem's bone is turned, but never where it hangs: that place walked off for good.

**Now** one robe moves a body at a time. The one that comes new takes the body over, and the one before it first puts every
bone back. So in a raid it is the robe of `combat-siege`, which hangs in the wind on the wall and is moved after a flip; as
soon as that one is switched off or has gone quiet, the other goes on.

| File | |
| --- | --- |
| `one.ts` | who moves which body (pure) |
| `register.ts` | the plugin: asks that before each `RobeMotion.update` |
| `lab/check.cjs` | the built game: PASS / FAIL, and pictures |

Looks only: no button, nothing on the page, no clip, speed or stride touched. It costs nothing: in a raid one robe is worked
out where there were two.

**Limit:** this is for `RobeMotion`s only. Another kind of layer that moves a bone's place, and not only its turn, has to put
it back itself before the next frame's `RobeMotion`.

```bash
npx vitest run tests/raid-steady-robe.vitest.ts
npm run build && OUT=shots/robe node src/features/raid-steady-robe/lab/check.cjs   # OWN=gale SIZE=390x844
```
