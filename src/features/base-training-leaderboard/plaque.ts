// The plaque in one walkable base: in the starter base's own group, so it is shown and hidden with it. It stands still:
// nothing of it runs in a frame, no light, two draw calls. Loaded with the first base that is opened.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import type { FactionId } from '../../bases/core/index.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { CITY_QUALITY } from '../../bases/integration/city-details/plan.ts'
import { block, grain, prism } from '../faction-monuments/carving.ts'
import { PICTURE, carve } from './carve.ts'
import { FACE, HEIGHT, SOLID, SPOT } from './place.ts'
import { linesOf, type Records } from './rules.ts'

export type World = Pick<CityWorld, 'plan' | 'quality' | 'view' | 'scene' | 'colliders' | 'dispose' | 'onColliders'>

/** Everything but the face, its foot at y = 0 and its front to +z: posts on stone feet, a frame, a small roof, studs. */
export function frame(faction: FactionId): THREE.BufferGeometry {
  const { materials: m, details } = FACTION_TOKENS[faction]
  const parts: THREE.BufferGeometry[] = []
  const put = (g: THREE.BufferGeometry, hex: string, x: number, y: number, z: number, tilt = 0): void => {
    const flat = g.index ? g.toNonIndexed() : g
    if (flat !== g) g.dispose()
    flat.rotateX(tilt).translate(x, y, z)
    flat.computeVertexNormals()
    const { position: p, uv } = flat.attributes
    const color = new THREE.Color(hex)
    const colors = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      color.toArray(colors, i * 3)
      uv.setXY(i, (p.getX(i) + p.getZ(i)) / 1.3, p.getY(i) / 1.3)
    }
    flat.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    parts.push(flat)
  }
  const [post, beam, roof] = ['#5a3820', '#6d4527', '#49301e']
  const { w, h, y } = FACE
  for (const s of [-1, 1]) {
    const x = s * (w / 2 + 0.1)
    put(prism(4, 0.24, 0.2, 0.26), m.primaryStone.albedo, x, 0, 0)
    put(block(0.17, 2.96, 0.17, 0.03), post, x, 1.6, 0)
    // a stud at each corner of the frame, and a band of the faction's colour round the post
    for (const at of [y - h / 2, y + h / 2]) put(block(0.11, 0.11, 0.05, 0.02), m.metal.albedo, x, at, 0.1)
    put(block(0.2, 0.14, 0.2, 0.02), details.banner, x, 0.7, 0)
    // the roof: two slopes of boards, dark, over the face
    put(block(w + 0.62, 0.05, 0.34, 0.015), roof, 0, HEIGHT - 0.16, s * 0.13, s * 0.5)
  }
  put(block(w + 0.1, h + 0.06, 0.09, 0.02), beam, 0, y, 0)
  for (const s of [-1, 1]) put(block(w + 0.04, 0.11, 0.17, 0.03), beam, 0, y + s * (h / 2 + 0.04), 0)
  put(block(w + 0.66, 0.08, 0.1, 0.02), m.metal.albedo, 0, HEIGHT - 0.06, 0)
  const all = mergeGeometries(parts)
  if (!all) throw new Error('the plaque does not go together')
  for (const g of parts) g.dispose()
  return all
}

export class Plaque {
  readonly group = new THREE.Group()
  private readonly world: World
  private readonly map = grain()
  /** null where there is no page (node) */
  private readonly canvas = typeof document === 'undefined' ? null : document.createElement('canvas')
  private readonly picture: THREE.CanvasTexture | null
  private readonly meshes: readonly THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]
  private readonly ended: () => void
  private readonly undo: () => void
  private gone = false

  /** `ended`: told when the base itself goes. */
  constructor(world: World, records: Records, ended: () => void = () => undefined) {
    const root = world.scene.children.find((o) => o.name === 'outpost')
    if (!root) throw new Error('no starter base here')
    this.world = world
    this.ended = ended
    const { canvas, group, map } = this
    if (canvas) Object.assign(canvas, { width: PICTURE.w, height: PICTURE.h })
    const picture = (this.picture = canvas && new THREE.CanvasTexture(canvas))
    if (picture) {
      picture.colorSpace = THREE.SRGBColorSpace
      picture.anisotropy = 8
    }
    // (a little light of its own: it is read in the shade and at night too)
    const wood = new THREE.Mesh(frame(world.plan.faction), new THREE.MeshStandardMaterial({ name: 'plaque-frame', vertexColors: true, map, bumpMap: map, bumpScale: 1.2, roughness: 0.82 }))
    const face = new THREE.Mesh(new THREE.PlaneGeometry(FACE.w, FACE.h).translate(0, FACE.y, 0.05), new THREE.MeshStandardMaterial({ name: 'plaque-face', map: picture, bumpMap: picture, bumpScale: 1.5, roughness: 0.75, emissive: '#ffffff', emissiveMap: picture, emissiveIntensity: 0.16 }))
    wood.name = 'training-plaque-frame'
    face.name = 'training-plaque-face'
    wood.castShadow = CITY_QUALITY[world.quality].shadows
    wood.receiveShadow = face.receiveShadow = true
    this.meshes = [wood, face]
    group.name = 'training-plaque'
    group.position.set(SPOT.x, 0, SPOT.z)
    group.rotation.y = SPOT.yaw
    group.add(wood, face)
    this.show(records)
    root.add(group)
    this.undo = this.stand()
  }

  /** Cuts these records into the face: as the base is built, and when one has fallen since. */
  show(records: Records): void {
    const c = this.gone ? null : this.canvas?.getContext('2d')
    if (!c || !this.picture) return
    carve(c, linesOf(records))
    this.picture.needsUpdate = true
  }

  /** Solid in the starter base's yard alone. */
  private stand(): () => void {
    const { world } = this
    const { colliders, dispose } = world
    const solid: World['colliders'] = () => (this.gone || world.view !== 'outpost' ? colliders.call(world) : [...colliders.call(world), SOLID])
    const ends: World['dispose'] = () => {
      this.clear()
      this.ended()
      dispose.call(world)
    }
    Object.assign(world, { colliders: solid, dispose: ends })
    return () => {
      // (whoever wrapped them after this keeps them: ours only pass on from here)
      if (world.colliders === solid) world.colliders = colliders
      if (world.dispose === ends) world.dispose = dispose
    }
  }

  /** The base goes on without it, the ground free again. */
  dispose(): void {
    if (this.gone) return
    this.clear()
    this.world.onColliders?.()
  }

  private clear(): void {
    if (this.gone) return
    this.gone = true
    this.undo()
    this.group.removeFromParent()
    for (const { geometry, material } of this.meshes) {
      geometry.dispose()
      material.dispose()
    }
    this.map.dispose()
    this.picture?.dispose()
  }
}
