# Achievements and titles

24 achievements for duels, defenses, dojo medals and city building, and 21 titles to earn with them. A toast tells of each
one; **Titles** in the main menu's foot opens the page where a title is put on. `src/features/registry.ts` finds the plugin
by its folder; nothing outside this folder was changed.

| Group | What counts |
| --- | --- |
| Duels | A finished 1v1 Duel, Trial or Trial 2 against the computer. Practice, the Dojo setting and a match that is left do not |
| Defenses | "Defend" in the walkable city, a base siege won as the defender, Last Stand with all ten waves held |
| Dojo medals | Medals and best scores of the Dojo Trials (`eb_dojo_trials_v1`) |
| City building | The six plots of each city (`eb.outpost.1.<faction>`) and the five structures of Your Base (`elemental-bases-progress-v1`) |

Medals and buildings from before this feature count at once; fights count from now on, for nothing kept them. What has been
reached stays, also if a building is taken down. An achievement pays nothing but its title.

## Files

| File | What it does |
| --- | --- |
| `register.ts` | The plugin: joins the rest, the menu's button |
| `rules.ts` | Pure: the counts, the list, titles, what a save may say, where a toast may lie |
| `store.ts` | The book on this device (`eb_titles_v1`), and reading medals and buildings by their storage keys |
| `watch.ts` | Sees duels and defenses end, through the game's hooks |
| `toast.ts` | One at a time, at the free place nearest the top middle: never over a button or text, never in a fight. Without a free place it waits |
| `page.ts`, `styles.ts` | The page and the CSS (`ebtl-`) |
| `lab/check.cjs` | The real thing in the running game |

A new achievement is a line in `ACHIEVEMENTS`. Its `id` is what the device keeps: do not change it later.

## Limits

- The worn title is seen in the main menu only: a duel's bar, the end screen and other players' screens have no place that a
  feature may write in.
- Online duels and raids on the base while the player is away are not counted: no hook tells of them.
- The book is not part of Stage 4's backup code.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/achievements-titles/achievements-titles.test.ts
```

It is not in `npm test` yet: `package.json` is not this folder's to edit. In the game, at 844x390 and 390x844, with
`npm run dev` freshly started:

```bash
OUT=/tmp/titles node src/features/achievements-titles/lab/check.cjs
```
