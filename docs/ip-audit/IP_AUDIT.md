# IP audit

Scanned: `main` at `e14ecd1`, 23 December 2026: every file git knows, the names inside every model file, and the asset
list. Nothing in `src/` was changed. This is a careful reading by a tool and an engineer's eye, **not a lawyer's
clearance**; the last section says what a lawyer should look at.

## Verdict: not clean yet

| | |
| --- | --- |
| Show names (Avatar, Airbender, characters, places) that players can see | **None** |
| "Bending" / "bender" on screen | **16 lines in 8 files.** Change before any store listing or screenshot |
| "Air Scooter", a move the show made famous, by its name | **4 lines on screen**, and in ids and clip names |
| Show wording in shipped file names and model names | 98 places in 7 files |
| Code, ids and comments built on "bend" | about 3,200 places; players do not see them |
| Papers that say the look was modelled on the show | `MASTER_PLAN.md`, `HANDOFF.md`, `CLAUDE.md` and others, **in a public repository** |
| Assets without a known source | 4 models, and a leftover of one of them in 8 more: `docs/LICENSES.md` |

"Bending" by itself is an ordinary word, and controlling elements is an idea nobody owns. Together with four elements,
the show's own word for the craft, its move names and one person who masters all four, it points at one franchise. The
owner has registered marks for THE LAST AIRBENDER and applied in November 2025 for AVATAR LEGENDS for game software
(sources below), so a game is just where they would look.

## The lists

| File | What |
| --- | --- |
| `FINDINGS.csv` | Every place: where it stands, file, line, the word, what to put instead, the text around it (5,041 rows) |
| `BY_FILE.md` | The same by file, with line numbers only |
| `scan.mjs` | Makes both again: `node docs/ip-audit/scan.mjs`. **Run it after merging #37 to #52: line numbers move.** `--strict` ends with an error while a word is on screen or the show is named in what ships |

| Where | Show words | Scooter | Bend words | Other games | Files |
| --- | --- | --- | --- | --- | --- |
| On screen | 1 | 4 | 21 | 0 | 10 |
| Shipped names (models, manifest) | 4 | 7 | 87 | 0 | 7 |
| Ids (storage, CSS, clip names) | 1 | 22 | 283 | 0 | 73 |
| Code | 1 | 20 | 2,460 | 0 | 85 |
| Source file names | 0 | 0 | 35 | 0 | 35 |
| Comments | 24 | 7 | 342 | 3 | 111 |
| Tools, tests and papers | 47 | 18 | 1,483 | 171 | 122 |

Left out on purpose: things that really bend (elbows, grass, light: `ARM_BEND`, `ebWindBend`, `uBend`), and a plain
"bend" in comments, shaders and papers. Some "show words" are only our own phrase "water bender"; `avatars` in
`motion-manifest.ts:607,657` is a word a file reader accepts and can stay. The two `motion-roles.ts` lines counted as on
screen are labels of the animation library that players do not normally meet.

## 1. On screen: change these first

| File and line | Now | Instead |
| --- | --- | --- |
| `src/game/game.ts:840` | Trial 2 · bending | Trial 2 · elements |
| `src/game/game.ts:840` | Bend stone, water, fire or air: every move on one button. | Command stone, tide, flame or gale: every move on one button. |
| `src/game/modes.ts:198` | Every bending move on one button ... | Every elemental move on one button ... |
| `src/game/setup-panel.ts:105,106,373` | Bending (label and `aria-label`) | Warrior |
| `src/game/setup-panel.ts:406` | `${name} bender` | `${name} warrior` |
| `src/game/setup-panel.ts:423` | `Your ${name} bender` | `Your ${name} warrior` |
| `src/game/loadout-panel.ts:86` | `aria-label="Bender"` | `aria-label="Warrior"` |
| `src/game/bending-input.ts:270` | 1 to 5 bend | 1 to 5 use your moves |
| `src/game/bending-input.ts:303` | Knock the other bender out. | Knock the other warrior out. |
| `src/game/gamepad.ts:52` | hold to charge a bend | hold to charge your element |
| `src/game/tutorial.ts:225,230` | 4-hit bending combo; charge a bend; bend-fly | 4-hit combo; charge your element; fly |
| `src/game/tutorial.ts:230,235` | Bending Wall | Element Wall |
| `src/game/tutorial.ts:235` | charge a bend; bend-fly | charge your element; fly |
| `src/game/tutorial.ts:245` | Bend: ... let go to bend it | Element: ... let go to throw it |
| `src/game/kit.ts:41,48` | Air Scooter; Scooter | Gale Orb; Orb |
| `src/game/bending-fireair-moves.ts:273` | Air Scooter | Gale Orb |
| `src/game/motion-roles.ts:135,161` | Air scooter; a water bender's second jump | Gale orb; a Tide warrior's second jump |

**Coming with open pull requests:** #51 puts one more on screen: `src/hub/modes.ts`, "You against one bender, in
rounds." → "You against one warrior, in rounds." The others add none.

## 2. The words to use

| Now | Instead |
| --- | --- |
| Fire / Water / Earth / Air bender | **Flame / Tide / Stone / Gale warrior** |
| bending (the craft) | elemental arts, or name the element |
| to bend | throw, raise, shape, command |
| nation, Earth-nation, Earth Kingdom | bastion, city, Stoneward |
| "like an air temple", "Ba Sing Se style" | say what is seen: slim round towers under blue cones; terraced granite rings |
| in code: `BendWorld`, `bendEl`, `BEND_MOVES`, `bending-run.ts` | `CraftWorld`, `craftEl`, `CRAFT_MOVES`, `craft-run.ts` |

- "Craft" is free in `src/` today. "Art" is not: `ART`, `ART_FX` and `castArt` are the older Art button.
- **Stone** and **Gale** already mean something: Stone is Earth's second stance (`BEND_KITS`), Gale is Air's Art
  (`elements.ts`). If the elements themselves are renamed on screen, those two need other names, for example Granite and
  Squall. Fire, Water, Earth and Air as plain element names are nobody's, and may stay.

## 3. Renaming in code: what can break

Do it in one go, with every open pull request merged first: it touches about 145 files outside tools and papers.

1. **On screen** (section 1): safe at any time, texts only. Tests may compare some of them.
2. **Saved on players' devices:** `bender` in `eb_match`, `air-scooter` in `eb_loadouts`. Keep the old values readable
   or write a small step that turns them into the new ones.
3. **Shipped names:** `packs/air_bending.glb`, `fire_bending.glb`, `rigged/bending_anims.glb`, the clip names `Bend_*`
   and `Air_Scooter`, and `bends` in `animation-manifest.json`. They come from `character-forge`, so change them there
   and here together (`motion-manifest.ts`, `motion-plans.ts`, `bending-moves.ts`), then bump `VERSION` in `public/sw.js`.
4. **Identifiers and file names:** last, by tool. No effect on players.

## 4. Likeness that a new word does not change

Renaming takes the words away, not the resemblance. These are for you to judge, best with a lawyer:

| What | Why it is on the list | Easy ways further off |
| --- | --- | --- |
| Four cities, "in the spirit of the four nations' cities" (`src/game/cities.ts:2-10,210`) | `MASTER_PLAN.md:238` names Ba Sing Se for the Earth city and an air temple for the Air city as models. Buildings and colours are expression, which copyright protects; elements are not | Change the Earth city's terraces and roofs and the Air city's blue cones and orange bands; keep the samurai castle side, which is your own |
| The Harmonist, the one who masters all four | The show's central figure. An idea, but a loud one beside the rest | Keep the black samurai look; never write "master of all four elements" in a listing |
| Colours: red, blue, green, white with orange | The show's code for the same four | The setting "safe" team colours exist already; lean on gold and lacquer |
| Moves: riding a ball of air, the glider, water whip, lightning thrown back | Each common alone; together the show's set | Rename the first; the signature moves (Seismic Slam, Stone Jaws, Twin Dragons, Maelstrom) are your own and belong in front |

## 5. Papers

- The repository is **public**. `MASTER_PLAN.md:95,116,238,242,243,258`, `HANDOFF.md:342,640`, `CLAUDE.md:224`,
  `PROGRESS.md:112`, `docs/last-stand-plan.md:3,34` and the shipped skill notes tell how a look was taken from the show.
  Changing the files does not change git's history. **Make the repository private before launch** (GitHub Pages from a
  private repository needs a paid plan, or another host), and ask a lawyer before deleting or rewriting any of it.
- `COMBAT_MASTER_PROMPT.md`, `docs/combat/COMBAT.md` and `ELEMENTAL_BASTIONS_MASTER_PLAN.md` name other games as models
  for rules (171 places). Rules of play are free to use, and these papers say to copy nothing else. Harmless, but not
  for a public place. Three comments in shipped source do the same: `aura.ts:1`, `drop.ts:1`, `peril.ts:1`.

## 6. Names

Only a quick web search, no trademark register:

| Name | Found |
| --- | --- |
| Elemental Bastions | No game of this name. Near: "Elemental Bastion Defense" (itch.io, a browser strategy game in development). Have the name searched before paying for art |
| Stoneward (Earth's city) | The "Order of Stonewards" in Brandon Sanderson's Stormlight Archive. A city is another thing, but a fantasy one: consider "Stonehold" or your own |
| Tidecrest, Ashmark | Nothing of the same name found |
| Galehorn, Hollow Citadel, hero and rival names | Not searched |

## 7. Before launch

- [ ] Section 1 changed; `node docs/ip-audit/scan.mjs --strict` passes once section 3 is done too
- [ ] The source of the four models known, or the files gone (`docs/LICENSES.md`, questions 1 and 2)
- [ ] Repository private, or its papers looked at by a lawyer
- [ ] A lawyer has seen the cities, the Harmonist, the move list and the name
- [ ] Screenshots and film taken after the words changed

Sources, 23 December 2026 (search summaries; the pages themselves were not opened):
[THE LAST AIRBENDER](https://trademark.justia.com/850/15/the-last-85015599.html),
[AVATAR LEGENDS](https://www.trademarkelite.com/trademark/trademark-detail/99478560/AVATAR-LEGENDS),
[Order of Stonewards](https://coppermind.net/wiki/Order_of_Stonewards),
[Elemental Bastion Defense](https://vmpimmersion.itch.io/elemental-bastion-defense).
