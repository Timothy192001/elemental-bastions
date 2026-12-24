# Social safety (EB 5.6)

Friends, blocks, reports and the word filter. Import from `index.ts`. Test file for `npm test`:
`src/bases/social/safety/safety.test.ts`. No new dependencies.

- `rules.ts` (pure): the state, friend requests, blocks, reports, `SAFETY` (every limit), `normalizeSafety`.
- `name-filter.ts` (pure): `nameIssue` (for a name being chosen), `safeName` (for showing somebody else's), `maskText` (chat).
- `safety.ts`: `createSafety`, the one list the game holds (`localStorage` `elemental-bases-safety-v1`).
- `safety-ui.ts`: `createSafetyPanel`, the Friends and safety screen (`ebsf-` CSS).

```ts
const safety = createSafety({ me: () => getAccount().id, tell, sendReport })
const panel = createSafetyPanel({ safety })
panel.open()                          // friends and blocked players
panel.openPlayer({ id, name })        // a tap on a player's name
```

## What voice, trade and challenges must do

Ask before starting anything **and** before letting in anything that arrives:

```ts
const no = safety.refusal(player.id, 'trade') // 'voice' | 'trade' | 'challenge' | 'message' | 'friend'
if (no) return say(no)
```

and end what is already running when a block comes: `safety.onChange(() => { if (safety.refusal(peer.id, 'voice')) hangUp() })`.
Show every other player's name through `safeName`, every message through `maskText`, and give friend news from the
network to `safety.receive(from, news)`.

## Before it goes live

- **A server has to hold the line too.** This list is on the player's own device. A server should check
  `pairMayMeet` (a block by either side counts) and run `nameIssue` again.
- `from.id` must be proven by the server. Account ids are made on the device today, so a blocked player could come
  back with a new one, and the online duel (`src/net/protocol.ts`) sends names but no ids yet.
- Without `sendReport`, reports wait on the device and nobody reads them. Someone has to receive and act on them.
- The filter knows English only. It keeps to whole words so that names like Yoshitaka and Cassandra pass; a bad word
  hidden inside another word can get through, which is what reporting a name is for.
