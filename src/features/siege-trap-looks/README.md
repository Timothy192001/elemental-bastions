# Siege trap looks

The traps on the roads of a base siege (War Gate, Attack and Defend), drawn as what they are. Each was a flat disc; open, it had
two crossed cards of flame or wind on it, and a foe's waiting trap was a black oval on the grass.

![Before (left) and now: waiting, going off, a second later](preview.jpg)

| Trap | Waiting | Gone off |
| --- | --- | --- |
| **Lava Pit** | baked earth, embers deep in its cracks | a pool of slag under a dark skin that drifts and tears, flames over it, broken stones round the edge; it cools to black |
| **Stone Spikes** | slabs that do not quite fit | the slabs torn apart, tall spikes in the middle and a ring that leans outward |
| **Frost Snare** | rime in ferns | a sheet of ice in tongues, cracked, with shards round it and cold mist |
| **Wind Mine** | a spiral swept in the dust | the spiral spins, with a whirl of dust and air over it |

- **Looks only.** When a trap goes off, whom it hurts, how hard and how far is the siege's own (`src/bases/siege/defense/traps/`).
  What is drawn is as wide as what hurts. A foe's waiting trap still has to be looked for: its embers are dimmer than your own.
- No button, nothing on the HUD. Reduce motion: the ground moves at a quarter of its speed, half the flames.
- The traps a defender lays by hand (`ov71-buildable-defense-traps`) and those of the raid on the walkable city have looks of
  their own and are as they were.

## Cost

- One draw call for the ground of all traps, one for all stones, one for all shards; fire, dust and wind come out of the game's
  own pool (`plumes`). No light, no texture of its own. The one new program is made behind the loading screen.
- 12 traps that all went off leave about 0.4 KB a picture. A waiting trap sends four numbers.

## Files

`register.ts` the plugin · `rules.ts` pure: which stones stand where, how they come up, how much burns (`LOOK`) · `patch.ts` the
ground: one lit material, the four looks are in its shader · `looks.ts` one siege's traps

It lays itself over two private methods of `SiegeWorld`, `showTraps` and `trap`, and is told by them how each trap looks. If they
go, the test fails and the siege draws its traps as before; so it does if anything in here throws.

## Checks

```bash
npx vitest run tests/siege-trap-looks.vitest.ts
npm run build && SIDE=attacker SIZE=844x390 OUT=/tmp/traps node src/features/siege-trap-looks/lab/check.cjs   # SIDE=defender, QUALITY=low
```
