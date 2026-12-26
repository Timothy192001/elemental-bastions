# Hero impact weight

The player's own hero has weight. In the walkable city each boot that comes down is heard on what it came down on (earth,
stone, wood) and raises a breath of dust; there and in every match the knees give a little after a landing and after a
heavy charged move. No buttons, no page elements, nothing stored.

| File | What |
| --- | --- |
| `rules.ts` | pure: every number (`WEIGHT`), when a boot comes down (`Boot`), a landing (`Fall`), the give (`Settle`) |
| `settle.ts` | pure: lays the give over a pose; the boots stay where they are |
| `ground.ts` | pure: what lies underfoot in a base's three yards (`CityGround`) |
| `sound.ts` | the steps' and landings' sounds |
| `dust.ts` | the dust |
| `city.ts` | one hero's boots in the city |
| `register.ts` | the plugin |
| `lab/check.cjs` | the check in the running game |

## Where what happens

| | Steps: sound and dust | Landing | Heavy charged release |
| --- | --- | --- | --- |
| Outpost, Giant City | yes | nobody jumps there | no throws there |
| Defend (the walls) | yes | sound, dust, give | thump, dust, give |
| Matches | the game's own (`foot-kick*.ts`, `footsteps.ts`), untouched | the game's own, and the give | the game's own shock, and the give |

Matches have had steps, dust and landing sounds all along; a second set would only double them.

- **Ground.** Read from the base's plan, never a ray. The outpost's yard is earth until the Citadel paves it
  (`open-starter-courtyard`, asked for by its path; without that folder the city's own streets count). Wood is the timber
  stairs of the walls. Boards give no dust, and paving none at a walk.
- **Sound.** `step-dirt`, `step-stone`, `step-wood`, `land-soft`, `land-heavy` of the game's own pack; only those are made.
  They follow the Effects slider and the Sound button.
- **Dust.** The match field's own pool: one draw call, nothing while nothing is up, compiled in the loading screen.
- **Give.** 1 to 4 cm at the hips for about half a second. A release gives from the charge that hold-charge calls a heavy
  one, and only once that feature's slam has let go of the body. Reduce Motion halves it. It is
  for a hero who stands: from a slow walk on it fades (`WEIGHT.settle.stride`), and the stride has the legs to itself.

## How it joins the game

No hook hands out bodies, so `MotionDrive.update`, `BaseHero.update` and `.dispose` are wrapped while the plugin is mounted
and put back when it goes. In a match the player's body is the one that stands exactly where `ctx.player()` is; no other
fighter is touched. Anything that throws switches its own half off with one line in the console.

## Limits

- Other people in the city make no steps.
- Bodies without the motion library (the older figures) have no give.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-impact-weight/hero-impact-weight.test.ts
```

```bash
FACTION=gale OUT=/tmp/weight node src/features/hero-impact-weight/lab/check.cjs
```

```bash
WHERE=match MODE=duel node src/features/hero-impact-weight/lab/check.cjs
```
