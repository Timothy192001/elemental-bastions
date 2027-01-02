# Cloth and hair that answer the stride and the cast

The robe's own solver (`RobeMotion`, put on the player by `hero-cloth-folds-physics`) lets the coat, hem, sash, hood and
hair hang and trail. This layer gives that cloth the reasons a body moves, as small turns on top of everything else, in
the walkable city, on visits and in every match:

- **Stride.** Each front and back panel rides on its thigh, and each hem on its shin; the layer reads how fast each leg
  swings and lets the cloth over it lag that swing on a spring, so it flicks off the leg as it turns back, left and right
  out of step as the legs are. The hem lags the panel above it, so the swing runs down the cloth.
- **Speed.** The coat trails back with the run, and the air going past makes the hem and the sash's tails flutter, faster
  and wider the faster the run (it grows with the square of the speed, so a walk stays calm). The Base sprints at about
  5.2 m/s and a match at about 9.8: the trail is given speed softly (`READ.carry`), so a match's sprint trails a little
  further, not twice as far, and every swing eases into its limit (`soft`) instead of being stopped dead against it.
- **Stops and turns.** The trail is an under-damped spring that also lags the body's acceleration: at a stop the coat
  swings forward past the body and settles in about a second and a half; in a turn it flies out to the outside.
- **Up and down.** The hips' rise and fall opens and closes the hem; in the air (falling) it floats open, and it drops
  again on landing. Hair and hood bob with each step.
- **Casts.** A cast's start throws the cloth open and whips the hair, then a shimmer runs through it in the faction's own
  way: Flame licks up quickly, Tide rolls one slow wave round the hem, Stone gives a short heavy thump, Gale throws widest
  and swirls round the body. A move held to charge keeps the cloth half open; each blow of a combo flicks it. The moves a
  match times itself (every mode's own moves) are read from the serial the captain's state gives each one, so a move
  that follows another at once throws the cloth again.

| File | What it does |
| --- | --- |
| `register.ts` | The plugin: wraps the game's two posing steps (`CharacterFlair.body` in a match, `BaseHero.update` at home), picks the bodies, gives everything back |
| `drape.ts` | One body: finds the loose bones, reads the body, runs the springs, turns the bones, takes its turn off again |
| `rules.ts` | Pure: every number, the spring, the cast looks per element, which bone is what |
| `lab/check.cjs` | The real thing in the running game: numbers over a sprint, a stop and a cast, and pictures of the same frame with and without the layer |

## Rules it keeps

- **Any frame rate swings alike.** The springs run in fixed 1/120 s steps. What the legs did over a frame goes in as
  the swing it really was (no smoothing of our own), and the hem's springs hang on the hips as they move between two
  frames, so a jump in the pose gives the same throw at 30, 60 or 120 frames a second.
- **Legs are only read.** Thighs, calves and feet are never written; the panels and hems are their children, so turning
  them cannot move a leg, a knee or a planted foot (the sprint audit's thigh, knee and slide stay as they were).
- **Never into the legs.** Each piece's turn may go in towards the body by at most a touch (`PIECES[kind].inward`); the
  robe's solver keeps the pose it hands over out of the legs, and this keeps it so.
- **No double turns.** The game and the robe tell a new pose from their own by comparing numbers. Before they pose a body
  anew this layer takes its turn off every bone nobody has written since (`Drape.lift`), so neither ever sees it.
- **Cheap.** Built once a body; a frame is a few springs in fixed 1/120 s steps and one quaternion a bone, about twenty
  bones. No draw call, no shader, no material, nothing allocated (test: well under 2,000 bytes a tick).
- **Who.** The player first, then those nearest the camera within 14 m: one body on Low, two on Medium (and Auto on a
  phone), three on High. On Low sleeves and hood are left to the solver. Far levels of detail and the crowd are left alone.
- **Reduce motion**: everything at 0.35 of itself and the flutter at a fifth.

## Checks

```bash
npx vitest run tests/astra-cloth-robe-secondary-motion.vitest.ts
npx vite --port 47581 --strictPort   # freshly started (an edit while it runs leaves the page two copies), then:
PORT=47581 OUT=/tmp/sway node src/features/astra-cloth-robe-secondary-motion/lab/check.cjs   # PART=match,city EL=fire
```
