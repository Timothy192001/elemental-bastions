# Realistic AI characters

The people the computer plays share what makes the main hero look real. A feature plugin (`AGENTS.md`): the registry finds
`register.ts`, and nothing outside this folder was changed for it. Nothing on the page: no button, no CSS prefix, nothing stored.

![Defend, before and with the feature](preview.jpg)

| Who | What they had | What they have |
| --- | --- | --- |
| Soldiers of the city's Defend: garrison and raiders | figures of cylinders and balls, no face | the hero's body: his skin, eyes, hair, hands, robe, and the game's armour; spear and shield, bow, staff |
| Duel, Trial and Trial 2: the foe and allies | the fighter's own body, without what the hero features add | skin with blood under it, robes that fold and swing, a living face, hands, weight in the run, breath |
| Other matches: the nearest captains | the same | face, breath, gait and the robe's swing (no shader is made in the middle of a battle) |
| Townsfolk, vendors, smith, recruits, gate guards | - | already done by `hero-grade-npcs`; not touched |
| Soldiers of a match's crowd, the horde | - | already made from the fighters' bodies (`crowd.ts`); not touched |

## Levels of detail

`rules.ts` has every number.

**Soldiers at the walls** come in three bands, by how near the camera they are and how many are nearer:

| Band | What | Triangles | Low | Medium | High |
| --- | --- | --- | --- | --- | --- |
| 0 | the hero's whole shape | under 32,000 | 2 within 6.5 m | 3 within 8.5 m | 5 within 11 m |
| 1 | a light one | under 8,500 | 6 within 15 m | 10 within 20 m | 14 within 26 m |
| 2 | his silhouette, for everybody else | at most 1,300 | | | |

Slack at the borders keeps anybody from flickering between two. Whoever is out of sight is not drawn, and far ones take their
steps every second or third frame. A side of a raid is one material, one program and at most nine draw calls.

**Fighters of a match**: the nearest 1 / 2 / 4 (Low / Medium / High) within 10 / 14 / 20 m; in a duel, wherever they stand.
Threads and folds in the cloth are left out on Low.

## How it works

- `walls.ts` meets a raid where it takes its steps (`CityDefense`, `GarrisonVisuals`), takes the city's own fighter apart
  once, and gives each side a `Muster`. Everything is made behind the veil the city already draws over the start of a raid.
- `shapes.ts` dresses the hero for each role with `hero-grade-npcs`' outfitter, puts `arms.ts`' weapons in the hands and makes
  the silhouettes. Shapes are kept while you are in the city.
- `poses.ts` (pure) is how they stand, run, thrust, draw and loose, call on the element, and fall.
- `muster.ts` moves and draws them. The old figures are hidden, not removed: their matrices go on, set to the new bodies, so
  that the painted shields and standards of `garrison-squad-banner` stay where they belong.
- `fighters.ts` gives the hero features' own classes to the nearest fighters who are not the player, and takes them off again
  when somebody goes away, is lent to the player, or the match ends.

If the fighter's file is not there, or anything goes wrong, the old soldiers stay and the console says so once.

## Cost

Measured in the running game under a software renderer (counts, not frame times; no real phone was at hand):

| View | Before | With the feature |
| --- | --- | --- |
| Defend, Tide, Low, 844x390: 20 of the garrison | 106 draw calls, 293 thousand triangles | 103 and 323 thousand |
| Defend, Stone, High: the same | 107 and 351 thousand | 110 and 525 thousand |
| Duel, Medium | 127 and 1.279 million | 136 and 1.290 million |

Making both sides' shapes takes about a second there, once per city, behind the veil. No lights and no files are added.

## Good to know

- Raiders wear their own faction's colours on the body of the fighter of the city they attack: no second file is fetched.
- Private fields read: `CityDefense` `looks`, `o`; `CityWalls` `men`; `GarrisonVisuals` `body`, `legs`, `arms`. The typecheck
  or the test says so if they change.
- The rules of a raid are not touched: who is where, who hits whom and when is as it was.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/realistic-ai-characters/realistic-ai-characters.test.ts
```

(part of `npm run test:character`). With `npm run dev` running, `node src/features/realistic-ai-characters/lab/shots.cjs <folder>`
takes pictures of every role at every moment of what they do, and of all three bands.
