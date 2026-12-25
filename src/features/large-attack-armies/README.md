# Large attack armies

When the player attacks an enemy base (War Gate, "Attack"), a large army marches with them: 20 soldiers more than the squads
that fight, spread over some 70 m from flank to flank, and up to 60 over some 100 m. No button and nothing else on the page.

| | |
| --- | --- |
| **How many** | 20 to begin with; more for each own soldier past 30, each tier of the attacked base (two levels) and each reserve that comes up; never more than 60 (`armySize`) |
| **Order** | groups of five, three in front and two in the gaps, 3 m and more between them: a line ahead of the squads, both flanks, then a second line. The rows close up before the wall |
| **On the way** | at the camp they stand in the open ground before the hero, for the ridges there hide the flanks; over the first 14 m of the march the line opens to its full width. They keep the squads' pace, halt before a sally and strike at it, and make room for the hero and the squads |
| **Losses** | the army thins as the real one does: with half of it gone, half of these are gone. Late ones run up from the back |
| **After the breach** | 20 storm in behind the squads, the rest hold the field |

**They are seen, not reckoned with.** They deal no damage, take none, draw no fire and do not count on the HUD or in the
rewards, so a siege is exactly as hard as before; the test plays the same siege with and without them and compares. The four
squads of six that fight, their orders and their numbers are untouched. Defending is as it was.

## What it costs

- **Drawing:** they go through the siege's own crowd (`src/game/crowd.ts`: one `InstancedMesh` a part, clips in a texture),
  in the element the squads wear: no mesh, material, shader or light of their own. The siege's near band
  (`src/bases/perf`) counts them, so on a phone only the nearest soldiers are in full detail, however many march.
- **Thinking:** everybody moves each tick, a sixth of them decides; far from the hero half as often.
- **Memory:** all made at the start; numbers live in typed arrays. About 0.02 ms and 23 bytes a tick for all 60 on the build machine,
  where the match itself takes some 127 KB. Budgets: `BUDGET` in the test.

## Files

`register.ts` the plugin · `formation.ts` pure: how many, who stands where (`ARMY`) · `army.ts` pure: one siege's army
(`TICK`) · `lab/check.cjs` the built game

The siege asks for it by `joinSieges` (`src/bases/integration/stage3/followers.ts`), before the walk-up, so the army is in
that too; the siege steps and draws it with its own clock (pause and slow motion hold).

## Checks

```bash
node --expose-gc --experimental-strip-types --disable-warning=ExperimentalWarning src/features/large-attack-armies/large-attack-armies.test.ts
npm run build && OUT=/tmp/pics node src/features/large-attack-armies/lab/check.cjs   # SIZE=390x844, BIG=1 for 60, ROOT=<other build> to compare
```

The test is not in `npm test` yet: `package.json` is not this folder's to edit (`AGENTS.md`). Frame rates on a real phone have
not been measured.
