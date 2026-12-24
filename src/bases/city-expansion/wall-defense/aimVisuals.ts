// The reticle and the arc. The reticle's rings are laid on the ground corner by corner, so it lies on a slope as on a floor;
// behind a merlon it still shows faintly, so an aim is never lost.
import * as THREE from 'three'
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import { type Vec3, flightAt } from './ballistics.ts'

const AROUND = 56
const ARC = 40

export interface AimLook {
  from: Vec3
  v: Vec3
  gravity: number
  time: number
  point: Vec3
  radius: number
  /** false: past its reach, or still loading */
  ready: boolean
  /** drawn to an enemy */
  locked: boolean
}

export class AimVisuals {
  readonly group = new THREE.Group()
  private readonly rings: THREE.BufferGeometry
  private readonly arc: THREE.BufferGeometry
  private readonly mats: THREE.MeshBasicMaterial[] = []
  private readonly good: THREE.Color
  private readonly bad = new THREE.Color(0xb9a48c)
  private readonly lock = new THREE.Color(0xffd56a)
  private readonly ground: (x: number, z: number) => number
  /** [inner, outer] share of the radius, and whether it is broken into ticks */
  private readonly bands = [[0.93, 1, false], [0.62, 0.65, true], [0, 0.05, false]] as const
  private readonly p: Vec3 = { x: 0, y: 0, z: 0 }
  private readonly side = new THREE.Vector3()
  private readonly look = new THREE.Vector3()

  constructor(faction: FactionId, ground: (x: number, z: number) => number) {
    this.group.name = 'wall-defense-aim'
    this.group.visible = false
    this.ground = ground
    this.good = new THREE.Color(FACTION_COLORS[faction].accent)
    const strip = (n: number, rows: number): THREE.BufferGeometry => {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rows * (n + 1) * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage))
      const index: number[] = []
      for (let r = 0; r < rows; r++)
        for (let i = 0; i < n; i++) {
          if (rows > 1 && this.bands[r][2] && i % 7 < 4) continue
          // (the arc is dashed)
          if (rows === 1 && i % 2) continue
          const a = r * (n + 1) * 2 + i * 2
          index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
        }
      g.setIndex(index)
      return g
    }
    this.rings = strip(AROUND, this.bands.length)
    this.arc = strip(ARC, 1)
    for (const [g, alpha] of [[this.rings, 0.95], [this.arc, 0.6]] as const)
      for (const hidden of [false, true]) {
        const m = new THREE.MeshBasicMaterial({ transparent: true, opacity: hidden ? alpha * 0.25 : alpha, depthWrite: false, side: THREE.DoubleSide, depthFunc: hidden ? THREE.GreaterDepth : THREE.LessEqualDepth, toneMapped: false })
        const mesh = new THREE.Mesh(g, m)
        mesh.frustumCulled = false
        mesh.renderOrder = 5
        this.mats.push(m)
        this.group.add(mesh)
      }
  }

  hide(): void {
    this.group.visible = false
  }

  show(a: AimLook, eye: Vec3, time: number): void {
    this.group.visible = true
    for (const m of this.mats) m.color.copy(a.locked ? this.lock : a.ready ? this.good : this.bad)
    const pos = this.rings.getAttribute('position') as THREE.BufferAttribute
    this.bands.forEach(([r0, r1, ticks], b) => {
      for (let i = 0; i <= AROUND; i++) {
        const t = (i / AROUND) * Math.PI * 2 + (ticks ? time * 0.6 : 0)
        ;[r0, r1].forEach((r, k) => {
          // the outer ring draws together on an enemy
          const R = a.radius * r * (a.locked && b === 1 ? 0.8 + 0.06 * Math.sin(time * 9) : 1)
          const x = a.point.x + Math.sin(t) * R
          const z = a.point.z + Math.cos(t) * R
          pos.setXYZ((b * (AROUND + 1) + i) * 2 + k, x, this.ground(x, z) + 0.06, z)
        })
      }
    })
    pos.needsUpdate = true
    const line = this.arc.getAttribute('position') as THREE.BufferAttribute
    const flow = ((time * 1.6) % 1) * 2
    for (let i = 0; i <= ARC; i++) {
      const u = Math.min(1, Math.max(0, (i - 2 + flow) / (ARC - 2)))
      const p = flightAt(a.from, a.v, a.gravity, a.time * u, this.p)
      // a flat ribbon turned to the eye
      const vy = a.v.y - a.gravity * a.time * u
      this.side.set(a.v.x, vy, a.v.z).cross(this.look.set(eye.x - p.x, eye.y - p.y, eye.z - p.z)).normalize()
      const w = 0.018 + 0.0022 * Math.hypot(eye.x - p.x, eye.y - p.y, eye.z - p.z)
      line.setXYZ(i * 2, p.x + this.side.x * w, p.y + this.side.y * w, p.z + this.side.z * w)
      line.setXYZ(i * 2 + 1, p.x - this.side.x * w, p.y - this.side.y * w, p.z - this.side.z * w)
    }
    line.needsUpdate = true
  }

  dispose(): void {
    this.group.removeFromParent()
    this.rings.dispose()
    this.arc.dispose()
    for (const m of this.mats) m.dispose()
  }
}
