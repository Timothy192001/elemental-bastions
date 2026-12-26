# One-player loop and rewards

From the base to a fight and back again, with what it brought. A feature plugin (`AGENTS.md`); CSS prefix `ebhr-`. No button on any HUD.

Most of the loop was there: the vault, upgrades, training, the War Gate, the Arena (2v2 and 3v3 by `arena-team-modes`), pay on the
end screen, and a save with a second copy that repairs it. This closes the gaps:

- **The way home.** Whoever set out from the walkable city comes back to the walkable city, not to a screen over the menu.
- **A report** on coming home, for nine seconds: what the fight brought, and what the base has now. It survives a reload.
  An open dialog comes first: the report waits for it, or steps aside with the time it had left. One from before a new game is dropped.
- **Stone**, from every fight that is fought to its end. It builds **barracks wings** (the base screen, Upgrades): four more army cap each.
- **Army cap** from sieges: each one that is won adds one, at most ten.
- **Defend at the city's War Gate** (the raid on the walls) paid only Coins. Now it pays gold, essence, stone, army cap and Mastery XP, as a base siege that was held does, but moves no trophies.

## What it pays

| Fight | Stone | Army cap |
| --- | --- | --- |
| Arena won | 12, times 1 / 1.5 / 2 for 1v1 / 2v2 / 3v3, times 1 to 2 by difficulty; less for the same over and over | |
| Attack won | 30 for a level 1 base, 1.35 times more a level; half of it by how much was brought down | +1 |
| Defense or raid held | 0.6 of that, by how much still stands (a raid: of the gate) | +1 |
| Lost, but fought to its end | a quarter, by how well it went | |
| Left, or practice | none | |

Wings cost 60, 120, 240, 480 and 960 stone. Every number is in `rules.ts` (`STONE`) and `HOUSING` (`stage2/profile.ts`). They are a first setting: nobody has played them for long.

## Where it is kept

Stone and housing are two fields of the base's own profile (`elemental-bases-progress-v1`, now version 2), not a save of their own. So one
write stores a fight's stone, a new game starts from none, and the second copy and the backup codes have them too. A version 1
profile reads on with none of either; nonsense is held inside the limits field by field. This is all that changed outside this folder: `profile.ts`, and
`campOf` in `rules.ts` (`src/bases/integration/stage2`), whose test also runs this one.

The report waits in `eb_loop_report_v1` (version 1) until it has been shown. `hero` in it says how far the hero was, so that a new game under the
same faction is not told what the last one won.

| File | What |
| --- | --- |
| `register.ts` | the plugin |
| `rules.ts` | pure: pay, wings, what changed |
| `loop.ts` | where a fight set out from, paying it once, the way home; lays itself over `stage2.finish` and `stage2.home`, and takes itself off |
| `save.ts` | changing the profile; the report |
| `page.ts` | the report; the stone cell and the wings on the base's screen |
| `way-back.ts` | lets the city be built a second time after a fight from the War Gate: takes off a scene listener that a visit left behind |

## Limits

- Stone is on the base's screen and in the report, not on the Training Ground's or the War Gate's own screens.
- `way-back.ts` works round `faction-atmosphere` and `base-customization-props`, which let go of `Scene.onBeforeRender` in the wrong order. Mended there, it can go.
- A campaign siege pays through `city-stations` and goes home through `campaign-flow`: no stone.
- Two taps on a wing's Build within 0.45 s are one (`page.ts` `TWICE`). The base screen's own upgrade buttons have no such rest.
- Defenses held while away (`defense-async`) pay gold and essence as before: no stone.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/one-player-loop-rewards/one-player-loop-rewards.test.ts
npm run build && npm start &   # then, for each PART (arena, raid, siege) and SIZE (844x390, 390x844):
PART=arena SIZE=390x844 OUT=<folder> node src/features/one-player-loop-rewards/lab/check.cjs
```
