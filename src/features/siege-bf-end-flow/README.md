# Siege end-flow: breach, storm the keep, victory or defeat

Siege redesign 13/13. The player's own **Attack** on a base at the War Gate is fought to its end as one battle, with nothing that
counts it out in batches. Defend, the walkable city's raids, Last Stand, 1v1, Fortress and every other mode are left as they are.
CSS prefix `ebfl-`. No button, no light, nothing that stays on the page.

| Beat | When | The line over the field |
| --- | --- | --- |
| **The battle is joined** | the walk-up hands over the hero | Push the front up to the Stone walls |
| **At the walls** | somebody of the attack is within 18 m of the wall's face, or a stretch of it has lost 3 % | Break through the gate or a weak stretch of wall |
| **Breach** | the gate or a wall comes down | The left wall is breached · Storm in with the army · 2:14 |
| **Into the streets** | through the wall, the army and the hero with it | Take the Plaza to open the keep |
| **Storm the keep** | the Plaza is taken and the Citadel opens | Take the Citadel or break its core |
| **Result** | the keep falls, the army is broken, or the time is up | The keep has fallen · The attack is broken · Out of time |

The line stands where the siege's own lines always stood (under the announcer; on a phone held sideways under the champion's
bar, upright under the status card) and goes by itself after 2.6 s. An open Orders drawer on a phone has the page to itself.
The siege's own announcer still says its own lines ("The wall is down! Storm the base!"); this feature adds no line to it but the
few below, where it steps in.

## The end card

- **Title and line**: "The keep has fallen" / "The attack is broken" / "Out of time", and the battle in one sentence: *The front
  reached the walls at 0:41, the gate fell at 1:35 and the keep at 3:42.* or *... the left wall fell at 1:35, but the army was broken
  in the streets before the keep.*
- **Six numbers** (as many as before, so the card is no taller on a phone): Battlefield, Inside the walls, The keep (Taken, Core
  broken, 42 % taken, Not reached), Destruction, Soldiers lost, Your foes felled.
- `siege-pacing-summary`'s three numbers keep Damage dealt and Time; its "Waves cleared" becomes **Reached** (Field, Walls, Streets,
  Keep) or **Taken: Keep**. `war-gate-tactics`' big last word keeps Victory / Defeat over a line of how far the attack came.
- While the end is up, every text on it (the end screen, the campaign's summary over it, the big word, `battle-cinematics`' summary,
  the announcer) is looked over once and whenever something is laid on it, and a word that counts batches is said again without.

## No word that counts batches

In an attack this feature words or hides, without touching their folders: `siege-pacing-summary`'s lines over the field (its count
goes on underneath for its card), `war-gate-tactics`' "Wave 2 of 3" and "All 3 waves won", the enemy's bar ("Wave 3 · …", from
`siege-champions` and `siege-bf-enemy-elemental-fighters`: laid over the getter at the first frame of a siege, when every feature has
laid its own) and every line of the stage's announcer ("Wave 3 · … leads the defenders" becomes "… leads the defenders"). The
others are found by path (`siblings.ts`); without one of them the rest still works. `siege-bf-continuous-front`, if it is there,
words the same places its own way: both can be on at once, this one is laid over it.

## Where it steps in

So that a player can always finish a siege from the walk-up to the result:

| Stands still | After | What happens | Said |
| --- | --- | --- | --- |
| Nobody gave the army an order, and it still stands at the camp | 30 s of battle | its captains take it on to the walls, once a siege; an army the player has ordered, even to stand, is left alone | Your captains lead the army on to the walls. |
| The wall fell, but the siege still waits for it to finish falling | 4 + 6 s | the army goes through | The wall is down: the army pours through. |
| Inside, nothing changes: no place taken or lost, nobody falls | 45 s | the squads that were sent somewhere go on to the keep | Your captains press on to the keep. |
| The walk-up still has the camera | 75 s | it is skipped (or the siege begun as a rematch begins it) | |
| After the breach the hero is left more than 22 m outside the walls | 10 s | they are brought to the breach | You rejoin the storm at the breach. |

The siege's own ends are not changed: the keep taken or its core broken wins; the army spent (no soldier left, no reserve) or
the clock (240 s before the wall, 180 s inside) loses. The hero alone cannot take a keep, so the end card says so when the army
was broken around a hero who still stood.

## Whole sieges (lab/balance.ts)

The core siege with a stand-in for the player who walks with the foremost squad and strikes what is in reach, every faction against
every other, `EndWatch` watching. *lead*: the player orders the army on at the start; *idle*: the player gives no order at all.
Numbers of this build are in the PR; the lab prints them in one go:

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/siege-bf-end-flow/lab/balance.ts 2 800   # seeds, trophies, [lead|idle]
```

## Files

| File | What |
| --- | --- |
| `rules.ts` | pure: the beats, every number (`END`) and every word; the end card's story; `clean` for words that count |
| `watch.ts` | pure: `EndWatch`, one attack on the siege's own clock (`joinSieges`): its beat, when each began, the lines to show, where it steps in |
| `siblings.ts` | the other features' modules, by path |
| `page.ts` | the end card's numbers, and the look over the end for a count |
| `banner.ts` | the line over the field, and the CSS (`ebfl-`) |
| `register.ts` | the plugin: `Stage3`'s `init`, `dispose`, `page` and `foe`, the announcer, the others' lines, and what is got going again |

It writes to the page when a beat changes, never by the frame. A tick of the watch leaves about nothing for the collector (the
test prints it).

## Checks

```bash
npx vitest run tests/siege-bf-end-flow.vitest.ts
npm run build && OUT=<folder outside the repo> node src/features/siege-bf-end-flow/lab/check.cjs   # both phone sizes, a whole siege each
```
