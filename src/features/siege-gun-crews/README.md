# Turret crews

The machines on a base siege's walls and in its yard (Attack and Defend at the War Gate) were worked by jointed dolls: no face to
speak of, a bright tunic, a straw hat. Now they are people, in the body of their side's own fighter.

![Before (left) and now](preview.jpg)

| | who loads | who works the wheel |
| --- | --- | --- |
| **Flame**, Cinder Mortar | hide apron, bracers, headband | battle gear |
| **Stone**, Boulder Sling | battle gear, wrapped forearms | hide apron |
| **Tide**, Frost Launcher | a robe, hood up or laid back; both move the water with open hands | the same |
| **Gale**, Skypiercer | battle gear | a robe |

- **They work as before**, at the same places and times (`turrets-visuals/rules.ts`), on real elbows, knees and wrists. They look at
  what their hands do, and out over the field while the machine stands loaded. After a shot they step back to their work; they used to jump.
- **When their turret is destroyed they fall**, along the parapet and not over it, and are gone after seven seconds. They used to vanish.
- **The yard's turrets have a deck.** Their stone rounds are 1.5 m wide and a machine with its crew needs 2.6: people and boulders stood
  in the air. Planks on struts go round the top; one walks under them as before.
- **Looks only.** Damage, aim, reload and what stops anybody are not touched. Nothing on the page, no button, no light.

## Files

- `rules.ts` (pure): who wears what, how many triangles whom, the pose from the siege's own crew poses, where the eyes go, the fall's turn.
- `tracks.ts` (pure): a reload, a while of standing and the fall, recorded once per faction. Solving 32 skeletons a frame left 40 kB behind.
- `crews.ts`: the bodies: `hero-grade-npcs`' outfitter and shader, `realistic-ai-characters`' silhouettes; one material, one bone texture.
- `deck.ts`: the planks. `register.ts`: the plugin.

`SiegeTurretVisuals` hands its crews to nobody, so its `update`, `drawMachine`, `drawCrew` and `dispose` are wrapped, and `Stage3.init`
gives each new siege its crews. The dolls are only hidden: without the fighter's file, or if anything fails, they are back. A file
that comes late is put on one shape a frame.

## Cost

Built game, Medium, five fixed views, decks included: 3 or 4 draw calls and 42,000 to 100,000 triangles fewer than with the dolls (all of
those were drawn, wherever the camera looked). Near bodies have 14,000 to 20,000 triangles (two or three at a time), then
some 6,000, and 1,300 from 22 m on. Cutting the bodies takes about half a second behind the loading screen, once a faction. A frame
leaves nothing measurable behind (the test holds it under 800 bytes with 32 people).

## Checks

```bash
npx vitest run tests/siege-gun-crews.vitest.ts
OUT=shots/gun-crews.jpg node src/features/siege-gun-crews/lab/sheet.cjs            # a reload of each, no build needed; FROM, TIMES, OLD=1
npm run build && OUT=shots/crews node src/features/siege-gun-crews/lab/check.cjs   # its head says SIDE, OWN, FOE, SIZE, QUALITY, BEFORE
```
