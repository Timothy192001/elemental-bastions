# Arena combat balance

Makes the Arena and the Duel (mode `duel`: 1v1, 2v2 and 3v3) a matter of timing and choice. No buttons, nothing that stays on
the page, no other mode touched, no edit to any game file. Every number is in `rules.ts`.

## The computer's fighters (`foes.ts`)

- **Energy.** 100, back at 13 a second after a pause of 0.7 s. A run of blows costs 5 a blow, a throw 16, a heavy 20, a wall or
  grip 22, a great move 28; a parried blow costs its maker 24. Empty they are WINDED: no attack at all until 42 are back.
- **Wind-up and recovery.** One on one the Duel's own pace (`duel-pace.ts`) shows every attack and rests after it. The
  fighters of a team fight had none of that: now they have an opening grace of 1.6 s, a glint 0.36-0.65 s (by enemy skill)
  before an element move, a first blow drawn back 0.16 s longer, a rest of 0.7-1.15 s after a move, 2.6-5 s from one element
  move to the next, and 8 s from one charge across the ring to the next. A blow that stuns them while the glint shows breaks the move.
- **In turn.** In a team fight one fighter of a side shows an element move at a time: the next glint comes 0.9 s later at the
  earliest, and goes to whoever has waited longest. No wall is put up in the opening grace.
- **Not the same again.** The same move on end does 100, 80, 62, then 50% of its damage and takes 1, 1.2, 1.5, 1.8 times as long
  to get over, for 7 s. The kind of move used last (great move, or wall / grip / boon) stays shut for 5.5 s and another opens.
- **Teams.** Every fighter has a duellist's health, as the player has, and each element its own strength (`TEAM_POWER`).

It works by holding the waits each fighter already counts down; what they do with a chance is the game's own brain's choice.

## The player (`register.ts`)

- **Flow.** Three links, 0.18-2.2 s apart, the last one an element move: blow, blow, move; parry, blow, move; three different
  moves. The closing move hits 22% harder, with a hold, the element's finishing sound and FLOW. A clean hit taken costs a link.
- **Answer.** An element move that lands within 2 s after a parry hits 20% harder (ANSWER). A melee attacker who was parried
  also loses energy.
- **Charge on the beat.** A chime marks the full charge. Let go within 0.3 s of it: 14% harder (PERFECT CHARGE). Its tick is 35 ms, so
  that the blow which follows still gets a hold of its own.
- **The same rule on repeats** holds for the player's element moves (STALE from the third on end).

## The first picture

The intro set the camera down 2 m to the side of its place and it slid there in 0.15 s. Now it glides there in 1.1 s, during
the count.

## Checks

- `node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/arena-combat-balance/arena-combat-balance.test.ts`
- `tests/combat-feel-fairness.vitest.ts` runs it in `npm test`, and checks the grace and the turns.
- `lab/check.cjs` against a fresh `npm run dev`: `PART=ai` (who does what, how often, and SHARE: the health each side takes),
  `PART=start` (camera, places and first blood, frame by frame); `N`, `SIDE`, `FOE`, `LEVEL`, `SECONDS`, `SIZE`, `OUT`.
- One on one in the built game: `src/features/duel-balance-win-loss/lab/fairness.cjs`.
