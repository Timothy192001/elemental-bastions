# src/character

Two layers on top of the fighters' animation. The game reaches both through one class, `CharacterFlair` (`flair.ts`).

| Folder | What it does |
| --- | --- |
| `secondary-motion/` | Robe skirts and hems, sashes, cloaks, hoods and hair swing with how the body is carried (runs, jumps, flips, kicks) and with the wind. It turns bones that are already in the model: no cloth simulation, no draw call, no shader. |
| `stances/` | The 1.5 s ready stance before a fight and the victory pose after it, one of each per style, with its element. |

The styles are Flame, Tide, Stone and Gale (`terms.ts`); names, poses and looks are original to this game.

| Style | Ready stance | Victory | Element |
| --- | --- | --- | --- |
| Flame | Kindled Fists | Rising Ember | both fists alight, embers circling up |
| Tide | Still Water | Closing Circle | a ribbon of water winding round each forearm |
| Stone | Rooted Mountain | Unmoved | cracked stones lifting at both sides of a horse stance |
| Gale | Listening Wind | Open Sky | rings of wind round feet and shoulders |

![Ready stances and victory poses](../../docs/master-plan/character-stances.jpg)

## Hooks in the game

- `game.ts`: one field, `flair.body(...)` for each captain after it is posed, `flair.frame(...)` once a frame, and the test hook `flairInfo()`.
- `bending-body.ts`: `addHairBone(meshes)`, once per character file.

## How it works

- **Springs** (`spring.ts`) are stepped by their exact solution, so they cannot blow up and look the same at 30, 60 and 120 fps.
- **Limits** (`presets.ts`): each kind of cloth has a largest swing out, sideways and toward the body. The last is about 2-3 degrees; that is what keeps hems out of the legs and hair out of the head.
- **Teleports, respawns, pauses** (`strand.ts`): a jump in place no fighter can make, or a frame longer than 0.3 s, starts the cloth again at rest.
- **Who else swings what**: `cloth-bones.ts` twins and `captain.ts` hanging armour keep their bones; the rig skips them.
- **When stances happen** (`director.ts`): read off the match clocks. The ready stance ends on the word to begin; a round's winner poses between rounds, a match's winner until the screen is left. Moving, striking or being hit ends it at once.
- **Poses** (`figures.ts`): tables of hand, hip and foot positions over the fighter's own stance, solved with two-bone arms and legs. Fighters without the motion library (the samurai fallback) get neither layer.

- **Today's fighters** have bones for skirts, hems and hood, and get one for the hair; sash ends and capes ride on the skirt bones. A `sash` or `cloak` bone in a later export is picked up by its name. Headband tails are part of the head and do not move.

## Checks

```bash
npm run test:character
```

`tools/shots/stance-lab.cjs` takes pictures and measurements from `tools/stance-lab/` (needs `npm run dev`); `tools/shots/stances.cjs` watches a real fight in the built game.
