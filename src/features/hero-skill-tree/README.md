# Elemental mastery

A small skill tree for each faction (Flame, Tide, Stone, Gale) with three branches of four skills: **Offense**, **Bastion**
and **Mobility**. Skills are paid with victory points. **Mastery** in the main menu's foot opens it, on the faction chosen
there; the button shows the points that are left. `src/features/registry.ts` finds the plugin by its folder.

| Won | Victory points |
| --- | --- |
| Duel, Trial or Trial 2 | 1 |
| Any other match, a base siege among them | 2 |
| "Defend" in the walkable city, all waves held | 2 |
| On Master skill (not the city's raid) | 1 more |

A loss, a match that is left, Practice and the Dojo pay nothing. A branch costs 1 + 1 + 2 + 3 points, a tree 21, all four
84. A skill needs the one above it. **Take back** returns one faction's points, for free.

## What the skills do

Percentages, on top of the base's gear and skills (`TREES` in `rules.ts`). A whole tree is at most 9% of damage, armor,
health or speed. Every branch of every faction is worth the same (`WORTH`; the test holds it).

| | In a match | On the city's walls ("Defend") |
| --- | --- | --- |
| damage | the hero's | every blow of the defenders |
| armor, health, speed, recovery | the hero's | - |
| walls | - | gate and walls take less |
| push | - | blows push raiders further |

Only the faction that is played counts: in a match the hero's, on the walls the city's.

## Save slots

Points and trees are one of the base's `extras` in `base-save-slots` (key `hero-skill-tree`), as the Blacksmith's tempers
are. Every slot has its own, and they are duplicated, exported and deleted with it. There is no storage key of our own. A
stored value is checked when it is read: a tree that its points cannot pay for is empty again.

## Files

| File | What it does |
| --- | --- |
| `register.ts` | The plugin: the menu's button, joins the rest |
| `rules.ts` | Pure: trees, costs, unlocking, bonuses, what a victory pays |
| `store.ts` | Reads and writes the save slot in use |
| `fights.ts` | The bonuses over `stage2.edge` and over one raid; sees fights won |
| `sheet.ts`, `styles.ts` | The page and the CSS (`ebsk-`) |
| `lab/check.cjs` | The real thing in the built game |

## Limits

- This is not Your Base's skill tree (`src/bases/progression/skills/`: Skill Points, moves, squads). The two add up.
- Trial 2 weighs its own blows and reads only the hero's health from outside, so there only health works. The page says so.
- Online duels and visitors' duels are not counted and get no bonus.
- The end screen does not name the points: a feature has no place of its own there. The menu's button does.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/hero-skill-tree/hero-skill-tree.test.ts
npm run build && OUT=/tmp/mastery node src/features/hero-skill-tree/lab/check.cjs   # also PART=page, duel, skills, raid
```

The first is not in `npm test` yet: `package.json` is not this folder's to edit.
