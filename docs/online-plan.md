# Online play: the plan (MASTER_PLAN 5.6)

Written 9 Dec 2026. **Nothing online has been built.** This plan says what online play would take, so Tim can
choose. The recommended choice is logged under "Decisions Tim can change" in `MASTER_PLAN.md`.

## Where the game is today

- A static site on Netlify: no server, no accounts, no database. Everything runs on the player's phone or computer.
- **Offline vs bots works.** On the first visit the service worker (`public/sw.js`) saves every file the game
  loads. After that, the game opens and plays with no internet (checked with `tools/shots/offline.cjs`; see
  HANDOFF 5.6). One limit: it saves files as they are used, so the phone must have played one match online
  first (every captain and texture loads in that match).
- The whole fight (fighters, bots, bending, towers, posts) runs inside `game.ts` together with the drawing. To
  share a fight between devices, the rules must first run without the drawing (see step 1 below).

## The questions

### 1. Who hosts the fight?

| Option | How it works | Cost and accounts | Good | Bad |
| --- | --- | --- | --- | --- |
| **A. One player's device hosts (recommended)** | The host's phone runs the real fight, bots included. Friends' devices send their button presses and draw what the host sends back. Devices talk directly (WebRTC). | A small free "matchmaking" service so devices can find each other, plus a relay server for the ~10-20% of networks that block direct links. Both have free tiers but need an account (Tim's). | Stays a static site. No server to run. Fits co-op vs bots. | The host's phone does all the work, so about 4 players at most. A host who leaves ends the match (or hands over). Players can cheat a little on their own device. |
| B. A game server hosts | A small server (for example Node with Colyseus) runs every fight. | A monthly bill and an account with a hosting company; someone has to keep it running. | Fair (no cheating), bigger matches, host can't quit. | Costs money every month; needs the rules split from the drawing first (same as A); more to maintain. |
| C. A ready-made online service (for example Photon) | A company runs the rooms and relays the messages. | An account; free up to a small number of players at once, then paid. | Quickest to start. | Tied to that company; same host problems as A unless you pay for their server logic. |
| D. Stay offline | Keep single player vs bots. | None. | Nothing to build or pay for; Phase 6 combat can change freely. | No playing with friends. |

### 2. How does a fight stay the same on every screen?

For option A (the same ideas apply to B):

- **The host decides everything that matters**: hits, damage, deaths, posts, tickets. Other devices never decide
  a hit themselves; this stops two screens disagreeing about who won a sword clash.
- **Guests send inputs** (stick, look, buttons) about 30 times a second. Their own fighter moves at once on their
  own screen (prediction) and is gently corrected if the host disagrees.
- **The host sends snapshots** about 15-20 times a second: where every fighter and shot is, their health, the
  posts and tickets. Each guest draws everyone else slightly in the past and slides them between snapshots
  (interpolation), so movement looks smooth.
- **Sword fights and lag:** a guest's strike is checked by the host "as the guest saw it", about 0.1 s back
  (lag compensation), so a hit that looked clean on the guest's screen still counts. Parries need the same care;
  this is the hardest part with timing-based combat.
- **Bots** run only on the host; guests just see them in the snapshots.
- **Effects** (particles, sounds, footprints) are made on each device from the snapshots, so they are not sent.
- Size: about 40 fighters × ~16 bytes × 20 a second ≈ 13 KB/s per guest: fine on phones.

### 3. What would have to be built (for option A)

1. **Split the rules from the drawing.** Move the fight state and the per-tick rules out of `game.ts` into a
   module that runs without three.js (most of the pure rules are already in their own files: `move.ts`,
   `guard.ts`, `combo.ts`, `bend.ts`, `posts.ts`, `towers.ts`, `squad.ts`, `classes.ts`). Biggest job. Best done
   **after Phase 6**, because Phase 6 is changing the moves and the controls.
2. Make the fight step at a fixed rate (for example 30 times a second) and use a seeded random number generator,
   so the host and the tests give the same results.
3. Inputs and snapshots as small messages; prediction for your own fighter, interpolation for the rest.
4. A lobby: "Host a match" shows a short room code; "Join" takes the code. Uses the free matchmaking service.
5. Co-op first (friends together vs bots, in Conquest or Siege), then player vs player.
6. Leaving and rejoining, the host leaving, and a phone going to sleep.

Each part is a MASTER_PLAN-size step or bigger. Parts 4 and the relay need an account, which only Tim can make.

## Recommendation

**Do not build online yet (option D now, option A later).** Finish Phase 6 (combat and controls) first, because
online play has to be built around the final moves. Then, if Tim wants friends to play together, build
**option A: co-op vs bots with one player's phone hosting, 2-4 players, joined by a room code.** It keeps the game
a free static site, and co-op hides most lag problems (bots don't complain about lag). Move to a real server
(option B) only if player-vs-player matches become the main draw.
