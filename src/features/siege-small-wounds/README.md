# Small wounds in a siege

In a base siege (Attack and Defend at the War Gate) the hero is grazed by turrets, arrows and spears several times a second, for
1 or 2 points each. Every graze got the full show of a real blow: a red arc, a red edge of the picture, a number, a jolt, a held
moment and a buzz of the phone. Now grazes are gathered, and a real blow stands out. No button, nothing new on the page.

| A hit that takes | What is shown |
| --- | --- |
| 5% of full health or more, or staggers, or fells the hero | everything, as ever |
| less: the number | one a second at most, with the sum of what came in |
| less: the red arc | one for each side they come from, faint for a single one and stronger the more there are |
| less: the red edge | next to nothing, and never as red as for a blow |
| less: jolt, held moment, buzz, the picture's blow sounds | one in 1.2 s |

The health bar, and what a hit takes, are not touched.

![The same moments under the wall's fire, before (left) and now](preview.jpg)

Built game, 844x390, Stone attacking Tide, the hero standing before the wall for 8 s, the same hits in both builds (`lab/check.cjs`):

| | Before | Now |
| --- | --- | --- |
| red numbers on the page, average | 2.02 | 0.84 |
| most at once | 4 | 1 |
| red arcs, average (1 = one full arc) | 0.46 | 0.15 |
| frames with a red edge | 20% | 0% |

## How

- `rules.ts` is pure: what a scratch is, how much many of them weigh, when the next number and the next jolt are due.
- `register.ts` stands before four methods of the game's own classes (`HurtOverlay.hit`, `CombatText.damage` and `.update`,
  `GameFeel.onPlayerHurt`) and lets them do their work. It has no `update`, no page elements and no shader.
- `HurtOverlay` keeps its arcs to itself. If they change, the test says so.
- The page adds up numbers of one element that come together. So that a real blow's number never includes scratches, theirs is put
  up under the hero's own element. It is red either way.

## Limits

- Base sieges only. In a duel every blow counts, and the raid on the walkable base has a HUD of its own.
- Blows caught on a guard still knock and buzz each time, for that is how a player knows that the guard holds.
- Ground that shakes from shots landing close by is not a hit, and is as before.

## Checks

```bash
npx vitest run tests/siege-small-wounds.vitest.ts     # in `npm test`
npm run build && node src/features/siege-small-wounds/lab/check.cjs   # SIZE=390x844, OUT=<folder>; ROOT and BEFORE=1 for an older build
```
