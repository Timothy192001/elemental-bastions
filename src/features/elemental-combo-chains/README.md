# Elemental combo chains

Blows landed one after another, in one-on-one matches (Duel, Trial, Trial 2), the Arena's team fights (2v2, 3v3) and the raid on
the walkable city ("Defend"), wind the player's element round whoever is struck, ring a little higher each time, and surge at the
third and the fifth. `registry.ts` finds it by `register.ts`; nothing outside this folder knows it. **It is light, sound and a
counter: no blow is made stronger.** It adds no button.

(The module of the same name in `src/bases/city-expansion/` is something else: the hero's own three-strike combos.)

| Link | Seen | Heard | Said |
| --- | --- | --- | --- |
| 1 | nothing: one hit is no chain | | |
| 2 | one ribbon | D | Flame chain |
| 3 | two ribbons, a ring over the ground | G and the fifth over it | **Flame surge** |
| 4 | three ribbons | A | Flame chain |
| 5 | six ribbons, two rings | up the whole scale | **Flame finisher** |
| 6 and on | two ribbons | the high D, softer | Flame chain |

Flame is torn tongues, Tide water with a line of foam, Stone split plates that glow in the gaps, Gale threads of torn air. Each
faction rings with a voice of its own, on notes of the scale the game's music is in.

## What is a link

- **One blow is one link**, however many it strikes. Two within 0.14 s are one.
- In a match: a loss of a rival's health that the game itself counted as a hit of the player's. Burns and blows a guard took are
  none. A chain waits 1.5 s, as long as the game's own hits in a row.
- In a raid: the hero's strikes out on the road, their throws from the wall that struck somebody, and the shells of the cannon
  they serve. Soldiers' arrows, staffs and cannons are none; a stream (Furnace Breath) keeps a chain going and adds nothing. A
  chain waits 3.2 s, for the slowest throw and its flight.
- A blow that takes 8% of the player's health at once breaks it, and so does a new round.

## The counter

Five marks and the chain's name (`ebkc-` CSS). It comes with the second link, goes by itself and takes no touch. In a match the
game shows the hits in a row already (`#ebco`), so there the marks lie right under that number and no second one is said; in a
raid the badge has the number too.

## What it costs

- One draw call while something burns, none otherwise: at most 24 bands of 80 triangles in one `InstancedMesh`, moved by the
  shader and written only when a link lands. The mesh is in the scene from the start of the fight, so its one program is
  compiled then.
- No light is added. Fewer ribbons on Low and Medium, while frames run late and with a smaller Particles setting (`LOAD_SHED`).
- Reduce motion: half the ribbons, half as bright, and the badge does not jump. Team colours: the badge takes the safe set.
- Sound follows Master, Effects and mute. The context is made at the first tap in a fight and closed with it.

## Files

`register.ts` the plugin · `rules.ts` numbers, bands and notes (pure) · `fights.ts` which blow was the player's · `mesh.ts` the
draw · `chime.ts` · `badge.ts`.

## Limits

- The raid does not say who struck: a loss of 28 health or more within 6.5 m of the hero in the field counts as theirs, so a trap
  or a tower's shell that lands beside them does too.
- The raid's "3 / 5 / 10 HITS" (`combat-feel-hitstop`) counts everybody struck, this counts blows: the two can differ.
- Rings lie flat, so on a slope a part of one goes into the ground.
- Not tried on a real phone.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/elemental-combo-chains/elemental-combo-chains.test.ts
```

It is not in `npm test` yet: `package.json` is not this folder's to edit. In the built game, `npm run build` first:

```bash
PART=raid PHONE=1 FACTION=tide OUT=/tmp/chains node src/features/elemental-combo-chains/lab/check.cjs
```

`PART=duel` with `MODE=duel|trial|trial2`, `TEAM=2` or `3` for the Arena's teams, `UPRIGHT=1` for a phone held upright, neither for 1280x800, `SHARP=1` for full pictures.
