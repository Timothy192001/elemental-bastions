# Training Yard drills (EB OV-66)

Walk up to the middle dummy of the Training Yard, press **E** (or tap "Practice drills") and pick a drill:

- **Combo timing**: the element's own five-blow chain on the dummy, each blow on its beat (J, a click, a tap, Square / X).
- **Ability targets**: a ring closes round a target; hit it with the move it asks for. The moves are the player's own first
  move page, on the same buttons as in a match (1-5 or Q E R F T, a shoulder and a face button, the five thumb buttons).
- **Flip practice**: jump, boost, then a backflip or a side flip, in time (Space three times, with S, A or D held for the last;
  on a phone the left thumb is the stick).

Three levels (Novice, Adept, Master) set the speed and how exact a press must be. Hits in a row raise the combo meter to x2,
x3 and x4; the end shows a grade (S to D), the score, the average offset in milliseconds and the best score so far.

![Combo, targets, a backflip and the result](preview.jpg)

**Nothing in the game calls this yet**: the task kept `src/game/` and the host files out of bounds. The diff below puts it in.

## Pay

By grade (S 24 gold and 4 essence, A 18 / 3, B 12 / 2, C 6 / 1, D nothing), times 1, 1.25 or 1.5 for the level, at most 90 gold
and 12 essence a day over all drills and factions (`DRILL_PAY`). It goes into the player's saved base through Stage 2's own
`earn`, so the Citadel vault's room is the limit there and it shows in the wallet's history. What found no room does not use up
the day's allowance. A drill stopped early pays nothing.

## Files

| File | What |
| --- | --- |
| `drillSequence.ts` | Pure: every drill's beats, and how well each press met its beat. All timing in `DRILL`. |
| `comboMeter.ts` | Pure: streak, score, grade (`METER`). |
| `drillRewards.ts` | Pay, the daily allowance, best scores; stored on the device as `elemental-bases-drills-v1`. |
| `baseResources.ts` | Puts the pay into the base's saved profile. Reads `integration/stage2/profile.ts` and `rules.ts` directly: Stage 2's index exports no way to pay in. |
| `yardSpots.ts` | Pure: where the door, the dummies and the hero's places are in a base's layout; `withDrillPoint` puts the door among the walker's prompts (the other two dummies still open Train Army). |
| `drillInput.ts` | Keys, mouse, thumbs and controller as presses. Holds back every other listener while open. |
| `drillStage.ts` | The hero doing it (real blows, bending clips, `stepMove`'s three-stage jump), targets, sparks, camera. No lights. |
| `drillHud.ts`, `styles.ts` | The panels, note track, meter, buttons (`ebdr-` CSS). |
| `drillSound.ts` | The combat sound pack (`src/audio`), under the mute button and the Effects slider. |
| `trainingDrills.ts` | `createTrainingDrills(options)`: `open(at)`, `update(dt)`, `close()`, `isOpen`, `place`, `dispose()`. |

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/training-drills/training-drills.test.ts
```

```bash
node src/bases/city-expansion/training-drills/lab/check.cjs
```

The second needs `npm run dev`; `FACTION=gale`, `ONLY=keys` or `touch`, `OUT=<folder>` for pictures. The dev page itself is
`/src/bases/city-expansion/training-drills/lab/?faction=stone`.

## Putting it in the game

In `src/bases/integration/city-details/` (tried in a scratch copy, not part of this change):

```diff
--- a/src/bases/integration/city-details/in-game.ts
+++ b/src/bases/integration/city-details/in-game.ts
@@ -4,6 +4,7 @@
 import * as THREE from 'three'
 import type { MotionStage } from '../../../game/motion-stage.ts'
 import { getSettings } from '../../../game/settings.ts'
+import { DRILL_ZONE, createTrainingDrills, withDrillPoint, type TrainingDrills } from '../../city-expansion/training-drills/index.ts'
 import { TIMES_OF_DAY, type TimeOfDay } from '../../city-details/lighting-atmosphere/index.ts'
 import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
 import { openFactionPicker } from '../../factions/choice.ts'
@@ -59,6 +60,7 @@ class Walk {
   private readonly menuWas: boolean
   private readonly focusWas = document.activeElement
   private hero: BaseHero | null = null
+  private drills: TrainingDrills | null = null
   private ratio: number
   private slow = 0
   private walked = 0
@@ -121,20 +123,31 @@ class Walk {
         return new Promise((go) => setTimeout(go, 16))
       })
       if (!whole) return
-      const { spawn } = this.world.plan.layout
+      const { layout, points } = this.world.plan
+      const { spawn } = layout
       this.y = this.world.groundAt(spawn.x, spawn.z)
+      line.textContent = 'Your hero is getting dressed'
+      const got = await hero
+      if (this.gone) return void got?.dispose()
+      this.hero = got
       const walker = new BaseWalker({
-        colliders: this.world.colliders(), points: this.world.plan.points, spawn,
+        colliders: this.world.colliders(), points: got ? withDrillPoint(points, layout) : points, spawn,
         groundAt: () => this.y,
         onPrompt: (p) => this.prompt.show(p),
         onInteract: (zoneId) => this.enter(zoneId),
       })
       this.world.onColliders = () => walker.setColliders(this.world.colliders())
-      line.textContent = 'Your hero is getting dressed'
-      const got = await hero
-      if (this.gone) return void got?.dispose()
-      this.hero = got
-      if (got) this.world.scene.add(got.root)
+      if (got) {
+        this.world.scene.add(got.root)
+        this.drills = createTrainingDrills({
+          hero: got, faction: this.faction, layout, camera: this.camera, parent: this.root,
+          groundAt: (x, z) => this.world.groundAt(x, z), reduceMotion: () => !!host?.reduceMotion(),
+          onClose: (at) => {
+            Object.assign(walker.state, at)
+            walker.orbit.yaw = at.yaw
+          },
+        })
+      }
       this.walker = walker
       this.step(1 / 60, false)
       veil.style.setProperty('--done', '0.95')
@@ -156,13 +169,13 @@ class Walk {
   /** Once a frame. */
   update(dt: number): void {
     if (!this.ready || this.gone) return
-    const covered = stage2.isOpen
+    const covered = stage2.isOpen || !!this.drills?.isOpen
     if (covered !== this.busy) {
       this.busy = covered
       this.controls.enable(!covered)
       if (!covered) this.root.querySelector('canvas')!.focus({ preventScroll: true })
     }
-    if (covered || document.hidden || this.held) return
+    if (stage2.isOpen || document.hidden || this.held) return
     this.step(Math.min(0.05, dt), true)
     this.draw()
     // too slow for a while: fewer pixels (the counts and the shaders stay as they are)
@@ -181,6 +194,13 @@ class Walk {
   step(dt: number, hands: boolean): void {
     const { walker, hero, world } = this
     if (!walker) return
+    if (this.drills?.isOpen) {
+      this.drills.update(dt)
+      const at = this.drills.place
+      if (at) world.update(dt, { ...walker.state, ...at }, this.camera, this.renderer)
+      this.padStart = true // (the Start that left the drills does not leave the city)
+      return
+    }
     const input = this.controls.read(dt)
     if (hands) {
       const start = !!navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard')?.buttons[9]?.pressed
@@ -219,6 +239,7 @@ class Walk {
   }
 
   private enter(zone: string): void {
+    if (zone === DRILL_ZONE) return void this.drills?.open(this.walker!.state)
     // (the Citadel is the base's own screen: upgrades, skills, gear and looks)
     stage2.open(zone === 'citadel' ? 'base' : (buildingOf(zone) ?? 'base'))
   }
@@ -245,7 +266,7 @@ class Walk {
 
   /** Escape leaves; the number keys pick a mode in the menu underneath, which nobody sees. */
   private readonly key = (e: KeyboardEvent): void => {
-    if (stage2.isOpen || e.ctrlKey || e.metaKey || e.altKey) return
+    if (stage2.isOpen || this.drills?.isOpen || e.ctrlKey || e.metaKey || e.altKey) return
     if (e.key === 'Escape') {
       if (!e.repeat) city.close()
     } else if (!/^Digit/.test(e.code)) return
@@ -278,6 +299,7 @@ class Walk {
     window.removeEventListener('resize', this.fit)
     this.controls.dispose()
     this.prompt.dispose()
+    this.drills?.dispose()
     this.hero?.dispose()
     this.world.dispose()
     this.renderer.dispose()
--- a/src/bases/integration/city-details/styles.ts
+++ b/src/bases/integration/city-details/styles.ts
@@ -13,6 +13,7 @@ const CSS = `
 .ebct-top button:focus-visible{outline:2px solid #f3e6c8;outline-offset:2px}
 .ebct-hint{position:absolute;left:50%;bottom:calc(84px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);max-width:92%;margin:0;padding:6px 14px;border-radius:14px;background:rgba(14,12,10,.62);text-align:center;pointer-events:none;transition:opacity .6s}
 .ebct-hint.gone{opacity:0}
+.ebct-root:has(.ebdr-root) :is(.ebct-top,.ebct-hint,.ebwk-prompt){visibility:hidden}
 .ebct-veil{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:radial-gradient(circle at 50% 40%,color-mix(in srgb,var(--c) 22%,#17130f),#14110e 70%);transition:opacity .45s;pointer-events:none}
 .ebct-veil.gone{opacity:0}
 .ebct-veil b{font:600 clamp(24px,5vh,40px)/1.1 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
```

Then: add the test to `npm test` in `package.json`, and the folder, the `ebdr-` prefix and the storage key to `CLAUDE.md`.
