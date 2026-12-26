// What the player sees before a piece stands: a see-through copy, green where it may stand and red where not, over a
// plate that shows the ground it takes and which way its front looks. Red also crosses the plate out, so nobody has to
// tell green from red. The same plate in gold marks the chosen piece; `BuildLines` draws the grid.
import * as THREE from 'three'
import type { Rect } from '../../layout/index.ts'
import { pieceInfo } from './catalog.ts'
import type { PieceModels } from './pieceModels.ts'
import type { Piece } from './placementGrid.ts'

export type GhostLook = 'valid' | 'blocked' | 'chosen'
const COLOR: Readonly<Record<GhostLook, number>> = { valid: 0x35d47c, blocked: 0xff4433, chosen: 0xffd36b }
const LIFT = 0.07

/** The marked ground under a piece. Drawn over the paving whatever its height. */
class Plate {
  readonly group = new THREE.Group()
  private readonly fill = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.34, depthTest: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, fog: false })
  private readonly line = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, toneMapped: false, fog: false })
  private readonly floor = new THREE.Mesh(new THREE.BufferGeometry(), this.fill)
  private readonly edge = new THREE.LineSegments(new THREE.BufferGeometry(), this.line)
  private readonly cross = new THREE.LineSegments(new THREE.BufferGeometry(), this.line)
  private shape = ''

  constructor() {
    this.floor.renderOrder = 20
    this.edge.renderOrder = this.cross.renderOrder = 21
    this.group.add(this.floor, this.edge, this.cross)
    for (const o of this.group.children) o.frustumCulled = false
  }

  set(p: Piece, look: GhostLook): void {
    const key = `${p.kind}:${p.scale ?? 1}`
    if (key !== this.shape) {
      this.shape = key
      this.draw(p)
    }
    this.fill.color.set(COLOR[look])
    this.line.color.set(COLOR[look])
    this.cross.visible = look === 'blocked'
  }

  private draw(p: Piece): void {
    const { box, spur } = pieceInfo(p.kind)
    const k = p.scale ?? 1
    const floor: number[] = []
    const lines: number[] = []
    const cross: number[] = []
    for (const b of spur ? [box, spur] : [box]) {
      const [x0, x1, z0, z1] = [b.x0 * k, b.x1 * k, b.z0 * k, b.z1 * k]
      floor.push(x0, 0, z0, x0, 0, z1, x1, 0, z1, x0, 0, z0, x1, 0, z1, x1, 0, z0)
      lines.push(x0, 0, z0, x1, 0, z0, x1, 0, z0, x1, 0, z1, x1, 0, z1, x0, 0, z1, x0, 0, z1, x0, 0, z0)
    }
    const [x0, x1, z0, z1] = [box.x0 * k, box.x1 * k, box.z0 * k, box.z1 * k]
    cross.push(x0, 0, z0, x1, 0, z1, x1, 0, z0, x0, 0, z1)
    // the arrow before its front
    const w = Math.max(0.3, Math.min(1.1, (x1 - x0) / 5))
    const m = (x0 + x1) / 2
    const f = (spur ? spur.z1 * k : z1) + 0.25
    floor.push(m - w, 0, f, m, 0, f + w * 1.3, m + w, 0, f)
    lines.push(m - w, 0, f, m, 0, f + w * 1.3, m, 0, f + w * 1.3, m + w, 0, f, m + w, 0, f, m - w, 0, f)
    for (const [o, v] of [[this.floor, floor], [this.edge, lines], [this.cross, cross]] as const) {
      o.geometry.dispose()
      o.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
    }
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const o of [this.floor, this.edge, this.cross]) o.geometry.dispose()
    this.fill.dispose()
    this.line.dispose()
  }
}

export class GhostPreview {
  readonly group = new THREE.Group()
  private readonly body = new THREE.Group()
  private readonly ghostPlate = new Plate()
  private readonly chosenPlate = new Plate()
  /** One look for every part: its own textures would hide the colour that matters. */
  private readonly skin = new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.55, emissiveIntensity: 0.45, fog: false })
  private readonly models: PieceModels
  private shape = ''

  constructor(models: PieceModels) {
    this.models = models
    this.group.name = 'build-ghost'
    this.group.add(this.body, this.ghostPlate.group, this.chosenPlate.group)
    this.ghost(null, false)
    this.chosen(null)
  }

  /** The piece in the player's hand, or none. */
  ghost(p: Piece | null, ok: boolean): void {
    this.body.visible = this.ghostPlate.group.visible = !!p
    if (!p) return
    const key = `${p.kind}:${p.scale ?? 1}:${p.variant ?? 0}`
    if (key !== this.shape) {
      this.shape = key
      this.body.clear()
      for (const { geometry, at } of this.models.ghostShapes(p)) {
        const m = new THREE.Mesh(geometry, this.skin)
        m.matrixAutoUpdate = false
        m.matrix.copy(at)
        m.renderOrder = 10
        this.body.add(m)
      }
    }
    const look = ok ? 'valid' : 'blocked'
    this.skin.color.set(COLOR[look])
    this.skin.emissive.set(COLOR[look])
    this.ghostPlate.set(p, look)
    this.stand(this.body, p, 0.02)
    this.stand(this.ghostPlate.group, p, LIFT)
  }

  /** The piece the buttons act on. */
  chosen(p: Piece | null): void {
    this.chosenPlate.group.visible = !!p
    if (!p) return
    this.chosenPlate.set(p, 'chosen')
    this.stand(this.chosenPlate.group, p, LIFT)
  }

  private stand(o: THREE.Object3D, p: Piece, lift: number): void {
    o.position.set(p.x, this.models.heightOf(p) + lift, p.z)
    o.rotation.y = p.yaw
  }

  dispose(): void {
    this.group.removeFromParent()
    this.body.clear()
    this.skin.dispose()
    this.ghostPlate.dispose()
    this.chosenPlate.dispose()
  }
}

/** The grid on the ground: a line every 2 m, a stronger one every 10. */
export class BuildLines {
  readonly group = new THREE.Group()

  constructor(area: Rect, groundAt: (x: number, z: number) => number) {
    this.group.name = 'build-grid'
    const thin: number[] = []
    const bold: number[] = []
    const run = (n: number, from: number, to: number, at: (n: number, t: number) => [number, number]): void => {
      const list = n % 10 === 0 ? bold : thin
      for (let t = from; t < to; t++) {
        for (const e of [t, Math.min(to, t + 1)]) {
          const [x, z] = at(n, e)
          list.push(x, Math.max(0, groundAt(x, z)) + 0.04, z)
        }
      }
    }
    const even = (v: number): number => Math.ceil(v / 2) * 2
    for (let x = even(area.minX); x <= area.maxX; x += 2) run(x, area.minZ, area.maxZ, (n, t) => [n, t])
    for (let z = even(area.minZ); z <= area.maxZ; z += 2) run(z, area.minX, area.maxX, (n, t) => [t, n])
    for (const [v, opacity] of [[thin, 0.26], [bold, 0.5]] as const) {
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
      this.group.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity, depthWrite: false, toneMapped: false, fog: false })))
    }
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const l of this.group.children as THREE.LineSegments[]) {
      l.geometry.dispose()
      ;(l.material as THREE.Material).dispose()
    }
  }
}
