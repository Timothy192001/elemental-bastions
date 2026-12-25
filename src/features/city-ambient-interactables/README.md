# City touches

Small things to do in the walkable city, with the city's own prompt (E, a tap, or the controller's button):

| Thing | Where | What happens |
| --- | --- | --- |
| Watch bell | a timber tower west of the plaza | the hero takes the rope and pulls twice; the bell swings and rings the city's own note, dust falls, the bird starts |
| Four braziers | two by the gate, two at the plaza's corners | a flint, then it catches and burns for the rest of the visit; the fourth one adds a chord |
| The city's bird | a perch on the plaza | it looks round, turns to whoever comes near, and shuts its eyes under a hand. Cinder the crow (Flame), Brine the gull (Tide), Flint the hawk (Stone), Wisp the swift (Gale) |
| Bench | the plaza's east side | the hero sits down, breathes and looks about until "Stand up" or a push of the stick |

A push of the stick ends any of them at once. They are in the Military Outpost and the Giant City, not in Defend and not in
other players' bases. Nothing is saved: the braziers are cold again on the next visit. With Reduce motion the flames are
calmer, the bird does not beat its wings and there are fewer sparks.

## Files

| File | What |
| --- | --- |
| `register.ts` | the plugin |
| `places.ts` | pure: where everything stands, what is solid, prompts, where the hero stands to use it |
| `doing.ts` | pure: the way there, the turn, the doing and letting go, second by second |
| `poses.ts` | pure: the hero's hand led to a thing, and sitting, over whatever pose the library has |
| `city.ts` | meets the city's walker and hero; prompts, input, what each second sets off |
| `scene.ts` | the things in one visit, and how they answer |
| `shapes.ts` / `bird.ts` / `lights.ts` | merged shapes in the faction's colours, the bird, the fires and sparks |
| `sound.ts` | every sound, made on the spot; under the mute button and the Effects slider |

12 draw calls at most, about 11,000 triangles, no lights; everything is made behind the loading veil, so nothing is compiled
on the walk. There is nothing new on the screen, so no CSS prefix.

## Limits

- The city gives out neither its scene nor its walker, so `BaseWalker`, `Interactions` and `BaseHero` are wrapped on their
  prototypes while the plugin is mounted, as `marketplace-stalls` does. No hero body, none of this.
- An emote from the wheel (`hero-emotes`) is not seen while the hero sits or uses something.
- They are not on the city's dial, map or signposts.
- The spots were picked for 1.7 m or more of free ground in both views of all four cities, other features included. Whoever
  puts up something new near them should run the check.

## Checks

    node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/city-ambient-interactables/city-ambient-interactables.test.ts
    FACTION=tide OUT=/tmp/pics node src/features/city-ambient-interactables/lab/check.cjs    # `npm run dev` first

`PHONE=1` / `PHONE=up` is a phone held sideways / upright.
