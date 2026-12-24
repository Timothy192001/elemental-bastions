# First-time base tour (EB OV-80)

A new player's first minute on foot in their starter base: a small card in the top right corner with four places to walk
up to (Blacksmith, Marketplace, Training Yard, War Gate or rampart stairs), a tick for each, an arrow and the metres to
the next, and **Skip Tour**. Import from `index.ts` only. CSS prefix `ebtt-`. **Nothing in the game uses it yet**: the files that
would were off limits for this step.

![The tour on a computer and on a phone](preview.jpg)

- Standing within 3.2 m of a place for a quarter of a second ticks it; so does using its prompt. Any order counts.
- Only Skip Tour takes a touch. A thumb or a mouse on the rest of the card still walks and looks.
- After the last place the card says so for five seconds and goes. The whole round takes about 30 s at a run.
- Kept in `localStorage` `elemental-bases-tour-v1`: ticks survive a reload, and done or skipped is for good.
- The rampart stairs cannot be climbed yet, so standing at the foot of a front stair is what counts.

## Wiring

**The base already has a guide** (`src/bases/onboarding/`, wired in `integration/stage4/stage4.ts`): a hint at the top that asks
for much the same places. Show one, not both. To put the tour in its place and keep the guide's practice siege, in the
`walk` object of `stage4.ts`:

```ts
import { createOnboardingTour, type OnboardingTour } from '../../city-expansion/tutorial-onboarding-tour/index.ts'
let tour: OnboardingTour | null = null

// begin(root, layout), after the guide is made and perhaps restarted:
//   (someone who has finished or skipped the old guide is not new)
if (guide.active) tour = createOnboardingTour({ layout, parent: root, reduceMotion: () => !!host?.reduceMotion() })
if (guideAgain) tour?.restart()          // before `guideAgain = false`
// step:   tour?.update(dt, at)          instead of guide?.update(dt, at)
// used:   tour?.used(zone)              instead of guide?.used(zone)
// end():  tour?.destroy(); tour = null
```

`guide.practiceFirst()` at the War Gate should work without the guide's `update` (read from its code, not tried). The guide's `N` key then has no button to press.

- Do not call `update` while a building's screen is open (the city does not).
- The card sits 56 px under the top edge, below the city's buttons. With another strip there (the economy HUD, PR 182), set
  `--ebtt-top` on the parent, e.g. `92px`.
- A controller has no way to Skip Tour; the card is never in its way.

## Files and checks

| File | What |
| --- | --- |
| `onboardingSteps.ts` | Pure: the steps, where they are, what counts as a visit, the arrow's angle, what is stored |
| `onboardingToastHud.ts` | The card and its CSS |
| `onboardingTour.ts` | Joins them: `createOnboardingTour` |
| `lab/` | Dev page (the game's own city with the tour) and page check, not in the build |

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/tutorial-onboarding-tour/onboarding-tour.test.ts
node src/bases/city-expansion/tutorial-onboarding-tour/lab/check.cjs   # with `npm run dev`; about a minute
```

`package.json` was off limits, so the test is not in `npm test` yet. By eye: `npm run dev`, then
`/src/bases/city-expansion/tutorial-onboarding-tour/lab/?faction=tide`.
