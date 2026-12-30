# Stone guard footing

A metre-wide guard slab used to touch the paving with only 3–10 cm of rock.
Checking the lowest vertex missed the problem. Measure the cross-section
just above the paving and compare it with the waist.

`shape.ts` extends the lower faces into the ground, adds soil to the buried
edge and preserves the crown. Nine fragments of broken paving form one
repeatable cluster per slab. The pool shares the wall material and adds
at most one draw call while guarding. Low quality and reduced motion keep
the solid slabs and omit the fragments.

`register.ts` finds the game's tagged guard pool during loading. It reads
the matrices just after `GuardWalls.update` so the fragments follow the
actual wall as it turns, rises and falls. This works wherever the game
draws that wall. No wall is added to scenes with their own renderer.
The guard rules and fighter animations are unchanged.

## Checks

- `npx vitest run tests/resolve-conflicts-732.vitest.ts` exercises the real
  guard pool, contact width, overlapping guards, teardown and allocations.
- After `npm run build`, run `node src/features/resolve-conflicts-732/lab/check.cjs`
  to measure all three slabs in a Duel, verify that the fragments render,
  check shader reuse and release the guard. Set `CHROME_PATH` to select an
  installed Chrome and `OUT` to a temporary folder for side, front and
  player views at both phone sizes.
