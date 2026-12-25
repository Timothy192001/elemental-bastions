# Hero loadouts

Three loadouts for the hero: outfit, aura and weapon, all put on with one tap. The row stands on the **Wardrobe** (Stations at
the city's Blacksmith) and on the **Front War Gate**. An empty place keeps what the hero has on. **Edit** opens the sheet:
the aura, what is in each loadout, Update and Clear (both ask once more). Keys: 1, 2, 3 and L.

| Part | Where it goes when put on |
| --- | --- |
| Outfit | the Wardrobe's own save; in the Wardrobe through its own buttons, so its hero and its Undo stay right |
| Aura | beside the loadouts. Four a faction (none, motes, a ring, both); free, looks only |
| Weapon | what the base's hero carries (`stage2`'s loadout), so the next fight started from the base has it |

**Tiers are shown, never stored.** A weapon and the gauntlets have the tier the Blacksmith gave them, so no loadout can lower,
raise or bring back one. There is one pair of gauntlets a faction and it is always worn once made. A weapon that is not made yet
(a loadout from somebody's base code) stays at home, and the row says so.

**Kept with the save slot:** one of the base's `extras` in `base-save-slots` (key `hero-loadout-presets`), three a faction. They
are copied, shared and deleted with the base, and everything read from there is checked. There is no new storage key.

## Files

| File | What |
| --- | --- |
| `register.ts` | the plugin; fetches `live.ts` with the first walk or look at the base |
| `rules.ts` | pure: what a loadout is, reading a stored one, the auras' names |
| `store.ts`, `wear.ts` | the save slot; putting one on, and what is on now |
| `live.ts`, `bar.ts`, `sheet.ts`, `dom.ts`, `styles.ts` | the row and the sheet (`ebhl-`, z-index 42) |
| `aura.ts`, `hero-auras.ts` | the look (two draw calls at most, moved on the graphics card) and whose is shown when |

## Limits

- Outfit and aura show in the walkable city, its raid and the Wardrobe. In matches the hero wears what the character designer says.
- Gadgets and the army's armor are not part of a loadout; they stay as they are.
- A saved outfit is one a faction, not one a save slot: changing slots changes the loadouts and the aura, not the robe that is on.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-loadout-presets/hero-loadout-presets.test.ts
VIEW=390x844 FACTION=tide OUT=/tmp/loadouts node src/features/hero-loadout-presets/lab/check.cjs   # npm run dev first, freshly started
```

The test is not in `npm test` yet: `package.json` is not this folder's to edit.
