// Stone's close crop with a soft grain across the scalp (README.md): a layer on the hair's own material, given to a fighter
// whose hair is the cropped band of the sheet as the captain is prepared, in a match, the wardrobe and the walkable base alike.
import { Material, Vector2, Vector3, Vector4, type BufferGeometry, type MeshStandardMaterial } from 'three'
import { CaptainLod, COAT } from '../../game/captain.ts'
import { getSettings, onSettingsChange, type Quality } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { cropHead, shadeCrop, type CropUniforms } from './shading.ts'

export const KEY = '|astra-stone-crop'

/** How much of the layer is drawn, read by three.js as it draws: 0 off, 0.5 without the single units (medium), 1 all. A number,
 *  never another program, so Auto may change its mind in the middle of a fight. */
export const level = {
  mounted: false,
  cityLow: false,
  quality: getSettings().quality as Quality,
  get value(): number {
    if (!this.mounted || this.cityLow || this.quality === 'low') return 0
    const coat = COAT.strength.value // (the tier the game draws at now: Auto's too)
    return coat <= 0 ? 0 : coat < 1 ? 0.5 : 1
  },
}

/** The band's strength and the grain's tone, shared by every crop: 1, 1 is the look `shading.ts` describes. */
export const look = { value: new Vector2(1, 1) }

type Head = NonNullable<ReturnType<typeof cropHead>>
const heads = new WeakMap<BufferGeometry, Head | null>()

/** The crop's head, if this geometry is a crop (read once per model: captains of one model share it). */
export function headOf(geo: BufferGeometry): Head | null {
  let h = heads.get(geo)
  if (h !== undefined) return h
  h = null
  const p = geo.getAttribute('position'), uv = geo.getAttribute('uv')
  if (p && uv && p.count === uv.count && p.count > 0) {
    const pos = new Float32Array(p.count * 3), v = new Float32Array(uv.count)
    for (let i = 0; i < p.count; i++) {
      pos[i * 3] = p.getX(i)
      pos[i * 3 + 1] = p.getY(i)
      pos[i * 3 + 2] = p.getZ(i)
      v[i] = uv.getY(i)
    }
    h = cropHead(pos, v)
  }
  heads.set(geo, h)
  return h
}

const fitted = new WeakSet<Material>()

/** character-forge's fighters: the cut-out hair on the sheet `shading.ts` knows */
export const isHair = (m: Material | Material[]): m is MeshStandardMaterial => {
  const s = m as MeshStandardMaterial
  return !Array.isArray(m) && !!s.isMeshStandardMaterial && s.name === 'hair' && !!s.map && s.alphaTest > 0
}

/** Gives a crop's material the layer; whatever else has a hand in its shader keeps it, before and after. */
export function fit(m: MeshStandardMaterial, head: Head): boolean {
  if (fitted.has(m)) return false
  fitted.add(m)
  const u: CropUniforms = {
    on: level,
    look,
    head: { value: new Vector4(head.head[0], head.head[1], head.head[2], head.head[3]) },
    crown: { value: new Vector3(head.crown[0], head.crown[1], head.crown[2]) },
  }
  const { onBeforeCompile: before, customProgramCacheKey: oldKey } = m
  const base = oldKey === Material.prototype.customProgramCacheKey ? before.toString() : null
  m.onBeforeCompile = (sh, renderer) => {
    before.call(m, sh, renderer)
    shadeCrop(sh, u)
  }
  m.customProgramCacheKey = () => `${base ?? oldKey.call(m)}${KEY}`
  m.needsUpdate = true
  return true
}

/** One captain's parts: the hair material of a crop gets the layer. Brows and lashes are joined into the same geometry and
 *  material (captain.ts `levelBody`); they lie below the crop's band and are told apart per pixel. */
export function prepare(parts: ReturnType<CaptainLod['parts']>): number {
  let n = 0
  for (const { mesh, geo } of parts) {
    const m = mesh.material
    if (!isHair(m) || fitted.has(m)) continue
    const head = headOf(mesh.geometry) ?? headOf(geo)
    if (head && fit(m, head)) n++
  }
  return n
}

const plugin: FeaturePlugin = {
  id: 'astra-stone-cropped-hair',
  label: 'Stone’s cropped hair',
  mount() {
    level.mounted = true
    level.quality = getSettings().quality
    const unsubscribe = onSettingsChange((s) => { level.quality = s.quality })
    // every renderer gets its captains' meshes through `parts` in its warm-up, or `set` as they are first shown
    const seen = new WeakSet<CaptainLod>()
    const lod = CaptainLod.prototype
    const { parts, set } = lod
    const read = (lod.parts = function (this: CaptainLod) {
      const all = parts.call(this)
      if (level.mounted && !seen.has(this)) {
        seen.add(this)
        prepare(all)
      }
      return all
    })
    const show = (lod.set = function (this: CaptainLod, n) {
      if (level.mounted && !seen.has(this)) read.call(this)
      set.call(this, n)
    })
    return () => {
      level.mounted = false // (the crop is drawn as it was)
      unsubscribe()
      if (lod.parts === read) lod.parts = parts
      if (lod.set === show) lod.set = set
    }
  },
  onModeChange(ctx, mode) {
    level.cityLow = mode === 'city' && ctx.hook<{ quality: string } | null>('cityInfo')?.quality === 'low'
  },
}

export default plugin
