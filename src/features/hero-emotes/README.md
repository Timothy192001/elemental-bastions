# hero-emotes

An emote wheel for the walkable city: **Bow, Salute, Meditate, Flex** and the faction's own gesture (Flame **Kindle**,
Tide **Tidal Sweep**, Stone **Bedrock**, Gale **Open Sky**), played by the hero as they stand there.

| | open | pick | end |
| --- | --- | --- | --- |
| phone | tap the round button bottom right, or press it and slide | tap one, or let go over it | walk off; × or beside the ring shuts the wheel |
| keys | R | 1-5 | walk off; R or Escape shuts the wheel |

The hero turns to the camera first. Meditate stays until they walk or it is picked again (then they get up as they knelt).

## Files

- `emotes.ts` (pure): the emotes as keys (body, wrists, elbows, how the hands are held) and `poseEmote`, which lays one
  over the pose the hero has at that moment. No clips and no files to load.
- `performer.ts`: `EmoteClock` (pure: when it comes and goes) and `Performer`, which puts it on the hero.
- `wheel.ts`: the button and the ring (CSS prefix `ebem-`).
- `register.ts`: the plugin. No hook hands out the city's hero, so `BaseHero.update` / `dispose` are wrapped while the
  feature is on, and put back when it goes. The Wardrobe's hero and fights are left alone.

## No arm in the body

Hands are written for an upright body and carried by the chest, so a bow takes them along. A hand's roll is shared with
the forearm. Boots stay where they stand (`solveLeg`). The test keeps forearms and hands clear of trunk, head, thighs and
each other at every sixtieth of a second, the way out of an emote included; `lab/check.cjs` measures the same on the drawn robes.
It allows 12 mm of contact while one plays and 14 mm while one is broken off: Gale's sleeve touches the robe by 9 mm
at ease, without any emote.

`BaseHero.groundBoots` lowers a body until its soles touch the ground. Someone kneeling has them turned up, so for that one
step the hero's `height` says "not on their feet" (`Performer.lay`, undone in `after`).

## Limits

- Only in the walk: not while defending or building, nor in the Giant City's gun view.
- Nobody else sees them: a visit's other players are not told.
- Nothing is drawn: no mesh, light, shader or texture is added.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/hero-emotes/hero-emotes.test.ts
```

With `npm run dev` freshly started:

```bash
PART=body FACTION=gale node src/features/hero-emotes/lab/check.cjs
```

```bash
PART=hud ONLY=390x844 node src/features/hero-emotes/lab/check.cjs
```
