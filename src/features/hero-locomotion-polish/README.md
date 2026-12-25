# hero-locomotion-polish

How the hero stands, walks, runs and stops, finer: in the walkable city and, in every match, on the player's own body.
It is laid over the pose the motion library has just finished (`motion-graph.ts`), the way the ready stances and the
emotes are, so the upright stance, the clips and the planted feet underneath stay the game's own.

| | what is added |
| --- | --- |
| speeding up, slowing down | the trunk goes into the push and back against the brake (3 and 2 degrees at most), and is upright again at a steady speed |
| turning | it leans into the turn (3 degrees at most) while eyes and head stay level |
| hips and shoulders | the hips go with the leg that is ahead (3 degrees), the waist takes it back out of the chest |
| feet | a heel comes down first, the sole rolls flat by the time the body is over it |
| stopping | knees and chest take it up once and are still; planted feet do not move |
| arms | never in the body: see below |

Only while the legs carry the body by themselves (standing, walking, running, starting, stopping, turning, a soft
landing). A blow, an element move, a guard, a dodge or a jump is its clip and nothing else.

## No arm in the body

The trunk is taken as wide and deep, at each height, as the widest of the fifteen exported outfits measured on their
meshes, and wider while a skirt swings after a start or a stop (`TRUNK`). Each frame both arms are judged as they go onto the bones; one that comes nearer than its own thickness
turns outward at the shoulder, then at the elbow, until it is clear, and goes back slowly enough not to pump with the steps. In
the city the library's arms were clear already; at a run in a match they went up to 9 cm into the
robe at the hips.

## Files

- `rules.ts` (pure): every number (`POLISH`) and the rules: lean, bank, hips, heel, `Settle`.
- `clearance.ts` (pure): the trunk and `Clearance`, which keeps the arms out of it.
- `layer.ts`: `LocomotionLayer`, both of them on one body; the legs are solved back onto the feet's places.
- `register.ts`: the plugin. Nobody hands out the body that is being posed, so `MotionDrive.update` / `reset` are wrapped
  while the feature is on and put back when it goes. A base's hero is known by `calm`; in a match everybody is moved the
  same way, so the player's body is the one that stands exactly where the player does.
- `testing.ts`: for the test only: the exported fighters' real skeletons and clips on the real walk.

## Limits

- Only bodies moved by the motion library (every captain since the exported fighters came). The samurai that stands in
  when a fighter's file cannot be had keeps its own gait.
- Foes and allies are left alone, and so are the arms during a blow, a guard or an element move.
- Arms are kept clear, not every fold: the hem of Gale's wide open sleeve hangs against the robe by up to 10 mm at ease,
  with this feature and without it (the wrist is 28 cm out from the middle by then).
- Nothing is drawn: no mesh, light, shader or texture; no page elements.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-locomotion-polish/hero-locomotion-polish.test.ts
```

With `npm run dev` freshly started (the drawn body, with the feature and without it):

```bash
FACTION=flame node src/features/hero-locomotion-polish/lab/check.cjs
```
