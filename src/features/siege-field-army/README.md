# Garrison army outside the walls

When the player attacks a base at the War Gate, its army no longer waits behind the wall: 24 to 36 soldiers more stand on the
field in two lines across the three roads, and the player marches with more soldiers too. The way to the wall is as long as it
was in metres (the field fills its map), but it has to be fought for. No button and nothing new on the page.

| | |
| --- | --- |
| **How many** | squads of six: 4 at a base of level 1-3, 5 to level 6, 6 from level 7 (`postsFor`) |
| **First line** | a squad on each road, 50 m before the wall, out of reach of the turrets on it |
| **Second line** | 24 m before the wall, under the turrets; it closes on the road the attackers use |
| **Whom they go for** | squads and the hero within 17 m, never further than 15 m from their place |
| **Giving ground** | a squad of the first line falls back with half of it gone, or once the attackers are 9 m past it |
| **The player's army** | one or two squads of six more in reserve; they come up when a squad has fallen, like any other reserve |
| **Said, once each** | their army holds the field; the first line gives way; the field is won |

They are real squads of the match: they strike, can be struck by soldiers, moves and fists, show on the siege's map and count
under "Foes". They are levies with 42% of a soldier's health, so they are nobody's loss when the siege is paid out. The base's
commander cannot send them about and does not reckon with them. Defending is as it was.

## Is a siege harder?

`lab/balance.ts` plays each siege with and without them, a stand-in for the player fighting beside the foremost squad (36
sieges a row, every faction against every other):

| Trophies | Won without | Won with | Wall holds, without | with |
| --- | --- | --- | --- | --- |
| 800 | 31 | 28 | 74 s | 82 s |
| 2000 | 26 | 31 | 88 s | 110 s |

About as hard on the whole, and longer before the wall. A stand-in is no player: how it feels has to be tried.

## Files

`register.ts` the plugin · `rules.ts` pure: how many, where, when they give ground (`FIELD_ARMY`) · `siege.ts` pure: one siege's
army · `lab/balance.ts` whole sieges · `lab/check.cjs` the built game · test: `tests/siege-field-army.vitest.ts` (runs in
`npm run test:features`)

- It comes in by `joinSieges` before the walk-up, and uses two things that are private in `SiegeMatch`: `join` and `all`. If
  they go, the siege is fought without this army and the console says so; the test fails.
- Squads are laid out in line at once. A squad is made as a wedge, and one whose back corner is in a rock never opens.
- Drawn by the siege's own crowd in the garrison's element: no mesh, material or light of its own. 0.3 KB a tick for its rules.

```bash
npx vitest run tests/siege-field-army.vitest.ts
npm run build && OUT=/tmp/pics SIZE=390x844 node src/features/siege-field-army/lab/check.cjs
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-field-army/lab/balance.ts fight 3 800
```
