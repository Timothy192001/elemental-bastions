# Base sun grounding

On a phone the walkable base runs at its Low quality, which has no shadow map: buildings, stalls, lamps and people stood
on the bright yard as if pasted on. This gives them the sun's shadow without one. Higher qualities have real shadows and
are left alone. No buttons, no page elements, no lights, nothing stored.

| File | What |
| --- | --- |
| `rules.ts` | pure: every number (`SUN`), where and how dark a shadow lies (`slopeOf`), what throws one (`throwsFrom`), the bodies that are drawn (`shadowBodies`), a jump's floor (`Footing`) |
| `ground.ts` | the drawing |
| `register.ts` | the plugin: meets each city as it is built |

## How

- **The yard.** What the walker cannot walk through is known as an outline and a height, other features' monuments and
  boards included (`BaseWalker.setColliders`). Each is slid along the sun and painted flat into one 1024 px picture of the
  80 m round the player: one small draw call, only when the sun has moved 2 cm a metre, the player 10 m, or the yard has
  changed. One dark sheet lays it over the ground.
- **People.** The player and the citizens near them each throw a figure's shadow, sharp at the boots and softer further
  off, in one draw call. It is not drawn twice where a wall's shadow lies already. In a jump it stays on the floor.
- **Cost.** Two draw calls a frame. Nothing is allocated in a frame. Both programs are made ready behind the city's loading
  page (it is in the scene before the city is built).

## Limits

- Shadows fall on the ground only, not up a wall or over a person.
- Something without a collider (a hung banner, a carpet) throws none; a roof wider than its posts throws the posts'.
- They end at the War Gate: the street outside is not flat.
