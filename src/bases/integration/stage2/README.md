# Stage 2 put together

"Your Base": the button on the main menu opens a full screen (`ebst-`, z-index 39) with the progression bar on top and
five tabs: Grounds (Training Ground, Blacksmith, Arena, War Gate), Upgrades, Skills, Gear and Looks. The twelve Stage 2
modules know nothing of each other; this folder is the only place that joins them.

| File | What |
| --- | --- |
| `index.ts` | `stage2`, the only door for `game.ts`: `init(host)`, `update(dt)`, `dispose()`, `open`, `close`, and what a match started here needs (`started`, `again`, `edge`, `kind`, `target`, `finish`, `home`) and the hero's looks (`dress`, `trail`, `stance`) |
| `profile.ts` | One `Profile` in localStorage `elemental-bases-progress-v1`: purse, structure levels, mastery, skills, camps, rosters, gear, looks, rating. Made safe field by field on reading. The older save (`elemental-bases-save-v1`) keeps the faction and gets a copy of gold, essence, hero and base level |
| `rules.ts` | Pure: earning into the vault, paying, upgrades, camp to roster, gear from both makers, one pool of Skill Points, `heroEdge` |
| `fights.ts` | Pure: which match a fight is played as (`fightSetup`), what it pays (`endArena`, `endSiege`), `FIGHT_PAY` |
| `screen.ts`, `styles.ts`, `words.ts` | The screen, its CSS, its sentences |
| `in-game.ts` | The wiring: screens, queue, the life of a fight |

## What was decided here

- **Shards** are only in the shop's purse. `wallet.shards` stays 0. Looks are the only thing they buy.
- **The vault is the cap** for what is earned; a refund always comes back whole.
- **Soldiers** live in the roster. The Training Ground shows them as guards (vanguard, shieldbearer, breacher) and
  callers (ranged); a trained guard fills whichever of the three roles has the fewest. Its screen counts down in base
  seconds; a higher level makes them run faster.
- **Gear**: the Blacksmith's nine pieces and crafting's seven overlap in five ids. Those are one piece, made at the
  Blacksmith. Crafting's other two are made on the Gear tab.
- **A small Arena purse** (`FIGHT_PAY.arenaPurse`): without it, a player who spent everything and has no soldiers could
  not earn gold again.
- **The Arena doors' reward** is paid as bonus Mastery XP; Skill Points come from hero levels and insight only.
- **Leaving a siege is losing it.** Leaving a duel pays nothing. Training pays by the damage dealt.
- **Base fights only**: gear, perks and locked moves count in fights started here, never in the menu's own modes.

## Waiting for Stage 3

- No base siege exists yet: an attack is played as Bastion Siege, a defense as Last Stand, and nobody of the army can
  fall. `SiegeFight` already carries `opponent`, `squads` and `tactics`; `FightEnd.fallen` takes the losses.
- Not used by any fight yet, and marked so on the screen: walls and turrets, squad orders and squad perks, siege and base
  perks, stamina and cool-down perks, the army's gear, endurance.
- No match server for sieges: the queue is told that nobody is searching, and offers the AI base after three seconds.
- 2v2 and 3v3 doors say that they are not open: the game has no such mode.
- A robe's `hood` is not drawn (the fighters' hoods cannot be moved).

Tests: `stage2.test.ts`. In the built game: `tools/shots/stage2.cjs` (`ONLY=fights`, `PHONE=1`, `OUT=<folder>`).
