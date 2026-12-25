// Who is on whose side, in the field: a ring in the side's colour under everybody's feet (whole for yours, broken for
// theirs) and a small mark over each ally. Three draw calls, no lights, compiled before the first frame shows them.
import * as THREE from 'three'
import { surfaceAt } from '../../game/terrain.ts'
import type { FeatureContext } from '../types.ts'
import type { Member, Teams } from './roster.ts'

/** A flat ring in `parts` pieces with gaps between them (1: whole). */
export function ring(parts: number): THREE.BufferGeometry {
  const pos: number[] = []
  const index: number[] = []
  const steps = Math.round(36 / parts)
  const full = (Math.PI * 2) / parts
  for (let p = 0; p < parts; p++) {
    for (let i = 0; i <= steps; i++) {
      const a = p * full + (i / steps) * full * (parts > 1 ? 0.62 : 1)
      for (const r of [0.5, 0.57]) pos.push(Math.cos(a) * r, 0, Math.sin(a) * r)
      if (i === steps) continue
      const at = pos.length / 3 - 2
      index.push(at, at + 2, at + 1, at + 1, at + 2, at + 3)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  return g
}

const M = new THREE.Matrix4()

class Side {
  readonly mesh: THREE.InstancedMesh
  private readonly who: readonly Member[]
  private readonly up: number

  constructor(geo: THREE.BufferGeometry, color: number, who: readonly Member[], up: number) {
    this.who = who
    this.up = up
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide })
    this.mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, who.length))
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 2
    this.mesh.name = 'arena-team-signs'
  }

  update(): void {
    let n = 0
    for (const { body: b } of this.who) {
      if (!b.alive) continue
      // (over a head the mark goes up with a jump; a ring stays on the ground)
      M.makeTranslation(b.x, surfaceAt(b.x, b.z) + this.up + (this.up > 1 ? b.mv.y : 0), b.z)
      this.mesh.setMatrixAt(n++, M)
    }
    this.mesh.count = n
    this.mesh.instanceMatrix.needsUpdate = true
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
    this.mesh.dispose()
  }
}

export class Signs {
  private readonly sides: Side[]

  constructor(ctx: FeatureContext, teams: Teams, mine: number, theirs: number) {
    const mark = new THREE.ConeGeometry(0.13, 0.2, 4)
    mark.rotateX(Math.PI)
    this.sides = [
      new Side(ring(1), mine, teams.mine, 0.06),
      new Side(ring(4), theirs, teams.theirs, 0.06),
      new Side(mark, mine, teams.mine.slice(1), 2.35),
    ]
    const { scene, camera, renderer } = ctx
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
    const was = renderer.getRenderTarget()
    renderer.setRenderTarget(target)
    try {
      for (const s of this.sides) renderer.compile(s.mesh, camera, scene)
    } finally {
      renderer.setRenderTarget(was)
      target.dispose()
    }
    this.update()
    for (const s of this.sides) scene.add(s.mesh)
  }

  update(): void {
    for (const s of this.sides) s.update()
  }

  dispose(): void {
    for (const s of this.sides) s.dispose()
  }
}
