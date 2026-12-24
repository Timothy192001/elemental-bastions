# Base slots (OV-78)

Up to eight named cities on the device, one of them in use: new, duplicate, rename, change faction theme, delete, and
copy or paste a whole city as JSON. **Nothing in the game opens it yet.** Import from `index.ts`.

![](preview.jpg)

A base is one `CityBlueprint` of `city-details/district-composer/` (its name and faction are the blueprint's), plus
`extras` for other modules. A new base starts as its faction's own city; a first visit finds one of the player's faction.

## Wiring

```ts
import { activeBase, createBaseSlotsModal, loadBaseSlots } from '../../city-expansion/base-save-slots/index.ts'

const bases = createBaseSlotsModal({
  onUse: (base) => rebuild(composeCityScene(duplicateBlueprintWithOverrides(base.city, { density: tier }))),
  onClose: () => rebuildIfChanged(activeBase(loadBaseSlots())), // the base in use may have a new theme or be deleted
})
bases.open() // from a button
```

`lab/lab.ts` is this, working. Two things to know before it goes into the game:

- The walkable city (`integration/city-details/plan.ts`) is built from the starter layout, not from a blueprint. Until it
  takes one, a base can be drawn with `composeCityScene` but not walked in.
- Switching a base's faction does not touch the player's own faction (`factions/save/`).

An editor keeps its work with `changeBaseSlots((s) => saveBaseCity(s, id, city, { ...base.extras, 'my-module': data }))`.
`extras` are duplicated, exported and imported unread: **check what you take out**, it may come from a stranger's city.

## Rules (`baseSlotStore.ts`, pure but for the last two)

| | |
| --- | --- |
| `createBase`, `duplicateBase`, `importBase` | A new base at the end, not put into use. A taken name gets the next free number |
| `renameBase` | One line, at most 24 characters |
| `setBaseFaction` | Same plan, other theme. Refused if the plan does not fit as that faction |
| `deleteBase` | The only base stays. If it was in use, the one beside it is used |
| `useBase`, `saveBaseCity`, `activeBase` | |
| `loadBaseSlots`, `changeBaseSlots(change)` | Storage. A change is made to what is stored now, so two tabs do not undo each other; if the device refuses, nothing has changed |

Save: `localStorage` `elemental-bases-city-slots-v1`. A save from a newer version is not touched. If a stored base cannot
be read, the others are kept and the old text is put under `…-backup` before anything is written.

## Shared text (`cityCode.ts`)

`{ format: "elemental-bastions-city", version: 1, city, extras? }`; a bare blueprint is read too. Pasted text is not
trusted: known fields only, each checked, sizes and counts held to `CITY_LIMITS_IN`, then `validateBlueprint`.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/base-save-slots/base-save-slots.test.ts
```

is to be added to `test` in `package.json`, and this folder, the `ebsl-` prefix and the storage key to `CLAUDE.md`. In a
page: `npm run dev`, then `/src/bases/city-expansion/base-save-slots/lab/`.
