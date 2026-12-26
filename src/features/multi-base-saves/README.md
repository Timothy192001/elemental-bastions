# Base save slots (OV-78)

Three save slots, each a whole base. In the walkable city: **Menu**, then **Save slots**. A plugin (`AGENTS.md`); CSS prefix
`ebmv-`. Nothing on any HUD: the button is never shown, `city-hud-clean` lists it in its drawer and presses it from there.

- **Save this base / Save over**: a copy of the base being played. It is a copy: playing on does not change it.
- **Load** plays the copy and loads the page anew. The base played until then is kept until the next load (**Undo last load**).
- **Rename**, **Delete**, **Export** (a `.json` file, or text to copy) and **Import** (into an empty slot; not played until loaded).
- For a second base: save this one, start a **New game** from the title screen, and save that one in another slot.

| | |
| --- | --- |
| `rules.ts` | pure but for the storage it is handed: what a slot holds, saving, loading, files |
| `sheet.ts`, `styles.ts` | the page |
| `register.ts` | the button, and leaving the page with another base |
| `lab/check.cjs` | all of it in the built game, at either phone size |

Tests: `tests/multi-base-saves.vitest.ts` (part of `npm run test:features`).

## What a slot holds

The storage entries in `BASE_KEYS`, as they are. **A feature that keeps something of the base under a key of its own adds it
there**, or it stays behind when another base is loaded. What belongs to the player whatever base is played stays out: Coins,
Shards and what they bought (traps on the road too), account, titles, quests, settings. So a base loaded from before a
reward can earn that reward again, as with Stage 4's backup codes.

Stage 4's checked copy (`elemental-bases-save-v2`) is not in a slot. It is taken away on loading and Stage 4 makes it anew;
left there, it would "repair" the new base with the last one.

Storage: `elemental-bases-save-slots-v1`, with `-undo` (the base before the last load) and `-kept` (slots that could not be
read). A device without room changes nothing and says so.

This is not `src/bases/city-expansion/base-save-slots/`, which keeps city plans (`CityBlueprint`) and nothing earned. That
module's own entry, where the decorations are, is part of a slot here.
