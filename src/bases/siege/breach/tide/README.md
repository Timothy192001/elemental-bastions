# Tide wall-breach (EB 3.15)

Tide's signature breach, as pure rules (no DOM, no Three). Import from `index.ts`.

1. **Tidal Surge** (3 s): water floods the wall's foot and takes 35% of its full health. The wielder has to hold it: a
   stun over 0.4 s, going past 18 m, crossing to the inside or letting go breaks it. The harm done stays.
2. **Flash-Freeze** (1.2 s): the ice bites three times inside the cracks. Nothing stops it any more.
3. **Shatter**: the wall falls, whatever its health was. `TIDE_BREACH.shatter` also has the burst's radius and damage for
   defenders caught in it; the caller applies them on the `shatter` event.

**Needs:** Tide, free to act, outside a standing wall and within 14 m of it, 60 stamina, cooldown over (45 s x Tide's 0.94
from the cast; half of that after a broken surge, or when the wall falls to someone else first). The stamina is not
given back. `startTideBreach` returns the reason it refused (`BREACH_DENY_TEXT`), or null.

## Wiring

With the siege walls of EB 3.6 (`src/bases/siege/walls/`), whose `WallPart` fits `BreachWall` as it is:

```ts
const host = { wall: (id) => wallPart(walls, id), hit: (id, dmg, el) => onWallHit(hitWall(walls, id, dmg, el)) }
if (startTideBreach(breach, wielder, host, wallId) === null) wielder.stamina -= TIDE_BREACH.stamina // on the button
stepTideBreach(breach, dt, wielder, host) // every tick, also while idle; then read breach.events
```

- `onWallHit` is the caller's own handler for `hitWall`'s events (`breach`, `stage2`).
- Sounds: `BREACH_CUES[event]` names the game's own cues for `audio.element` / `audio.siege`.
- Looks: `tideBreachLook(breach, look)` gives jet, flood, soak, ice, cracks and burst, each 0-1. **Nothing is drawn yet**;
  `waterMaterial('jet')` / `waterMaterial('ice')` in `src/game/water-visuals.ts` are the surfaces to feed.
- The water's pressure is dealt as plain force (`null`): as Tide's element it could freeze the wall during the surge.

## Test

Add `src/bases/siege/breach/tide/tide-breach.test.ts` to the `test` script in `package.json`.
