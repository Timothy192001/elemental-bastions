# Campaign Flow

A feature plugin (`AGENTS.md`; CSS prefix `ebcf-`) with two jobs around a siege of the campaign, which `city-stations`
starts and pays:

1. **The way home.** When the siege is over, won or lost, a summary lies over the end screen: the stars (new ones marked),
   what came into the purse, time, soldiers, what the engines did. "Return to your city" opens the walkable city; so do
   Escape, controller B, and twelve seconds of waiting. "Full report" shows the end screen underneath, whose last button
   then leads to the city as well. Leaving by the pause menu's "Main menu" still goes to the main menu. A phone that has no
   picture for the walk is asked twice a second for six seconds, then gets the base's own screen. The summary goes with its match, however that is left.
2. **Siege engines.** The engines put on roads on the Attack Planning map fight in the siege.

| Engine | On the map | In the siege |
| --- | --- | --- |
| Ram | Ram, on a road to the War Gate | Goes ahead of its squads and batters the gate: gone in some 20 s. Stone cannot channel at a gate, so it needs one. |
| Catapult (trebuchet) | Cat. | Wears down its road's part of the wall from beyond the turrets and hits up to four defenders by it. Once the wall is open it throws over it, at the defenders nearest to it. |
| Elemental tower | a catapult, by the **Towers** button | Goes with its squads, heals them and their shields. Inside it follows them, heals a little and throws its element. Does nothing to walls. |

An engine moves and works only while a squad of its road (or one near it) stands. The siege HUD has one line for each,
under the orders. There is no model of an engine on the field yet: its shots are drawn and heard, itself is not.

| File | What |
| --- | --- |
| `register.ts` | the plugin; loads the rest when mounted |
| `engines.ts` | pure: `ENGINES` (every number), `buildEngines`, `EngineTrain`, the texts |
| `flow.ts` | pure: where a siege stands, the summary, which catapults are towers |
| `live.ts` | the only file that knows the game |
| `hud.ts`, `banner.ts`, `towers.ts`, `styles.ts`, `page.ts` | the page |

How it hangs on without a line elsewhere: a campaign siege is told by the seed its base gives the match; the plan is read
as `PlanOrders.outside` gives its first orders (the method is wrapped while the plugin is mounted); the engines step inside
the match's own `step`, strike through its `strikeAt`, and are told as its own `thrown` events. All of it is undone on
unmount. If the planning map learns to pick towers itself, `towers.ts` can go: pass the ids to `buildEngines`.

Balance, played by the computer without a hero (30 soldiers, tier 1): without engines the outposts are lost; with them they
are won, keeps are close, and a citadel needs the player.

Test: `node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/campaign-flow/campaign-flow.test.ts`.
In the running game: `lab/check.cjs` (`PHONE=1`, `PORTRAIT=1`, `LOSE=1`, `BACK=auto` / `report`). Restart `npm run dev` after
edits first: Vite then serves a second copy of an edited module to the script.
