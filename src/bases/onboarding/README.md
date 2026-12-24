# Base onboarding (EB 4.7)

Guides a new player through their first minutes: choose a faction, walk, visit the Marketplace, Training Ground,
Blacksmith and Arena, go to the War Gate, then a practice siege with four orders (Shield March, Focus Turrets, Attack Wall, Follow
Hero). Import from `index.ts`. No new package.

- One hint at the top, and a marker on the place to go (at the screen's edge, with an arrow, when it is out of view).
- Steps finish by being done. **Next** (`N`) passes one, **Skip guide** ends it all. Places visited early are not asked for again.
- The practice siege opens by itself after the War Gate's screen is closed. Nothing in it can be lost; a wrong order says why.
- Kept in `localStorage` `elemental-bases-onboarding-v1`; a reload goes on at the same step.
- A place with no prompt in `points` is left out, so nobody is sent to nothing.

## Wiring

`lab/lab.ts` is the whole of it, running. In short:

```ts
const points = guidePoints(layout)              // also the BaseWalker's points; unlike `buildingPoints` it has the market
const guide = createBaseGuide({ points, faction: () => loadBasesSave().faction, openFactionPicker, onPractice: (open) => controls.enable(!open) })
// BaseWalker onInteract:  guide.used(zone)     (as well as hub.open(zone))
// hub onAttack:           if (!guide.practiceFirst()) startSiege()
// each frame of walking, after placeWalker:  guide.update(dt, { x, z, groundY, camera })
// into a match and back:  guide.show(false) / guide.show(true)
```

- Do not call `update` while a building's screen or the picker is open.
- Add `guide.practiceOpen` to `overlayOpen()`: a controller then moves about its buttons.
- Settings can offer it again: `guide.restart()`.
- There is no base to walk in the game yet, so until there is one this can only be seen in the lab.

## Taken from other steps

- Pull request 45 (the controls guide) is not merged, so nothing is imported from it. Its ways are kept: `[X]` drawn as a key,
  the touch rule, Next and Skip, storage that may fail. It teaches the fight's controls and this the base; they use different keys and CSS.
- Neither are the Shield March (3.8), attack commands (3.10) and siege HUD (3.22). `practice.ts` is a small teaching
  board, not their rules: it uses their names for the orders and the HUD's `O` and Enter in its last line (`LAST` in
  `practice-ui.ts`). Check those when they are merged.

## Files

`steps.ts` (words, rules, storage format), `marker.ts` (where the marker goes) and `practice.ts` (practice siege) are pure.
`guide.ts` and `practice-ui.ts` are the page, `styles.ts` the CSS (`ebgd-`; hint z-index 20, practice 40).

## Test

Add to the `test` script in `package.json`:

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/onboarding/onboarding.test.ts
```

With `npm run dev`: `node src/bases/onboarding/lab/check.cjs` plays all of it by touch at 844x390 and by keys at 1280x800 (about 30 s).
