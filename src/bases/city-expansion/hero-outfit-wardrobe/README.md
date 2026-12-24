# Hero outfit wardrobe (OV-55)

At the blacksmith the hero's hooded robe can be dyed, trimmed and given a mantle and a crest. A side panel holds the
choices; the hero in the city is the preview and changes with every pick. Works for Stone, Tide, Flame and Gale.

**Not in the game yet:** nothing outside this folder calls it. The wiring at the end puts it at the city's forge.

## Files

| File | What |
| --- | --- |
| `outfitCatalog.ts` | Pure: `Outfit` (`fabric`, `metal`, `sash`, `mantle`, `crest`), the options, four `PRESETS` a faction, `normalizeOutfit` |
| `outfitPersistence.ts` | `loadOutfit(faction)`, `saveOutfit(faction, outfit)`; localStorage `elemental-bases-wardrobe-v1`, one outfit a faction |
| `heroDresser.ts` | `HeroDresser(hero)`: puts an outfit on the 3D hero, takes it off again on `dispose` |
| `crestDecal.ts` | The faction's crest as embroidery on the robe's or the cape's cloth |
| `previewView.ts` | While open: the hero faces the camera, whole and beside the panel; a drag or the Turn button shows the back |
| `wardrobePreviewModal.ts`, `styles.ts` | The panel (`ebwo-` CSS): right side, or a sheet at the bottom on upright phones |
| `walkUp.ts` | `createHeroWardrobe(hero, props)`: all of it joined; what a host uses |
| `lab/` | Dev page and check |

## Use

```ts
const wardrobe = createHeroWardrobe(hero, { stage: { camera, figure: hero.root, surface: canvas, colliders } })
await wardrobe.dressed   // the saved outfit is on
wardrobe.open()          // Escape and Close take back what was not saved
wardrobe.update(dt)      // every frame while wardrobe.isOpen, instead of the walk
wardrobe.dispose()       // before hero.dispose()
```

- `colliders` (the walker's) lets the camera pick a side with room; without them it keeps the line it had.
- After `BaseHero.customize` call `wardrobe.dresser.refresh()`: both write to the same materials.
- A mantle's cape and plates come from the fighter's gear file. If it does not load, the dyes stay on and the panel says so.
- While open the panel keeps all keys but those with Ctrl, Cmd or Alt.

## Checks

```bash
node --experimental-strip-types --disable-warning=ExperimentalWarning src/bases/city-expansion/hero-outfit-wardrobe/wardrobe.test.ts
npm run dev   # then, in another shell:
SCREEN=phone FACTION=gale node src/bases/city-expansion/hero-outfit-wardrobe/lab/check.cjs [folder for pictures]
```

`wardrobe.test.ts` is not in `npm test` yet: add it to `package.json`. The lab is at
`/src/bases/city-expansion/hero-outfit-wardrobe/lab/?faction=tide`.

## Wiring it into the walkable city

`src/bases/integration/city-details/in-game.ts`. This makes the forge's door open the wardrobe instead of the forging
screen, which stays in the Base menu. `tools/shots/city-details.cjs` expects the forging screen there and would need the change too.

```diff
--- a/src/bases/integration/city-details/in-game.ts
+++ b/src/bases/integration/city-details/in-game.ts
@@ -11,6 +11,7 @@
 import { createBaseHero, type BaseHero } from '../../hero/index.ts'
 import { buildingOf } from '../../hub/index.ts'
 import { BaseWalker, WALKER, WalkerControls, WalkerPrompt, placeWalker } from '../../walker/index.ts'
+import { createHeroWardrobe, type HeroWardrobe } from '../../city-expansion/hero-outfit-wardrobe/index.ts'
 import { stage2 } from '../stage2/index.ts'
 import { CityWorld } from './city.ts'
 import { CITY_QUALITY, CITY_SEED, type CityQuality } from './plan.ts'
@@ -59,6 +60,7 @@
   private readonly menuWas: boolean
   private readonly focusWas = document.activeElement
   private hero: BaseHero | null = null
+  private wardrobe: HeroWardrobe | null = null
   private ratio: number
   private slow = 0
   private walked = 0
@@ -134,7 +136,15 @@
       const got = await hero
       if (this.gone) return void got?.dispose()
       this.hero = got
-      if (got) this.world.scene.add(got.root)
+      if (got) {
+        this.world.scene.add(got.root)
+        this.wardrobe = createHeroWardrobe(got, {
+          stage: { camera: this.camera, figure: got.root, surface: this.renderer.domElement, colliders: () => this.world.colliders() },
+          onClose: () => this.bare(false),
+        })
+        await this.wardrobe.dressed
+        if (this.gone) return
+      }
       this.walker = walker
       this.step(1 / 60, false)
       veil.style.setProperty('--done', '0.95')
@@ -156,13 +166,13 @@
   /** Once a frame. */
   update(dt: number): void {
     if (!this.ready || this.gone) return
-    const covered = stage2.isOpen
+    const covered = stage2.isOpen || !!this.wardrobe?.isOpen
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
@@ -187,6 +197,12 @@
       if (start && !this.padStart) return void city.close()
       this.padStart = start
     }
+    if (hero && this.wardrobe?.isOpen) {
+      hero.state.speed = 0
+      hero.update(dt, 0)
+      this.wardrobe.update(dt)
+      return world.update(dt, walker.state, this.camera, this.renderer)
+    }
     walker.update(dt, input)
     if (this.gone) return
     const s = walker.state
@@ -218,7 +234,16 @@
     world.update(dt, s, this.camera, this.renderer)
   }
 
+  /** The city's own buttons are out of the way while the wardrobe is open. */
+  private bare(on: boolean): void {
+    for (const e of this.root.querySelectorAll<HTMLElement>('.ebct-top, .ebct-hint, .ebwk-prompt')) e.style.visibility = on ? 'hidden' : ''
+  }
+
   private enter(zone: string): void {
+    if (zone === 'blacksmith' && this.wardrobe) {
+      this.bare(true)
+      return this.wardrobe.open()
+    }
     // (the Citadel is the base's own screen: upgrades, skills, gear and looks)
     stage2.open(zone === 'citadel' ? 'base' : (buildingOf(zone) ?? 'base'))
   }
@@ -245,7 +270,7 @@
 
   /** Escape leaves; the number keys pick a mode in the menu underneath, which nobody sees. */
   private readonly key = (e: KeyboardEvent): void => {
-    if (stage2.isOpen || e.ctrlKey || e.metaKey || e.altKey) return
+    if (stage2.isOpen || this.wardrobe?.isOpen || e.ctrlKey || e.metaKey || e.altKey) return
     if (e.key === 'Escape') {
       if (!e.repeat) city.close()
     } else if (!/^Digit/.test(e.code)) return
@@ -278,6 +303,7 @@
     window.removeEventListener('resize', this.fit)
     this.controls.dispose()
     this.prompt.dispose()
+    this.wardrobe?.dispose()
     this.hero?.dispose()
     this.world.dispose()
     this.renderer.dispose()
```
