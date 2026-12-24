# The main menu (`src/hub`)

The title features a hooded warrior in a relaxed standing pose. The faction controls preview the trim and select a side for classic matches. Customized kits and the Modes screen use the player's faction model.
The four hub modes, shop, character designer and "All modes" are available under Modes.

| File | What it does |
| --- | --- |
| `modes.ts` | Pure: the four modes, what each opens, what is picked (`localStorage` `eb_hub`) |
| `showcase.ts` | `Showcase`: its own renderer, stage, light, element particles and the dressed fighter. Given back when the menu is left |
| `standing.ts` | Menu pose, foot placement, breathing, cloth and move previews |
| `finish.ts` | Material detail maps, faction trim and cloak clasp |
| `hub.ts` | `mountHub(menu, host)`: the page over the classic menu (`ebhub-` CSS, injected), keys 1-4, Enter, Esc |
| `hub.test.ts` | `npm run test:menu` (also runs before `npm test`) |

`game.ts` calls `mountHub` once and does not draw the match picture while `hubUp()`.

## The modes today

| Card | Opens | |
| --- | --- | --- |
| 1v1 Arena | Duel; Online when the build has a duel server address | the real mode |
| 3v3 Arena | Conquest, 2 v 2 bastions, standard armies | preview |
| 3v3 Large-Scale Battle | Conquest, 2 v 2 bastions, 50 a side | preview |
| City Last Stand | Last Stand on the Ruined Plain (five heroes) | preview |

The game has no 3v3 or city-defense rules yet, so those cards open the nearest mode and say so. When a mode's own rules
are in, one call puts them behind the card and takes the word "preview" away:

```ts
import { playHubModeWith } from './hub/modes.ts'
playHubModeWith('arena3', { mode: 'arena3v3', setup: {} }) // the new ModeId
```

## Checking it

`tools/shots/hub.cjs` plays the built game with real clicks or taps: `PART=classic` (title shortcuts through match start), `menu`, `shop` or `match`; `SIZE=1280x800`,
`844x390` or `390x844`; `SHOTS=<folder>` for pictures. Hook: `__bastions.hubInfo()`.

Run `node --experimental-transform-types tools/shots/standing.test.mjs` to check soles, elbows and return from a preview on the shipped rigs without WebGL.
