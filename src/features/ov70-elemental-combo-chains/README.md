# Elemental combo chains: casts in time

Three **different attack moves**, each cast just as the one before lets go of the body, are a chain. The second goes off
stronger; the third is the finisher. It needs no button of its own and puts nothing on the page: the move buttons are the ones
there are. `registry.ts` finds it by `register.ts`; no other file knows it.

(`src/features/elemental-combo-chains/` is something else: it marks blows that *land* one after another, with light and sound
only. This one is about *when* a move is cast, and changes what the move does.)

| | Stone | Flame | Tide | Gale |
| --- | --- | --- | --- | --- |
| second cast, damage | +19% | +20% | +14% | +13% |
| finisher, damage | +43% | +46% | +32% | +29% |
| stamina back: second, finisher | 5, 14 | 4, 10 | 8, 20 | 4, 10 |
| off the first move's cool-down | 35% | 30% | 30% | 60% |

They are larger too, by the game's own rule for a held button (`boostOf` in `src/game/hold-charge.ts`); a finisher is worth less
than half a full charge. A held button may be a link as well, and its charge comes on top.

## What is in time

- The press counts from **0.18 s before** the move under way lets go until **0.45 s after** it. The *first* press decides, so
  hammering the button is always too soon.
- A button held down in that time may charge first; the clock waits for it (2.2 s at most).
- The same move twice is no chain. The move's own follow-up (the same button again) is welcome: the clock starts over after it.
- A blow that stuns, ice, the end of a round, a cast broken off, a dodge before the move has let go: the chain is over. Walls,
  shields, rides and dodges are no links.
- A cast that comes too soon or too late is simply the first of a new chain.

## What is seen and heard

A thin ring on the ground closes on a still one round the player's feet and meets it as the move lets go; it is bright while a
press is in time, double when the finisher is next, and ash after a press that came too soon. A cast in time runs out in three
petals, the finisher in six with a second ring, with a sound of the element (the game's own, with its mute and sliders). Reduce
Motion: nothing closes or runs out, it only fades.

## Where

Every match in which the player has the move buttons: Duel (and the Arena's teams, practice too), Combat Depth, Trial, Trial 2,
the sieges, Conquest, Last Stand, Fortress Siege.

## Files

- `rules.ts`: every number, what counts as an attack, the clock (pure)
- `casts.ts`: the rules beside the player's tick
- `ring.ts`: the ring and the bursts: one instanced mesh, one program, one draw call while something shows, no light
- `register.ts`: the plugin. It wraps `drive` of the moves' runner and puts it back; a mistake of its own switches it off and
  is named in the console, and the game goes on
- `lab/check.cjs`: the built game

It leans on `charged-techniques/seam.ts`, `arena-combat-balance/listen.ts`, `combat-trails-sparks/ground.ts` and the colours of
`non-spam-elemental-combat/ring.ts`.

## Limits

- The computer's fighters do not chain, nor does Online 1v1 (its server has its own rules) or the walkable city's Defend.
- A chain rewards the timing, not the hit: a finisher into the air gives its stamina back too (always less than the three casts
  cost).
- Not tried on a real phone.

## Checks

```bash
npx vitest run tests/ov70-elemental-combo-chains.vitest.ts
```

In the built game (`npm run build` first), PASS / FAIL and pictures:

```bash
MODE=duel SIDE=fire OUT=/tmp/pics node src/features/ov70-elemental-combo-chains/lab/check.cjs
```

`MODE` duel / trial / trial2, `SIDE` earth / fire / water / air, `PHONE=1` (844x390), `UPRIGHT=1` (390x844).
