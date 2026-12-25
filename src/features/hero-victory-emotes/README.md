# Victory stances (`hero-victory-emotes`)

When a fight is decided, its two fighters end it like martial artists, and the camera comes round to show it.

| | |
| --- | --- |
| The winner | a flourish and a held salute of their own faction (about 3 s, then held, breathing) with a faint ring of their element |
| The loser | gets up from however they fell, onto one knee; a hand on the ground, hard breaths; then the back straightens and the head comes up |
| The camera | glides in front of the player and a little to one side, keeps the other fighter and every wall out of the line, comes slowly nearer |

| Faction | Salute | Aura | Recovery |
| --- | --- | --- | --- |
| Flame | *Rising Ember*: a coil, the fist driven up, brought down into the open palm | embers climbing in a helix | *Embers Kept*: a fist on the ground |
| Tide | *Still Harbour*: both hands across and back like a wave, one level, one upright | drops in two tilted rings | *Low Water*: an open hand on the ground, then both on the knee |
| Stone | *Standing Rock*: wide and low, the knuckles together twice | chips of stone, low and slow | *Settled Stone*: both fists on the ground |
| Gale | *Open Sky*: arms flung wide, then one upright hand | long threads of air | *Falling Leaf*: open fingers, light, to one side |

## Where

- **Duel, Trial and Trial 2**, which is also what the base's Arena starts: from the last blow of the deciding round until the
  rematch or the menu. Rounds before that keep the short stance of `src/character/`. A draw, practice and the Dojo have none,
  nor have 2v2 and 3v3 team fights: they go from the last blow straight to the end sheet.
- **City Defense** ("Defend" in the walkable city): the hero salutes when the city is held and sinks to a knee when the gate
  falls. The raid's end card would lie over them at once, so it waits 3.3 s (held) or 3.9 s (lost). One tap or key brings it at
  once, and does nothing else. No button is added anywhere.
- With **Reduce Motion** the camera cuts instead of gliding, stands still, and the card does not wait.

In a match the move buttons, of no use any more, fade while it runs, and the "K.O." call moves to the foot of the picture.

## How

| File | |
| --- | --- |
| `figures.ts` | every figure as tables of keys (pure) |
| `track.ts` | the line through a table; never swings past a key, so what is on the ground stays there (pure) |
| `pose.ts` | `Performance`: a figure on a body of any size, from the pose it had; boots are carried one after the other and never slide (pure) |
| `shot.ts` | where the camera goes (pure); `camera.ts` runs it |
| `act.ts` | one fighter: waits until the body is free, then writes the pose to its bones |
| `aura.ts` | one instanced quad, one draw call, no light; in the scene from the start, so nothing compiles at the last blow |
| `veil.ts` | what the page does meanwhile (`ebhv-`) |
| `endings.ts` | when it begins and ends, in the match and in the raid |
| `register.ts` | the plugin |

No hook hands out a fighter's body, so four functions are wrapped while the feature is on, and each goes on to the original:
`CaptainAnimator.groundBoots` (the last touch on a posed body), `StancePlayer.update` (its shorter stance makes room),
`CharacterFlair.frame` (tells how the match stands) and `CityStand.step` (the raid's hero and camera). The match's camera is
moved with the game's own `pinCamera`, and let go as soon as somebody else, such as photo mode, asks for it. An error switches
the feature off, puts everything back and is named in the console; the match goes on.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-victory-emotes/hero-victory-emotes.test.ts
npm run dev   # then, in the running game:
EL=water END=lose OUT=shots node src/features/hero-victory-emotes/lab/check.cjs
WHAT=raid EL=earth END=win SIZE=390x844 OUT=shots node src/features/hero-victory-emotes/lab/check.cjs
```
