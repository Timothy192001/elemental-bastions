# Army Training Ground (EB 1.11)

Train a faction's soldiers and watch them drill. Import from `index.ts`. Nothing in the game opens it yet.

- `training.ts` (pure): `SOLDIERS` (two per faction: a guard and a caller), `TRAINING` and `DRILL` (every number),
  `newTrainingGround`, `trainBlock` (why one cannot be queued), `queueTraining`, `cancelTraining`, `tickTraining`,
  `drillsAt` (who is sparring, channeling or idle at a moment, where, and how far into it).
- `training-ui.ts`: `createTrainingPanel`, the overlay (`ebtr-` CSS). It holds no state of its own.

Rules: one order is one soldier. It is paid for when queued, and its place in the camp is kept from then on, so a
finished soldier always fits. Orders train one at a time, first in, first out. Cancelling gives back all that was paid,
also for the one in training (its time is lost).

The state is plain JSON. No function changes what it is given: each returns the new state, and the new resources where
those change.

```ts
const panel = createTrainingPanel({
  read: () => ({ ground, resources }),
  write: (g, r) => { ground = g; resources = r },
})
// every tick, panel open or not (a long absence can be one big tick):
ground = tickTraining(ground, dt).ground
```
