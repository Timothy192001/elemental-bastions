# Faction trails

The hero's hands, forearms and feet draw their faction behind them in martial blows, dodges, dashes and charged strikes: in
every match mode, and in the walkable city wherever its hero fights (the practice dummy, the dojo, the wall). `registry.ts` finds it by
`register.ts`; nothing outside this folder knows it. It adds no button and nothing else to the page.

| | |
| --- | --- |
| Flame | a white-hot thread in a torn ribbon that burns away from its edges, embers in what is left |
| Tide | a clear blue sheet with bright rims, running light and glints of ice |
| Stone | a pale shock in the middle of brown dust, with chips of rock |
| Gale | two threads of wind wound round each other, streaked air between them |

The Harmonist trails the element in use.

## How it works

- No hook hands out the hero's body, so it is met where it is posed: `CaptainAnimator.prototype.update` in a match (the player
  is the figure that stands where `ctx.player()` does) and `BaseHero.prototype.update` in the city. Both are wrapped while the
  feature is on, call the original first and are put back when it is switched off.
- `StrikeWatch` reads from the body's own state whether a blow, a dodge or a charge is under way. A limb then trails by how fast
  it moves **against the body**, so running or standing
  draws nothing. What a held move's button has gathered (`chargeNow`, in a match and on the city's wall) makes the blow it goes
  into up to half as strong again.
- Hands and feet draw ribbons that turn to the eye, forearms a sheet as wide as the arm is long. The places a limb really was are
  kept 75 times a second at most and joined by a smooth curve.

## What it costs

- **One draw call for all six limbs while something shows, none otherwise**, one program for all four factions, no light, no
  texture of its own (the noise is the one of `element-glsl.ts`).
- Everything is allocated once: samples in fixed arrays that are written over, one geometry, one upload range an attribute. About
  200 bytes of garbage a frame with all six limbs trailing. 2 / 3 / 4 pieces between two samples
  on Low / Medium / High.
- The mesh is in the scene from the start, so its program is made behind the loading screen and not at the first blow.
- Reduce motion: shorter and fainter. An error switches the trails off and leaves the game running.

## Files

`register.ts` the plugin · `rules.ts` numbers and `StrikeWatch` (pure) · `trails.ts` samples and strips (pure) · `ribbon.ts` the
draw · `hero.ts` joints of one body.

## Limits

- In a match only the player trails, not foes or allies. In the city at most four heroes at once.
- The city's walker itself neither strikes nor dodges, so there is nothing to see on a plain walk.
- A feature that moves the arms after the animator has posed them can leave the start of a trail slightly off the hand.
- Not tried on a real phone.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/faction-weapon-trails/faction-weapon-trails.test.ts
```

`npm test` runs it through `tests/combat-impact-polish.vitest.ts`. In the built game, `npm run build` first:

```bash
FACTION=tide PART=city OUT=/tmp/trails node src/features/faction-weapon-trails/lab/check.cjs
```

`PART=blow` / `dodge` / `charge` / `move` (with `MODE=trial2`) for a match, `PHONE=844x390` or `390x844`.
