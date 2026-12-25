# Open starter courtyard

The Military Outpost's yard, the first base a player walks, as an open fortress courtyard: wide trodden earth from the
Citadel to the War Gate, a small workplace in each corner, and the outer city rising over the walls. No button, no
setting, nothing on the page, and nothing outside this folder was changed.

| Corner | What stands there |
| --- | --- |
| Market | three stalls along the wall with their goods, a keeper behind each, a few buyers |
| Forge | the smithy, hearth and anvil with the smith at work |
| Training yard | dummies, targets and racks, six places for drilling recruits |
| Watch | a small barracks and a watchtower, arms on racks, a guard on a beat |

Each faction's yard is mirrored its own way (`plan.ts` `sideOf`), so which corner is which differs. The four rows of
stalls and the two tents that filled the middle are gone.

## The base's level

The Citadel's level (1 to 10) lays stone into the earth, always more and never less:

| Level | Paved |
| --- | --- |
| 1 | nothing: all trodden earth, gravel, wheel tracks |
| 2 | the avenue in from the War Gate |
| 3 | the shops' forecourt |
| 4 | the avenue to the Citadel; the watch gets a roofed second storey |
| 5 / 6 | the side streets / the forge |
| 7 / 8 | the drill and arena streets / the foot of the walls and the watch corner, with battlements |
| 9 / 10 | the plaza |

The ground follows at once when one comes back from the Citadel's screen; the watch's buildings on the next visit.

## How

- `register.ts` wraps `CityWorld.build`. That one city then makes its outpost (and the yard of "Defend") our way, while it
  is being built: other features, the moon's edge and the shaders' warm-up meet it like everything else.
- `yard-plan.ts` (pure): places, people, paving per level. `courtyard.ts`: takes the old market out and puts the corners in.
- `ground.ts`: one flat mesh. A small picture of the yard says what is paved, trodden, rutted and in the shade of things;
  the earth is the game's own scanned gravel (`forest_ground_04`, CC0), read twice so it does not repeat, in the
  faction's colours. The stones are the city's own paving. The city's own floor is shown in the Giant City only.
- `skyline-plan.ts` (pure) / `skyline.ts`: about 70 houses, halls, towers and keeps and an outer city wall, in the
  faction's stone and tiles, in four parts that are left out behind the camera. No shadows, no lights; the windows are lit
  by night. Nothing stands on the quarter outside the gate. The mountains behind are `city-skyline-vistas`.
- `wayfinding.ts`: map, dial, signposts, sounds and the new players' guide lead to the market's corner.
- `neighbours.ts`: three other features dress the old market. Garlands, goods and the crowd's meeting places move out of
  the middle; a feature that is gone or changed is simply left alone.

## What it costs

Against `main` at 1280 x 720, Medium: 13 to 18 draw calls more, about 200,000 triangles fewer (the old market was dear),
one shader more, compiled behind the loading page.

## Limits

- The forge and the training yard stay where their doors, prompts and other features expect them: along the sides, not
  pressed into the walls' angles. Building plots are kept free, two of them near the front corners.
- The daily stall, monument, bell, bench, Chronicle and bought decorations belong to other features and stand at the edge
  of the open middle.
- A visit to another base shows its Giant City, which is unchanged.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/open-starter-courtyard/open-starter-courtyard.test.ts
npm run build    # then: LEVEL=6 TIME=night PHONE=1 PORTRAIT=1 QUALITY=low VIEWS=arrival,market CHECK=walk
FACTION=gale OUT=/tmp/yard node src/features/open-starter-courtyard/lab/shots.cjs
```

The test is **not in `npm test`** yet: `package.json` is not this folder's to edit (AGENTS.md).
