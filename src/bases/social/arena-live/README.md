# Live arena (EB 5.5)

Visitors of one hangout challenge each other to live duels: 1v1, 2v2 or 3v3, with watching, rematch and Skill Points.
Import from `index.ts`.

- `messages.ts` (pure): what the pages say to each other; `parseLive` rebuilds everything that arrives from checked parts.
- `live.ts` (pure): `ArenaLive`, one per page: every match in the hangout, the player's own, whom they watch. `LIVE` has the times.
- `rewards.ts` (pure): `teamWinner`, `payLive`, the day's ledger. `LIVE_PAY` has the numbers.
- `duel-link.ts`: `followDuel`, from a `DuelClient`'s room to its result; `SnapRelay`, the picture for those who watch.
- `screen.ts`: the game's own online duel screen, sent straight to its room.
- `arena-live-ui.ts`, `styles.ts`: the overlay (`ebal-` CSS).

## Rules

- A match is one to three ordinary online duels **side by side**: the duel server has two seats a room. Most duels won
  takes the match, then most rounds, otherwise it is a draw. Everybody fighting in one ring needs a room for four or
  six in `server/`, which this step does not touch.
- Everybody asked has to say yes. Challenges run out after 45 s. A "no" keeps the same player's challenges away for 15 s.
- The room's code goes to the two fighters only. One fighter sends the picture on, ten times a second, to at most 12
  who watch; nothing is sent while nobody does.
- Pay is the arena doors' at Medium (win 15 / 24 / 36, draw half, loss a quarter), five matches a day against the same
  person. Giving up, leaving before the match is decided, or a duel nobody came to pays nothing.
- A page that is loaded again in a fight goes back into the duel by itself (`src/net/entry.ts`), but not into the match:
  no pay and no rematch for that player.
- The duel server decides each fight, but the pages report the results, and Skill Points are kept on the device: a
  changed page could lie about them.

## Wiring it in

```ts
const arena = createArenaLive({ channel, onReward: (r) => bank(r), ledger, free: () => !inMatch, onClose })
arena.open()       // at the arena doors of a base with visitors
arena.isOpen       // true: the base holds still (put it in `overlayOpen`)
arena.destroy()    // the player leaves the hangout
```

- `channel` (`LiveChannel`) is the visiting step's: `me`, `others()`, `send(to | null, json)`, `listen(got)`. `from` must
  be the sender's real id, given by the connection and not by the message. A picture message is about 1-3 KB.
- `onReward` gives `points` for a plain Skill Points purse and `activity` for hero mastery's `award()` (EB 2.3): use one.
- `ledger` is `{ read, write }` on the save, with `normalizeLedger` on reading; without it the day's count is lost on a reload.
- **A duel server has to run**: `LIVE_SERVER` in `src/net/config.ts` is empty, so in the published game the panel says
  that live duels are not open yet.
- `screen.ts` reads `DuelScreen`'s private `client` (checked by the compiler). A public option there would be better.
- Test, for the `test` script: `src/bases/social/arena-live/arena-live.test.ts` (about 10 s; real rooms from `server/`).
