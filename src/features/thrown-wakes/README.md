# thrown-wakes

What a thrown move leaves behind it is what it is made of. A rock dragged a golden beam with it, a wave hard white lines, a blade
of wind a striped plank; and where a shot had landed its trail hung in the air for a third of a second, sawn off square.

![Before (left) and now: Stone, Gale, Tide](preview.jpg)

| | Before | Now |
| --- | --- | --- |
| Stone | a beam of light, on a band painted as slabs | dust and grit; a rock does not shine or light the ground |
| Tide | two rims of foam drawn as lines | torn spray |
| Gale | three white lines | soft strands of air |
| Flame | as it is now | the same tongues; the white-hot line stays close behind the fire |
| All, once the shot is gone | square in front | closes to a point in 0.05 s |

Looks only: nothing on the page, no light, no mesh, no draw call of its own. Which moves have a trail, how long it lasts and what it
costs is as before.

Four features each draw something behind the same shot, and each looks right alone. This one draws nothing:

- `combat-trails-sparks`: its ribbon is painted by `wake.ts` instead, and closed by `rules.ts` `closing` (`Ribbons.row`).
- `daylight-cast-clarity`: its dark band is closed the same way, and is left out behind rock.
- `astra-ref-ability-cast-vfx`: its glowing trail runs out to nothing in front (`Batch.trail`); none on rock (`CastEffects.shot`).
- `astra-cast-vfx-light-spill`: no glow on a flying rock (`Effects.fly`), in the walkable base's defense too.

The glow in the hands as a move goes off is not touched, nor are impacts. The computer's fighters get the same look: they throw
through the same ribbons.

`tests/thrown-wakes.vitest.ts`; `lab/check.cjs` for the built game (a build from before fails it as Stone and as Gale).
