# Skills and blows, in sight

In a fight by day a skill turned the picture white as it flew and once more as it landed: the hero, the opponent and the very stone
that was thrown were gone for a moment. Now they are seen. No button, nothing on the page.

![Stone's slam before and now, then Slab Shot before and now; right: the game's own camera](preview.jpg)

| Built game, a duel by day, from beside the hero: the most of the picture that goes white | before | now |
| --- | --- | --- |
| Stone, Seismic Slam | 45% | 22% |
| Stone, Slab Shot | 52% | 35% |
| Tide, Tidal Rush | 33% | 25% |
| Flame, Jet Dash | 62% | 52% |
| Gale, Wind Leap | 88% | 67% |
| Gale, Gale Push | 73% | 59% |

What is left has other owners: Flame's own fire, the bright disc on the ground (PR #601), the hands (PR #642).

**Why it was so:** two features each light the same things. `astra-cast-vfx-light-spill` and `astra-ref-ability-cast-vfx` both lay
a white-hot ball round every shot, and both answer the same contact with a ball up to four metres wide, a hoop and a glow on the
ground. Each looks right alone. On top of each other, on pale paving in the sun and with the bloom over them, they were one white
patch.

**What it does.** It draws nothing. It turns them down, where they are laid down (`rules.ts`):

| Whose | A shot in the air | Where a shot or a blow lands |
| --- | --- | --- |
| light spill: the second ball | gone | gone |
| light spill: streak, glow on the ground | 40%, 50% | -, 35% |
| light spill: the second hoop | - | gone |
| cast effects: the ball | 35%, and 60% as wide | 45%, and half as wide |
| cast effects: the hoop | - | 45% |
| cast effects: the trail | as it was | - |
| cast effects: the real light | as it was | 50% |

- **Who:** everybody's skills and blows, in every match mode, and the shots of a city's defense.
- **Looks only.** Damage, reach, timing, movement and sound are not touched. Fire, rock, water, dust and cracks are other
  features' and stay as they were.
- **Hands are left alone,** while a move charges and as it goes off: that is `charge-in-hand` (PR #642). The two wrap the same
  drawing calls and can be on together, in either order.
- **Cost:** no draw call, no shader, nothing per frame of its own; fewer glowing pixels.

| File | |
| --- | --- |
| `rules.ts` | every number (pure) |
| `register.ts` | the plugin: wraps the drawing calls above while it is mounted, puts them back after |
| `lab/check.cjs` | the built game: PASS / FAIL on how much of the picture goes white, film strips, the page |

```bash
npx vitest run tests/blows-in-sight.vitest.ts   # in `npm test`
npm run build && SIDE=earth OUT=/tmp/blows node src/features/blows-in-sight/lab/check.cjs   # SIDE=water|fire|air, SIZE=390x844
```
