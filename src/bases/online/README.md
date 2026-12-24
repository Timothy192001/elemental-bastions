# Online siege sync (EB 4.3)

The page's side of an online siege: a smooth picture from the server's snapshots, orders with their answers, and coming
back after a dropped connection. No DOM, no Three.js, no new package. Import from `index.ts`. Nothing uses it yet.

- `wire.ts`: the messages. The order `C`, the stepwise state `S` (stage, walls, turrets), the events `E` and the result
  `R` are type parameters: plain JSON from the siege modules.
- `siege-buffer.ts` `SiegeBuffer`: squads and shots between two snapshots. A squad takes curves, slows to a stop when
  news is late and then glides back; a shot flies its real arc from the moment it was fired; an event comes once, at its
  own `ms`. The view and its lists are used again each frame: read them, do not keep them.
- `orders.ts` `OrderBuffer`: numbered orders. `pending` is what to show as on its way; `onend` says how each ended.
- `seat.ts` `SiegeSeat` (for the server): back within 20 s (`NET.grace`), each time anew, or the computer has the side
  for good.
- `siege-client.ts` `SiegeClient`: ties them to a WebSocket. `link`, `trouble`, `left` (seconds to come back), `seats`.

From `src/net/`: `mixAngle` and `LERP` (interpolate.ts), `InputBuffer` (the hero's stick), `NET`, `CLOSE`, `Socket`.
`SnapBuffer` itself is made for two duellists and builds new objects every frame, so squads have a buffer of their own.

## Wiring

```ts
const net = new SiegeClient<CommandRequest, SiegeView, SiegeEvent, SiegeResult>({ store: sessionStorage })
net.join(url, { name, faction })        // or net.resume() after a reload
net.order({ command: 'scatter' })       // a command button
const v = net.view()                    // every frame: v.squads, v.shots, v.state, v.ev
```

Call `net.wake()` on `online` and when the page is shown again, `net.leave()` on the way out, and set `net.hero = true`
while the player steers a hero (`net.input`). A hero can be sent as a squad of one.

## What the server has to do

It does not exist yet; these are the promises the client relies on.

- One `SiegeSeat` per side. A closed or silent (about 4 s) connection: `drop(now)`. Each tick `step(now)`: true once, when
  the computer's commander takes over. A `hello` with the seat's token: `back(now)`, then `welcome` (with `cmd: seat.cmd`)
  or `refused` `'ai'`. `leave`: `seat.leave()`. The siege itself goes on meanwhile.
- An older connection of the same seat is closed with `CLOSE.replaced`.
- `cmd`: only when `seat.fresh(s)`; answered with `{ t: 'cmd', s, ok, why }`. Numbers may have gaps.
- Snapshots 10 to 20 times a second, `ms` always going up, and something at least every 4 s (`pong` counts).
- Everything that comes from a page has to be checked there; this module checks nothing on the server's behalf.

## Test

To be added to the `test` script:

```
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/online/online.test.ts
```

`VERBOSE=1` prints how smooth a walking squad is per connection.
