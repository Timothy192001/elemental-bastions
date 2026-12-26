# Gate defense traps

Four traps for the road before the War Gate, laid from the **Orders** drawer while a base is defended ("Defend" in the
walkable city), before a wave or in the middle of one. A tap (or 7, 8, 9, 0) lays one and shuts the drawer; whatever the
city's own faction, all four can be had, for nothing.

| Tile | Key | What it does | Made anew in |
| --- | --- | --- | --- |
| Frost Snare | 7 | jaws of ice shut: held for 1.8 s, then slowed for 5 s | 16 s |
| Stone Spikes | 8 | stone points drive up: one very hard hit | 18 s |
| Oil Trench | 9 | lights under their feet and burns for 5 s, and on them for 3 s more | 24 s |
| Push Ward | 0 | three gusts throw them back up the road | 14 s |

One of each can be on the road. It comes up on the free place that the most raiders still have before them, waits until
somebody steps on it, goes off once and sinks back. Its tile says what it does, "On the road" or "Ready in 12 s".

Nothing is added to the fight's own screen: with the drawer shut there is no button and no text of this. In the world, a shaft
of light shows for a moment, through the gatehouse too, where a trap was laid or has gone off.

## Beside the other traps on that road

`combat-siege` has four free ones (z 53-71), `siege-tower-traps` six pads that cost Coins (z 47-85), `buildable-defense-traps`
six far out (z 86-96). The four places here (`SITES`) are the gaps between them; the test holds them apart.

## Files

- `register.ts` the plugin. Until there is a raid it is all that is loaded.
- `rules.ts` pure: every number (`TRAPS`, `GROUND`, `SITES`) and `GateTraps`.
- `works.ts` puts them over one raid by wrapping `raid.update` on that object; `dispose` takes it off again.
- `row.ts` the tiles (`ebgt-`), put into the raid's drawer on the page. `orders-drawer` is not changed; without it there are no
  tiles, and nothing else breaks. On a phone held sideways they are a column beside the drawer, for it is full.
- `looks.ts`, `shapes.ts` at most ten draw calls with all four laid, none without; no lights, nothing allocated in a frame,
  shown once the shaders are compiled.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/gate-defense-traps/gate-defense-traps.test.ts
```

(with `all`: whole raids for every faction, not only Tide)

```bash
npm run build && SIZE=844x390 node src/features/gate-defense-traps/lab/check.cjs
```

(also `SIZE=390x844`, `667x375`, `1280x800`, `NOTCH=1`, `FACTION=flame`, `OUT=<folder>` for pictures)

## Limits

- The base siege (Stage 3, "Defend" at the War Gate) has traps and a drawer of its own; these are only in the raid.
- The player does not choose the place.
- Balance is measured on raids nobody plays: laid as often as can be, they never win one alone. In a Gale city they help least.
- Our own men and the hero walk over them unhurt, and raiders do not walk round them.
