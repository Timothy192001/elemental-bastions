# Practice dummy (`duel-practice-dummy`)

A straw fighter on a sprung post in the walkable city's Training Yard. Walk up and use it (E, a tap on the prompt, or A on
a controller), and you square up to it for a **20-second round** that starts with your first blow.

- **Live DPS** (the last 3 s), the **combo** and the **best hit** along the top; at the end the round's own DPS.
- **Four elements** for your fists: Flame, Tide, Stone, Gale. Each leaves the mark it leaves in a duel, and most others set
  it off: Freeze, Shatter, Melt, Steam, Swirl and the rest, by the game's own rules (`src/game/aura.ts`). The line under
  the numbers says what the reaction does. Mixing beats hammering one element (tested).
- **Personal bests** in DPS, combo and best hit for each faction's fighter, kept on the device.

| | Keys | Phone | Controller |
| --- | --- | --- | --- |
| Strike (hold for the chain) | J or Space, or click | Strike, or tap the field | X or RT |
| Burst (3.5 s cool-down; Tide's is ice) | K | Burst | Y |
| Element | 1-4 | its chip | LB / RB |
| Leave | Escape | Leave | B |

## Files

| File | What |
| --- | --- |
| `rules.ts` | the bout, pure: round, chain (`combo.ts`), Burst, marks and reactions (`aura.ts`), live DPS |
| `records.ts` | personal bests, pure but for the store it is handed (`eb_practice_dummy_v1`) |
| `place.ts` | where it stands, its prompt, the bout's camera |
| `dummy.ts`, `particles.ts` | how it looks: a spring, ice, marks, one pool of particles |
| `shade.ts` | the sun's shadow of the two, where the city draws none (phones) |
| `city.ts` | puts it in the city's scene and in its walker's way, and has the city's own hero throw the blows |
| `hud.ts`, `styles.ts`, `sound.ts` | the page (`ebpd-`) and the sounds (the game's combat pack) |
| `register.ts` | the plugin: keys, controller, what happens when |

## Good to know

- The city hands out neither its scene nor its walker, so `city.ts` wraps six methods of the walker, its prompts and the
  hero, as `marketplace-stalls` does, and puts them back when the plugin goes.
- Six draw calls at most, about 4,500 triangles, no lights, and no shader compiled during a bout (checked).
- Its shadow is always the sun's. A city that draws shadows draws the dummy's too, on a phone as well. A phone's city has no
  shadow map: there the dummy and its fighter, and only they, are drawn black from the city's own sun into a 512-pixel
  picture that lies on the ground as one more draw call. The settings drawer's Shadows switch turns it off.
- The hit-stop holds the round's clock too, so a record is the same with Reduce Motion on.
- It is hidden while the walls are defended. It pays nothing: no Coins, no XP.

## Checks

```bash
node --experimental-transform-types --disable-warning=ExperimentalWarning src/features/duel-practice-dummy/duel-practice-dummy.test.ts
```

`npm test` runs it through `tests/mobile-shadows-terrain.vitest.ts`. With `npm run dev` running (`PHONE=1` or `PHONE=up`, `FACTION=`, `OUT=<folder>` for pictures):

```bash
node src/features/duel-practice-dummy/lab/check.cjs
```
