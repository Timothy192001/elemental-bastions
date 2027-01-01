# The face in an emote

Pick an emote in the walkable base (Menu, Emotes) and the hero turns to the camera for it. But the camera stood more than five
metres off, and they had the same blank look through a bow, a flex and a salute. Now the camera glides in to 2.3 m, and the
face takes part. Meditate had its closed eyes already (`town-meditation`); it gets the camera only, a little lower.

![Flex and Open Sky, before (left) and now](preview.jpg)

| Emote | The face |
| --- | --- |
| Bow | the eyes go down first, and come up with a small smile |
| Salute | set and level, the lids with the nod, then warmth |
| Flex | clenched with each of the two squeezes, and a grin afterwards |
| Kindle (Flame) | gathered, fierce as the fist goes up, one corner of the mouth afterwards |
| Tidal Sweep (Tide) | at peace, the eyes going across with the hands |
| Bedrock (Stone) | the jaw takes each meeting of the knuckles |
| Open Sky (Gale) | the eyes close as the face lifts into the wind, and open with a smile |

- **Looks only.** No button, nothing on the page. Walking, sprinting and the arms are not touched.
- **Walk off** and the face lets go and the camera goes back. Drag and wheel work all the while.
- **Reduce Motion:** the camera stays where it is; the face still takes part.
- A blow, a raid or a fight has a face of its own, and goes before this.

## Files

- `faces.ts` (pure): the keys, on each emote's own clock, and `layFace`, which lays them over the calm face. Blinks go on.
- `near.ts` (pure): the camera's way in and back. It moves on the line from the hero to where it stood, so a wall that was not
  in the way cannot get in the way.
- `register.ts`: wraps `FaceClock.step`, `BaseWalker.update` and `BaseWalker.cameraSpot` while the feature is on.

## Checks

```bash
npx vitest run tests/emote-faces.vitest.ts     # in `npm test`
npm run build && OWN=gale SIZE=390x844 node src/features/emote-faces/lab/check.cjs   # ONLY=<number on the wheel>, OUT=<folder>
```
