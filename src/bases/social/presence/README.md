# Social presence (EB 5.2)

See the other players who are visiting the same base walk about in real time. Import from `index.ts`.

- `protocol.ts` (pure): the messages, `PRESENCE` (every number), `parsePresence`, `readBaseId`.
- `room.ts` (server, pure): `PresenceHub` (all bases of a server) and `PresenceRoom` (one base): who is in, how many may
  be, a place kept for 8 s after a dropped connection, nobody faster than a sprint, nobody outside the field.
- `track.ts` (pure): one walker's steps (at most 10 a second, each with its own time) as a smooth walk.
- `client.ts`: `PresenceClient`, the page's connection. `visitors` is this frame's list; it comes back by itself.
- `figures.ts`: `VisitorFigures`, a body for each visitor (made by `createBaseHero`), one at a time, less detail far off.
- `nameplates.ts`: `Nameplates` (`ebvp-` CSS), `factionBadge(faction)` for menus and lists too.
- `party.ts`: the room on PartyKit. Not exported: it is a server file.
- `lab/`: a full base on a simulated bad line. `npm run dev`, then `/src/bases/social/presence/lab/`. Not in the build.

Limits: 8 visitors in a base, up to 16 with `capacityOf`. The owner does not count and always gets in, **if** the server
is given `owns(base, key)`; without it nobody is taken for the owner. Nothing in the game makes such a key yet.

Traffic: about 2 KB a second to each page in a full base where all run; nothing but a ping while everybody stands.

Test: `src/bases/social/presence/presence.test.ts` (plain node). No new dependency.

## Wiring

Server, `server/node.ts` (the hub has the same `open` / `message` / `closed` as the duel's rooms):

```ts
const PATH = /^\/(?:parties\/(main|lobby|base)|party)\/([A-Za-z0-9]{1,32})\/?$/
const bases = new PresenceHub({ clock, rand: secureBelow })
// in 'upgrade', before the duel's own limits:
if (at[1] === 'base') {
  const room = wss.clients.size < maxConnections ? bases.room(code) : null
  if (!room) return refuse('503 Service Unavailable')
  return wss.handleUpgrade(req, socket, head, (ws) => join(ws, room))
}
// in close(): bases.finish()
```

PartyKit instead: `"parties": { "lobby": "party-lobby.ts", "base": "../src/bases/social/presence/party.ts" }`.

Page, where the base is drawn (`walker`: the `BaseWalker`; `duelServer()` is '' when there is no server: skip it all):

```ts
const presence = new PresenceClient({ server: duelServer(), base: baseId, name, faction, look })
const figures = new VisitorFigures({ parent: scene, make: (v) => createBaseHero(v.faction, v.look) })
const plates = new Nameplates(hud)
presence.enter(walker.state)
// each frame, after walker.update and placeWalker:
presence.update(dt, walker.state)
figures.update(dt, presence.visitors, camera.position.x, camera.position.z)
plates.update(presence.visitors, camera, innerWidth, innerHeight)
// on the way out:
presence.leave(); figures.dispose(); plates.dispose()
```

When the page comes back to the front call `presence.wake()`. `PRESENCE_TROUBLE[presence.trouble]` is what to tell the
player when `presence.state` is `'failed'`.
