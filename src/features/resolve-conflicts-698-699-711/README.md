# PRs #698, #699 and #711 on main

Three PRs that were green alone and then conflicted with main after the Dec 30 morning merges. They are brought in here, in
one folder, so that no other file of main is touched. Each part does what its PR did. No button, nothing on the page.

| Part | PR | File |
| --- | --- | --- |
| Broken rock | #698 `blow-rubble` | `rubble.ts`, `rubble-shape.ts`, `lab/rubble-check.cjs`, `lab/rubble.html` |
| Planted cuts | #699 `fighting-reversals` | `reversals.ts` (over `src/features/fighting-reversals/`) |
| Duel pursuit | #711 `duel-pursuit` | `pursuit.ts`, `lab/pursuit-check.cjs` |

`register.ts` mounts them in the order their own folders would have had (blow-rubble, duel-pursuit, fighting-reversals) and
takes them off the other way. The pictures of each PR are on its branch.

## Broken rock

Every blow of Stone's throws chips of rock (`src/features/combat-hit-sparks-debris/`). Each was the same twenty-sided die in one
flat grey, at sizes up to a head's. Now they are broken stone, no two alike.

- **Split faces.** Each stone is a ball with eight flat faces taken off, by its own chance: lumps, flakes and splinters.
- **Skin and split.** The old outside is stained and a little rounded, a fresh split paler and sharp. Blotches and grain fade out
  before they are finer than a pixel, so nothing glitters.
- **Mostly crumbs,** and now and then a stone: 0.5 to 1.2 times the piece's size. A crumb is laid lower, so it does not hang
  over the ground.

Where: Duel, Trial, Trial 2 and the raid on the walkable city, also what is scraped up by somebody Stone drives back. Looks only:
how many pieces fly, where to and how long is not touched. The other elements' pieces keep their shapes.

`DebrisMesh.draw` is wrapped; before a mesh is first drawn `breakUp` puts the text of `rubble-shape.ts` into its shader and gives
it the same die with each side in four. Corners carry both ends of their edge (`aMate`), so rock can be a ball and everything else
stays on the die's own flat sides. Still one draw call and one shader, made behind the loading screen. 80 triangles a piece
instead of 20: at most 7,680 / 15,360 / 25,600 on Low / Medium / High. Nothing runs per frame but one look into a `WeakSet`.
If the shader it changes is ever rewritten, `changed` finds its places gone, the stones stay as they were, and the test fails.

## Planted cuts

`src/features/fighting-reversals` (main) makes a fighter who changes their mind at a fighting pace plant a boot, brake over it
and push off the other way. Its boot was still let go of two frames into the push, most of all from backward to forward: the
hips stayed at running height and the leg could not reach. PR #699:

- **The hips sink** up to 10 cm over that boot (a wrap of `Legs.update`) and come up again once it has left.
- **The reach reckons with them** where `Legs.hold` judges it: `stretched` measures hip to ankle within the pose, so lowered hips
  do not show in it.
- **The boot may stay** 0.26 s after the turn, not 0.2.

As `fighting-reversals` may not be edited from here, `reversals.ts` is that plugin with the PR's changes, and puts main's aside
for as long as it is mounted: main's ends every tick at once when a body spins faster than `REVERSE.spin`, which is set to -1
here and put back on the way out. Each other rule and number is main's own (`rules.ts`, `stride.ts`); only `CUT` is new. The
walk of the Base, starts, stops, quarter turns and the hero of the Base are not touched, to the last bone (the test compares).

## Duel pursuit

Get away from your opponent in a duel and they come after you. They used to forget you once you were 13 m off, run off and
shuttle to and fro on one spot until you went and fetched them. The duel's opponent thinks with the brain of a soldier in a
large battle (`src/game/brain.ts`): it takes on whoever is within 11 m (`engageRange`) and forgets them at 13 m (`leashRange`).

`pursuit.ts` sets the two numbers to the width of the ring for as long as a duel or the Trial is on, and puts them back in every
other mode. Team fights (`arena-team-modes`, 46 m) keep their own; Trial 2, sieges and the practice dummy are not touched. Its
check runs on every mode change, every frame of a duel, and on the first frame of any other mode, as the registry ran
`duel-pursuit` by its name.

## Lessons (for `docs/LESSONS_LEARNED.md`, by the integrator)

- 2026-12-30: the lab hooks `filmLook(true)` with a pinned camera keep the player from striking at all, and a scripted fight then looks as if Punch were broken -> switch both on only for the picture, and try a real key before calling it a bug (`src/features/resolve-conflicts-698-699-711/lab/rubble-check.cjs`).
- 2026-12-30: a planted boot was let go of two frames into the push, for the leg could not reach it: the hips stayed at running height -> let the hips sink with the plant, and take that off yourself where `Legs` judges the reach: its `stretched` measures hip to ankle within the pose, so lowered hips do not show in it (`src/features/resolve-conflicts-698-699-711/reversals.ts`).
- 2026-12-30: a duel's opponent forgot the player at 13 m and shuttled to and fro on one spot for the rest of the round: it thinks with a battle soldier's brain (`BRAIN.leashRange`), whose errands without a foe make no sense in a duel -> watch what the computer does when the player walks away from it, not only up close (`src/features/resolve-conflicts-698-699-711/lab/pursuit-check.cjs`).

## Checks

```bash
npx vitest run tests/resolve-conflicts-698-699-711.vitest.ts
npm run build && node src/features/resolve-conflicts-698-699-711/lab/rubble-check.cjs
npm run build && node src/features/resolve-conflicts-698-699-711/lab/pursuit-check.cjs
npm run build && node src/features/resolve-conflicts-698-699-711/lab/reversals-check.cjs
```

`lab/rubble.html` under `npx vite` shows the same pieces before and now, side by side (`?by=stone&t=0.2&far=1.6`).
