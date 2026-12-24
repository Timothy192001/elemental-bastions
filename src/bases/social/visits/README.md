# Visiting bases in peace (EB 5.1)

Walk about another player's base without changing it. Import from `index.ts`. No new packages.

- **Test file for `npm test`:** `src/bases/social/visits/visits.test.ts`
- CSS prefix `ebvi-`, z-index 20. Nothing is stored.

| File | What |
| --- | --- |
| `snapshot.ts` | `BaseSnapshot`, what others may see of a base (never the purse). `takeBaseSnapshot` from a save, `readBaseSnapshot` makes anything received safe, `snapshotLayout` builds the base from faction and seed. All frozen copies. |
| `sources.ts` | `VisitSource`, where bases come from (it can only read). `neighbourSource`: four computer-made bases, `NEIGHBOURS`. |
| `session.ts` | `createVisitSession`: home, travelling, visiting. One trip at a time, 10 s of patience, only in peace. `HOME_NOTES`: words for why a visit came to nothing. |
| `walk.ts` | The visitor's walker: arrives inside the War Gate, which is shut; the gate's prompt goes home. The owner's buildings have no prompts. |
| `visit-bar.ts`, `visits.ts` | The bar with **Return home**, and `createVisits`: all of it in the running game. |

## Wiring

```ts
const visits = createVisits({
  source: neighbourSource,
  atPeace: () => true, // false while a siege runs
  onArrive: ({ layout, walker }) => { /* hide the own base, draw `layout`, camera and figure follow `walker` */ },
  onHome: (reason, left) => { /* take `left` down, show the own base; HOME_NOTES[reason] unless 'returned' */ },
})
void visits.start(NEIGHBOURS[0].id)
// each frame, in place of the own walker's update while `visits.away`:
visits.update(dt, controls.read(dt))
if (visits.visit) placeWalker(visits.visit.walker, figure, camera)
```

`onHome` also comes when the visitor never got away; `left` is then null. `visits.destroy()` belongs where a match starts.

## Left to others

- **Real players' bases:** the repo has no server that keeps bases, so only the computer-made neighbours can be visited
  today. A server stores what `takeBaseSnapshot` gives (with `underSiege`) and answers `VisitSource.load(id)`.
- **The seed:** the save does not hold the base's layout seed yet. Whoever shows the player their own base must pass the
  same seed to `takeBaseSnapshot`, or visitors see another one.
- **Drawing the base:** nothing draws a `BaseLayout` yet. Upgraded buildings (EB 2.2) are not in the snapshot; adding
  them means a field here and `SNAPSHOT_VERSION` 2.
