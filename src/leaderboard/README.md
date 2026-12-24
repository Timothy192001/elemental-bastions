# Leaderboard, public profile and saves

Rules and adapters, no screens. **The game does not call them yet**: they were built apart from the core files on purpose.

- `profile.ts`: `profileOf(getAccount())` is how others see the player: a clean name, a crest, and a public key made from
  the account's id (the id itself is never shown or sent). `publicNameProblem` says in one line why a name cannot be
  public. Its word list is a first sieve only; a server that shows names needs its own moderation.
- `save.ts`: `saveText(takeSave(localStorage))` is the whole save as one file, `readSave(text)` checks one,
  `applySave(localStorage, save)` puts it in place, all or nothing; **load the page again afterwards**.
  `syncSave(localStorage, cloud)` works with any `SaveAdapter` (`pull`, `push` with the last revision). It never overwrites
  progress by itself: when both sides moved it gives `conflict`; ask the player and call it again with `'local'` or `'cloud'`.
  A new kind of progress needs its key in `SAVE_KEYS`.
- `boards.ts`: one board for each of the four modes. The arenas and large-scale keep an Elo rating (`ratingAfter`), City
  Last Stand the best `standScore` (waves, then foes felled).
- `adapters.ts`: `localLeaderboard` (this device), `httpLeaderboard` (a backend), `storefrontLeaderboard` (Steam and
  others through a small bridge), and `withFallback(online or null, localStorage)`: always writes here, sends when it can,
  keeps what did not arrive for the next `retry()`, and says in `source` where the shown board came from.

```ts
const boards = withFallback(null, localStorage) // later: httpLeaderboard('https://…', { token })
const me = profileOf(getAccount())
await boards.submit('city-stand', entryOf(me, 'flame', standScore(waves, kills), Date.now()))
const best = await boards.top('city-stand', 20)
```

Scores come from the player's own page and can be made up. A backend that ranks people has to check them, or work them out
itself as the Online 1v1 server could. Put names on the page with `textContent`.

Test: `node --experimental-strip-types --disable-warning=ExperimentalWarning src/leaderboard/leaderboard.test.ts`
