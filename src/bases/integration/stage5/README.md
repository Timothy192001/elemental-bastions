# Stage 5 put together: visits to other players' bases

The only place that joins `src/bases/social/{visits,presence,voice,trading,arena-live,safety}`. `game.ts` calls `stage5`
and nothing else: `init` once, `update` each frame, `close` when a match starts, `cityDoor` when the walkable city opens.

| File | What |
| --- | --- |
| `identity.ts` | Pure: a page's secret and the public id made from it (its hash). The id is also the player's base id and room name |
| `protocol.ts` | Pure: every message between a page and the hub, `SOCIAL` (every number), `parseSocial` |
| `hub.ts` | Server: open bases, who is where, friend news, arena messages, trades, blocks. Sockets are handed in |
| `server.ts` | Server: `SocialRooms.at(url)`: `/parties/social/all` the hub, `/parties/base/<ID>` presence, `/parties/voice/<ID>` voice |
| `party/` | The same three on PartyKit (`server/partykit.json`) |
| `client.ts` | The page's connection to the hub; comes back by itself |
| `keep.ts` | Pure, and localStorage `elemental-bases-social-v1`: the secret, trades put down, the day's paid duels |
| `tour.ts` | One visit on the screen: `CityWorld`, the walk, figures, names, voice |
| `lists.ts`, `styles.ts` | "Visit Bases" and "Who is here"; the CSS (`ebso-`) |
| `stage5.ts` | The controller |

Tests: `stage5.test.ts` (in `npm test`), `meet.test.mjs` (in `test:net`: players through the real server). In the built
game: `tools/shots/stage5.cjs` (`PART=alone` / `meet`, `PHONE=1`). Hooks `openVisits`, `visitBase`, `visitInfo`, ...

## Decided here

- **A base is open while its owner lets it be**: "Open my gates", for as long as the page is open. Visitors get a frozen
  snapshot (faction, layout seed, level, name) and can change nothing. A siege of the owner's sends them home.
- **Visitors walk the Giant City.** The Military Outpost view shows what is built on this device, so another player's
  outpost could only be drawn with their buildings in the snapshot; it does not hold them yet.
- **Four outposts** are always there, without a server.
- **Ids are proven.** The hub, presence (`owns`) and voice (`allow`) hash the secret; nobody can speak under another's id.
  Whoever is drawn or heard is somebody the hub lists in this base.
- **One list of blocked players**, safety's. Voice follows it both ways. The hub enforces a block by either side: not in
  the list of bases, shown out of the base, no trade, challenge, or friend news.
- **Trades run on the server**: a desk of its own for each. Both get a receipt, again at every connection until the page
  has stored it; until then neither can trade again. Looks only; looks bought with money stay with the buyer.
- A live duel pays the Skill Points its panel shows, on the hero's insight.

## Before it goes live

- **There is no server.** `LIVE_SERVER` in `src/net/config.ts` is empty: the published game has the outposts only.
- **The server believes a page about which looks it owns**, for looks are kept on the device. A changed page could trade
  looks it does not have. Trading between strangers needs the looks kept on a server first.
- The hub keeps everything in memory: a restart between a finished trade and a page's receipt loses that receipt.
- Voice between some networks needs a TURN server (`VoiceRooms`' `ice`). Reports wait on the device: nobody receives them.
- A new secret is a new player: a cleared browser gets round a block. The secret is not in the backup code.
- 2v2 and 3v3 are duels side by side. The name filter knows English only.
