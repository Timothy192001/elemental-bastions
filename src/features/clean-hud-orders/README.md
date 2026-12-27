# Clean HUD and orders

Fewer buttons on the screen, the same game behind them. It builds on what is there (`orders-drawer`'s one Orders button,
`city-hud-clean`'s Leave and Menu) and changes none of their files.

| Screen | Before | Now |
| --- | --- | --- |
| Attack (a siege) | one Orders button; its tray had no way back and no common target | the same button; its tray has the orders alone, with **Retreat** and **Focus Target** |
| Defending the base, tray open | 23 or 24 buttons in view | 10 or 11; gate, traps, mending, sound, chips and "End raid" are behind **More** |
| The base screen | five tabs and Main menu, three rows on an upright phone | Grounds, Upgrades and **Menu** (Skills, Gear, Looks, Main menu) in one row |
| The base on foot | Leave and Menu | unchanged |

No button is added to a screen at rest. An order given shuts the tray; one that cannot be given yet leaves it open and says why.

| Added order | Outside the walls | Inside |
| --- | --- | --- |
| Retreat | the siege's Regroup, but all the way back to where the roads begin (Hold Line stops at the nearest gathering place) | everybody back to the gate court |
| Focus Target | everybody on one turret, then the next; no turret left: the most worn stretch of wall | the plaza, then the heart of the base once the citadel is open |

- Retreat never gives the siege up: that stays in the pause menu. It shares its cool-down with Hold Line (both are Regroup).
- Keys while the tray is open: 5 Retreat, 6 Focus Target (attack only). The tray's own 1-5, and R for the War Horn, are as before.
- Orders go through the siege's own order wheel, out of sight, so the captain still calls them out.

Files: `rules.ts` pure, what the two orders mean. `tray.ts` the tray's two pages. `base-menu.ts` the base screen's Menu.
`tap.ts` a tap by any finger. `styles.ts` CSS (`ebho-`). The page is searched a few times a second and written to only on a change.

Tests: `tests/clean-hud-orders.vitest.ts`. In the built game, real taps at both phone sizes: `lab/check.cjs` (`PART`, `SIZE`).
