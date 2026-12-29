# Forged arms

In a base siege (Attack and Defend at the War Gate) every soldier carries one set of weapons, and it looks made. No button, nothing
on the page; the siege's rules are not touched.

![Before (left) and now: your army, the enemy's guard on the road, from behind the hero, a shield wall](preview.jpg)

Three features arm soldiers: `siege-soldier-arms` everybody, `astra-siege-grand-army-tactics` the player's army, and
`astra-siege-long-approach-garrison` the enemy's guard on the road. The last two were made without the first in sight, so 100 to 200
soldiers held two shields, two spears, two hammers or two bows each.

| | |
| --- | --- |
| **One set** | the doubles are hidden; the arrows of a volley still fly |
| **Orders** | Hold and Shield Wall brought only the doubles into place: now the spears in the soldiers' hands come down and the shields go up. Whoever stands with a shield holds it before them |
| **Shapes** | a shield with a steel rim, nails and a strap; leaf-bladed spears with a tassel, a forged hammer with a beak, a ridged sword, a recurved bow, a quiver with a stitched band. Same grips, lengths and sizes as before |
| **Surface** | wood along its grain, worn steel, hide; paint in the side's colour rubbed off towards the rim, and the faction's emblem |
| **Seen through** | a soldier between the camera and the hero is see-through (`siege-clear-view`); their weapon stayed behind in the air, and now goes with them |

## How

- `register.ts` watches the scene (`childadded`) for the arms and the doubles, whichever comes first, and gives everything back. It
  wraps `Army.step` (is the wall up?), `Arms.begin` / `carry` (how ready somebody is, and who holds which weapon) and `Crowd.end` (how
  much of whom is left out). Without `siege-soldier-arms` the other sets stay: nobody has empty hands.
- The emblem follows from the dye a weapon is given (`looks.ts`, `uArmDyes`), so it needs no number of its own.
- `rules.ts` pure: names, keys, the two pictures · `shapes.ts` the shapes · `looks.ts` the material · `register.ts`

## What it costs

Less than before. Attacking Stone on Medium, nine fixed views: 6 draw calls and 3,000 to 21,000 triangles fewer in each. One program,
made behind the loading screen; two small pictures (256 px, and 512x128); no light. Next to no garbage a picture for 120 soldiers.

## Limits

- The two features still work out their hidden weapons' places each step.
- If a faction fights itself, both sides wear the same shield, as they wore the same colours before.
- The arrows of a volley are the old ones. Weapons cast no shadow, as before.
- Checked in a software-rendered browser at 844x390 and 390x844, not on a phone.

## Checks

```bash
npx vitest run tests/siege-forged-arms.vitest.ts     # runs in npm run test:features
npm run build && OUT=shots/arms node src/features/siege-forged-arms/lab/check.cjs   # its head says the rest
npm run dev   # then /src/features/siege-forged-arms/lab/ : the weapons one by one, old and new
```
