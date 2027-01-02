import {
  Color, Mesh, MeshStandardMaterial, SRGBColorSpace,
  type BufferGeometry, type Camera, type Object3D, type SkinnedMesh, type Texture,
} from 'three'
import { CaptainLod, COAT } from '../../game/captain.ts'
import type { GearInfo } from '../../game/gear.ts'
import { getSettings, onSettingsChange } from '../../game/settings.ts'
import type { FeaturePlugin } from '../types.ts'
import { locks } from './locks.ts'

// The opaque middle of the long hair on the shared sheet, above the
// brows and lashes. The fighter's own dye is applied separately.
const swatches = new WeakMap<Texture, Color>()
function swatch(map: Texture | null): Color {
  if (!map) return new Color()
  const old = swatches.get(map)
  if (old) return old
  const colour = new Color()
  const image = map.image as HTMLImageElement | undefined
  if (image?.width && typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(image, 0, image.height * 0.08, image.width, image.height * 0.27, 0, 0, 1, 1)
      const pixel = ctx.getImageData(0, 0, 1, 1).data
      colour.setRGB(pixel[0] / 255, pixel[1] / 255, pixel[2] / 255, SRGBColorSpace)
    }
  }
  swatches.set(map, colour)
  return colour
}

type Tuft = Mesh<BufferGeometry, MeshStandardMaterial>
interface Fit {
  hair: SkinnedMesh
  source: MeshStandardMaterial
  head: Object3D
  root: Object3D
  owner: Object3D
  mesh: Tuft
  dispose(): void
}

// The city and arena have separate cameras. Use the one drawing the head.
// Fade while the tips are still a few pixels long, before the far level.
export function coverage(pixelsPerMetre: number): number {
  const t = Math.min(1, Math.max(0, (pixelsPerMetre - 40) / 70))
  return t * t * (3 - 2 * t)
}

// Keep the projection math independent of material and draw-range writes.
function projectedCoverage(head: Object3D, camera: Camera, height: number): number {
  const a = head.matrixWorld.elements, b = camera.matrixWorld.elements
  const x = a[12] - b[12], y = a[13] - b[13], z = a[14] - b[14]
  const metres = Math.max(0.01, Math.sqrt(x * x + y * y + z * z))
  return coverage(height * camera.projectionMatrix.elements[5] * 0.5 / metres)
}

function fit(lod: CaptainLod, all: Set<Fit>, seen: WeakMap<CaptainLod, Fit | null>): Fit | null {
  const parts = lod.parts()
  const part = parts.find(p => p.mesh.material instanceof MeshStandardMaterial && p.mesh.material.name === 'hair')
  if (!part) return null
  const hair = part.mesh, source = hair.material as MeshStandardMaterial
  const index = hair.skeleton?.bones.findIndex(b => b.name === 'Head') ?? -1
  if (index < 0 || !hair.parent) return null
  const head = hair.skeleton.bones[index]
  let root = hair.parent
  while (!root.userData.fadeU && root.parent && root.parent.type !== 'Scene') root = root.parent
  const geo = locks(parts, part.geo, swatch(source.map))
  if (!geo) return null
  // The bind transform puts every root in head space once. The curves
  // follow the bone, with no extra animation even in full motion mode.
  geo.applyMatrix4(hair.bindMatrix)
  geo.applyMatrix4(hair.skeleton.boneInverses[index])
  const mat = new MeshStandardMaterial({
    name: 'temple-wisps', vertexColors: true, roughness: 0.78,
    transparent: true, depthWrite: false,
  })
  const mesh = new Mesh(geo, mat)
  mesh.name = 'temple-wisps'
  mesh.renderOrder = hair.renderOrder + 1
  mesh.receiveShadow = hair.receiveShadow
  const range = geo.drawRange, count = geo.index!.count
  mesh.onBeforeRender = (renderer, _scene, camera) => {
    const amount = projectedCoverage(head, camera, renderer.domElement.height)
    const opacity = amount * (root.userData.fadeU?.value ?? 1) * source.opacity
    mat.opacity = opacity
    // The city can keep level zero even on a distant survey camera.
    range.count = opacity > 0 ? count : 0
    mat.color.copy(source.color)
  }
  const item: Fit = {
    hair, source, head, root, owner: root, mesh,
    dispose() {
      root.removeEventListener('removed', item.dispose)
      if (item.owner !== root) item.owner.removeEventListener('removed', item.dispose)
      source.removeEventListener('dispose', item.dispose)
      mesh.removeFromParent()
      geo.dispose()
      mat.dispose()
      seen.delete(lod)
      all.delete(item)
    },
  }
  root.addEventListener('removed', item.dispose)
  source.addEventListener('dispose', item.dispose)
  all.add(item)
  return item
}

function show(item: Fit, near: boolean): void {
  const { mesh, hair, source, head, root } = item
  // A match removes the whole figure. A pooled captain leaves on its
  // own. The wardrobe may have fitted it before either parent existed.
  if (item.owner === root && root.parent && root.parent.type !== 'Scene') {
    let owner = root.parent
    while (owner.parent && owner.parent.type !== 'Scene') owner = owner.parent
    item.owner = owner
    owner.addEventListener('removed', item.dispose)
  }
  const gear: GearInfo | undefined = root.userData.gear?.info
  const key = gear?.key ?? ''
  // Brows and lashes can leave triangles in the shared mesh after a
  // fitting has taken off the hair itself.
  const exposed = hair.parent && hair.visible && source.visible && hair.geometry.index?.count
    && !gear?.hidden?.includes('Hair')
    && !key.includes('headband') && !key.includes('mask') && !key.includes('helmet') && !key.includes('hood')
  mesh.visible = !!exposed && near
  if (!exposed) {
    if (mesh.parent) mesh.removeFromParent()
  } else if (near && !mesh.parent) head.add(mesh)
}

let cityLow = false
const plugin: FeaturePlugin = {
  id: 'astra-temple-wisps',
  label: 'Tapered temple wisps',
  mount() {
    const seen = new WeakMap<CaptainLod, Fit | null>()
    const all = new Set<Fit>()
    let live = true, quality = getSettings().quality
    const strength = COAT.strength
    const unsubscribe = onSettingsChange(s => { quality = s.quality })
    // Both BaseHero and the match select the detail level on each pose.
    const proto = CaptainLod.prototype, set = proto.set
    const level = proto.set = function (this: CaptainLod, n) {
      set.call(this, n)
      if (!live) return
      const near = this.level < 3 && !cityLow && quality !== 'low' && (quality !== 'auto' || strength.value > 0)
      let item = seen.get(this)
      if (item && item.hair.material !== item.source) {
        item.dispose()
        item = undefined
      }
      if (item === undefined && near) {
        item = fit(this, all, seen)
        seen.set(this, item)
      }
      if (item) show(item, near)
    }
    return () => {
      live = false
      cityLow = false
      unsubscribe()
      if (proto.set === level) proto.set = set
      for (const item of all) item.dispose()
    }
  },
  onModeChange(ctx, mode) {
    cityLow = mode === 'city' && ctx.hook<{ quality: string } | null>('cityInfo')?.quality === 'low'
  },
}

export default plugin
