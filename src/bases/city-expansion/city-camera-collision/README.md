# The city's shoulder camera, walls and stairs (EB OV-61)

`CityWalker` is the base walker (`src/bases/walker`) with a third dimension. It climbs the four stairs to the ramparts,
walks the walls, stops at whatever is in the way *at its own height*, and is followed by an over-the-shoulder camera.
It extends `BaseWalker`, so prompts, controls, the animator and `placeWalker` work with it as they are.

**Not wired into the game yet**: `integration/city-details` was not to be changed here. The patch is below.

![Stair, wall, gate](preview.jpg)

| File | What it does |
| --- | --- |
| `citySolids.ts` | Pure. The yard's flat colliders get heights; each wall's one box becomes body, walk, parapet and kerb; each stair a slope with its landing. Read from `CityPerimeter.colliders` / `walkways`, so any fortress layout works. |
| `wallCollisionResolver.ts` | Pure. `CityCollision`: `shapesAt` (what blocks at a height), `surfaceAt` (what the feet stand on), `keepOn` (nobody steps off a wall), `settle`, `sight` (lines for the camera). Gate leaves and portcullis are read live. |
| `followCamera.ts` | Pure. `FollowCamera`: shoulder, trailing, pull-in, tilt over steps. Every number is in `FOLLOW`. |
| `occlusionFade.ts` | `OcclusionFade`: a slim dithered hole through what stands between lens and hero; leaves near the lens go too. |
| `cityWalker.ts` | `CityWalker`: the three together, one `update` a frame. `raised` = metres over the yard, `follow.bodyShown` = false when the lens is too near the hero. |

## How it behaves

- **Pull-in.** Never on the far side of a wall: at once if one is in the way, eased where side feelers see it coming, slowly
  out again. Things under 1.3 m across (lanterns, barrels, trunks) are looked through instead of pulling the camera in.
- **Edges.** Kerb, parapet and stair edge hold; townsfolk cannot push anybody off. A stair is entered from its foot only.
- **Doors** in the yard give no prompt from the top of a wall.
- **Fade** adds one shader variant to the city's materials (about 40), compiled with the rest; `dispose()` gives them back.

## Limits

- The walk ends at every tower: towers are solid inside, so each stair serves its own stretch between a corner bastion and the
  next tower or the gate. The side walls and the deck over the gate have no stair, so nobody gets there.
- There is no jump, and wall walks must run along x or z (a starter base's all do).
- No frame rate has been measured on a phone. Walls and camera cost about 0.05-0.1 ms of script a frame on the build machine.

## Test and lab

- `node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/city-camera-collision/city-camera-collision.test.ts`
  (not in `npm test` yet: `package.json` was off limits. Add this line to its `test` script.)
- `npm run dev`, then `/src/bases/city-expansion/city-camera-collision/lab/?faction=tide`: the real city, walkable.
  `node src/bases/city-expansion/city-camera-collision/lab/check.cjs` checks all four cities (`SHOTS=<folder>` keeps pictures).

## Wiring

Save as a file and `git apply` it, at the root (made against `08680d3`):

```diff
diff --git a/src/bases/integration/city-details/city.ts b/src/bases/integration/city-details/city.ts
--- a/src/bases/integration/city-details/city.ts
+++ b/src/bases/integration/city-details/city.ts
@@ -12,6 +12,7 @@ import { createCityThemeKit, disposeThemeKit } from '../../city-details/theme-ki
 import { buildCityPerimeter, disposeFortressMaterials, perimeterFromLayout, walkerBoxes, type CityPerimeter } from '../../city-details/walls-gates-towers/index.ts'
 import type { FactionId } from '../../core/index.ts'
 import type { BaseCollider, PolyCollider } from '../../walker/index.ts'
+import { OcclusionFade, type CitySite } from '../../city-expansion/city-camera-collision/index.ts'
 import { buildYardPieces } from './pieces.ts'
 import { CITY_QUALITY, OUTER, outerQuarter, planCityDetails, type CityPlanFull, type CityQuality } from './plan.ts'
 import { CitySky } from './sky.ts'
@@ -49,6 +50,7 @@ export class CityWorld {
   /** Told when the gate has opened or shut: the walls' solids are others then. */
   onColliders: (() => void) | null = null
   private readonly o: CityWorldOptions
+  fade: OcclusionFade | null = null
   private sky!: CitySky
   private ground!: CityGround
   private walls!: CityPerimeter
@@ -166,10 +168,17 @@ export class CityWorld {
       ...layout.solids.filter((s) => s.id.startsWith('rail') || s.id.startsWith('dummy')).map((s) => poly(s.area, s.height)),
       ...this.outer.colliders.filter((c) => c.minY < 2.4).map((c): BaseCollider => ({ kind: 'box', minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ, height: c.maxY })),
     ]
+    const fade = (this.fade = new OcclusionFade(scene, [this.ground.group]))
+    undo.push(() => fade.dispose())
     await rest(1, 'Opening the gates')
     return !this.gone
   }
 
+  /** The city as the walker and its camera meet it, walls and stairs included. */
+  site(): CitySite {
+    return { yard: this.still, fortress: this.walls, groundAt: this.groundAt }
+  }
+
   /** What stops a walker now. */
   colliders(): BaseCollider[] {
     return [...this.still, ...walkerBoxes(this.walls.colliders)]
diff --git a/src/bases/integration/city-details/in-game.ts b/src/bases/integration/city-details/in-game.ts
--- a/src/bases/integration/city-details/in-game.ts
+++ b/src/bases/integration/city-details/in-game.ts
@@ -10,7 +10,8 @@ import { openFactionPicker } from '../../factions/choice.ts'
 import { loadBasesSave } from '../../factions/save/index.ts'
 import { createBaseHero, type BaseHero } from '../../hero/index.ts'
 import { buildingOf } from '../../hub/index.ts'
-import { BaseWalker, WALKER, WalkerControls, WalkerPrompt, placeWalker } from '../../walker/index.ts'
+import { CityWalker } from '../../city-expansion/city-camera-collision/index.ts'
+import { WALKER, WalkerControls, WalkerPrompt, placeWalker } from '../../walker/index.ts'
 import { stage2 } from '../stage2/index.ts'
 import { CityWorld } from './city.ts'
 import { CITY_QUALITY, CITY_SEED, type CityQuality } from './plan.ts'
@@ -50,7 +51,7 @@ class Walk {
   /** the test hook draws the frames itself */
   held = false
   time: TimeOfDay
-  walker: BaseWalker | null = null
+  walker: CityWalker | null = null
   readonly renderer: THREE.WebGLRenderer
   private readonly camera = new THREE.PerspectiveCamera(58, 1, 0.1, 900)
   private readonly controls: WalkerControls
@@ -122,14 +123,12 @@ class Walk {
       })
       if (!whole) return
       const { spawn } = this.world.plan.layout
-      this.y = this.world.groundAt(spawn.x, spawn.z)
-      const walker = new BaseWalker({
-        colliders: this.world.colliders(), points: this.world.plan.points, spawn,
-        groundAt: () => this.y,
+      const walker = new CityWalker({
+        site: this.world.site(), points: this.world.plan.points, spawn,
+        aspect: () => this.camera.aspect, assist: () => getSettings().camAssist,
         onPrompt: (p) => this.prompt.show(p),
         onInteract: (zoneId) => this.enter(zoneId),
       })
-      this.world.onColliders = () => walker.setColliders(this.world.colliders())
       line.textContent = 'Your hero is getting dressed'
       const got = await hero
       if (this.gone) return void got?.dispose()
@@ -191,7 +190,7 @@ class Walk {
     if (this.gone) return
     const s = walker.state
     // nobody walks through the townsfolk: a step aside, a little a frame, and the walls have the last word
-    for (const c of world.people()) {
+    for (const c of walker.raised > 1.5 ? [] : world.people()) {
       const dx = s.x - c.x
       const dz = s.z - c.z
       const d = Math.hypot(dx, dz)
@@ -201,11 +200,12 @@ class Walk {
       s.x += dx * k
       s.z += dz * k
     }
-    this.y += (world.groundAt(s.x, s.z) - this.y) * (1 - Math.exp(-dt * 14))
+    this.y = walker.groundY
     this.walked += s.speed * dt
     if (this.walked > 5) this.root.querySelector('.ebct-hint')!.classList.add('gone')
     placeWalker(walker, hero?.root ?? NOBODY, this.camera)
     if (hero) {
+      hero.root.visible = walker.follow.bodyShown
       walker.locomotion(hero.state)
       hero.state.baseY = 0
       hero.update(dt, 0)
@@ -215,6 +215,7 @@ class Walk {
       this.camera.lookAt(...this.pin.to)
     }
     this.camera.updateMatrixWorld()
+    world.fade?.update(dt, this.camera, { x: s.x, y: this.y, z: s.z })
     world.update(dt, s, this.camera, this.renderer)
   }
 
@@ -350,7 +351,7 @@ export const city = {
     if (!w) return
     Object.assign(w.state, { x, z, yaw })
     w.orbit.yaw = yaw
-    w.setColliders(open!.world.colliders())
+    w.setColliders()
   },
   /** Every door: what its prompt says, and where. */
   points: (): [string, number, number][] => open?.world.plan.points.map((p) => [p.label, p.x, p.z]) ?? [],
```
