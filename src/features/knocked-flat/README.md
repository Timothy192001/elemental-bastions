# Knocked flat

A fighter who is knocked down falls like a body, lies flat on their back, and gets up the way it is done when it hurts.

![Before (top) and now, for each of two fighters: struck, falling, on the ground, and the way up](preview.jpg)

Before, they went down sitting in the air with both arms straight up, never lay down (the boots stayed almost a metre off the
ground), and every other time came up through a headstand.

- **The fall and the landing** are new for every knockdown: the chest goes back, the arms fly forward and then slap the
  ground on both sides, the boots drop last.
- **The way up** is still chosen by `src/combat/hit-reactions` (`getUpFor`). Its kip-up stays, now from flat on the ground.
  Its back-roll, for those who have no spring left, is what this replaces: a hand planted behind, a boot planted in front,
  the hips lifted, the other leg drawn back underneath, the free arm up in front of the face.
- **Who:** every full fighter, you too, in every match mode. Not the soldiers of a siege's armies, who have their own falls.
- **Looks only.** How long a fighter is down, when they can be hit again and how far they are thrown is the game's. Walking,
  sprinting and standing are the library's own to the last bone. Nothing on the page, no buttons.
- One who dies while they lie there stays there; before, they stood up to fall once more.

| File | |
| --- | --- |
| `keys.ts` | the move, as places for hips, hands and boots at given seconds |
| `bake.ts` | makes a clip of it for one build of body, hands and boots solved to their places (once each, behind the loading screen) |
| `rules.ts` | the clock: which moment shows, and how the body comes into it and leaves it |
| `register.ts` | lays it over the pose of the motion library |
| `lab/check.cjs` | the drawn bones in the built game, and film strips |

To change the move, edit `keys.ts`: a hand or boot whose key does not change stays put on the ground. `tests/knocked-flat.vitest.ts`
says when a hand slides, a joint goes into the ground or anything jumps.
