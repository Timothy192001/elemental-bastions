# Online siege protocol (EB 4.1)

What the page and the siege server say to each other in an online attack / defend siege. Pure: both sides import
`index.ts`. Nothing in the game uses it yet, and it needs no new package.

| | page to server | server to page |
| --- | --- | --- |
| Queue | `queue`, `unqueue`, `ping` | `queued`, `matched`, `refused`, `pong` |
| Siege | `join`, `base` / `army`, `command`, `input`, `skip`, `retreat`, `ping`, `leave` | `welcome`, `base`, `ordered`, `snap`, `result`, `refused`, `pong` |

```ts
socket.send(encodeSiege({ t: 'command', n: 3, c: 'shield-march', lane: 'left' }))
const r = decodeSiegeClient(data) // also: decodeSiegeServer, decodeSiegeLobbyClient, decodeSiegeLobbyServer
if (r.ok) handle(r.msg)
else if (r.why === 'version') socket.send(encodeSiege({ t: 'refused', why: 'version' }))
```

- **Reading.** A message with a missing, wrong or out-of-range field, a list that is too long or an id given twice is
  refused whole. Fields nobody knows are dropped. Names are made fit to show (`cleanName`), not refused.
- **Version.** `queue`, `join`, `queued` and `welcome` carry `v: SIEGE_PROTOCOL`. Raise `SIEGE_REVISION` when a message
  changes. A new `PROTOCOL` (Online 1v1) makes a new version by itself, because `input` is that module's message.
- **Trust.** A page sends levels, troops and turret places, never health or damage. The server still has to check what
  the text alone cannot show: that this side may give that order (`mayCommand`), that the base or army is sent by the
  right side and only once, that the troops and turrets are ones the levels allow, that turrets stand where turrets may
  stand, and how often a page sends. There are no accounts, so `rating` and `level` are the page's own word.
- **State.** `base` holds all walls, turrets and breaches: sent at the start and to a player who comes back. A `snap`
  has every squad and hero, but only the walls and turrets that changed. Breaches are events in `snap.ev`, in order with
  the rest; `first` opens the second stage.
- `encodeSiege` keeps three decimals.

## Names shared with other steps

The Stage 2 and 3 modules were not on main when this was written, so their words are written out here, with the same
spelling: phases and end reasons (3.1), wall kinds and states (3.6), commands and refusals (3.10), troop roles (2.7),
`defenderLevel` / `destructionPct` (2.9), `searching` (2.10; its `recentWaits` is `waits` here). Two differ:

- The middle lane is `middle`, as in 3.1; the siege field (3.3) calls it `center`.
- 3.7 calls the sides `attack` / `defend`; here they are `attacker` / `defender`, as in 3.1 and 2.9.

## Test

`src/net/siege-protocol/siege-protocol.test.ts`, to add to `test:net` in `package.json`.
