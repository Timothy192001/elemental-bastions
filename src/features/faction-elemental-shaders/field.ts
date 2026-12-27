// The match field's cities: their canals were one flat blue and their lava gutters one flat orange. Each such mesh gets a
// flowing surface of the same place and size and one of OV-76's materials: no draw call more. It is met as a map is built,
// before the map's shaders are compiled, and gets its own back before the map is freed.
import * as THREE from 'three'
import { LIQUID_ORDER, LIQUIDS, LiquidMaterials, createCityLiquids, type LiquidPiece, type LiquidQuality, type LiquidSurface } from '../../bases/city-expansion/city-water-reflections/index.ts'
import { CALM, FIELD } from './looks.ts'

/** A flat stretch: its middle, and its sizes along its own x and z before it is turned. */
export interface Stretch { x: number; y: number; z: number; width: number; length: number; yaw: number }

/** The colour `src/game/bases.ts` gives the canals: they have no name to go by. */
const CANAL = 0x2f86b8

/** Which of the two a mesh is, or null. */
export function fieldKind(mesh: THREE.Mesh): keyof typeof FIELD | null {
  const m = mesh.material
  if (Array.isArray(m)) return null
  if (m instanceof THREE.MeshStandardMaterial) return m.vertexColors && !m.map && !m.transparent && m.color.getHex() === CANAL ? 'canal' : null
  if (!(m instanceof THREE.MeshBasicMaterial) || !m.vertexColors || m.map || m.transparent || Object.hasOwn(m, 'onBeforeCompile')) return null
  // (its glow is stirred a little every frame)
  const { r, g, b } = m.color
  return r > 0.99 && g > 0.1 && g < 0.55 && b < 0.12 ? 'gutter' : null
}

/** The flat tops of the boxes merged into a mesh, long side along the flow. Null when it holds anything but such boxes. */
export function stretchesOf(g: THREE.BufferGeometry): Stretch[] | null {
  const at = g.getAttribute('position')
  const up = g.getAttribute('normal')
  if (!at || !up) return null
  const n = g.index?.count ?? at.count
  const out: Stretch[] = []
  const corner = (i: number): number => (g.index ? g.index.getX(i) : i)
  // (two triangles a side, one after the other)
  if (n % 6) return null
  for (let i = 0; i < n; i += 6) {
    if (up.getY(corner(i)) < 0.9) continue
    const pts: [number, number][] = []
    for (let k = 0; k < 6; k++) {
      const c = corner(i + k)
      const [x, z] = [at.getX(c), at.getZ(c)]
      if (!pts.some(([a, b]) => Math.abs(a - x) + Math.abs(b - z) < 1e-3)) pts.push([x, z])
    }
    if (pts.length !== 4) return null
    const x = (pts[0][0] + pts[1][0] + pts[2][0] + pts[3][0]) / 4
    const z = (pts[0][1] + pts[1][1] + pts[2][1] + pts[3][1]) / 4
    // from one corner: the farthest lies across from it, the other two along the sides
    const [o, ...rest] = pts
    const far = (p: [number, number]): number => Math.hypot(p[0] - o[0], p[1] - o[1])
    const [short, long, across] = rest.sort((a, b) => far(a) - far(b))
    if (Math.abs(far(short) ** 2 + far(long) ** 2 - far(across) ** 2) > 0.02 * far(across) ** 2) return null
    out.push({ x, z, y: at.getY(corner(i)), width: far(short), length: far(long), yaw: Math.atan2(long[0] - o[0], long[1] - o[1]) })
  }
  return out.length ? out : null
}

interface Worn { mesh: THREE.Mesh; geometry: THREE.BufferGeometry; material: THREE.Material; order: number; piece: LiquidPiece }

export class FieldLiquids {
  /** what flows now, for checks */
  readonly worn: Worn[] = []
  private readonly scene: THREE.Scene
  private readonly quality: () => LiquidQuality
  private readonly pace: number
  private mats: LiquidMaterials | null = null
  /** groups that came empty and are being filled: looked at again with whatever comes next */
  private readonly young = new Set<THREE.Object3D>()

  constructor(scene: THREE.Scene, o: { quality: () => LiquidQuality; calm: boolean }) {
    this.scene = scene
    this.quality = o.quality
    this.pace = o.calm ? CALM : 1
    this.dress(scene)
    scene.addEventListener('childadded', this.added)
    scene.addEventListener('childremoved', this.removed)
  }

  private readonly added = ({ child }: { child: THREE.Object3D }): void => {
    for (const o of this.young) this.dress(o)
    this.dress(child)
    if (child instanceof THREE.Group) this.young.add(child)
  }

  private readonly removed = ({ child }: { child: THREE.Object3D }): void => {
    this.young.delete(child)
    if (this.worn.length) child.traverse((o) => this.undress(o))
  }

  private dress(root: THREE.Object3D): void {
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      const kind = fieldKind(o)
      if (!kind) return
      const { liquid, rise } = FIELD[kind]
      const surfaces = stretchesOf(o.geometry)?.map((s): LiquidSurface => (
        { liquid, shape: 'channel', width: s.width, length: s.length, banks: 'all', shore: Math.min(0.9, s.width / 2), x: s.x, y: s.y + rise, z: s.z, yaw: s.yaw }))
      // (a map somebody has built otherwise keeps its flat ones)
      if (!surfaces) return
      this.mats ??= new LiquidMaterials(this.quality())
      const piece = createCityLiquids(surfaces, { materials: this.mats })
      const flow = piece.group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>
      this.worn.push({ mesh: o, geometry: o.geometry, material: o.material, order: o.renderOrder, piece })
      o.geometry = flow.geometry
      o.material = flow.material
      o.renderOrder = LIQUID_ORDER[LIQUIDS[liquid].family]
    })
  }

  private undress(o: THREE.Object3D): void {
    const i = this.worn.findIndex((w) => w.mesh === o)
    if (i < 0) return
    const [{ mesh, geometry, material, order, piece }] = this.worn.splice(i, 1)
    mesh.geometry = geometry
    mesh.material = material
    mesh.renderOrder = order
    piece.dispose()
  }

  /** Once a frame of a match, in seconds. */
  update(dt: number): void {
    if (this.young.size) {
      for (const o of this.young) this.dress(o)
      this.young.clear()
    }
    if (this.worn.length) this.mats?.update(dt * this.pace)
  }

  dispose(): void {
    this.scene.removeEventListener('childadded', this.added)
    this.scene.removeEventListener('childremoved', this.removed)
    this.young.clear()
    while (this.worn.length) this.undress(this.worn[0].mesh)
    this.mats?.dispose()
    this.mats = null
  }
}
