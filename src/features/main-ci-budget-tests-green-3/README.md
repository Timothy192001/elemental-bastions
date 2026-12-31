# Lean wall-stairs tick

A repair with nothing to see. The garrison on the siege wall stairs (`src/features/siege-wall-stairs`) still walks, climbs and stands exactly where it did. The only change is that its tick now leaves next to nothing for the garbage collector, whatever the engine has done to the code at the time.

## What was wrong

`tests/siege-wall-stairs.vitest.ts > leaves next to nothing behind a tick` failed on CI for many unrelated PRs. The readings were 1785, 2061, 2299, 2861, 3439, 4421 and 4545 bytes a tick, against a limit of 1500. The spread comes from the engine, not from a fixed leak:

- `WallStairs.step` reads the siege's shot events (`aim`). Thrown-shot events are built with an object spread, so their shapes are transition maps that die as soon as no shot is in flight.
- V8 folds `aim` into the optimized `step` and keeps those shapes in it weakly. The `gc()` the test runs before each row kills them, and the optimized `step` is thrown away ("weak objects" deopt).
- Each 400-tick row takes only a few milliseconds, and the concurrent recompile takes 15–25 ms. Rows therefore run unoptimized, boxing every number the tick works out: about 4.4 KB a tick for fifteen men, against about 0.3 KB optimized.
- The 7-row median lands on fast or slow rows depending on the runner's timing.

## What this does

`lean-stairs.ts` keeps the same arithmetic in the same order, laid out so that no tier of the engine boxes anything:

- `step` only counts and calls. It walks the bands with `Map.forEach`, so there is no iterator, and it reckons no number of its own. A deoptimized `step` therefore costs nothing.
- The work per man happens in `band`, `tend`, `move`, `settle` and `fall`, the crowding in `elbows`, and the shot events in `aim`. Each keeps its own optimized code, and none of them except `aim` sees an event shape.
- Numbers pass from method to method through a fixed `Float64Array` (seconds, heading, pace, spot), never as arguments or return values. A call the engine does not inline still boxes nothing.
- All loops use indexes, with no array iterators.

`register.ts` installs these methods on `WallStairs.prototype` at mount and restores the originals on cleanup. In the running game every siege's garrison uses the lean tick.

## Numbers (Node 22.24, the shared test's own measurement: flame against stone, 600 warm ticks, 7 rows of 400)

| | median bytes a tick | rows |
| --- | --- | --- |
| old tick, five runs | 762, 1157, 1375, 1550, 2065 | rows of 4,400–5,000 in every run |
| lean tick, five runs | 522 every time | 522–684 while the stairs' own `onward` (rules.ts) is still warming up, then 65–89 |
| steady state, heap sampling | 305 old, 65 lean | |
| `tests/siege-wall-stairs.vitest.ts` itself, under vitest | **1773.36** on main, **74.94** with the patch (all 13 tests pass) | |

Under vitest the lean rows read 65 to 650 bytes. The higher rows come from the stairs' own `onward` helper (rules.ts) running unoptimized for a while. There are no more rows of 4 KB and up.

The lean tick puts every defender in the same place as the old one, bit for bit, on every tick of whole sieges. See `tests/main-ci-budget-tests-green-3.vitest.ts`.

## For the integrator: the shared test

The shared test imports `siege.ts` itself and never loads this plugin, so the plugin cannot change its reading. To make main green, apply `siege-wall-stairs.patch`:

```bash
git apply src/features/main-ci-budget-tests-green-3/siege-wall-stairs.patch
```

The patch gives `WallStairs` these same methods. Once it is in, `installLeanStairs()` sees that the prototype already has `tend` and does nothing; this folder can then be deleted. If `siege.ts` has changed in the meantime, rebuild the patch: put the methods of `LEAN` from `lean-stairs.ts` into the class (drop the `this: Stairs` parameters, make all but `step` private, and replace `wrap` with the `K` scratch array).

No test command, CSS prefix or service worker `VERSION` change is needed. Running `npx vitest run tests/main-ci-budget-tests-green-3.vitest.ts` is enough.
