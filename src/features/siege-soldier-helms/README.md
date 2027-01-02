# Soldier helms

In a base siege (Attack and Defend at the War Gate) every soldier of both armies wears a helm. Its outline tells the role, its
colours the side. Before, they all went bareheaded or in the same hood. No button and nothing new on the page.

| Role | Helm |
| --- | --- |
| Vanguard | ribbed bowl with a peak, and a crest from brow to nape |
| Shieldbearer | heavy bowl with a ridge, nose guard and cheeks, dyed plates beside the brow, a deep neck guard |
| Ranged | wide war hat with a dyed rim, cloth down the neck |
| Breacher | closed below the eyes, two horns |

Crest, bands and cloth are in the side's dye; the metal is the faction's (bronze, silver, dark iron, brass). Where a faction
fights its own, the defenders wear the darker dye. Champions, bosses and the hero show their faces.

**Looks only**: nothing of the match is read but who stands where, and nothing is written.

## How

- `heads.ts`: the crowd's own place for a hat (`Crowd.gripAt`) stays level and looks where the hips do. A helm has to nod, turn
  and fall with the face, so the head is read from the baked skin: skull, hair and eyes keep their shape, and one turn and one
  shift take them to each picture. Also how big it is, hood and all. A few milliseconds a body, behind the loading screen.
- `helms.ts`: four instanced meshes, one material and program. Who is drawn is noted in `Stage3.figure`; the helms are put on
  after `Crowd.end`, so they go by the last word on place, paleness and fading, whichever feature had it.
- `shapes.ts` the shapes, measured in heads · `rules.ts` pure: which helm, which colours · `register.ts` the plugin.
- When the crowd's texture is replaced (more poses baked), the heads are read again.

They cast no shadow of their own. At most four draw calls and about 300 triangles a soldier.

```bash
npx vitest run tests/siege-soldier-helms.vitest.ts
# the built game (about two and a half minutes on a computer without a graphics card)
npm run build && LOOK=march OUT=/tmp/pics node src/features/siege-soldier-helms/lab/check.cjs
# close pictures, with `npm run dev` running (ten seconds)
OUT=/tmp/helms SET=roles,round,clips node src/features/siege-soldier-helms/lab/shots.cjs
```
