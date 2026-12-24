# Elemental Bases launch QA (EB 4.10)

Browser checks of the Elemental Bases game at **1280x800** and **844x390** (touch, with a notch's safe areas). Each prints
PASS / FAIL / SKIP lines and takes pictures; the runner sums them up. What a person still has to try: `CHECKLIST.md`.

```bash
npm run build
node tools/shots/elemental-bases/run.cjs                 # everything below, both screens
node tools/shots/elemental-bases/run.cjs walk queue      # only these
node tools/shots/elemental-bases/run.cjs --full          # and every other game mode
```

The default run takes about ten minutes on four cores without a graphics card. `--desktop` or `--phone` for one screen. Env: `JOBS` (checks at a time, 2), `OUT` (`shots/elemental-bases`, which git ignores),
`ROOT` (`dist`). It starts and stops its own servers on free ports. In `OUT`: `summary.md`, `summary.json`, and per screen
and check the pictures and `log.txt`. Exit code 1 if anything failed, crashed, ran out of time or checked nothing.

| Check | What it covers | Where |
| --- | --- | --- |
| `picker` | First launch asks, keys, reload, change in Settings and in a match | `../faction.cjs`, the built game |
| `walk` | All four starter bases walked with real keys or a real thumb: streets, prompts, each building in and out, walls; the Stone hero's elbows | the lab page |
| `buildings` | Training Ground, Blacksmith, Arena, War Gate; one purse; a match under them | `../base-hub.cjs`, the built game |
| `gates` | Every arena door's match and pay; Attack, and Defend in both stances | the lab page |
| `siege-attack` | Fortress Siege: a line taken, a ticket lost, the Throne broken. Base siege rules and HUD | the built game, the lab page |
| `siege-defend` | Last Stand: a wave held, the Heartstone lost. Base siege rules and HUD | the built game, the lab page |
| `queue` | Online 1v1: search, cancel, AI stand-in. The base's queue: rival, quiet, offline, AI base | the source with the real duel server, the lab page |
| `trial2` | Trial 2: buttons, every move, jumps, guard | `../every-mode.cjs`, the built game |
| `mode-<id>` | (`--full`) HUD, movement and guard in the other seven modes | `../every-mode.cjs`, the built game |

**SKIP** means that the module is not in this build. The base siege (`src/bases/siege/core`, `siege/hud`), the base's queue
(`matchmaking/queue`) and its AI bases (`matchmaking/ai-bases`) are still open pull requests; their checks are written
and start by themselves once the folders are there. Until then, siege is covered only by the modes the game has today.

**The lab page** (`lab/`) is a starter base in plain blocks with the real layout, walker, controls, prompt, hub and hero,
because the game has no base to walk about in yet. When it has one, `walk.cjs` should walk that.

## Trial 2 in `every-mode.cjs`

The failure noted in `HANDOFF.md` was the check's own: it expected the open field's rules in a
mode that has two fighters against each other. It was already fixed on `main` (bd55e1a). Run again here on Trial 2:
Earth, Water, Fire and Air on the computer, Earth and Water on the phone, all passed.

One combination still fails: `BENDER=harmonist MODES=trial2`. The game does not offer it (`modes.ts` `normalizeSetup` always
gives Trial 2 a single element), so the script should not ask. It is outside this folder; in `every-mode.cjs`, before the loop:

```js
if (env.BENDER) MODES.splice(0, MODES.length, ...MODES.filter((m) => m !== 'trial2')) // (Trial 2 has no Harmonist)
```

## Wiring

- Add to the `test` script in `package.json`:
  `node --experimental-strip-types --disable-warning=ExperimentalWarning tools/shots/elemental-bases/report.test.ts`
- Optional: `"qa:bases": "node tools/shots/elemental-bases/run.cjs"`.

No new package, nothing in the game's build. Files: `run.cjs` (the list of checks, servers, runner), `report.cjs` (pure:
reads the lines, judges, writes the summary; tested in `report.test.ts`), `common.cjs` (page, pictures, fit on the screen),
`walk.cjs`, `gates.cjs`, `siege.cjs`, `queue.cjs`, `duel-server.ts`, `lab/`.
