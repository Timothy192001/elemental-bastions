# Your back to a wall in a siege

In a base siege (Attack and Defend at the War Gate) the camera stops at the wall's face. With a wall right behind the hero that
put it over their head, looking straight down: a head, the paving, and nothing of the fight. Now the camera steps back into the
wall's own thickness, and the wall is left out of the picture while it is there.

![Before (left) and now](preview.jpg)

- **Every wall of the base,** from the yard and from the field, its wings, the shut gate and the two towers behind the gate.
- **The winch by the gate** no longer pushes the camera onto the hero either. It may stand in front of them for a moment.
- **The round towers in the wall are solid for the hero.** One could walk into them, and then neither the hero nor anything else
  was to be seen. Soldiers go where they always went.
- No button, nothing on the page. Looking about by hand works as before.

## How

| File | What |
| --- | --- |
| `rules.ts` | Pure: how far back the eye may go (`step`, `depth`), what is left out (`cuts`), the towers' circles (`drums`) |
| `cut.ts` | Two shared uniforms and a few lines in the shaders of what a wall is made of |
| `register.ts` | The plugin: comes in after the game has placed its camera (`AudioBus.setListener`), as `claude-ref-action-camera` does |

- Nothing but the wall stands in a whole wall, so the eye never has a soldier or an engine before it there. It stays 0.3 m short of
  the wall's other side.
- The game's own camera has all the say while it has 3.1 m or more, in a cutscene, in a filmed moment, for a pinned camera and
  for a hero who is up on something. The game never sees the shift.
- The materials are changed in the first pictures of a siege, before the fight, so no shader is made in it. There is no new mesh,
  light or draw call. Shadows are as they were. It leaves about 750 bytes a picture, in a siege only.
- What else hangs on a wall is found by its material's name (`NAMED` in `cut.ts`). A new thing that floats in the air when the
  camera is in the wall belongs in that list.

## Limits

- Base sieges only: not the raid on the walkable base, the Duel's arena or the other modes.
- Rocks, the stairs, the Citadel and the houses still push the camera in, and so does the wall within 1.5 to 4 m of a breach:
  rubble lies in the wall there.
- With the camera in the wall, what lies past the wall can be seen at the edge of the picture.
- Frame rates on a real phone have not been measured.

## Checks

```bash
npx vitest run tests/siege-back-to-wall.vitest.ts   # in `npm test`
npm run build && SIDE=defender EL=tide FOE=gale SIZE=390x844 OUT=<folder> node src/features/siege-back-to-wall/lab/check.cjs
```
