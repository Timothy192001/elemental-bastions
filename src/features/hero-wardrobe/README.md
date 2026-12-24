# Hero wardrobe

The outfit saved in the Wardrobe (Stations at the city's Blacksmith), on the hero who walks the city and holds its walls
in "Defend": robe colour, trim, sash, mantle (cape, shoulder plates) and crest. `src/features/registry.ts` finds it by its
folder; nothing outside this folder was changed.

| File | What it does |
| --- | --- |
| `register.ts` | The plugin. Wraps `BaseHero.update` and `dispose`, fetches the wardrobe's code with the first walk |
| `wearer.ts` | Who is dressed and when the save is read again |
| `lab/check.cjs` | The real thing in the running game |

## How it works

- **The save** is `loadOutfit(faction)` of `src/bases/city-expansion/hero-outfit-wardrobe/`, one outfit a faction. It is only read.
- **The hero** is the city's own and no hook hands them over, so they are met where they are posed. Only the hero in a
  scene of the walkable city counts: the Wardrobe's own room, visits and matches are left alone.
- **When.** Before the hero's first pose, and again whenever they move on after a quarter of a second of standing still:
  the city holds its breath while a station is open, so a new outfit is on as the Wardrobe closes.
- **Only looks.** The clothes go on through the wardrobe's `HeroDresser`. No bone, place, size, skin or eye material is
  written, so stance, proportions, face and boots are the city's.
- With nothing saved, not one material is touched. What cannot be put on is named in the console and the hero walks on.
- Taken off, the materials compile from what they did before (`tailored`): `HeroDresser` alone leaves its shader code
  behind, and a second one on the same body would not compile.

## Limits

- A mantle's file is fetched when it is first worn: on a slow line the cape comes a moment after the gates open.
- An outfit that changes shaders is compiled when it is first seen, a short stall after saving in the Wardrobe.
- In matches (Trial 2 and the rest) and on visits the hero wears what they did; matches have the character designer.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-wardrobe/hero-wardrobe.test.ts
```

It is not in `npm test` yet: `package.json` is not this folder's to edit. In the game, with `npm run dev` freshly started
(an edit while it runs leaves the page with two copies of the plugin):

```bash
FACTION=tide OUT=/tmp/wardrobe node src/features/hero-wardrobe/lab/check.cjs
```
