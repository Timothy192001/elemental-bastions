# Steady siege banner frame

Main's shared budget test `tests/siege-woven-banners.vitest.ts > in a siege > costs nearly no memory a frame` (limit 600 bytes)
read 35 bytes a frame on most CI runs and 642 on some (PR #848, PR #850). The banners' frame (`stir` in
`siege-woven-banners/register.ts`) allocated nothing once V8 had compiled all of it, and the test failed only when that had not
happened yet.

**The shared test is not green until the integrator applies `siege-woven-banners.patch`.** That test imports
`siege-woven-banners/register.ts` itself and loads no other plugin, so nothing in this folder can change its number, and this
task may edit only this folder. The patch (to `siege-woven-banners/register.ts`, one line of its `rules.ts` and its README)
is the repair; apply it with `git apply src/features/main-ci-budget-tests-green-4/siege-woven-banners.patch`. `steady.ts` is
the same frame, working on banners the unchanged feature hangs, so that it can be checked and measured here. The game does
not load it, and the plugin does nothing at run time. Once the patch is in, `steady.ts` and `fall-probe.ts` can point at the
feature's own `stir` again.

## What went wrong

Traced on Node 22.24 (`--trace-opt --trace-deopt`, and heap sampling with collected objects included). Node 22 has no Maglev,
so until TurboFan has compiled a function, every number it makes is a new 16-byte object.

1. **Callees compiled late.** `mesh.rotation.set(...)` ran three's `onRotationChange` → `Quaternion.setFromEuler`, and `fallAt`
   was not always inlined. A function called once a frame reaches TurboFan thousands of frames after the four-banner loop
   that calls it. Until then the frame cost about 550 bytes (Euler step) or about 900 (`fallAt`).
2. **Code first run mid-measurement.** `fallAt`'s `late > 0 ? … : 0` (the cloth sinking into the ground) runs first about ten
   seconds into a fall, which is inside the test's measured runs. The compiled frame was thrown away there ("insufficient type
   feedback"), and the rest ran at about 1,250 bytes. A branch-free `Math.max(0, late) / FALL.sink` deopted too ("lost
   precision"), because that division sees the whole number 0 for ten seconds. Stores and calls run once per fall (`fell = 0`)
   and a `||` whose right side is asked first on landing did the same.
3. **A race the test cannot win every time.** TurboFan compiles `stir` on another thread in 4–15 ms. The test measures
   about 10 ms of frames after `stir` is marked for compiling, so on a busy machine every run may be measured uncompiled.
   The old frame cost 2,579 bytes uncompiled.

## The repair (`siege-woven-banners.patch`, and `steady.ts`)

- `stir` works out `fallAt`'s pose itself, sum for sum, and writes the falling banner's matrix as `Object3D.updateMatrix`
  would compose it (YXZ, scale 1). The wall banners hang with `matrixAutoUpdate = false` from the start, with their still
  matrix written once behind the loading screen.
- It works out only what moves: the turn and reach while the cloth swings over (`k` changes), and the height while it drops or
  sinks. Its landing time and resting height are worked out once when it is hung.
- No branch, store, call or comparison in `stir` is first taken seconds into a fall. `fallAt`'s sinking is branch-free and
  divides first (`Math.max(0, late / FALL.sink)`), with the same values to the last bit.
- The wall's wear is worked out again only when its strength or its fire changes, and the gaps are walked by index (no
  iterator object).

The look is the same: the same place and matrix as three composes from `fallAt`'s pose, to 1e-12, at every frame.

## Numbers (Node 22.24, this box, the shared test's own measure)

| | before | after |
| --- | --- | --- |
| compiled | 35 bytes a frame (the measuring's own `process.memoryUsage()`, about 3.5 KB a call over 100 frames) | 19 |
| never compiled (`--no-opt`) | 2,579 | 291 |
| outside Vitest, 12–14 runs | medians 35, 579, 579, 1,491 … (last nine runs 1,251) | 19 or about 300, never higher |

## Checks

`tests/main-ci-budget-tests-green-4.vitest.ts`:
- The patch still applies to `siege-woven-banners` (or is already in), and every sum of the frame it adds is in `steady.ts`.
- `steady.ts`'s `stir`: its place and matrix equal three's own compose of `fallAt`'s pose at every frame of a fall; the standing banners stay put.
- The branch-free drop (`dropAt`, the patch's `fallAt`) is bit-identical to `fallAt` on main.
- Wear changes with the wall and only then.
- `fall-probe.ts`, in a Node of its own with `--trace-deopt`, runs a whole fall of `steady.ts`'s frame at 600 and at 60 frames a
  second, and no line may say `stir`, `fallAt` or `open` was deoptimized. The old code fails this.
- `fall-probe.ts cold` with `--no-opt` runs the shared test's measure on a frame that is never compiled, which must stay under
  450 bytes. `fall-probe.ts cold old` measures main's frame the same way: 2,579.

On this box, 2026-12-31: the shared test on main failed 1 run in 3 (642.56 bytes, as on CI); on main with the patch applied it
passed 5 runs in 5. `tests/siege-wall-stairs.vitest.ts` fails on main too (3,076 against 1,500): that is the wall-stairs frame,
repaired separately by the `main-ci-budget-tests-green-3` patch for `siege.ts`, and not touched here.
