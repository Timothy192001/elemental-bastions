# The charged element in the hands

Hold a move's button and the hero gathers their element: a ball of water, two boulders, a flame, a whirl of air. Nobody saw it.
A white-hot glare lay over the fists, and arms, chest and hood burnt out with them. Now you see the element, and who holds it.

![Before (top) and now: Stone, Tide, Flame and Gale with a full charge](preview.jpg)

**Why it was so:** five features each lay their own glow or light round the same pair of fists. Each looks right alone; together,
and with the bloom over them, they were one white ball some 2 m across.

**What it does.** It draws nothing. It turns the brightest of them down, where they are laid down:

| Whose | While a move charges | As a move goes off, anybody's |
| --- | --- | --- |
| `astra-cast-vfx-light-spill`: ball round each fist | gone | 30%, and 60% as wide |
| the same: light on the ground under the fists | 40% | 60% |
| `astra-ref-ability-cast-vfx`: ball and forearm streak | gone | 30% and 60% |
| the same: real light in the fist | 20% | 60% |
| `astra-ref-vibrant-lighting`: light behind the shoulder | 35% | 35% |
| `charged-techniques`: flame held in the hands | its middle is no longer white-hot | as it was |

Flying shots, impacts, the ring on the ground, the motes and the bar are not touched. A lost charge fades without a flash.
It holds in every match and for the charged throws from a city's wall. Looks only: no button, nothing on the page, no damage, no
timing, no movement.

| File | |
| --- | --- |
| `rules.ts` | every number (pure) |
| `register.ts` | the plugin: wraps the drawing calls above while it is mounted, puts them back after |
| `lab/check.cjs` | the built game: PASS / FAIL, and pictures |

**Cost:** no draw call, no shader, nothing per frame of its own.

**Limits:** Stone's Splitstone still whites out for a moment as it strikes the ground: that is the impact, not the hands.

## Checks

```bash
npx vitest run tests/charge-in-hand.vitest.ts
npm run build && SIDE=earth MODE=siege OUT=/tmp/charge node src/features/charge-in-hand/lab/check.cjs   # SIDE=water|fire|air, MODE=duel, SIZE=390x844
```
