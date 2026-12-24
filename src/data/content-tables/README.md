# Content tables

Factions, buildings, traps, Siege Champions and campaign waves as typed, checked data. Import from `index.ts`.

**The game does not read these tables yet.** What it has already is taken over from its own catalogues, so the two cannot
drift apart; whoever wires a table in reads `TRAPS`, `BUILDINGS`, ... in place of the catalogue. A new building, trap or
champion also needs a shape to be drawn with: that is code, in the folder that draws the others.

| To add | Write an entry in |
| --- | --- |
| a building | `NEW_BUILDINGS` (`buildings.ts`) |
| a trap | `NEW_TRAPS` (`traps.ts`) |
| a champion | `NEW_BOSSES` (`bosses.ts`) |
| a campaign wave | `CAMPAIGN_WAVES` (`waves.ts`), numbered on from the last of its chapter |
| a land to defend | `CHAPTERS` and its waves (`waves.ts`) |

The four factions are fixed (`FactionId` in `src/bases/core/`).

Then run the checks. They name the entry, the field and what is wrong with it:

```bash
node --experimental-strip-types src/data/content-tables/content-tables.test.ts
```

TypeScript finds a missing or misspelt field while you type; `checkContent()` finds what types cannot: prices below zero,
an id used twice, a trap that does not reach whoever steps on it, a champion of the wrong army, a wave weaker than the one
before it. A field added to one of the game's specs is a type error here until its schema says how to check it.
