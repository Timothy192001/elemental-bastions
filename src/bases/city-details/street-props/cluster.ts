// Hundreds of props in a few draw calls: one instanced mesh per kind, look and level of detail. As the camera moves,
// each prop goes to its near or far mesh, or out (too far off, or a far one behind the camera); nothing is made or thrown away while walking.
import * as THREE from 'three'
import { makeRng } from '../../core/index.ts'
import { onPhone, StreetPropLibrary, type LibraryOptions } from './library.ts'
import { PROPS, type PropDetail, type PropKind } from './props.ts'

export interface PropPlacement {
  kind: PropKind
  x: number
  z: number
  /** height of the ground there (0) */
  y?: number
  /** radians; 0 faces +z */
  yaw?: number
  scale?: number
  variant?: number
}

export const LOD = {
  /** drawn in full within this many metres */
  near: 16,
  phoneNear: 11,
  /** not drawn past this */
  gone: 95,
  /** a prop changes back this much further on, so it does not flicker at the edge */
  slack: 1.5,
  /** the camera moves this far before the props are sorted again (m) */
  step: 0.75,
  /** ... or turns this far (cosine of 2 degrees) */
  turn: 0.9994,
  /** a far prop this near the edge of the picture is still drawn (m): its own size, and what a small turn shows */
  margin: 6,
} as const

export interface ClusterOptions extends Partial<LibraryOptions> {
  placements: readonly PropPlacement[]
  library?: StreetPropLibrary
  /** metres; LOD.near, or LOD.phoneNear on a touch phone */
  near?: number
  gone?: number
  /** near props cast shadows (true) */
  shadows?: boolean
}

type Level = PropDetail | 'gone'

interface Batch {
  mesh: THREE.InstancedMesh
  triangles: number
  fill: number
}

interface Item {
  m: THREE.Matrix4
  tint: THREE.Color
  x: number
  y: number
  z: number
  near: Batch
  far: Batch
  level: Level
  /** in the picture; near props always are, for their shadows */
  seen: boolean
}

export interface ClusterStats {
  props: number
  near: number
  /** by distance; those behind the camera are not drawn */
  far: number
  drawCalls: number
  triangles: number
}

export class StreetPropCluster {
  /** Add this to the scene; it may be moved, turned and copied over like any other group. */
  readonly group = new THREE.Group()
  readonly library: StreetPropLibrary
  readonly near: number
  readonly gone: number
  private readonly owned: boolean
  private readonly batches: Batch[] = []
  private readonly items: Item[]
  private readonly eye = new THREE.Vector3()
  private readonly last = new THREE.Vector3(Infinity, 0, 0)
  private readonly look = new THREE.Vector3()
  private readonly lastLook = new THREE.Vector3()
  private lastZoom = 0
  private readonly frustum = new THREE.Frustum()
  private readonly view = new THREE.Matrix4()
  private readonly ball = new THREE.Sphere(new THREE.Vector3(), LOD.margin)

  constructor(opts: ClusterOptions) {
    this.owned = !opts.library
    this.library = opts.library ?? new StreetPropLibrary({ ...opts, theme: opts.theme ?? 'stone' })
    this.near = opts.near ?? (onPhone() ? LOD.phoneNear : LOD.near)
    this.gone = opts.gone ?? LOD.gone
    this.group.name = 'street-props'
    const groups = new Map<string, PropPlacement[]>()
    for (const p of opts.placements) {
      const n = PROPS[p.kind].variants
      const v = (((p.variant ?? 0) % n) + n) % n
      const key = `${p.kind}:${v}`
      const g = groups.get(key)
      if (g) g.push(p)
      else groups.set(key, [p])
    }
    const rng = makeRng(this.library.theme.seed * 31 + 7)
    const up = new THREE.Vector3(0, 1, 0)
    this.items = []
    for (const [key, list] of groups) {
      const [kind, v] = key.split(':') as [PropKind, string]
      const near = this.batch(kind, Number(v), 'near', list.length, opts.shadows ?? true)
      const far = this.batch(kind, Number(v), 'far', list.length, false)
      for (const p of list) {
        const s = p.scale ?? 1
        const k = 0.9 + rng() * 0.16
        const warm = (rng() - 0.5) * 0.05
        this.items.push({
          m: new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y ?? 0, p.z), new THREE.Quaternion().setFromAxisAngle(up, p.yaw ?? 0), new THREE.Vector3(s, s, s)),
          tint: new THREE.Color(k * (1 + warm), k, k * (1 - warm)),
          x: p.x, y: p.y ?? 0, z: p.z, near, far, level: 'far', seen: true,
        })
      }
    }
    this.sort()
  }

  private batch(kind: PropKind, variant: number, detail: PropDetail, count: number, shadow: boolean): Batch {
    const g = this.library.geometry(kind, variant, detail)
    const mesh = new THREE.InstancedMesh(g, this.library.material, count)
    mesh.name = `street-props-${kind}-${variant}-${detail}`
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    // there from the start, so the shader never has to be built again
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3)
    mesh.customDepthMaterial = this.library.depthMaterial
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    this.group.add(mesh)
    const b: Batch = { mesh, triangles: g.index!.count / 3, fill: 0 }
    this.batches.push(b)
    return b
  }

  /** Put every prop into the mesh its level belongs to. */
  private sort(): void {
    for (const b of this.batches) b.fill = 0
    for (const it of this.items) {
      if (it.level === 'gone' || !it.seen) continue
      const b = it.level === 'near' ? it.near : it.far
      b.mesh.setMatrixAt(b.fill, it.m)
      b.mesh.setColorAt(b.fill, it.tint)
      b.fill++
    }
    for (const b of this.batches) {
      b.mesh.count = b.fill
      b.mesh.visible = b.fill > 0
      if (b.fill === 0) continue
      b.mesh.instanceMatrix.needsUpdate = true
      b.mesh.instanceColor!.needsUpdate = true
      b.mesh.computeBoundingSphere()
    }
  }

  /** Once a frame, after the camera has moved: the wind's clock, and which props are drawn and how finely. */
  update(time: number, camera?: THREE.Object3D, wind = 1): void {
    this.library.update(time, wind)
    if (!camera) return
    this.group.updateWorldMatrix(true, false)
    this.group.worldToLocal(camera.getWorldPosition(this.eye))
    camera.getWorldDirection(this.look)
    const lens = camera instanceof THREE.Camera ? camera : null
    // a new lens or a turned phone
    const zoom = lens ? lens.projectionMatrix.elements[0] + lens.projectionMatrix.elements[5] * 100 : 0
    if (zoom === this.lastZoom && this.eye.distanceToSquared(this.last) < LOD.step * LOD.step && this.look.dot(this.lastLook) > LOD.turn) return
    this.last.copy(this.eye)
    this.lastLook.copy(this.look)
    this.lastZoom = zoom
    // the picture's edges in the group's own space
    if (lens) this.frustum.setFromProjectionMatrix(this.view.copy(lens.matrixWorld).invert().premultiply(lens.projectionMatrix).multiply(this.group.matrixWorld))
    let changed = false
    for (const it of this.items) {
      const d = Math.hypot(it.x - this.eye.x, it.y - this.eye.y, it.z - this.eye.z)
      const near = this.near + (it.level === 'near' ? LOD.slack : 0)
      const gone = this.gone + (it.level === 'gone' ? 0 : LOD.slack)
      const level: Level = d < near ? 'near' : d < gone ? 'far' : 'gone'
      this.ball.center.set(it.x, it.y + 1, it.z)
      const seen = level === 'near' || !lens || this.frustum.intersectsSphere(this.ball)
      if (level === it.level && seen === it.seen) continue
      it.level = level
      it.seen = seen
      changed = true
    }
    if (changed) this.sort()
  }

  /** What it costs now, before the camera's own culling. */
  stats(): ClusterStats {
    let drawCalls = 0
    let triangles = 0
    for (const b of this.batches) {
      if (b.fill === 0) continue
      drawCalls++
      triangles += b.fill * b.triangles
    }
    const count = (l: Level): number => this.items.filter((i) => i.level === l).length
    return { props: this.items.length, near: count('near'), far: count('far'), drawCalls, triangles }
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const b of this.batches) b.mesh.dispose()
    if (this.owned) this.library.dispose()
  }
}
