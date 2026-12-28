# Sculpted fighter gear

Layered gear on every fighter, in the walkable base and in every match: pauldrons, a war belt with its crest buckle,
bracers, rolled boot cuffs, a stand-up collar and a short sheathed blade across the small of the back. Each piece is fitted
to the body that wears it and bound to its own bones, so it goes with every walk, sprint and blow. Looks only: no button,
no setting, nothing on the page, and no bone, clip or stride is touched. `src/features/registry.ts` finds the plugin by its
folder; nothing outside this folder was changed.

| Piece | What it is | Bones |
| --- | --- | --- |
| Pauldrons | A leather backing, four lames each over the next (the top one with a keel), rolled rims, rivets, laces between the lames, a crest on the top lame, a strap with its buckle round the arm | mostly the upper arm (rigid with it), the top edge a little of the clavicle |
| War belt | A leather belt over the sash with stitching, keepers, a domed buckle plate with a rim and the crest, studs round the back. Over a body's own belt: studs and four riveted mounts | pelvis and the lower spine by height |
| Bracers | A leather shell flared to the elbow, lacing down the inside, two straps with buckles, a splint with a ridge, rim and rivets. Over a body's own bracers: the splint and one strap | the forearm, easing into the hand and elbow |
| Boot cuffs | A cuff with a rolled top, a strap down the outside with its buckle, stitching round the fold | calf |
| Collar | Lacquer, open in front, a metal edge, stitching, a clasp at each end, round the foot of the neck (its bone's joint). Only where no hood covers the neck | upper spine, a little of the neck |
| Blade | Lacquered scabbard with throat and capped chape, a guard, a wrapped grip with a pommel, two hangers to the belt | pelvis and the lower spine, rigid |

| Style | Lames and splints | Metal | Leather | Crest |
| --- | --- | --- | --- | --- |
| Stone | moss-green lacquer | bronze, old gold | dark brown | a hexagon with two peaks |
| Tide | bright steel | steel, pearl | deep navy | a curling crescent |
| Flame | red lacquer | blackened steel, copper-gold | oxblood | three tongues |
| Gale | hardened tan leather | pale brass | tan | three turning crescents |

The Harmonist wears it in black and gold with four dots for a crest.

## How it fits in

- **What a body takes** (`rules.ts` `planFor`): nothing is worn twice. A body with shoulder guards of its own has no
  pauldrons; one with its own belt gets studs and mounts on it; one with bracers gets only the splints; a cuirass takes the
  belt and collar away, greaves the cuffs, a hood the collar. The character designer's plates, gauntlets, pauldrons and cloak (`gear.ts`, read
  from `root.userData.gear`) come first, and a change in the designer dresses the fighter again within half a second.
  The Fire starter robe of the base leaves its shoulder guard off, so it gets pauldrons.
- **Fitted** (`build.ts`): `BodyShape` / `Hull` from `src/game/gear-shape.ts` say how far the body and all it wears reach at
  every height and angle; each piece is laid that far out and a little more. The blade's depth is found clear of the back
  along its whole length.
- **One draw a fighter.** One geometry, one material: each corner has its colour and, in its uv, which of four surfaces it is
  (leather, metal, lacquer, cord), read from one 4 x 1 roughness / metalness picture. The material gets the body's own
  marks, rim, fade and arena light (`dressGear`). Built once per kind of body, element and plan, shared by every fighter of
  that kind; only the material is each fighter's own.
- **Detail** (`detailFor`): rivets, studs, stitching, lacing and crests are the last part of the index. Close up all of it
  shows; from detail level 2, and on Low, only the silhouette (rims, small straps, chapes and every rivet and stitch left out: about half the triangles); at the crowd level none. On Low
  the gear casts no sun shadow.
- **Met where they are.** No hook hands out fighters, so `CaptainAnimator.update` (root and element) and `CaptainLod.set`
  (the level shown) are wrapped while this is on. Neither allocates; a fighter is dressed at most one a frame. In a match the
  program is compiled off the main thread before the gear shows (`compileAsync`); the base has a renderer of its own and
  draws it at once.
- **Away again.** The wrappers are put back (unless somebody wrapped them after), every piece comes off, every shape and
  material is freed.

## Numbers

Measured on the exported fighters (all / silhouette, triangles):

| Fighter | Pieces | Triangles |
| --- | --- | --- |
| Gale robes | belt mounts, pauldrons, bracers, cuffs, blade | 13,532 / 5,959 |
| Stone robes | belt, pauldrons, splints, cuffs, blade | 12,722 / 6,519 |
| Tide robes | belt mounts, pauldrons, splints, cuffs, blade | 11,088 / 5,319 |
| Flame robes | belt mounts, splints, cuffs, blade | 4,908 / 2,231 |
| Battlegear (Flame, Tide) | belt mounts, splints, cuffs, collar, blade | about 5,800 / 2,900 |
| Samurai (Flame, Tide) | splints, blade | 2,324 / 1,175 |

The pauldrons are about half of it (some 6,000 / 3,100). The budget is 16,000 / 7,000 a fighter (`GEAR.most`).
Per frame: a level compared per fighter, and every half second a look at designs. The test measures 70-100 bytes a tick
with eight fighters dressed (the budget is 2,000).

## Limits

- Reduced motion changes nothing here: the gear has no motion of its own, it only follows the bones.
- The pauldrons go with the upper arm and keep a little of the collar bone at the top edge; with an arm raised straight
  up the top lame tilts with it rather than sliding under the next.
- Hood and coat hang on cloth bones of their own: in a hard turn a coat's back hem may brush over the blade's tip.
- The base's renderer compiles the gear's program as the hero is first drawn (one short stall, behind its loading).

## Checks

```bash
npx vitest run tests/astra-sculpted-fighter-gear.vitest.ts
```

Pictures, with a dev server running (`npx vite --port 47517 --strictPort`):

```bash
OUT=/tmp/sculpted BODIES=earth,water,fire,air OUTFITS=robes,battlegear SET=pair,still,run node src/features/astra-sculpted-fighter-gear/lab/shots.cjs
```
