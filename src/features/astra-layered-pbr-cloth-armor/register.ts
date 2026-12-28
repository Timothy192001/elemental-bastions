// Layered outfits: woven cloth, stitched grained leather, scratched and brushed metal, lacquered plates worn to bare
// steel at their rims, on every fighter whose body the game draws in full (matches, the walkable base, the character
// designer, the menu's warm-up). Four small detail maps made once from seeded numbers and shared by everybody.
//
// Who: no hook hands a body over, so `CaptainLod.prototype.set` is wrapped: every full body goes through it before it is
// first drawn (the menu warm-up sets a level before compiling), and each frame after, where only a pointer and a count
// are compared to catch armour put on later by the character designer (`gear.ts` adds `gear_*` meshes beside the body).
// Nothing runs in `update`, and no draw call, light or page element is added.
import { CaptainLod } from '../../game/captain.ts'
import { getSettings, onSettingsChange, type Settings } from '../../game/settings.ts'
import type * as THREE from 'three'
import type { FeaturePlugin } from '../types.ts'
import { Outfits } from './finish.ts'
import { levelFor, tileSizeFor } from './rules.ts'
import { makeMaps, type DetailMaps } from './textures.ts'

interface Inside {
  meshes: { mesh: THREE.SkinnedMesh; geos: (THREE.BufferGeometry | null)[] }[]
}

interface Seen {
  parent: THREE.Object3D | null
  last: THREE.Object3D | null
  count: number
}

const isTouch = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
/** `?lpca=0` in the address leaves every outfit as it was, to compare before and after (lab/shots.cjs) */
const switchedOff = (): boolean => typeof location !== 'undefined' && /[?&]lpca=0(&|$)/.test(location.search)

/** The running plugin's state, for checks (`tests/astra-layered-pbr-cloth-armor.vitest.ts`, the lab). */
export const lpcaState: { outfits: Outfits | null; maps: DetailMaps | null; bodies: number } = { outfits: null, maps: null, bodies: 0 }

const plugin: FeaturePlugin = {
  id: 'astra-layered-pbr-cloth-armor',
  label: 'Layered cloth, leather and armour',
  mount() {
    const touch = isTouch()
    let settings: Settings = getSettings()
    let outfits: Outfits | null = null
    let maps: DetailMaps | null = null
    let live = true
    const seen = new WeakMap<CaptainLod, Seen>()

    const off = switchedOff()
    const level = (): number => (off ? 0 : levelFor(settings.quality, touch))
    // (made at the first body that needs them, behind the loading screen; Low never makes them)
    const ready = (): Outfits | null => {
      if (outfits) return outfits
      const lv = level()
      if (lv === 0) return null
      maps = makeMaps(tileSizeFor(settings.quality, touch))
      outfits = new Outfits(maps, lv)
      lpcaState.outfits = outfits
      lpcaState.maps = maps
      return outfits
    }
    const stop = onSettingsChange((s: Settings) => {
      settings = s
      if (outfits) outfits.level = level()
    })

    const look = (lod: CaptainLod): void => {
      let st = seen.get(lod)
      if (!st) {
        const o = ready()
        if (!o) return
        const list = (lod as unknown as Inside).meshes
        if (!list || list.length === 0) return
        for (let i = 0; i < list.length; i++) o.mesh(list[i].mesh, list[i].geos)
        st = { parent: list[0].mesh.parent, last: null, count: -1 }
        seen.set(lod, st)
        lpcaState.bodies++
      }
      const p = st.parent
      if (!p || !outfits) return
      const kids = p.children
      const n = kids.length
      const last = n > 0 ? kids[n - 1] : null
      if (n === st.count && last === st.last) return
      st.count = n
      st.last = last
      // the designer's armour, gauntlets and cloak: meshes called gear_* beside the body's own
      for (let i = 0; i < n; i++) {
        const k = kids[i] as THREE.Mesh
        if (k.isMesh && k.name.startsWith('gear_')) outfits.mesh(k)
      }
    }

    const proto = CaptainLod.prototype
    const { set } = proto
    const wrapped = (proto.set = function (this: CaptainLod, n: number) {
      if (live && (outfits ? outfits.level > 0 : level() > 0)) look(this)
      set.call(this, n)
    })

    return () => {
      live = false
      stop()
      if (proto.set === wrapped) proto.set = set
      outfits?.dispose()
      maps?.dispose()
      outfits = maps = null
      lpcaState.outfits = null
      lpcaState.maps = null
      lpcaState.bodies = 0
    }
  },
}

export default plugin
