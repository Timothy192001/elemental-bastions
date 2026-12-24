# The walkable city

The ten modules of `src/bases/city-details/` put together: a whole city per faction, walked about in third person. Its
door is "Walk your city" in the main menu; its prompts open the base's screens (`integration/stage2`).

| File | What it does |
| --- | --- |
| `plan.ts` | Pure. Where everything stands on the starter layout: houses (`cityLots`), props (`cityProps`), banners, fires, citizens' places, the outer quarter. `Taken` keeps one module out of another's ground. |
| `city.ts` | `CityWorld`: builds the modules one after the other, updates and frees them; what stops a walker; the War Gate that opens for whoever comes near. |
| `pieces.ts` | What no module draws: the Arena's ring and rails, the training dummies, in the shared surfaces of `theme-kits`. |
| `sky.ts` | Sky, hills and open land in the colours of the hour; also what metal and water mirror. |
| `in-game.ts` | `city` (`init`, `open`, `update`, `close`): the overlay, its own renderer, hero, hands, doors. |

Who draws what where two modules could: the anvil is `street-props`', the smith at it `living-citizens`' (`prop: false`),
the hearth, lanterns and wall braziers `lighting-atmosphere`'s, the Citadel and the smithy `modular-buildings`', the
centrepiece `banners-emblems-water`'s on `ground-cobbles-paths`' plaza.

**Outer quarter.** `outerQuarter` copies the faction's own blueprint (`duplicateBlueprintWithOverrides`), takes out all but
its homes and puts ramparts round it. Another district is another such copy at another `origin`.

**Quality** (`CITY_QUALITY`): phones get `low` (no sun shadows, light walls, fewer people), a computer on Auto `medium`.
Frames too slow for a while take pixels away; nothing is compiled anew for it.

Hooks (`window.__bastions`): `openCity(faction?, { time, quality })`, `closeCity`, `cityInfo`, `cityView(from, to)`,
`cityWarp(x, z, yaw)`, `cityTime`, `cityRun(seconds, draw)`, `cityHold(on)`, `cityPoints`. Check in the built game: `tools/shots/city-details.cjs`
(`FACTION`, `PHONE=1`, `OUT`, `VIEWS`, `QUALITY`, `TIME`). Tests: `city-details.test.ts`.
