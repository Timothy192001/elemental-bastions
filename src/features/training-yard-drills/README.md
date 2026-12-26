# Sparring captain (`training-yard-drills`)

An armoured training figure in the corner of the walkable starter base's Training Yard. Walk up and use the walk's own
prompt (E, a tap, or A on a controller), and three short lessons follow each other:

| Lesson | What counts | Times |
| --- | --- | --- |
| Three-hit combo | three presses, one blow after the other: a match's opener, link and finisher | 3 |
| Timed parry | a press as the ring on the ground closes and turns white; too early and held is a block | 3 |
| Charged strike | hold until the bar is full, then let go | 2 |

There is **no button of its own**: the whole picture is the hand (tap or hold). Keys J, K, Space and 1 all do the same, as do
Punch, Block and Y on a controller. The same prompt ends it ("End practice"), so do E, Escape and B.

## Files

| File | What |
| --- | --- |
| `drill.ts` | the lessons, pure, on the game's own rules (`combo.ts`, `guard.ts`, `hold-charge.ts`); where it stands, its prompt, the camera |
| `captain.ts` | how it looks: a spring, the staff arm, the timing ring, the hit's flash and wave |
| `yard.ts` | puts it in the city's scene and in its walker's way, and has the city's own hero do the moves |
| `page.ts` | the lesson card while a drill is on (`ebyd-`) |
| `sound.ts` | the game's combat pack |
| `register.ts` | the plugin: keys, controller, what happens when |

## Good to know

- The city hands out neither its scene nor its walker, so `yard.ts` wraps six methods of the walker, its prompts and the
  hero, as `duel-practice-dummy` does, and puts them back when the plugin goes. The particles are that feature's too.
- The charge's stance, glow and bar are `hold-charge`'s own, told through `chargeNow.wall`.
- No lights, under 8,000 triangles, and no shader of its own made during a drill.
- Only in the starter base: not in the Giant City, not while the walls are defended. It pays no Coins and no XP.
- With Reduce Motion there is no hit-stop and the figure gives less.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/training-yard-drills/training-yard-drills.test.ts
```

`npm test` runs it through `tests/training-yard-drills.vitest.ts`. It also measures the motion graph's memory in a drill
(limit 6,000 bytes a tick). In the running game (`npm run dev` first): `node src/features/training-yard-drills/lab/check.cjs`,
with `FACTION`, `PHONE=1` (844x390) or `PHONE=up` (390x844), and `OUT=<folder>` for pictures.
