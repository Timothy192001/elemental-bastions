# siege-upright-opening

The walk-up that opens every siege (`src/bases/siege/cutscene`) on an upright phone: a tall picture between two slim bars. Before,
the film's wide 2.39:1 frame was kept there too, so four fifths of the screen were black and the strip that was left cut the
commander off at the neck.

![Defend on an upright phone, before (top) and now](preview.jpg)

| 390x844, built game, Defend | Before | Now |
| --- | --- | --- |
| Height of the screen with a picture on it | 19% | 82% |
| Commander's face in the picture, at the 4 moments looked at | 0 of 4 | 4 of 4 |
| Title | partly on the black bar | on the picture |

- **Who:** Attack and Defend, whenever the screen is higher than it is wide, also when a phone is turned while the scene plays.
- **A wide screen keeps the film to the last number**, and so does the last shot, which glides into the game's own camera: tested.
- Same length, same sounds, same Skip. No button, nothing on the HUD.

| File | |
| --- | --- |
| `rules.ts` | how much each shot shows from edge to edge, the lens that takes, the page's CSS (pure) |
| `register.ts` | wraps `SiegeCutscene.film`: the film sets its camera, this sets the lens and steps nearer to the ranks |
| `lab/check.cjs` | PASS / FAIL in the built game, and pictures |

`film` and `lens` are private to the scene; the test fails if they are renamed. No CSS class of its own: it sets the scene's
`--ebsw-bar` and the size of its title.

**Beside `siege-bf-intro-flyover`** (PR #650), which gives the attacker a new flight: that one puts its own `film` on the scene and so
goes first in Attack; both ask for bars of the same height. Defend is this one's either way.

Test: `tests/siege-upright-opening.vitest.ts`.
