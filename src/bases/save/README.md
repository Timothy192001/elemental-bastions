# The whole save (EB 4.8)

One save for everything in Elemental Bases: faction, hero and mastery, base levels, currencies, forged pieces, camps and
siege army, skills, cosmetics, trophies. Import from `index.ts`. **Nothing uses it yet.**

- `shape.ts` (pure): `GameSave`, `newSave`, `normalizeSave` (any stored value made safe), `migrateSave`, `basesPart`.
- `store.ts`: `loadSave()` → `{ save, state, savedAt }`, `updateSave(change)`, `writeSave(save)`, `resetSave()`.
- `backup.ts`: `exportBackup()` gives a code to copy, `readBackup(code)` looks into one, `importBackup(code)` uses it.
- `hub-state.ts` (pure): `hubStateOf`, `withHubState` for the building screens.
- `seal.ts`: the check over a text. It finds damage; it stops no cheating.
- Test: `src/bases/save/save.test.ts` (for the `test` script in `package.json`). No dependency is needed.

```ts
const { save, state } = loadSave() // state: 'new' | 'ok' | 'migrated' | 'recovered'
updateSave((s) => void (s.currencies.gold += 50)) // read, change, store
```

Loading reads and checks the whole text: do it when something happens, not every frame.

## Storage

| Key | Holds |
| --- | --- |
| `elemental-bases-save-v2` | the save |
| `elemental-bases-save-v2-previous` | the last good one before it |
| `elemental-bases-save-v2-kept` | a text that could not be read, or came from a newer build, put aside before it was written over |
| `elemental-bases-save-v1` | `factions/save`'s small save |

Recovery takes the first of: the save, the one before, either of them damaged but still readable, the small save, a new
start. A refused write lasts until the page closes and is stored with the next one that goes through.

**The small save** drops every field it does not know, so the whole save has its own key. The small one is version 1:
it is read the first time, written along with every save, and a faction the picker stores there later is taken over.
Its gold, essence and levels are only read when nothing else is left, so spend and earn through `updateSave`.

**Changing the shape:** raise `GAME_SAVE_VERSION`, add the step from the old number to `MIGRATIONS`, and test it with a
stored text of the old version.

## Wiring

1. `package.json`: add the test file.
2. `src/bases/hub/in-game.ts`, so that camps and forged pieces last:
   `read = () => (state ??= hubStateOf(loadSave().save, Date.now()))` and
   `write: (s) => { state = s; updateSave((v) => withHubState(v, s)) }`; set `state = null` in `closeBaseHub`.
3. Settings, a Backup row: `exportBackup()` to copy; `readBackup(code)` to show what is in a code, then
   `importBackup(code)` and load the page again. On `state === 'recovered'` at start, tell the player.

Modules still in pull requests when this was written; the fields have their shapes, so pass them through the module's
own normalize function on reading:

| Module | In the save |
| --- | --- |
| wallet (2.1) | `normalizeWallet(save.currencies)`; its history is not kept |
| upgrades (2.2) | `{ ...starterLevels(), ...save.base.buildings }` |
| mastery (2.3) | `normalizeMastery(save.hero)` |
| skill tree (2.4) | `normalizeSkillState(save.skills[faction], faction)` |
| cosmetics (2.5) | `normalizeCosmetics(save.cosmetics)` |
| army roster (2.7) | `save.army.roster ?? newRoster()` |
| trophies (2.8) | `save.trophies` |
| anything else (crafted gear, loadouts, defence plan) | `save.more.<name>` |

## To decide when wiring

- **Shards have two homes.** 2.1 keeps them in the wallet (here), 2.5 in the shop's purse (`eb_shop_v1`, the live one).
  Use one. While it is the shop's, leave `currencies.shards` alone; backup codes then carry no Shards.
- **`SAVE_KEYS` in `src/leaderboard/save.ts`:** its check runs over the list, so adding a key makes every save file
  made before read as damaged. Raise its version and check old files over the old list first. Then add both the `-v2`
  key and `elemental-bases-save-v1`, or the other device's old faction wins.
