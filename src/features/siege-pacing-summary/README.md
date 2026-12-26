# Siege pacing and summary

Attack and Defend in tighter waves, and an end that is read at a glance and played again with one tap. A plugin (`AGENTS.md`);
CSS prefix `ebps-`. Nothing is added to the HUD: a line about a wave goes by itself, everything else is on the end cards.

| | Base siege (War Gate, attack and defend) | Raid on the walkable city ("Defend") |
| --- | --- | --- |
| **Waves** | the wall, the Plaza, the Citadel | as they are (`siege-wave-pacing`) |
| **Lines** | "Wave 2 of 3 / Take the Plaza" for 2.4 s, "Wave 1 cleared / in 1:12" for 1.9 s; a defense reads "The wall is lost / held for 1:20" | as they are |
| **Tempo** | shields go up where the guns reach; fresh men at the start of each wave inside | as it is |
| **End** | damage dealt, waves cleared (a defense: held), time | damage by everybody who defends, waves cleared, time |
| **Ways on** | Rematch, Return to Base | Rematch, Return to Base (they were "Replay" and "Return to City") |

A campaign siege ends with `campaign-flow`'s summary: it gets damage and waves beside its time, and Rematch between "Return to
your city" and "Full report".

## Tempo

- **Outside**, a Shield March crossed the whole field behind its shields, at a third of a walk, most of it where nothing could hit
  it. Now it walks to 5 m before a gun's reach (or 31 m before the wall) and raises them there.
- **Inside**, the other side's next men come soon after a wave begins instead of whenever their clock says: an attack meets the
  garrison's within 16 s of the Plaza and 5 s of the Citadel, a defense the enemy's within 6 and 4 s. No men are added.
- 144 pairs of whole sieges, computer against computer, the same with and without it (`trophies` is the level of both sides):

| Trophies | Attack wins | Until the first shot | the slowest tenth | Whole siege |
| --- | --- | --- | --- | --- |
| 0 | 72 → 76 % | 48 → 41 s | 76 → 61 s | 182 → 183 s |
| 460 | 82 → 84 % | 52 → 41 s | 88 → 65 s | 166 → 160 s |
| 1200 | 72 → 69 % | 38 → 32 s | 66 → 45 s | 172 → 170 s |

  Tried and left out: squads that run to the wall. The attack then won 86 % at 0 trophies and 44 to 51 % at 1200.

## Decisions

- **A rematch of a siege against a rival counts like the first**: the same two armies, trophies, loot and losses again. (The game
  had a rematch for Arena fights only.) Restart in the pause menu stays away in such a siege, as before.
- **Damage** in a base siege is the player's own, as the game counts it. A raid does not keep the player's apart, so its card says
  "Damage by all".
- **Said once.** Hidden, in these two fights only: `battle-cinematics`' "Battle summary" (a siege's waves stayed 0 in it, a
  raid's damage and time too, and in the raid's card it pushed the buttons off a phone held sideways) and `war-gate-tactics`'
  wave words in a base siege. A siege's champion goes by its name, without the "Wave 3" of its own count.
- A wave's line stands under the announcer's. On a phone an open Orders drawer has the page to itself, and the line is not shown.
- A press in the first 0.45 s of an end card was meant for the fight and does nothing.
- A rematch has no walk-up, and a raid's never leaves the city, so `siege-loot-relics` kept the last fight's relic for the next end
  card. Its line now goes as each new fight begins.

| File | What |
| --- | --- |
| `register.ts` | the plugin: when what is shown, the rematch, the champion's name |
| `rules.ts` | pure: every number, what is said and when, what a fight came to |
| `pace.ts` | the tempo, on the siege's own clock |
| `banner.ts`, `page.ts`, `styles.ts` | the line, the end cards, their look (`ebps-`) |

It writes to the page when something changes, never by the frame, and leaves about 40 bytes a tick to the collector.

## Checks

```bash
node --expose-gc --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-pacing-summary/siege-pacing-summary.test.ts   # in npm test, by tests/siege-pacing-summary.vitest.ts
npm run build && PART=attack SIZE=390x844 OUT=<folder> node src/features/siege-pacing-summary/lab/check.cjs   # PART=defend, campaign, raid; 844x390 by itself; two minutes each
```
