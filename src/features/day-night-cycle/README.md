# Day and night in the city

The hours of the walkable city pass by themselves while you walk it. As dusk comes, torches catch along the streets one
after another from the gate outward, and the windows of the houses light up. `src/features/registry.ts` finds it; nothing
outside this folder was changed.

## The day

| Hour | Stands for |
| --- | --- |
| Golden hour (where a visit begins) | 80 s |
| Twilight | 40 s |
| Night | 95 s |
| Dawn | 45 s |
| Midday | 80 s |

- Each change takes 30 s, so a whole day is a little over eight minutes.
- The hours are the city's own five, turned through its own `cityTime`. The Time button therefore always says the right
  hour, and its lamps, braziers, sky and shadows follow as they always did. `faction-atmosphere` goes on putting the
  faction tokens on the light.
- **Time button**: turns the hour at once, as before. The clock goes on from the hour you chose.
- **Only seconds the city draws count.** Under a building's screen, in the menus and in Defend the hour stands still.

## The lights

- **Torches**: two at each door of the outer quarter, more along the road sides and the backs of the south row
  (26 to 32 a city). They are left out of Defend. Flame and fitting take their colours from the faction's tokens
  (`src/art/faction-tokens.ts`).
- **Windows**: the outer quarter's panes are dim by day and bright at night.
- No light, texture or shader is added while you walk. Two draw calls at night, one by day; the shaders are made behind
  the city's own loading veil. The light on walls and ground is painted by the same cards as the flames.

## The switch

"Day and night in your city": Settings, Display, and the city's own settings drawer, Graphics. On unless switched off, kept
on this device (`elemental-bases-day-cycle-v1`). Off: the hour stays where it is, the torches go, the panes are as they were.
Both Reset buttons put it on again.

## Files

`register.ts` the plugin · `rules.ts` pure: clock, hours, when each torch catches, where they stand, colours ·
`city-day.ts` finds the city and joins the rest · `torches.ts` drawing · `setting.ts` the switch

## Limits

- The city makes its sky reflection again at every change of hour (its own work, the same as after the Time button): one
  longer frame about every 1.5 minutes. Not measured on a phone.
- It meets the city through `CityWorld.setTime` and the material name `city-glow`; a change to either breaks it.
- Other players' bases are not touched.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/day-night-cycle/day-night-cycle.test.ts
npm run dev     # a fresh one: after an edit the page has two copies of a plugin
FACTION=tide node src/features/day-night-cycle/lab/check.cjs
FACTION=gale PORTRAIT=1 OUT=/tmp/day node src/features/day-night-cycle/lab/check.cjs
```
