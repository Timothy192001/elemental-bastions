# Soldier armour materials

Steel, leather and cloth that look like what they are on the soldiers of the walkable city and of "Defend", a little worn and
with their faction's trim. A feature plugin (`AGENTS.md`): the registry finds `register.ts`, nothing outside this folder was
changed. Nothing on the page: no button, no CSS prefix, nothing stored.

![Without the layers (left) and with them: a Gale garrison, Stone raiders](preview.jpg)

| Who | Before | Now |
| --- | --- | --- |
| The garrison and the raiders of "Defend" | one half-shiny material for everything, told apart by colour only | hammered steel, browned in the hollows and rubbed bright along its rims; hide; woven cloth, bleached in patches; painted shields, chipped here and there |
| Guards and recruits in the city | weave, hide and hammered metal already (`living-citizens`), all as new | the same, worn: browned plates, rubbed leather, bleached cloth, metal thread in the trim |

Both have mud and dust below the knee. The trim is each faction's own (`CITIZEN_THEMES`: brass, gold, blue, silver grey), as a
border on skirts, capes and shields. Where Garrison Squads lays its trims and shields over the garrison, those stay on top.

## Files

- `rules.ts`: pure. What each part is made of, read from the colours `wall-defense` gives it, and how far every point is from
  the rim of its plate or hem.
- `layer.ts`: the two layers in the soldiers' shaders; `LOOK` has the widths and the mud.
- `armoury.ts`: puts the layers on and takes them off. `live.ts`: how the soldiers are met. `register.ts`: the plugin.

## How it fits in

- **Meeting them.** Neither the city nor the raid hands its soldiers out. `GarrisonVisuals.update`, the crowd's `update` and,
  until the crowd is known, `CityWorld.update` are wrapped, as `garrison-squad-banner` does, and put back when the plugin goes.
  Private fields read: `GarrisonVisuals` `body`, `legs`, `arms`; `CityWorld` `districts`; `LivingCity` `people`. If they
  change, the typecheck or the test says so. If a colour changes, that part stays as `wall-defense` draws it.
- **Cost.** No draw call, triangle or light. Two reads of one 128-pixel picture for the garrison, one more read for the city's
  soldiers. One shader more in the city (its soldiers shared the townsfolk's); the garrison's takes the place of its old one. Both are there
  before the city compiles behind its veil, and none is compiled during a raid.
- **On top of what was there.** The layers change colour, roughness and metalness before the light is added up, so dyes, squad
  colours, moonlight and time of day show as before. Moves and poses are not touched, nor is the hero.
- **Away again.** A layer goes with its material. Unmounted, everything is as it was; if another feature has put a layer over
  ours since, theirs stays and ours is switched off by its uniform.

## Limits

- Soldiers in matches and in the base siege are the fighters' own bodies with scanned materials, shared with the hero's. They
  are left alone: another shader there would be compiled in a match.
- The wear is the same on every soldier of a kind.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/soldier-armor-materials/soldier-armor-materials.test.ts
```

It is not in `npm test` yet: `package.json` is not this folder's to edit. In the game, with `npm run dev` freshly started (an
edit while it runs leaves the page with two copies of the plugin); pictures with and without the layers go to `OUT`:

```bash
FACTION=tide OUT=/tmp/armour node src/features/soldier-armor-materials/lab/check.cjs
```
