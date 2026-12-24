# Defense while you are away (EB 4.4)

Your saved layout (traps, soldiers per road, stance) fights attacks that come while you are gone, and the results are
shown when you return. Import from `index.ts`. No new packages.

- **Test file for `npm test`:** `src/bases/defense-async/defense-async.test.ts`
- CSS prefix `ebda-`, z-index 40. Storage key `elemental-bases-defense-v1`.

| File | What |
| --- | --- |
| `plan.ts` | The layout (pure): three roads, nine trap places, `garrisonOf` a camp plus the gate watch (6 guards, 3 callers at every base), `fitLayout` makes any stored or received layout valid. Numbers in `PLAN`, `TRAPS`. |
| `resolve.ts` | `resolveDefense(snapshot, attack)` (pure): the same attack on the same defense gives the same report on every device. Numbers in `FIGHT`. |
| `away.ts` | Raids by time away, each attack fought once, reports (the last 20), the store. Numbers in `AWAY`. |
| `defense-ui.ts` | The screen: Layout and Reports. Every change is saved at once. |
| `keeper.ts` | `createDefenseKeeper`: all of it in the running game. |

## Wiring

```ts
const defense = createDefenseKeeper({
  faction: () => loadBasesSave().faction,
  level: () => loadBasesSave().base.level,
  camp: (f) => baseHubInfo().state.camps[f] ?? null,
  busy: () => this.phase !== 'menu' || this.overlayOpen(), // results wait for the menu
})
defense.start()            // once, after the loading screen has lifted (main.ts, by `firstFaction`)
defense.open()             // the layout editor; defense.open('reports') for the results
```

`defense.isOpen` belongs in the game's `overlayOpen()`, `defense.close()` in `start()`.

## Where attacks come from

The repo has no server that keeps bases, so **attacks by other players are not delivered by anything yet**. The two
ends are ready: `onSaved(snapshot)` is what a server would store, and `attacks(since)` is where it hands over `Attack`
records (checked by `normalizeAttack`; one delivered twice counts once; a failed request is repeated on the next return).
Until then raiders come, labelled as such: one at most every 4 hours away, the last 3 of them, 0.7-1.35 times the garrison.

## Left to others

- **Payouts:** nothing is paid or taken here. `onReports` gets each new report once; `siegeResultOf(report)` is the
  input of `siegePayout('defender', ...)` (EB 2.9).
- **Hurt defenders** recover by themselves; the camp loses nobody.
- **The siege field (EB 3.3)** uses the same lane ids and trap kinds. It has four fixed trap zones, this has nine places
  (`TRAP_SLOTS`, at `FIGHT.trapAt` of the road); a live siege against a saved layout has to map one to the other.
- **The camp is not in the save yet.** While it is unknown the soldiers of the last saved layout defend; once a camp
  with somebody in it is there, the layout follows it.
