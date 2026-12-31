# damage-on-the-body

A damage number stays over the fighter it is about. It was pinned to the spot on the map where the blow landed. In a sprint
(9.8 m/s) that spot is nearly nine metres behind you by the time the number is gone, so your own numbers hung over empty ground,
over the stands, or over somebody else.

![0.4 s after a blow: before (left) and now](preview.jpg)

- `rules.ts` (pure): whose a number is (the nearest body, or the player's own for a red one), how high it stands.
- `register.ts`: hears of every full body's place through `MotionDrive.follow`, and moves the numbers' places in `CombatText`
  before the game puts them on the page.
- What a number says, its colour, its rise and how long it shows are the game's own.
- Two numbers within 0.45 s over one fighter stand side by side: they used to be kept apart by the running alone.
- A soldier of a siege's crowd, a wall or a turret is no full body: their numbers stay where the blow landed, as before.
- A body that is no longer drawn, or is put somewhere else, leaves its number where it was.
- `lab/check.cjs`: the built game. The hero is struck in a sprint, the opponent is struck and thrown.

It wraps `damage`, `update` and `clear` of `CombatText` and `follow` of `MotionDrive`, and writes `wx`, `wy`, `wz` and `ox` of the
numbers' `slots`; `tests/damage-on-the-body.vitest.ts` fails if they change.
