# Squad Shield March visuals (EB 3.9)

Draws the giant shield each faction's squad marches behind. Looks only: what a shield blocks and how much it can take
belongs to the shield march rules, which hand in a `ShieldView` per squad. Import from `index.ts`.

![Whole, then at 35% strength taking a blow (High)](preview.jpg)

| Faction | Shield | As it weakens | A blow | At 0 |
| --- | --- | --- | --- | --- |
| Flame | curved wall of fire, two layers deep | gutters, shows holes, burns darker | ring of white fire, hole punched | tears off upward |
| Stone | overlapping rock slabs that heave as they march | cracks lit green; the end slabs snap off short | cracks flare round it | slabs topple outward and sink |
| Tide | hollow breaker with frozen plates, ice crystals at its foot | crazes white, runs dry in places, crystals snap | bright ripple | collapses into a wash |
| Gale | dome of wind round the whole squad | bands part and stutter | ripple | bursts outward |

Size follows the soldiers still standing (`shieldReach`, `shieldHeight`, `shieldArc`; use the same three for cover).

## Wiring

```ts
const shields = new ShieldMarchVisuals(scene, { tier, groundAt: surfaceAt, fx: { fx: this.fx, smoke: this.smokeFx } })
await shields.warm(renderer, scene, camera)   // in the menu warm-up, like the other effects
shields.update(dt, squads, camera)            // every frame; squads: ShieldView[] (reuse the objects)
shields.hit(squadId, x, y, z, power)          // each blow it takes, at a world point
shields.setTier(tier)                         // when the quality tier changes
shields.clear()                               // new match
```

`strength` at 0 breaks the shield; a squad left out of `squads`, or `up: false`, lowers it. `mine: true` for the
player's own squad draws the see-through ones clearer. No sound is played here.

## Cost

One instanced draw call for Flame, Stone and Gale, two for Tide, one for the light on the ground, however many squads
march. `SHIELD_TIERS` sets counts per tier: Low draws at most 8 shields, one layer, fewer slabs, crystals and
particles, and no ground light. A tier change never compiles a shader once `warm` has run.

## Files

- `look.ts`: pure rules of the look and every number. `look.test.ts`: its test, **to add to `npm test`**.
- `shaders.ts`, `visuals.ts`: the surfaces and `ShieldMarchVisuals`. They use the game's own noise, fire and wind
  colours, rock, ice, water light and particle pools.
- `lab/`: dev page, `npm run dev`, then `/src/bases/siege/shield-march-visuals/lab/`
  (`?tier=low&troops=40&strength=0.4&only=tide&post=high`). Not in the build.

No new dependencies.
