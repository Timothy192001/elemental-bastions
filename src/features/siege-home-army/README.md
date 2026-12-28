# Your army before the walls

When the player **defends** a base at the War Gate, their own army now stands outside it, as the enemy's does in an attack
(`siege-field-army`): 24 to 36 soldiers in two lines across the three roads, on the same ground. The siege begins out on the
field and not at the gate. They have three orders of their own, in the Orders tray behind **More**; nothing is added to the
screen while the tray is shut.

| Order | Key (tray open) | What they do |
| --- | --- | --- |
| **Field Line** (from the start) | 7 | the first line holds the roads 50 m out. A squad falls back when it is thinned out or passed, or when nobody comes down its road |
| **Under Guns** | 8 | everybody back before the wall, on the road the attackers use, where the turrets reach |
| **Strike Back** | 9 | all of them at the attackers' foremost squad for 14 s; then the order before it stands again, and they rest for 20 s |

- **Charge** in the tray (a Sally) takes them along in this charge.
- The squads' row and the rings on the ground (`siege-minimap-orders`) show where they stand.
- "Squad by squad" shows their cards as well: a road sends that squad there. A road tapped with no card chosen always sends the
  first squad that is in reserve, so choose the card for these.
- The attackers bring more: three squads of levies for every four out there, in reserve. Their commander sees who stands where.
- They are levies with 42% of a soldier's health, nobody's loss when the siege is paid out. The garrison and its orders, the
  raid on the walkable base and the player's own attack are as they were.

## Is a siege harder?

`lab/balance.ts`: 24 whole sieges a row, every faction against every other, a stand-in for the hero who fights before the gate.

| Won of 24 (800 / 2000 trophies) | | Time before the wall falls |
| --- | --- | --- |
| Without this army | 18 / 8 | 189 / 130 s |
| Field Line all along | 16 / 15 | 191 / 164 s |
| Under Guns all along | 22 / 17 | 209 / 212 s |
| Under Guns, then Strike Back once they are 24 m before the wall | 22 / 21 | 209 / 217 s |

Leaving them alone is about as hard as before at a small base and easier at a large one; using the orders pays. A stand-in is no
player: how it feels has to be tried.

## Files

`rules.ts` pure: every number and word (`HOME`, `ORDERS`; the places are `siege-field-army`'s) · `siege.ts` pure: one siege's army,
by `joinSieges` · `tiles.ts` the three tiles (`ebha-` CSS) · `register.ts` the plugin · `lab/` · test:
`tests/siege-home-army.vitest.ts` (in `npm run test:features`)

- They march out with the siege's first step, not while it is built: `war-gate-tactics` draws every squad it finds up behind the
  gate at that moment.
- Private in `SiegeMatch` and used here: `join` and `all`, as in `siege-field-army`. If they go, the siege is fought without this
  army and the console says so; the test fails.
- Drawn by the siege's own crowd: no mesh, material or light of its own. About 0.25 KB of garbage a tick.

```bash
npx vitest run tests/siege-home-army.vitest.ts
npm run build && SIZE=390x844 OUT=<folder> node src/features/siege-home-army/lab/check.cjs
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/siege-home-army/lab/balance.ts spring 2 800   # none, line, back, strike
```
