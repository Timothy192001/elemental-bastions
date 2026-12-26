# First minutes on a phone

What a brand-new player meets between "New game" and their first return to the base. A plugin (`register.ts`); it adds no
button, and once a player has moved, nothing of it is on the page.

| What | How |
| --- | --- |
| **Where the thumbs go** (`rules.ts`, `thumbs.ts`) | The base's guide says "left thumb walks", but nothing shows where, and the first match shows no stick at all. Two rings (one in a fight) stand where the thumbs go. They fade in 0.45 s once the player has walked 1.5 m (1.2 m in a fight) with their own thumb, and do not come back. Untouched, they go after 12 s and come again at the next visit, three times in all. They step aside while anything lies over the field. Every touch goes through them. |
| **One thing at a time** (`guide-aside.ts`) | The guide's words and marker lay over a sheet opened in the base (Daily Quests, the Daily Stall, the tavern), on every screen. They stand aside while one is open. |
| **The base always opens again** (`way-back.ts`) | See below. |

The rings are for touch screens only (`pointer: coarse`), the way back for everybody.

## Stuck states it cures

Each lasted until the page was reloaded.

1. **"‹ Leave" while the base is still loading: it never opened again** ("Maximum call stack size exceeded"). Several
   features listen to `Scene.onBeforeRender` while the base is shown, one wrapped round the other. The one that lets go
   first is put back afterwards by one that had wrapped it; on the next visit it then wraps itself.
2. The same after the phone took the base's picture away (its WebGL context) while a building's screen was open.
3. The picture lost under the War Gate's question: the gate waited for its answer and never opened again.

`DrawHooks` looks at the hook in the first frame after a visit. The one that was put up as the base opened is taken off.
One that was wrapped round it stays, since its owner counts on being called there next time (else City Decorations would
be dead for the rest of the session), but it can no longer come round to itself. The test goes through all 64 ways of ending
three visits, with the features' real listeners, and fails if the cure is ever not needed any more.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/mobile-first-run-polish/mobile-first-run-polish.test.ts
npm run build && node src/features/mobile-first-run-polish/lab/first-run.cjs   # PART=hint,fight,siege,loop,leave,lost SIZE=390x844 JOBS=2 OUT=<folder>
```

The lab begins with an empty phone and plays with fingers: `loop` is Base, Arena, a first soldier, Attack, Defend and back
into the base. (`mobile-playtest-smoke` plays the same doors as a returning player and holds them to budgets.)

## Limits

- **It makes nothing load faster.** What the phone fetches before the menu (about 27 MB) and on the first way into the base
  (about 26 MB) is the game's own. Sending for the chosen hero (6 MB) while the player still reads the faction cards was
  tried and taken out: at 12 Mbit/s it gained nothing (27.4 s against 27.0 s from "Choose" to the base), at 4 Mbit/s it
  was slower (41 s against 30 s), for it competes with what is on its way already. (One run each, software renderer.)
- The lab ends its matches by a hook; it does not ask whether they can be won. Chromium only: no real phone, no Safari.

Storage: `eb_first_run_v1` (how often each hint was up). CSS prefix `ebfr-`.

## For whoever merges

One line in `package.json`, at the end of `test`:

```
&& node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/mobile-first-run-polish/mobile-first-run-polish.test.ts
```
