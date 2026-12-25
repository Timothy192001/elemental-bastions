# Hero-grade townsfolk

The people of the walkable base (townsfolk, market vendors, the blacksmith, recruits, gate guards) wear the main hero's own
body: its face, eyes, hands, robe, and the game's armour. A feature plugin (`AGENTS.md`): the registry finds `register.ts`,
nothing outside this folder was changed. Nothing on the page: no button, no CSS prefix, nothing stored.

![Before and with the feature; below, in the running game](preview.jpg)

| Who | What they wear |
| --- | --- |
| Townsfolk | the fighter's robe, sash, bracers; hood up or laid back; a basket for some |
| Merchants | the robe, a cap, a linen apron, a sash over the shoulder |
| Blacksmith | the robe with a hide apron, bracers, a headband; hammer and tongs as before |
| Guards | lacquered armour, armoured sleeves, a helm, a cloak with its hood back; their city's long weapon |
| Recruits | leather harness, wrapped forearms, shin guards, a headband |

Each faction's people come from its own fighter's file (`STARTER_OUTFITS`), so all four cities have other faces and robes.
Skin, hair and cloth colours are each citizen's own, as `living-citizens` gives them out.

## How it works

The hero cannot be drawn thirty times (65 bones, a dozen materials). So the hero's mesh is laid once onto the townsfolk's own
skeleton and merged into one shape per trade, in the format their instanced meshes already take. Everything that moves them
stays: walking, working, drill, `npc-citizen-natural-gait`, and what other features do with them.

- `hero.ts` takes the loaded fighter apart. `refit.ts` (pure) carries each vertex to the townsfolk's skeleton: arms turned
  down, fists closed round what they hold, soles flat on the ground, cloth hung on the thigh below it.
- `tailor.ts` adds what the hero lacks: the game's gear (`gear.ts`), aprons, cap, helm, hood laid back, soles, and the neck and
  shoulders that a worn hood hides. `wardrobe.ts` says who wears what; every number to turn is there.
- `simplify.ts` (pure) takes triangles away without opening seams. `bake.ts` and `outfit.ts` put the shape together.
- `layer.ts` is the shader's one addition: skin, eyes and hair from the hero's pictures, tinted to each person.
- `dresser.ts` shares shapes and gives them back; `live.ts` meets the crowds; `register.ts` is the plugin.

## Cost

- **Draw calls:** as before, one per trade near and one far. **Lights, shadows, textures on disk:** none added; the pictures
  are the hero's, already loaded for the player's own fighter.
- **Triangles** per person: 18-28 thousand near (14-19 thousand on Low), 5-7 thousand from 19 m on (11 m on Low). A frame of the
  Stone outpost on High went from 1.01 to 1.29 million, of Tide's on Low from 0.61 to 0.73 million, shadows counted.
- **Making them** takes about a second on a computer, once per opened city, behind its veil. Whoever comes later is measured
  one trade a frame.
- **Memory:** one shape per trade, faction and distance, whoever wears it; freed with the last crowd that does.

## Good to know

- Private fields read: `CityWorld` `districts`, `LivingCity` `people`, `LivingCitizens` `o`. If they change, the typecheck or
  the test says so, and in the game everybody keeps their old body.
- Until the fighter's file is there, or if it never comes, people look as they did.
- The heads of one city are one fighter's; skin, hair, beard, hood and cap tell them apart.
- From arm's length the merged cloth shows its folds as facets, and in the lowest drill stance the knees part the robe.
- Soldiers of "Defend" and of matches are other meshes and are not touched.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-grade-npcs/hero-grade-npcs.test.ts
```

With `npm run dev` running: `node src/features/hero-grade-npcs/lab/check.cjs` (a real city, PASS / FAIL; `OUT=<folder>` for
pictures) and `node src/features/hero-grade-npcs/lab/shots.cjs <folder>` (every trade in a row; `PLAIN=1` as they were).
