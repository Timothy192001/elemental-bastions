# Telemetry: what players pick, finish, replay and leave

Records four kinds of event (`pick`, `start`, `end`, `drop`) in a ring of the newest 500 on the device
(`localStorage` `eb_telemetry`). **The game does not call it yet**: it was built apart from the core files on purpose.

## Privacy

- An event is numbers and words from fixed lists: mode, element, seconds played, result, how far the player had come. No
  name, account id, device details or free text; `cleanEvent` drops anything else. The UTC day is kept, not the time.
- `visit` is a random word made on every page load. It ties one visit's events together and nothing more.
- Nothing leaves the device until there is an adapter **and** the player said yes (`setShare(true)`; off by default), and
  then only what is recorded from that moment on. A browser that sends Global Privacy Control or Do Not Track is never sent from.
- A server sees the sender's address, as any server does: do not store it with the events.

## Modes and elements

| Recorded as | The game's modes today |
| --- | --- |
| 1v1 Arena `arena-1v1` | Duel, Trial, Trial 2, Online 1v1 |
| 3v3 Arena `arena-3v3` | none yet: pass `'arena-3v3'` when it exists |
| 3v3 Large-Scale `large-3v3` | none yet: pass `'large-3v3'` |
| City Last Stand `city-stand` | Last Stand |
| `other` | Siege, Conquest, Fortress Siege, Combat Depth (told apart by the event's `game`) |

Fire is Flame, Water is Tide, Earth is Stone, Air is Gale. To count a mode elsewhere, change `MODE_OF` in `names.ts`.

## Hooks for `game.ts`

```ts
import { telemetry } from '../telemetry/index.ts'

// openMode(m), first line
telemetry().pick(m)
// start(), after saveMatchSetup(this.setup)
telemetry().start(this.setup.mode, id, () => this.stats.time)
// finishIntro(), after this.phase = 'play'
telemetry().fighting()
// showEnd(), after `const win = ...`
telemetry().end(win ? 'win' : 'loss')
// showMenu(), first line
telemetry().leave()
```

A rematch needs no call: the same mode and element started from the end screen is one. Closing the page is noticed too; if
a phone throws the page out, the match is counted as left on the next visit. (With the game open in two tabs, one tab's
running match can be counted as left when the other loads.)

## Reading it

`report(telemetry().ring.events())` gives this device's numbers as text, `summarize(...)` as an object. For everybody's:

```ts
telemetry().setAdapter(httpAdapter('https://example.com/events')) // POST { v: 1, events: [...] } as text/plain JSON
telemetry().setShare(true) // from a switch the player turns on
```

The server puts every event through `cleanEvent`, drops doubles by `visit` + `n`, and hands the list to `summarize`.

Test: `node --experimental-strip-types --disable-warning=ExperimentalWarning src/telemetry/telemetry.test.ts`
