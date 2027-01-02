// Sweat that builds on a fighter's face as they work and dries as they rest: a broad sheen over forehead, temples, nose and
// upper lip, and a few uneven drops at the temples and the upper forehead, in the skin's own roughness and normals. Every
// captain with an exported face, in the Base and in every match; the player's and everybody else's by what each does.
// Wet or dry, Low or High, the skin keeps the one program it was warmed with: only uniforms change.
import { Material, MeshStandardMaterial, Vector4, type Object3D } from 'three'
import { CaptainAnimator, CaptainLod, COAT } from '../../game/captain.ts'
import { getSettings, onSettingsChange, type Settings } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { FACE } from './face.ts'
import { Layers } from './shader.ts'
import { Tracker, uniformOf } from './track.ts'

type Parts = ReturnType<CaptainLod['parts']>

/** How far the mouth line lies below the eye line on each fighter's face (mm), as astra-face-realism measures it. */
function mouthOf(name: string): number {
  return name.startsWith('earth') ? 76 : name.startsWith('water') ? 71 : name.startsWith('air') ? 67 : 69
}

/** The face's measures from its eyes: eye line, eye centre across, mouth line below (mm, bind mesh). */
export function measure(parts: Parts): Vector4 | null {
  const eyes = parts.find((p) => (p.mesh.material as Material).userData?.heroEyes)
  if (!eyes) return null
  const g = eyes.geo
  if (!g.boundingBox) g.computeBoundingBox()
  const box = g.boundingBox!
  return new Vector4((box.min.y + box.max.y) * 500, box.max.x * 1000 * FACE.eye.centre, mouthOf(eyes.mesh.parent?.name ?? ''), 0)
}

let tracker: Tracker | undefined
/** The plugin's live state (the tests and the dev lab read it); undefined while it is not mounted. */
export function sweatTracker(): Tracker | undefined {
  return tracker
}

/** What decides the detail: the quality setting (kept by its listener) and a walkable base drawn at Low. */
const want = { quality: 'auto', cityLow: false }
/** 1: drops and fine film; 0 on Low (Auto follows the lacquer coat's adaptive tier, 0 there on Low): only the sheen. */
function detailNow(): number {
  const q = want.quality
  return want.cityLow || q === 'low' || (q === 'auto' && !COAT.strength.value) ? 0 : 1
}

const plugin: FeaturePlugin = {
  id: 'astra-exertion-sweat',
  label: 'Sweat that builds and dries on the face',
  mount() {
    const track = (tracker = new Tracker())
    const layers = new Layers()
    let live = true
    want.quality = getSettings().quality
    want.cityLow = false
    const unsubscribe = onSettingsChange((s: Settings) => {
      want.quality = s.quality
      track.detail = detailNow()
    })
    track.detail = detailNow()

    const fit = (parts: Parts): void => {
      let face: Vector4 | null | undefined
      for (const { mesh } of parts) {
        const m = mesh.material
        if (!(m instanceof MeshStandardMaterial) || !m.userData.heroSkin || layers.has(m)) continue
        if (face === undefined) face = measure(parts)
        if (!face) return
        layers.put(m, uniformOf(m), { value: face })
      }
    }

    // The warm-up and the wardrobe ask for the parts before drawing; a plain body goes straight to its first level.
    const seen = new WeakSet<CaptainLod>()
    const lod = CaptainLod.prototype
    const { parts, set } = lod
    const read = (lod.parts = function (this: CaptainLod) {
      const all = parts.call(this)
      if (live && !seen.has(this)) {
        seen.add(this)
        fit(all)
      }
      return all
    })
    const level = (lod.set = function (this: CaptainLod, n) {
      if (live && !seen.has(this)) read.call(this)
      set.call(this, n)
    })

    // Every captain is moved by its animator, on the game's own clock: a paused match or a body nobody draws does not
    // tick, so it neither works nor dries.
    const anim = CaptainAnimator.prototype
    const { update, sync } = anim
    const step = (anim.update = function (this: CaptainAnimator, dt, s) {
      update.call(this, dt, s)
      if (live && dt > 0) track.tick(rootOf(this), this, dt, s)
    })
    const fresh = (anim.sync = function (this: CaptainAnimator, s) {
      sync.call(this, s)
      if (live) track.restart(rootOf(this))
    })

    return () => {
      live = false
      tracker = undefined
      unsubscribe()
      if (lod.parts === read) lod.parts = parts
      if (lod.set === level) lod.set = set
      if (anim.update === step) anim.update = update
      if (anim.sync === fresh) anim.sync = sync
      layers.dispose()
    }
  },
  onModeChange(ctx, mode) {
    let low = false
    if (mode === 'city') {
      try {
        low = ctx.hook<{ quality?: string } | null>('cityInfo')?.quality === 'low'
      } catch {
        low = false
      }
    }
    want.cityLow = low
    if (tracker) tracker.detail = detailNow()
  },
  update(ctx) {
    const t = tracker
    if (!t) return
    t.paused = ctx.paused
    t.detail = detailNow()
  },
}

/** The body an animator moves (its own field). */
function rootOf(a: CaptainAnimator): Object3D {
  return (a as unknown as { root: Object3D }).root
}

export default plugin
