# Photo mode

A free camera, no HUD, the four factions' filters and **Save image**. `src/features/registry.ts` finds it by its folder;
nothing outside this folder was changed. CSS prefix `ebsn-`; nothing is stored.

| Where | How in |
| --- | --- |
| The walkable city, outpost and Giant City | **Photo**, beside Stations |
| The city's "Defend", when the raid is over | **Take a photo**, under "The city held" / "The gate has fallen" |
| The base's own siege, defended, when it is over | **Take a photo**, on the end screen |

| | Mouse and keys | Phone | Controller |
| --- | --- | --- | --- |
| Turn | drag, arrows | one finger | right stick |
| Zoom | wheel, + and - | pinch | RT, LT |
| Move | right or Shift drag | two fingers | left stick |
| Next filter, save | T, P | buttons | Y, A |
| Buttons away, done | H, Esc | buttons, a tap brings them back | X, B |

The picture is a PNG of what is on the page, with the filter on it and the city's name in the corner: the share sheet on a
phone, a download elsewhere. The hero stands still meanwhile; the city goes on.

## How it works

The camera, the hands, the cleared page and the file are the photo tour's (`src/bases/city-expansion/base-photo-tour`), which
nothing in the game called until now. Its guided flight is left out: it knows nothing of what a player has built.

| File | What it does |
| --- | --- |
| `register.ts` | The plugin. Meets the city's walker (`BaseWalker.update`, `setColliders` are wrapped), has the keys before the city. The rest is fetched with the first city or siege |
| `live.ts` | The two doors, and the mode opened and closed |
| `spot.ts` | Pure: the Photo button's place, by whatever else is on the page |
| `session.ts` | The mode while it is open: the tour with a camera of its own, the filters in its bar |
| `scenes.ts` | City and siege through the game's hooks: `cityView` / `cityRun`, `pinCamera` / `frameCost` |
| `site.ts` | Pure: how far the camera may go and what it stays out of |
| `looks.ts` | Pure: the filters, as CSS for the page and as sums for the file (Safari has no `ctx.filter`) |
| `film.ts` | The canvas the saved picture is developed on |

On the page a filter is one CSS filter and one gradient, so it costs no shader and no draw call. The sums run once a picture.

## Limits

- A picture has the size the game draws at, which is lower on a slow device.
- Most of the city's solids do not say how high they are, so the camera's idea of a roof is a guess (`SITE`). In a siege it
  knows the walls only.
- Not after the other modes, nor in visits to other players' bases.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/photo-mode/photo-mode.test.ts
```

It is not in `npm test` yet: `package.json` is not this folder's to edit. In the built game (a few minutes each in a software renderer):

```bash
ROOT=dist PART=city SIZE=wide OUT=/tmp/photo node src/features/photo-mode/lab/check.cjs
```

`PART` is `city`, `raid` or `siege`; `SIZE` is `wide` (844x390), `up` (390x844) or `desk`.
