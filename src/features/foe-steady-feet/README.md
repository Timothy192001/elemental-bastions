# An opponent's steady feet

Walk round your opponent, or drift away from them, and they twitched: knees jerking, hips shaking, "about to run" and
"standing" up to twenty times a second. Now they walk after you.

![Eight frames of an opponent while you walk round them, before (top) and now: the back leg used to jump from one frame to the next](preview.jpg)

**Why it was so.** The match moves a computer's fighter at full pace while you are outside their reach, and not at all while
you are inside it. If you move along that line slowly, that comes to 5 cm at a run, nothing, 5 cm at a run, nothing ... and the
legs began a new run with each of them.

**What this does.** The body is drawn a little beside where the rules have the fighter (mostly under 5 cm, never more than about
15), on the same way evened out, and the legs are told of that even way. As soon as the fighter really sets off, or a blow, a
guard, a dodge or a fall takes over, the body is where the fighter is again within a tenth of a second.

- **Who:** opponents, team mates and other full fighters, in every match mode. Not your own fighter, not the hero of the walkable
  base (1.60 m/s), not the soldiers of a crowd.
- **Looks only.** Where they stand by the rules, how fast they get there, reach, damage and what they decide are untouched. No
  buttons, nothing on the page.

| File | |
| --- | --- |
| `rules.ts` | when a way is made of nudges, and the even one (pure, in place) |
| `register.ts` | hands the even way to the body (`MotionDrive.follow`) and draws it there (`MotionBody.update`) |
| `lab/check.cjs` | the drawn bones in the built game, a film strip, and the page |

Built game, a duel, about a minute on foot for each opponent, the player walking round them and standing:

| Opponent | Changes of what the legs do, a second | Knee jerks over 25 cm in a frame |
| --- | --- | --- |
| Flame | 6.5, now 0.9 | 127 in 65 s, now 11 in 53 s |
| Tide | 4.4, now 1.1 | 57 in 52 s, now 11 in 44 s |
| Stone | 5.1, now 1.2 | 119 in 47 s, now 33 in 48 s |
| Gale | 3.0, now 0.9 | 49 in 57 s, now 33 in 55 s |

Some of what is left was there in other ways of going too (a stop that turns into a run again). How often the nudges come is luck,
so a short run of the check says little.

Things to know before changing it:

- There are two kinds: nudges out of standing, and, when you go faster (about 2 m/s), pushing and braking in turns without ever
  standing. The second is told by how often they push off again (`push`, `fade`, `often`).
- The even way is told as a small wish (`wish: 0.25`). With a full one the body lunges into a run's start for a 40 cm walk.

Tests: `tests/foe-steady-feet.vitest.ts`. In the built game: `npm run build && node src/features/foe-steady-feet/lab/check.cjs`
(`OUT=<folder>` for pictures).
