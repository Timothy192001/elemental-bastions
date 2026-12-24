# City showcase: level-up flyover and faction tour

A camera flight over a city that grows a level, a tour of a whole city, and a bar to look at any faction at any level.
It draws no city itself: the host hands one over through `buildCity`, and `adapters.ts` fits the kits there are.
Not wired into the game.

- `playLevelUpFlyover(options)`: out of the player's own view, round the city while it grows, back to the player. The city
  grows in `onGrow(seconds)`, called once, with 0 when the player skips before it. `reduceMotion` shows still views.
- `CityShowcaseController`: one city on the host's scene and camera. `setFaction`, `setTier`, `setSeed`, `tour`, `levelUp`,
  `skip`, `retry`, `attach(element)`, `onChange`, `update(dt)`, `dispose()`.
- `createShowcaseBar({ controller, onClose })`: the four factions, a level slider, New layout, Tour City, Level Up.
  Drag turns, pinch or the wheel zooms, two fingers or the right button slide. A tap, Skip or Escape ends a flight.
- `cityFromShell(shell, plan)` for `growth-tiers`; `cityFromSkin(skin, tier)` for the four `city-factions` kits.

How flights stay clear of the city: a `CitySite` knows how high it is built at every spot (`siteFromBlueprint` from a plan,
`siteFromObject` measured from meshes), and `planFlight` lifts the camera over that before it gets there. Flights are pure
functions of faction, seed, level and picture shape; each faction has its own height, pace and lean (`FLIGHT_STYLE`).

Good to know:

- `update` moves the camera, so call it after anything else that does, and before rendering. Stop the player's controls meanwhile.
- `dispose()` gives the camera back as it was. The camera's `far` is raised while a city is on show.
- Fog is the host's: a capital is watched from up to about 500 m (700 m on an upright phone), so thin it or take it off.
- `buildCity` runs two frames after a choice, so "Building the city" is on screen before a kit holds up the page.
  Cities of two factions are never held at once.

CSS prefix `ebfv-`, z-index 41. Test:
`node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/city-showcase/city-showcase.test.ts`
