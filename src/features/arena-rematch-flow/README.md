# Arena rematch flow

After a 1v1, 2v2 or 3v3 from the base's Arena doors the result offers **Rematch** and **Change mode**. Both are in the result
panel that is there anyway, and go with it: nothing on the HUD, the menu or any other screen. CSS prefix `ebrm-`.

- **Rematch** is the game's own instant rematch (no loading screen, no fly-in): same size, foe, difficulty and rounds. Here it is
  only called by its short name.
- **Change mode** goes home the way "Back to base" does, then opens the Arena doors with the last door still picked. A player who
  set out from the walkable city gets the doors as soon as the city stands again; leaving the city meanwhile calls it off.
- In a 1v1 the duel card (`duel-balance-win-loss`) lies over the end screen, so both have the button.
- Free Training has no result. A Duel from the main menu keeps "Change setup", which leads to its own choices.
- A press in the first half second still belongs to the fight and does nothing.

| File | What |
| --- | --- |
| `rules.ts` | pure: which result counts, and the way to the doors |
| `panel.ts` | the button in the end screen and in the duel card |
| `register.ts` | when they come and go, and what Change mode does |

## Checks

```bash
npx vitest run tests/arena-rematch-flow.vitest.ts   # in npm test
npm run build && PART=2v2 SIZE=390x844 OUT=<folder> node src/features/arena-rematch-flow/lab/check.cjs
```
