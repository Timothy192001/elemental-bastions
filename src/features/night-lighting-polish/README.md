# Dusk, moonlight, torches and fireflies

A base siege (Attack and Defend at the War Gate) opens in its faction's own sunset and grows dark while it is fought: the
sun sinks and goes out, torches catch one after the other, windows light up, and the moon comes up cool over fireflies. In
the walkable base the night gets what it lacked: a cool moon from all round, and fireflies. No buttons, no setting, nothing
on the page. `src/features/registry.ts` finds it; nothing outside this folder was changed but its line in `tests/`.

## What it adds to what was there

The base has its evening already, and none of it is made again here:

| There already | Whose |
| --- | --- |
| The hours, dusk to night and back | `day-night-cycle`, `dynamic-day-dusk-lighting` (also Defend, which runs on to dusk) |
| Brazier and lantern lights, their light on the ground | `lighting-atmosphere`, `night-lighting-plus` |
| Lit windows, hanging lanterns | `city-warm-lantern-glow`, `day-night-cycle` |

| New | Where |
| --- | --- |
| **Moonlight that fills.** The base's light opposite its moon was warm (0.22, orange) at night; it is cool and stronger now (`MOONFILL`). By day untouched. | base |
| **Fireflies** over the yard's green, one draw call: green for Stone, gold for Gale, frost-lights for Tide, slow cinders for Flame. Stone's and Gale's braziers throw embers too (Flame has `faction-ambient-life`'s; Tide's lamps burn cold). Not over the walls while they are defended. | base |
| **An evening.** Dusk after 90 s of fighting, night after 170; past the wall 2.5 times as fast. Before, every siege stood in one fixed sunset. | siege |
| **Torches**, 30-44 by field: on the towers, both faces of the wall, the yard's sides, the keep, the gate towers, and on poles beside the roads. Each is lit in its own moment. Those on a part of the wall that is breached go with it. | siege |
| **Windows** in the keep, the gate towers and the houses. | siege |

**The switch** is the one there is: "Day and night in your city" (Settings, Display). Off, a siege stays in its sunset with
its torches out. With Reduce Motion the fireflies hardly move and no ember rises.

## How

- **No light is added,** for one more would compile every material of the field again, a freeze on a phone. The four lights
  of the cores stand in the field in every match; a base siege has no cores and leaves them dark. They go to the four torches
  nearest to what the camera looks at (`LightPicker`), and move only while they are out. All other light of torches is one
  mesh of patches that brighten the ground and the wall under them.
- **Draw calls:** four in a siege (iron, light on the ground, flames with windows, fireflies), one by daylight; one in the
  base, none by day. All of them are drawn once behind the loading screen, so no shader is made in the fight. Flicker, catching
  and flying are worked out on the graphics card; a tick uploads a few numbers and leaves about 1,000 bytes of garbage (with
  the hero's motion graph about 5,000; the limit is 6,000).
- **The last word** (`last-word.ts`). The match writes some of its lights in every frame and some only as it begins. An
  empty object in the scene is asked right before each draw; whatever number it finds that is not its own is the match's,
  and what it writes is worked out from that. Nothing adds up, `Scene.onBeforeRender` (which other features wrap) is not
  touched, and everything is given back at the end.
- **Sun to moon.** There is one far light and one shadow. It goes out as the sun, changes places in the dark (the sky's disc,
  glow and clouds are out in that moment too, for the clouds change their grain with the moon) and comes up as the moon.
- The moon's light is a dark colour times a great strength (`SPLIT`): sun shafts and the sun on dust and water take the colour
  alone.

| File | What |
| --- | --- |
| `register.ts` | The plugin: meets the base as it is built, and each siege's match as it appears |
| `rules.ts` | Pure: the hour, where torches, windows and fireflies are, which torches get a real light |
| `siege-dusk.ts` | The hour on the match's lights, fog and sky |
| `lamps.ts` | Torches, their light, windows, the borrowed lights |
| `fireflies.ts` | Fireflies and embers |
| `siege-night.ts`, `base-night.ts` | One siege's night, one base's |
| `last-word.ts` | Numbers somebody else sets, changed as they are drawn |

## Limits

- The classic Bastion Siege takes its hour from Settings (which has a night) and Fortress Siege from its map; both are left
  alone. Defend in the walkable base ends at dusk, as before.
- The field's mirror light (armour, water) is still the sunset's, dimmed to 0.12: a new one would be a long frame in the fight.
- Poles beside the roads are thin and not solid.
- It reads by name `CityWorld`'s own `air` and its light `city-rim`, and the sky dome's uniforms. If they change, base or siege
  opens in its own light and the console says so.
- Never tried on a real phone; frame times were not measured on one.

## Checks

`night-lighting-polish.test.ts` (run by `npm test` through `tests/night-lighting-polish.vitest.ts`), and in the running game:

```bash
npm run dev     # a fresh one: after an edit the page has two copies of a plugin
FACTION=tide OUT=/tmp/night node src/features/night-lighting-polish/lab/check.cjs     # WHERE=base, PORTRAIT=1, REMATCH=1
```
