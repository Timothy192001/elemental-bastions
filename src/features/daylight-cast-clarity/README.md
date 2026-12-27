# Daylight cast clarity

Thrown moves, their sparks and their marks on the ground stay readable on a pale arena floor at noon. `registry.ts` finds it by
`register.ts`; nothing outside this folder knows it. No button, nothing on the page, no CSS prefix, nothing stored.

## Why

Nearly every effect in a fight glows: it adds light to what is behind it. On flagstones that are almost white in full sun there is
nothing left to add, so ribbons, sparks and frost washed out. This feature adds no further glow. It draws the layer that was
missing: opaque, with a dark rim, a full faction colour and a hard edge, under the glows that are there already.

| | what it draws | Flame | Tide | Stone | Gale |
| --- | --- | --- | --- | --- | --- |
| Trail | a backing half as wide again as the ribbon in front of it, 0.34 s | torn tongues, dark red rim | clear blue, navy rim | slabs that fall out one by one | two dark green lines |
| Sparks | at the hand, at a hit, off a guard, where it breaks, 0.15-0.4 s | orange heart | ice needles | sandy chips | mint needles |
| Mark | under whoever throws, and where it lands, 1.4-2.6 s | soot with embers | a star of frost | seven cracks with a sunlit lip | swept strokes, dark and pale |

The dark layer goes with the sun: all of it from late gold to noon, a third of it at dusk and at night, when glows do the work.

## What it leaves to others

Two marks in one spot read as noise. Where an element bursts, `combat-ground-decals` (one on one) and `combat-trails-sparks` (open
battles) lay a mark, so this feature lays none. It does where nobody did: under the thrower, where Stone's and Tide's throws break
(they set off no burst), and at bursts in Bastion Siege and Fortress Siege. A contact that is told as a hit, a break and a burst
sparks once.

It uses the pools, the ribbons' paths and the ground's height of `combat-trails-sparks`, with its own instances and its own two shaders.

## What it costs

- Two draw calls, none while nothing shows. Two programs: in a match the two meshes are always there, empty while nothing shows, so
  the programs are made behind the loading screen and not at the first throw. No light, no texture of its own.
- Fixed pools: 112 sparks, 14 marks, 32 trails. Fewer sparks on Low / Medium and while frames run late. At most five moments a frame.
- Memory: the motion graph with the plugin beside it stays under 6,000 bytes a tick (the test holds it: about 5,500 on Node 22,
  some 400 of them this plugin's, in a busier fight than any real one).
- Reduce Motion: half the sparks, trails half as long, marks lie still.
- An error in here is logged once and switches the feature off; the match goes on.

Files: `register.ts` the plugin · `show.ts` what is made of a fight · `rules.ts` numbers (pure) · `draw.ts` the two draws.

## How it joins

These are wrapped while it is mounted and put back after: `draw` of the move runner (through `charged-techniques/seam.ts`), `event` of
`SeismicSlamVisuals` (which is told of every move's events), `update` of `TechniqueRunner` and `KitRunner`, their `start` and `jab`, and
`blast` of the game's burst pictures.

## Limits

- The computer's oldest plain shots have no trail or launch mark: the game keeps that list to itself. Their bursts count.
- Matches only. Raids on the walkable city have effects of their own.
- Not tried on a real phone.

## Checks

```bash
npx vitest run tests/daylight-cast-clarity.vitest.ts
```

In a small scene, a second a picture (`npm run dev`, then `/src/features/daylight-cast-clarity/lab/`; `?ours=0` shows it without), and
in the built game (`npm run build` first):

```bash
FACTION=tide OUT=/tmp/clarity node src/features/daylight-cast-clarity/lab/check.cjs
```
