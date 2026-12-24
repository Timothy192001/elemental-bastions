# IP audit before launch (micro-step 4.9)

Read: `main` at `7bc7bbc`, 24 December 2026, and what the 43 open pull requests add. Nothing outside this folder was
changed. This is a careful reading, **not a lawyer's clearance**.

It carries on from `docs/ip-audit/IP_AUDIT.md` (23 December), whose line numbers have since moved. Where the two differ,
use this one.

## Verdict: not ready to launch

| | |
| --- | --- |
| The show's name, characters or places where a player can read them | **None** |
| "Bend", "bending", "bender" where a player can read them | **18 lines.** Fix before launch |
| "Air Scooter", a move known from the show, by its name | **3 lines.** Fix before launch |
| "Elemental Kingdom" | **1 line.** Fix before launch |
| Store text, manifest, page title, app id, icons | **Clean** |
| Names inside shipped files (models, clip list) | 98 places in 7 files. Players do not see them; anyone who opens the files does |
| Code, ids, comments | About 3,400 places. Ids stay readable in the built game; comments do not |
| Papers in the **public** repository that say the look follows the show | 15 lines that matter most, listed in section 5 |

All 5,496 findings, each with file, lines and a safe replacement: **`FINDINGS.csv`**.

## 1. On screen: change these first

Only texts change, so this is safe at any time. A few tests may compare the old words.

| File and line | Now | Instead |
| --- | --- | --- |
| `src/game/game.ts:855` | `Trial 2 · bending` | `Trial 2 · elemental arts` |
| `src/game/game.ts:855` | `Bend stone, water, fire or air: every move on one button.` | `Command stone, tide, flame or gale: every move on one button.` |
| `src/game/game.ts:10454` | `'bender'` | `'warrior'` |
| `src/game/modes.ts:198` | `Every bending move on one button` | `Every elemental move on one button` |
| `src/hub/modes.ts:36` | `You against one bender, in rounds.` | `You against one warrior, in rounds.` |
| `src/hub/modes.ts:40` | `Three benders a side. No armies.` | `Three warriors a side. No armies.` |
| `src/hub/modes.ts:50` | `Hold an Elemental Kingdom city with two teammates.` | `Hold a walled bastion city with two teammates.` |
| `src/game/setup-panel.ts:105` | `>Bending<` | `>Elemental arts<` |
| `src/game/setup-panel.ts:106` | `aria-label="Bending"` | `aria-label="Elemental arts"` |
| `src/game/setup-panel.ts:373` | `'Bending'` | `'Elemental arts'` |
| `src/game/setup-panel.ts:406` | `${ELEMENTS[e].name} bender` | `${ELEMENTS[e].name} warrior` |
| `src/game/setup-panel.ts:423` | `Your ${plain(st.name)} bender` | `Your ${plain(st.name)} warrior` |
| `src/game/loadout-panel.ts:86` | `aria-label="Bender"` | `aria-label="Warrior"` |
| `src/game/bending-input.ts:272` | `1 to 5 bend, Tab` | `1 to 5 use your moves, Tab` |
| `src/game/bending-input.ts:305` | `Knock the other bender out.` | `Knock the other warrior out.` |
| `src/game/gamepad.ts:52` | `hold to charge a bend` | `hold to charge your element` |
| `src/game/tutorial.ts:225` | `4-hit bending combo` | `4-hit elemental combo` |
| `src/game/tutorial.ts:225` | `hold to charge a bend` | `hold to charge your element` |
| `src/game/tutorial.ts:225` | `hold in the air to bend-fly` | `hold in the air to fly` |
| `src/game/tutorial.ts:230` | `hold it in the air to bend-fly` | `hold it in the air to fly` |
| `src/game/tutorial.ts:230` | `4-hit bending combo` | `4-hit elemental combo` |
| `src/game/tutorial.ts:230` | `hold to charge a bend` | `hold to charge your element` |
| `src/game/tutorial.ts:230` | `Bending Wall` | `Element Wall` |
| `src/game/tutorial.ts:235` | `hold it in the air to bend-fly` | `hold it in the air to fly` |
| `src/game/tutorial.ts:235` | `hold to charge a bend` | `hold to charge your element` |
| `src/game/tutorial.ts:235` | `Bending Wall` | `Element Wall` |
| `src/game/tutorial.ts:245` | `'Bend:'` | `'Element:'` |
| `src/game/tutorial.ts:245` | `let go to bend it` | `let go to throw it` |
| `src/game/kit.ts:41` | `air: 'Air Scooter'` | `air: 'Gale Orb'` |
| `src/game/kit.ts:48` | `air: 'Scooter'` | `air: 'Orb'` |
| `src/game/bending-fireair-moves.ts:273` | `name: 'Air Scooter'` | `name: 'Gale Orb'` |

The earlier audit had missed `game.ts:10454`, `tutorial.ts:245` ("Bend:") and `hub/modes.ts:50`. "Elemental Kingdom" is
no name of the show, but it stands one word away from one.

`src/game/motion-roles.ts:135,161` ("Air scooter", "a water bender's second jump") label the clip library. Players do not
normally meet them: change them to "Gale Orb" and "a Tide warrior's second jump" with section 3.

**Open pull requests:** none of the 43 adds a banned word a player can read. The 53 lines that hold one are limbs and
light that really bend, references to existing files, test word lists, and code names in #13.

## 2. Store text, manifest, icons

| What | Result |
| --- | --- |
| `storefront/web-portals/store-listing.json` | Clean: "four elemental warriors: Flame, Tide, Stone and Gale" |
| `storefront/web-portals/listing.mjs:7` | Its word check lacks two: add `scooters?` and `kingdoms?` |
| `storefront/capacitor/capacitor.config.ts` | Clean: "Elemental Bastions", `com.elementalbastions.app` |
| `public/manifest.webmanifest` | Clean: name, short name, description |
| `index.html` | Clean: title and app title |
| `public/icons/*` (4) | Clean: a plain gold star on black. Safe, but so common that it will not set the game apart |
| `public/loading/*.webp`, `public/maps/*.jpg` (15) | No logo, writing or known character. The green-roofed terraced city stands in `earth`, `flip`, `ice` and `lightning.webp`: see section 4 |
| `public/loading/showcase*.mp4` | Judged by its nine stills only; the film itself was not watched |
| Data inside models, sounds and pictures | No name of the show or its owner. The "bending" titles in the models are counted in section 3 |
| Music | Written in code for the game (`src/audio/`, `score.ts`); recordings are listed as CC0 in `public/sfx/CREDITS.txt`. Not compared by ear with any soundtrack |

**The name.** The store text says Elemental Bastions, this plan says Elemental Bases. One quick web search found no game
called Elemental Bases; no trademark register was searched for either. Settle on one before paying for art.

## 3. Names in code and shipped files: needs the Wave Manager's yes

**Use "wield", not "craft".** The earlier audit proposed `CraftWorld`, `CRAFT_MOVES`. Pull request #77 brings a real
`crafting` module for the Blacksmith, so the two would mix. "Wield" is used nowhere in `src/` or `server/` today and is
one of the plan's own words.

| Now | Instead |
| --- | --- |
| `BendWorld`, `bendEl`, `BEND_MOVES`, `bending-run.ts` | `WieldWorld`, `wieldEl`, `WIELD_MOVES`, `wield-run.ts` |
| `eb-bend` (CSS, shader keys) | `eb-wield` |
| `air-scooter`, `air.scooter`, `Air_Scooter` | `gale-orb`, `gale.orb`, `Gale_Orb` |
| `packs/air_bending.glb`, `packs/fire_bending.glb` | `packs/air_wield.glb`, `packs/fire_wield.glb` |
| `rigged/bending_anims.glb`, clips `Bend_*`, `BendWS_*` | `wield_anims.glb`, `Wield_*`, `WieldWS_*` |
| "Fire bending", "Air bending" (titles in the clip list) | "Flame arts", "Gale arts" |

In this order, each its own pull request, and only once the open ones are merged:

1. **Section 1.** Texts only.
2. **Shipped files.** They come from `character-forge`: rename there and here together (`motion-manifest.ts`,
   `motion-plans.ts`, `motion-roles.ts`, `bending-moves.ts`, `bending-body.ts:32`), then raise `VERSION` in `public/sw.js`.
3. **Ids.** `bender` is saved in `eb_match` and `air-scooter` in `eb_loadouts`: go on reading the old values, or players
   lose their setup. Move ids also travel to the duel server, so game and server must change together.
4. **Code, file names, comments.** By tool, in one go. No effect on players.

Leave alone what really curves: elbows, grass, light, roads. In `FINDINGS.csv` the group `plain` holds the 419 bare
"bend"s in comments and papers, many of them of this kind; read each before changing it.

## 4. Likeness that new words do not change

For Timothy and a lawyer. None of these is a finding by itself; together they point one way.

| What | Where | Further off |
| --- | --- | --- |
| The four cities, written "in the spirit of the four nations' cities" | `src/game/cities.ts:2,10,210`; seen in the loading pictures | Change the Stone city's green terraces and the Gale city's blue cones and orange bands |
| One fighter who has all four elements | `src/game/harmonist.ts`, `heroes.ts:31` ("all four elements"), `game.ts:2413` | Keep the name Harmonist and the black samurai look; never write "master of all four elements" in a listing |
| Glider, Water Whip, Combustion, lightning thrown back | `bending-fireair-moves.ts:295,188`, `bending-moves.ts:572`, `signature.ts:16`, `peril.ts` | Ordinary words, so optional: Skysail, Tide Lash, Flashpoint |
| Fire, Water, Earth, Air on screen, where the plan says Flame, Tide, Stone, Gale | `src/game/elements.ts` and every text built from it | Plain element names belong to nobody. Changing them is a choice of style; "Stone" (Earth's second stance) and "Gale" (Air's Art) are taken and would need new names |

## 5. Papers in a public repository

The repository is public, and these lines say that the show was the model:

| File and line | Instead |
| --- | --- |
| `MASTER_PLAN.md:95,116` | "elemental flight, each element moving differently" |
| `MASTER_PLAN.md:238,243` | "small walled cities"; "more moves for each element" |
| `MASTER_PLAN.md:242,258`, `HANDOFF.md:383` | "a ruined Stone fortress" |
| `HANDOFF.md:681,683` | "slim round towers under tall blue cones"; "the bastion's emblem" |
| `PROGRESS.md:112` | Take the quoted names out |
| `CLAUDE.md:243,313` | "Stone against Tide"; "each city" |
| `docs/last-stand-plan.md:3,34` | "a Stone fortress", "five warriors" |
| `docs/fortress-siege-plan.md:616` | "an elemental bastion's castle" |

`ELEMENTAL_BASTIONS_MASTER_PLAN.md:67` names the show only to forbid it.

New words here do not change git's history. **Make the repository private before launch**, and ask a lawyer before
rewriting or deleting any of it. (GitHub Pages from a private repository may need a paid plan.)

173 more places name other games as models for rules, nearly all in papers; three are comments in shipped source
(`aura.ts:1`, `drop.ts:1`, `peril.ts:1`). Say the rule without the name.

## 6. Launch checklist

- [ ] Section 1 changed, and `node docs/elemental-bases/ip-audit/audit.mjs --strict` passes
- [ ] `scooters?` and `kingdoms?` added to `listing.mjs:7`
- [ ] Section 3 agreed, or put off knowingly
- [ ] Sources of the samurai models settled (`docs/LICENSES.md`, questions 1 and 2, still open)
- [ ] Repository private
- [ ] One name chosen, and searched in the trademark registers
- [ ] A lawyer has seen section 4
- [ ] Store screenshots taken after section 1

## What was not looked at

Pictures under `docs/` for writing in them, the showcase film, the texts of pull requests and commits, git's history,
and the `character-forge` repository.
