# Stage 4, put together

The only place that joins the Stage 4 modules. `game.ts` uses `stage4` from `index.ts` and nothing else of this folder:
`hooks` go into `stage2.init` and `city.init`, then `init` once, `ready` when the loading screen lifts, `update` each frame,
`close` when a match starts, `crowd` / `crowdRest` round the siege's drawing, `dispose`.

| File | What |
| --- | --- |
| `stage4.ts` | The controller: queue, defense, title screen, guide, note |
| `loadout.ts` (pure) | What two players swap: walls, turrets, stance, squads. Read by page and server; trusts nothing |
| `swap-sim.ts` (pure) | The server's `makeSim`: hands each side the other's checked loadout |
| `wire.ts` | A socket that lets the client of 4.3 speak to the server of 4.2, and `meetRival` |
| `keep.ts` | A copy of the profile and the saved defense in the whole save (4.8); heals, restores a backup |
| `backup-panel.ts`, `styles.ts` | The Backup panel and Stage 4's CSS (`ebs4-`) |
| `crowd-band.ts` | `SiegePerf` (4.6) for the siege's crowd: how many soldiers are drawn in full detail |

## How an online siege goes

War Gate -> queue (4.5) -> the server's `siegelobby` pairs an attacker with a defender -> both enter the room and get the
other's loadout -> both leave it -> each plays the whole siege on their own device against the rival's real walls, turrets and
soldiers, **led by the computer**, and the page says so. Each has a result and pay of their own. It is no shared battle.

The computer's base instead: after 30 s with no rival, at once by its button, when there is no server or it goes away,
and when the rival does not arrive (8 s).

The server is the duel server (`npm run server`; `/parties/siegelobby`, `/parties/siege/<CODE>`), its address is
`duelServer()` in `src/net/config.ts`. **The published game names none, so there everybody meets AI bases.**

## Not done

- The protocol module of 4.1 (`src/net/siege-protocol`) is tested but unused: 4.2 has messages of its own.
- On PartyKit the rooms have no `swapSim` (`party-room.ts` takes none), so a match there ends with the AI base.
- Trophies and loadouts are the page's word: the server checks their shape, not that they were earned.
- Nothing stores bases on a server: who comes while the player is away are raiders, named so. A held raid pays, a lost one
  takes nothing. Of the saved layout a live siege uses none; its stance is the one picked at the War Gate.
- Of 4.6 only the crowd's near band and the readout (`siegePerf()`) are used; the siege's rules run every tick as before.
- Coins and Shards are not in a backup code.

## Checks

`stage4.test.ts` (in `npm test`), `meet.test.mjs` (in `test:net`: two players through the real server),
`tools/shots/stage4.cjs` (`PART=new`, `away`, `online`) in the built game.
