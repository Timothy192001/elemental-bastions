import type { BufferAttribute, BufferGeometry } from 'three'
import { CaptainLod } from '../../game/captain.ts'
import { HeroFace } from '../hero-facial-expressions/hero-face.ts'
import type { FeaturePlugin } from '../types.ts'

// Touch devices start at level one even in close-ups. Its clustering can
// join vertices across the open eye that travel apart when the lids meet.
// Keep the measured skin index for the whole blink cycle, including gaze
// changes and held poses. Never promote a distant or heavily reduced mesh.
const MAX_EXTRA_TRIANGLES = 1000

interface Patch {
  geometry: BufferGeometry
  original: BufferAttribute
  full: BufferAttribute
}

function restore(patch: Patch) {
  if (patch.geometry.index === patch.full) patch.geometry.setIndex(patch.original)
}

const plugin: FeaturePlugin = {
  id: 'phone-eyelid-detail',
  label: 'Complete eyelid closure on phones',
  mount() {
    let live = true
    const skin = new WeakMap<BufferGeometry, BufferAttribute>()
    const lod = CaptainLod.prototype
    const set = lod.set
    const select = lod.set = function (this: CaptainLod, level) {
      const previous = this.level
      set.call(this, level)
      if (!live || previous === 1 || this.level !== 1) return
      // Key by the exact untrimmed level. A gear swap can supply another
      // index over the same vertices, which must keep its omissions.
      for (let i = 0; i < this['meshes'].length; i++) {
        const part = this['meshes'][i]
        const full = part.geos[0]?.index, near = part.geos[1]
        if (!full || !near?.index || part.mesh.name !== 'Skin') continue
        const extra = full.count - near.index.count
        if (extra > 0 && extra <= MAX_EXTRA_TRIANGLES * 3) skin.set(near, full)
      }
    }

    // HeroFace owns a private geometry per level. Borrow the existing
    // index only there, leaving the shared body and all other draws alone.
    const patched = new Map<HeroFace, Patch>()
    const proto = HeroFace.prototype
    const { update, dispose } = proto
    const pose = proto.update = function (this: HeroFace, dt, state, cue, show) {
      update.call(this, dt, state, cue, show)
      if (!live || show === false || patched.has(this)) return
      for (let i = 0; i < this['worn'].length; i++) {
        const part = this['worn'][i]
        if (!part.morphs.lid?.light) continue
        const full = skin.get(part.was)
        const geometry = part.mesh.geometry
        if (!full || geometry !== part.levels.get(part.was) || !geometry.index || geometry.index !== part.was.index) continue
        patched.set(this, { geometry, original: geometry.index, full })
        geometry.setIndex(full)
        break
      }
    }
    const remove = proto.dispose = function (this: HeroFace) {
      patched.delete(this)
      dispose.call(this)
    }
    return () => {
      live = false
      if (lod.set === select) lod.set = set
      if (proto.update === pose) proto.update = update
      if (proto.dispose === remove) proto.dispose = dispose
      for (const patch of patched.values()) restore(patch)
      patched.clear()
    }
  },
}

export default plugin
