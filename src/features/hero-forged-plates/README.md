# Forged armour plates

Shoulder plates, bracers, belt mounts and the sheathed blade look like what they are made of: hammered steel and bronze with
tarnish in the hollows and fine scratches, grained leather, waxed lacquer. They had one flat colour and one gloss a piece, so
the sun turned a whole plate into a white lamp that lit up the air round it.

![Tide's steel and Gale's leather and bracer: before (left) and now](preview.jpg)

- **Who:** every fighter who wears the gear of `astra-sculpted-fighter-gear`, in the walkable base and in every match.
- **Looks only.** No button, no setting, nothing on the page; no shape, bone, clip or rule is touched.

| | Before | Now |
| --- | --- | --- |
| Gear burnt out to white, the worst view of a duel at noon (Tide) | 7.2% | 0.4% |

## How it works

- **One small picture** (`rules.ts`, 256 x 256, made once behind the loading screen from a fixed seed): the slope of shallow
  hammer blows, tarnish, scratches. Turned inside out and much smaller, hammer blows are the grain of leather. `LOOKS` says
  what each of the gear's four surfaces takes of it.
- **Laid on by place** (`surface.ts`): the place a corner has on the body at rest, from three sides. It stays fixed to the
  plate however the fighter moves. Far off the blows run together into roughness.
- **What is reflected of sun and sky is held back** above `SHINE.from` and keeps its colour.
- **No program is made in a fight.** `Armoury.wear` hands each fighter's gear to the compiler while it waits unseen; the
  surface is on the material by then. One program in place of the plain one, one more texture, no more draws or lights.
- **Away again:** its uniform goes to 0, which is the plain gear, without a new program.

## Limits

- Flame's robe has a shoulder guard of its own (the body's `guard` material), which still glares in the sun. Giving it this
  surface means another program for the body itself, which has to be in the menu's warm-up first.
- Three texture reads a pixel, on the gear only. Measured in a software renderer, not on a phone.

## Checks

```bash
npx vitest run tests/hero-forged-plates.vitest.ts
npm run build && EL=earth FOE=water OUT=shots node src/features/hero-forged-plates/lab/check.cjs
```
