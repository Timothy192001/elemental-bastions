# Siege commanders (EB 3.21)

The computer's attacker and defender: for AI bases, and for a player's own base while they are away. Pure rules: no DOM,
no Three, seeded. Import from `index.ts`. No new package. Nothing in the game uses it yet.

- **`AttackCommander`** plays each lane through in its head (`forecast`): straight in, under Shield March, or turrets
  first. It gives the best one as a player's order, changes over only for something clearly better, and gives up a plan
  that gets nowhere for 12 s. At the wall it waits for most of the army, then breaches; some squads hold off the guards.
- **`DefendCommander`** picks the stance (Forward Sally only when its guards are a match), arms traps on the likeliest
  lanes, keeps half of the guards in the yard until the attackers show themselves, then sends them where most is missing,
  and points the turrets at the most dangerous squad: channeling, close, weakened, unshielded.
- **Difficulty** (`aiSkill(trophies)`, 0 to 4000) changes how often they look, how far off their estimates are and how
  much they mind the finer points. It never changes damage or health.

## Wiring

Keep one `SiegeView`, update it in place each tick, and pass it to both:

```ts
const attacker = new AttackCommander({
  issue: (r) => issueCommand(commander, scene, r),        // siege/commands (EB 3.10), fits as it is
  breach: (squad, section) => startOrStopBreach(squad, section),
}, { trophies, seed })
const defender = new DefendCommander({
  deploy: (squad, post, out) => sendGuards(squad, post, out), // post: a lane's id, YARD or CITADEL
  focus: (squad) => { turretFocus = squad },
}, { trophies, seed })
const plan = defender.prepare(view, field.traps, trapsToArm, playersStance) // before the siege; stance may be left out
// each tick
attacker.step(dt, view); defender.step(dt, view)
```

- Player away: only the defender, with the player's trophies and chosen stance. AI base: the same with the base's own.
- With the siege field (3.3): `lane` is `laneAt(...)`, `left` is the wall's `faceZ` less the squad's `z`, and a turret's
  `lanes` are those whose road it can hit.
- `view.rules` holds the siege's own numbers (Shield March's speed and cover and so on): fill it from the modules that
  own them. For the attacker leave out traps it has not seen.
- A breach that cannot start yet needs no answer: leave the squad's `breaching` false and it is asked again.
- **Missing elsewhere:** the turrets of 3.4 choose their own target (`pickTarget`); `focus` needs a preferred squad there.

## Test

`src/bases/siege/ai/ai.test.ts`, to be added to the `test` script in `package.json`. About 4 s: single decisions, then
720 whole sieges, AI against AI, in `sim.ts` (a small siege for the test only, on 3.1's numbers). Measured there, share
of sieges the attacker wins (`VERBOSE=1` prints it):

| Attacker / defender | 0 | 2000 | 4000 |
| --- | --- | --- | --- |
| 0 | 57% | 29% | 20% |
| 2000 | 62% | 38% | 38% |
| 4000 | 89% | 72% | 65% |
