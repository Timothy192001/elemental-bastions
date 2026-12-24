# Queue screen for online sieges (EB 4.5)

Searching, the estimated wait, "Fight an AI base now", and the curtain between the queue and the walk-up cutscene.
Import from `index.ts`. No new packages.

- **Test file for `npm test`:** `src/bases/matchmaking/queue-ui/queue-ui.test.ts`
- CSS prefix `ebqs-`, z-index 40 (the curtain is over the cutscene's 17). Nothing is stored.

| File | What |
| --- | --- |
| `flow.ts` | `QueueFlow` (pure): the visit from the search to the open curtain. Every number is in `FLOW`. |
| `messages.ts` | `hearQueue(link, msg)` (pure): the queue messages of EB 4.2 and of EB 4.1, whichever server is used. |
| `queue-screen.ts`, `styles.ts` | `createQueueScreen`: the page. |

## Wiring

```ts
const queue = createQueueScreen({
  search(link) { // returns how to stop; called once per search, however it ends
    if (!server) { link.lost('no-server'); return () => {} }
    const ws = new WebSocket(`${server}/parties/siegelobby/all`)
    ws.onopen = () => ws.send(JSON.stringify({ t: 'queue', v: SIEGE_PROTOCOL, role: 'attack', name, faction, trophies }))
    ws.onmessage = (e) => hearQueue(link, JSON.parse(e.data))
    ws.onclose = () => link.lost()
    const beat = setInterval(() => ws.readyState === 1 && ws.send(JSON.stringify({ t: 'ping', c: performance.now() })), 1000)
    return () => { clearInterval(beat); ws.close() }
  },
  async onBattle({ role, opponent, room }) { // the page is black: put the siege up. room null = against the computer
    await startSiege(role, opponent, room)   // ends with `this.siegeCut = new SiegeCutscene(...)`, `await siegeCut.ready`
  },
  onCancel: () => openBase('war-gate'),
  reduceMotion: () => this.reduceMotion,
})
// the War Gate's onAttack; `ai` is a base of generateAiBase (EB 2.11) or pickAiBase (EB 2.10)
queue.open({ me: { name, faction, trophies }, ai, expected: gate.attack.waitSeconds, aiAfter: gate.attack.aiAfterSeconds })
```

`queue.isOpen` belongs in the game's `overlayOpen()`, `queue.close()` where a match is left (not in `start()`: that runs
under the curtain), and `.ebqs-root` in the list of `covered()` in `src/hub/hub.ts`.

- The curtain opens when what `onBattle` returned has settled, so the first frames of the cutscene are not seen being
  loaded. Step the cutscene only from then on. If it fails, the player is back on the screen with the AI base and
  "Search again".
- While it opens, keys and touches already go through: the cutscene's Skip works.
- A siege that never settles leaves the page black. `queue.close()` takes the curtain down at any moment.

## What the player sees

- **Estimated wait:** the server's, else the War Gate's. Without one, or when it is long overdue, how long it can take at
  most: "Up to 25 s", the time until an AI base steps in. With neither it says so. EB 4.2 sends no estimate, only that
  limit; EB 4.1 sends the last waits.
- **Online / Offline** is about the siege server: online once it has answered. When the device itself loses its connection
  the search stops, and starts again by itself when it is back. After 12 s without a first answer it counts as offline;
  a connection that goes quiet later is for the host to notice (`link.lost()`).
- **The AI base** can be chosen at any moment, offline too, and is always shown as AI.

## Next to EB 2.10

`src/bases/matchmaking/queue/` (EB 2.10, not on main when this was written) has a queue overlay of its own, made before
there was a siege server. Use one of the two. This one adds the server's messages, the connection and the hand-over to
the cutscene; which AI base stands in stays with 2.10 / 2.11.
