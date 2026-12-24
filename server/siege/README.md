# Siege rooms and matchmaking (EB 4.2)

The server's side of an online siege: a queue that pairs an attacker with a defender of about the same trophies, and a
room where the two exchange orders and get snapshots and one result. No new package. Import from `index.ts`; what needs
node is in `node.ts`.

| File | What |
| --- | --- |
| `protocol.ts` | Every message, both ways, and the checks on what a page sends (`parseQueue`, `parseSiege`) |
| `trophies.ts` | `bandAfter` (how far apart two may be) and `trophyChange` (what a siege is worth) |
| `siege-queue.ts` | `SiegeQueue`: 100 trophies apart at first, 100 more every 5 s, 800 at most; after 30 s `{ t: 'ai' }` |
| `siege-room.ts` | `SiegeRoom`: seats, orders, snapshots (10 a second), lost connections, the result |
| `sim.ts` | `SiegeSim`: what a room needs from the siege's rules |
| `stand-in-sim.ts` | A small siege to run rooms with until the real rules are plugged in. Not for play |
| `node.ts` | `SiegeHost` for a server that is already there, `startSiegeServer` for one of its own |
| `party-lobby.ts`, `party-room.ts` | The same two on PartyKit |

## How a siege goes

1. Page opens `/parties/siegelobby/all`, sends `{ t: 'queue', v: SIEGE_PROTOCOL, role, name, faction, trophies }`, and a
   `{ t: 'ping', c }` every second from then on (15 s without a message and it is dropped; 10 s in a room).
2. It hears `queued` (again whenever the band widens), then `matched` with a room code, or `ai`: play the computer.
3. Page opens `/parties/siege/<room>` and sends `hello` with the same fields, `token: ''` and a `loadout`. If the rival
   is not there within 8 s it hears `ai` as well.
4. Orders: `{ t: 'command', s: 1, 2, 3..., c: { command, squads?, lane?, target?, x?, z? } }`, the shape of the attack
   commands' request (EB 3.10). Each gets an `ack`; one that is taken reaches both sides in the next `snap`.
5. A page that lost its connection sends `hello` with its token. The siege stands still meanwhile, 20 s per player in all.
6. `over`: winner, why, and both players' trophies. `void` moves none.

## Wiring

Node, in `server/node.ts` (`startDuelServer`):

```ts
const siege = new SiegeHost({ clock, origins: o.origins })          // import { SiegeHost } from './siege/node.ts'
http.on('upgrade', (req, socket, head) => { if (siege.upgrade(req, socket, head)) return; /* ...as before */ })
// and in close(), before http.close: siege.close()
```

PartyKit, in `server/partykit.json`: `"parties": { ..., "siegelobby": "siege/party-lobby.ts", "siege": "siege/party-room.ts" }`.

The real siege: give `makeSim` to `SiegeHost` (and to `SiegeRoom` in `party-room.ts`), a function that returns a `SiegeSim`
built on the Stage 3 rules. Those must run without DOM and Three.

## Limits

- **Trophies are the page's word.** There are no accounts on the server, so it can only decide what a siege changes, not
  what somebody had before. `onResult` is where a server that keeps the books would hook in.
- Two pages of one person can queue on both sides and meet. That too needs accounts.
- A room does not ask the queue who was matched: whoever knows its code may take a seat. Codes are 12 random characters.
- The numbers for bands, waits and trophies are first guesses. The War Gate's `aiAfterSeconds` should be `QUEUE.aiAfter`.

## Test file (add to `test:net`)

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning server/siege/siege.test.ts
```
