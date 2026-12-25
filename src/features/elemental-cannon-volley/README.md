# Elemental cannon volley

In City Defense ("Defend" in the walkable city) the wall cannons fire with more weight while the army stands under a
defensive order: Hold Ramparts, Lockdown Gate, Man Cannons (Volley, Hold & Fire) or Focus Breachers. Under Forward Sally
they fire as they always did. The player's own cannon counts too, with less flash and smoke so the eye sees past it.

- **Kick**: the barrel is all the way back in 0.03 s (it was 0.07), is held a moment and is home in 0.75 s; its mouth nods
  up and settles.
- **Flash**: a star and a tongue at the mouth in the faction's colour, over in a tenth of a second.
- **Smoke**: a ring that rolls off the mouth, a plume that goes with the wind, and a barrel that smokes on.
- **Shock front**: runs out over the ground where that very shell came down. Flame ragged fire, Tide two rings with foam,
  Stone thrown-up blocks with light between them, Gale thin turning lines.

Only looks: aim, loading, damage and the raid itself are not touched (the test plays each raid with it and without it and
compares them). Nothing is added to the page. Reduce motion: no nod, and a much weaker flash.

## Files

`register.ts` the plugin (all that is loaded until the city is entered) · `rules.ts` numbers and the kick's clock (pure) ·
`watch.ts` who fired, and where that shell burst (pure) · `recoil.ts` the kick, laid over the raid's own drawing of its
cannons, so the guns of `wall-cannon-upgrades` kick along · `bursts.ts` flash and fronts · `volley.ts` one raid's volley

## Cost

Two draw calls (`bursts.ts`, and a pool of wall-defense's own `Puffs`), pools made with the raid, nothing allocated between
two shots, no lights. Smoke cards at once: 96 / 180 / 280 on Low / Medium / High.

It lies beside what is drawn there already: wall-defense's puffs, the element at the mouth (`war-gate-army-orders`), the
thin ring (`astra-combat-realism`) and the mark on the ground (`combat-ground-decals`).

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/features/elemental-cannon-volley/elemental-cannon-volley.test.ts
FACTION=stone node src/features/elemental-cannon-volley/lab/check.cjs   # npm run dev first; PHONE=1 or tall, QUALITY, OUT
```
