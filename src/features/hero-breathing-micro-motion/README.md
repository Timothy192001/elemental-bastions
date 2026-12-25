# hero-breathing-micro-motion

The hero of the walkable city, and the player's own fighter in every match, move like somebody alive while they stand or walk:

| | |
| --- | --- |
| Breath | ribs open, shoulders rise and fall by 1-1.7 cm at rest, the arms go on hanging and make room; deeper after a sprint or a fight, and then it shows on the move too |
| Weight | the hips go over one leg and then the other; the boots stay where they are (`solveLeg`) |
| Glances | townsfolk and strollers near by, then a door they could go through, then the camera when it is in front of them. A few seconds, then ahead again; 34 degrees at most |
| Shoulders | come late into a turn and go past it once; the arms swing on after a stop |

No clip, mesh, light, shader or page element is added.

## How

- The library (`motion-graph.ts`) already breathes and shifts its weight a little. This **goes with its breath and its sway**:
  it reads the graph's own count (`breathT`, `swayT`; not in its interface, so the test fails if they are renamed). That
  breath gets quicker the harder the body has worked; the depth is added here.
- No hook hands out the hero's body, so `MotionDrive.update` is wrapped while the feature is on. In the city the hero is the
  one in a scene with a city in it (the Wardrobe has its own); in a match, whoever stands exactly where `ctx.player()` does.
- The pose is changed where the library has just finished it (`graph.pose`), so what comes after starts from it: stances
  and emotes (`src/character/stances/`, `hero-emotes`), hit reactions, cloth, the boots' last touch of the ground.
  The library writes that pose afresh each tick: nothing adds up.
- **A move has the body to itself**: casts, blows, hits, jumps, dodges, falls and flight take all of this off in 0.14 s.
  A raised guard keeps 45% of it and its eyes ahead. With a foe within 15 m the game decides where the head looks.
- **Unmounting** puts the library's pose back on the bones, and the class as it was (or passes on, if somebody wrapped it later).

## Posture and arms

The trunk stays within 1.5 degrees of where the library has it. After the breath and the sway, a hanging arm goes out again by
whatever its elbow lost to the ribs or its hand to the hips. The test holds all five exported bodies, standing, walking,
jogging and sprinting, to the clearances of `src/art/astra-3d/locomotion.test.ts`, and the boots to 2 mm.

## Limits

- Only bodies the motion library moves. The samurai fallback has its own layer (`life-motion.ts`).
- Not on visits, nor on other fighters: soldiers and foes keep what they have.

## Files

Pure: `motion.ts` the numbers (`MICRO`), `gaze.ts` who is looked at (`GAZE`), `lay.ts` both on a pose. `layer.ts` one body,
`city.ts` who stands about, `register.ts` the plugin.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/hero-breathing-micro-motion/hero-breathing-micro-motion.test.ts
```

With `npm run dev` freshly started (the drawn hero, with and without this on the same frames, and a duel):

```bash
FACTION=gale node src/features/hero-breathing-micro-motion/lab/check.cjs
```

The test is **not in `npm test`** yet: `package.json` is not this folder's to edit (AGENTS.md).
