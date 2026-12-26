# Orders on the ground

Shows what the orders of the **Orders drawer** (`orders-drawer`) have done: in the raid on the walkable base ("Defend") and on
both sides of a base siege. It gives no order, changes no fight, and adds no button.

| | Where | What |
| --- | --- | --- |
| **Squads** | beside the Orders button while the drawer is open; upright, under the drawer | each squad's name, soldiers left, place, and how it stands: disc in place, arrowhead on the way, diamond fighting, hollow ring falling back. In the raid: Bows, Staffs, Spears |
| **Warnings** | the same place, for 4.5 s | the gate or a wall falls through 60% and 30%, or a ram comes up to the gate, and which order answers it. One at a time, the worst first; again only after 12% was mended |
| **Rings** | on the ground, and on the siege's map | where squads were sent: hold blue with a shield, push amber with chevrons, flank green with two arrows inward. Dashes go round while they are on their way; whole and faint once they stand there |

Squads sent to the same place share a ring. Squads that follow the hero have none, nor has anybody inside the walls (there an
order is a zone, not a place). Whoever holds up on the wall has the ring at its foot. That a wall has fallen is told by the
battle itself.

## Files

`register.ts` the plugin · `rules.ts` pure: squads, places, warnings, every number (`VIEW`) · `beacons.ts` the rings ·
`map.ts` rings on the siege's map · `panel.ts`, `styles.ts` the page (`ebmo-`)

## How it is joined

- It only reads: hooks `cityRaid` and `siegeMatch`, five times a second. The page part is laid into `.ebod-raid` / `.ebod-siege`;
  without the drawer the rings still come.
- On phones held sideways a siege's captions step down a line while the row or a warning stands (`ebmo-open`, `ebmo-warned`
  on the body), for they run through the same strip.
- Reduce motion: nothing turns or slides.
- Cost: one draw call while a ring shows, none otherwise; no light. The mesh is in the scene from the battle's start, so its
  program is made then. 16 bytes a frame, about 4 KB a look.

## Checks

```bash
npx vitest run tests/siege-minimap-orders.vitest.ts   # in `npm test`
npm run build && PART=raid SIZE=390x844 OUT=<folder> node src/features/siege-minimap-orders/lab/check.cjs   # PART=attack / defend, SIZE=844x390
```

Frame rates on a real phone have not been measured.
