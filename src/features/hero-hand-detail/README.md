# Hero hand detail

The hero's hands, in the walkable city and in every match: skin with knuckles, tendons and a warm palm, a slim wrap round
each wrist in the faction's own colours, and fingers that rest, clench and open with what the hero does.
`src/features/registry.ts` finds the plugin by its folder; nothing outside this folder was changed. No button, no page, no
CSS, nothing stored.

| State | When | Hands |
| --- | --- | --- |
| `rest`, `walk`, `run` | nothing near | a loose cascade, the little finger furthest in; half closed at a run |
| `ready` | a foe within 9 m; rides and dodges | half open |
| `fist` | a blow, Block, moves that land with the knuckles or a foot | the fist the game fitted to this body; the knuckles pale |
| `cast` | charging, any other move of the element | open and spread, each faction in its own way |
| `game` | gliding, tumbling, floored, stunned, dead | the game's own |

| Faction | Wrap |
| --- | --- |
| Flame | charred cloth, a scarlet cord that licks up and down, a brass stud |
| Tide | blue cloth, a pale cord in slow waves, a pearl |
| Stone | hemp, two turns of rope, a river stone |
| Gale | crossed linen, a saffron thread |

## Files

| File | What it does |
| --- | --- |
| `register.ts` | The plugin: finds the hero's body, gives it hands, takes them off again |
| `poses.ts` | Pure: the shapes, which one when, easing (`HAND`, `HandMind`) |
| `skin.ts` | The layer on the skin's material (`HandSkin`), drawn from where the joints are at rest: no texture, no draw call |
| `wraps.ts` | The wraps, measured on the wrist they go round: one mesh for both (one draw call) |
| `hands.ts` | One hero: skin, wraps and fingers on the real body |
| `lab/` | `sheet.cjs`: close-ups of every faction; `check.cjs`: the real thing in the running game (`PART=city` / `duel`, `FACTION`, `PHONE=1`) |

## How it is joined to the game

- The rig is `HandRig` in `src/game/captain.ts` (`src/character/` holds only what hangs loose and the stances). A plugin's
  `update` runs before the bodies are posed and no hook gives the hero's body out, so while this is mounted
  `CaptainAnimator.prototype.update` is wrapped, and the fingers are laid over the pose it has just written. The city's hero
  is known by its name (`base-hero-<faction>`), the player's fighter by standing where `ctx.player()` is.
- Emotes, ready stances and victory poses are written later in the frame and keep their own hands.
- The game sets every finger anew each frame, so after unmounting there is nothing to put back on the bones. The skin gets
  its own functions back, the wraps' shape and material are disposed of, and the prototype is as it was.
- Three.js finds a program again by its key, together with the uniforms it had the first time: a layer that is taken off and
  put on again has to bring the same uniforms (`KEPT` in `skin.ts`), or it shows nothing.

## Limits

- The wraps leave wrists alone that the character designer's gauntlets already cover.
- Stone and Gale have cloth over the backs of their hands, so there the skin shows on fingers and thumb only.
- The older samurai (Trial, or when the fighters' files did not come) get the finger poses only.
- Foes, allies, soldiers, the title screen and the character designer are as they were.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-hand-detail/hero-hand-detail.test.ts
```

With `npm run dev` running (start it again after an edit, or the page may hold two copies of the feature):

```bash
OUT=/tmp/hands node src/features/hero-hand-detail/lab/sheet.cjs
PART=city FACTION=flame OUT=/tmp/hands node src/features/hero-hand-detail/lab/check.cjs
```
