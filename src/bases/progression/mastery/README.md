# Hero mastery (EB 2.3)

Hero level 1-50, XP, and Skill Points. Pure rules: nothing in the game calls them yet, and nothing here stores
anything. Import from `index.ts`; every number is in `MASTERY`.

```ts
const { mastery, gain } = award(hero, { kind: 'siege', side: 'attack', tier: 4, won: true }, Date.now())
skillPoints(mastery)             // free to spend
spendPoints(mastery, 2)          // the hero after it, or null if there are not enough
normalizeMastery(stored.mastery) // when read from a save
```

- **Levels.** Level 1 to 2 costs 100 XP, 25 to 26 costs 1,564, 49 to 50 costs 4,756; 91,348 in all. Even play
  that wins half its fights gets to 50 in about 580 activities (`VERBOSE=1` on the test prints it).
- **Skill Points.** One a level and two more at every tenth: 59 by level 50. Play also gives insight, 1,000 of it
  a point, up to 40 points a hero, and goes on doing so at level 50. 99 points is the most anyone can have.
- **Challenge.** A win pays more against a stronger foe and less against a weaker one (0.15 to 1.85 times). A siege
  tier counts as a foe of level tier x 5, and each tier pays a quarter of tier 1 more. A loss pays 35%.
- **Streak.** Wins in a row, duels and sieges together, add up to 50%. Easy wins keep a streak but do not
  lengthen it; Training leaves it alone; a loss ends it.
- **Anti-grind.** Each activity adds heat to its own track (duel, training, siege), more the easier it was, and heat
  halves every 45 minutes. Heat lowers the reward smoothly, never below 10%.

What the 1st, 11th, 21st and 41st 1v1 win pay a level 30 hero, one every three minutes, without the streak:

| Foe level | 1st | 11th | 21st | 41st |
| --- | --- | --- | --- | --- |
| 15 | 38 | 16 | 10 | 7 |
| 30 | 100 | 83 | 65 | 50 |
| 45 | 162 | 162 | 161 | 159 |

## Wiring it in

- `BasesSave` (`factions/save/`) has only `hero.level`. Give it a `mastery` field; `newMastery(level)` starts
  from a level an older save already holds.
- `mastery.test.ts` is not in `package.json`'s `test` script yet.
