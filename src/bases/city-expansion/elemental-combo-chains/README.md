# Elemental combo chains

Three karate strikes per faction, the third a finisher with its own effect, and a way out of a backflip or side flip straight
into a strike. **Nothing in the game uses this yet:** it is a module with a lab, to be wired in by whoever owns the fight.

![The four finishers](preview.jpg)

| | 1 | 2 | 3: the finisher |
| --- | --- | --- | --- |
| Flame | Kindling Fist | Brand Roundhouse | **Ember Crescent**: a crescent of fire sweeps ahead |
| Tide | Current Palm | Undertow Sweep | **Breaker Lash**: a rope of water cracks down and a wave runs out from it |
| Stone | Quarry Hook | Lodestone Rise | **Bedrock Surge**: a row of rock columns breaks up through split ground |
| Gale | Feather Cut | Snapping Reed | **Cyclone Palm**: a whirl of wind lies along the palm strike |

## Files

| File | What |
| --- | --- |
| `comboChains.ts` | Every number, and who is hit: `CHAINS`, `CHAIN`, `FLIP_CANCEL`, `FINISHERS`, `strikeHits`, `finisherHits` (pure) |
| `comboStateMachine.ts` | `ComboChain`: windows, the kept press, the flip cancel (pure) |
| `comboBody.ts` | `ComboBody`: shows a strike with the game's own recorded clips, on the chain's clock |
| `elementalFinishers.ts` | `ElementalFinishers`: the four effects (`finisherMeshes.ts`, `motes.ts` are its parts) |
| `lab/` | A page to try it, and pictures and measurements |

## Use

```ts
const chain = new ComboChain('flame')
const body = new ComboBody(captain, captainState)
const finishers = new ElementalFinishers(scene, { ground: heightAt, tier: 'medium' })
finishers.warm(renderer, scene, camera) // once, behind the loading screen (it draws one frame)

// Strike pressed (once a press):
chain.press()

// every tick
const events = chain.step(dt, flipOfMove(mv))
body.update(chain) // before the captain's own update
move(body.step.left, body.step.ahead) // the strike's own step, in the way the fighter faces: the host moves them
finishers.update(dt) // before `cast`, so a new one is not aged twice
for (const e of events) {
  if (e.kind === 'flip-cancel') endFlip(mv) // let go of the flip
  if (e.kind === 'hit' && !e.finisher) strikeFoesIn((dx, dz) => strikeHits(e.strike, yaw, dx, dz))
  if (e.kind === 'hit' && e.finisher) finishers.cast(chain.faction, x, z, yaw, body.limb('hand_r', hand) ? hand : null, e.late)
}
```

- A finisher's blow travels. Ask `finisherHits(faction, yaw, dx, dz, was, age)` once a tick for each foe (`was` = -1 the first
  time) with the place it was cast from. It reads the same numbers as the picture, so what is seen is what hits.
- `damage` and `knock` are multipliers on the fighter's own.
- `chain.interrupt()` on a stagger, a fall or another action; `chain.attune(faction)` for another element.
- `chain.canFlip` is false only while a blow is on its way. A flip after it has landed keeps the place in the chain.

### Flips

A press anywhere in a flip is kept, and the strike begins once the body is 86% round (`FLIP_CANCEL`). A flip stands for the
opener, so what comes out of it is the second strike, or the finisher if the second had landed before the flip. A press up to
0.24 s after the flip counts as well.

`flipOfMove` reads the game's own flip (`flip-arc.ts`). Any other flip needs only its way and how far round it is, for example
one that has `active`, `kind` and a `sample.spin` of 0 to 1:

```ts
const view = flip.active ? { dir: flip.kind === 'backflip' ? 'back' : flip.kind === 'side-left' ? 'left' : 'right', turned: flip.sample.spin } as const : null
```

## Cost

Seven draw calls and about 8,000 triangles with one of every finisher out (the columns' shadow included), nothing drawn when none
is. No lights. All of it is made at the start: at most three of one element are out, and the oldest makes way. `update` took
0.04-0.09 ms on average on the build machine, and no program was compiled after `warm`. `setTier('low' | 'medium' | 'high')` sets the
number of small particles and of columns.

**Frame rate on a phone or a real graphics card has not been measured**: the checks ran on a software renderer.

## Known limits

- The strikes are clips of the motion library (`public/models/forge`). Without it a stand-in clip plays, or none; rules and
  effects still run.
- When Gale's kick runs on into the Cyclone Palm out of a flip, a standing foot moves up to 0.25 m in one frame. This is how the
  game's body goes from one move to the next when the two clips stand differently. In the other chains it is under 0.1 m.
- No sounds.

## Check

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/elemental-combo-chains/combo-chains.test.ts
```

Lab: `npm run dev`, then `/src/bases/city-expansion/elemental-combo-chains/lab/?faction=tide` (click or J strikes; buttons for the
flips and factions; `&slow=0.3`, `&view=side`). Pictures and measurements:

```bash
node src/bases/city-expansion/elemental-combo-chains/lab/shots.cjs <out dir>
```
