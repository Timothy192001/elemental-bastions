# Siege overhaul: audit and the gap closed

Timothy's siege overhaul (fewer, smaller buttons; a longer approach with the enemy garrison outside the base; a larger army
with more orders) was played in the built game at 844x390 and 390x844, Attack and Defend. Almost everything held. One
thing did not: **the attackers' ram rolled alone through the garrison outside the wall.** It came into sight 25 m up the
road, out-marched its own army and reached the gate about 36 s in, with the army still about 32 m back. The gate fell about
55 s in, while the outposts and the field army stood at their posts and never went for it. The long road and its garrison
were walked past, not fought for.

## The audit (built game, headless Chrome, War Gate, Dec 30)

| Check | Found |
| --- | --- |
| Longer approach (Attack) | The camp's edge is 17 m further back (z -168 against -151 in a defence), so the camp-to-wall march is about 125 m. Six outposts (21 men) stand on the road, and the field army (4 squads, 24 men) stands in two lines. 45 men are outside the wall and 2 squads behind it. |
| Garrison fights outside | They do fight: the outposts were gone by about 33 s and the field army by about 51 s. But they lost to the army, never to the ram, and the ram broke the gate first (the gap above). |
| Larger army, orders | 36 troops, plus 144 drawn ranks of the grand army at medium quality. Tray, first page: Charge, Hold, Volley Fire, Rally, Squad lanes, Line, Wedge, Phalanx. Behind More: Pincer, Feint, Shield March, War Horn, Retreat, Focus Target, Squad by squad. Tapped in the game, and each did what it says: Charge (`scatter`, all four squads advance), Hold (`regroup`), Rally (`follow-hero`), Volley Fire, the three formations, and War Horn (morale went from 0.5 to 0.8). Defence: Sortie (the guard goes for the attackers) and Fall Back. Hold Roads after the breach is refused with "They are inside". |
| War camp | Tents, palisade and stakes in the attackers' colours, seen in the Defend walk-up. |
| Buttons | Attack at rest: 12 controls at both sizes, none overlapping, covered or off-screen, the Orders flag 46x44. The tray pages open without overlap at both sizes. No new permanent button. |

Not this plugin's to fix, written down:

- Pause is 36x36 px, under the 44 px target, at both sizes in every siege.
- At 844x390 the "Bounty done" toast covers the announcer's line during the breach.
- On the end screen, the fight's own buttons stay drawn under the results card (they cannot be pressed).
- The defence keeps the old, shorter road. The long-approach plugin is for the attack only.
- Retreat, Focus Target, Pincer, Feint and Shield March were not tapped by this audit. Their own lab checks cover them.

## What this plugin does

| Siege | What changes |
| --- | --- |
| The player's attack | Squads of the garrison outside the wall (outposts, field army, whoever stands there) go for a ram that comes within 22 m and has not long passed them. The first stands across its road in front of it; a second goes to its side. Up to two squads go for each ram, and they let it go if it gets 36 m from where they set out. Once the escort is on them (an attacking squad or the hero within 6 m), they get their old orders back, their own commander has them again, and they fight. |
| Both | A ram cannot roll through soldiers. Three or more fit defenders in its way stop it, and one or two slow it to 40%. In a defence the player's own guard is never sent anywhere; holding a road in a ram's way is enough. |

The ram train (`siege-ram-catapult`) already hurts a ram for every defender who stands at it, and the turrets fire at rams in
reach. Nothing new hurts anybody. The only line said, the first time, is "Their garrison is going for your ram! Guard it."
(in a defence: "Your guard has stopped their ram on the road!"). There is no button and nothing on the page.

`lab/probe.ts` plays whole attacks the way the game does (the long road and its outposts, the field army, the ram train, a
stand-in hero with the foremost squad). It ran 12 sieges, every pairing of factions, at 800 trophies:

| | first ram blow on the gate | army behind its ram then | wall holds | breached | own soldiers lost |
| --- | --- | --- | --- | --- | --- |
| before | 36 s | 32 m | 69 s | 11 of 12 | 10% |
| with this | 46 s | 11 m | 67 s | 12 of 12 | 11% |

The ram now arrives with its army, and the siege is about as hard as it was.

## How it works

- `register.ts` adds a muster to `joinSieges` and wraps `Stage3.init`, to find the ram train among the stage's followers and
  borrow its announcer, and `Stage3.update`, to have the last word on orders after every other follower. It gives both
  methods back. It reads the private `followers` and `h`; the test fails if they change.
- `sally.ts` (pure): `step` keeps each rolling ram's pace every tick, by taking back the part of its roll that the soldiers
  in its way would not let it make. `settle` looks four times a second: who is in each ram's way, and who goes for it. The
  squads' routes are written in place in arrays made once, so a tick makes no garbage.
- `rules.ts` (pure): every number and what is "in the way".
- If the ram train is missing, the plugin does nothing and the console says so.

```bash
npx vitest run tests/astra-siege-overhaul-finish-audit.vitest.ts
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/astra-siege-overhaul-finish-audit/lab/probe.ts 1 800
```
