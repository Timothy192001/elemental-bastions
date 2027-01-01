// The ladders as they are seen: one instanced mesh, in the scene from the start of the siege and empty until there is an
// order, so that nothing is compiled in the fight. The men on them are the siege's own figures.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { makeRng } from '../../bases/core/index.ts'
import { LADDER, LONG, liftOf, tiltOf, type Ladder } from './rules.ts'

/** Two that stand and two that fall. */
const MOST = 4
const WIDE = 0.4

export class LadderLooks {
  readonly mesh: THREE.InstancedMesh
  private readonly m = new THREE.Matrix4()
  private readonly heightAt: (x: number, z: number) => number

  constructor(heightAt: (x: number, z: number) => number, shadows: boolean) {
    this.heightAt = heightAt
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, name: 'siege-ladder' })
    const o = (this.mesh = new THREE.InstancedMesh(ladder(), mat, MOST))
    o.name = 'siege-scaling-ladders'
    o.count = 0
    o.frustumCulled = false
    o.castShadow = shadows
    o.receiveShadow = true
  }

  /** Once a frame. */
  show(ladders: readonly Ladder[]): void {
    const o = this.mesh
    const n = Math.min(MOST, ladders.length)
    for (let i = 0; i < n; i++) {
      const l = ladders[ladders.length - n + i]
      const tilt = tiltOf(l)
      const gone = l.phase === 'fall' ? Math.max(0, l.t - LADDER.fall - 4.5) * 0.35 : 0
      const sy = Math.sin(l.lies), cy = Math.cos(l.lies), st = Math.sin(tilt), ct = Math.cos(tilt)
      // (turned by where it lies, then laid down about its foot)
      this.m.set(cy, sy * st, sy * ct, l.atX, 0, ct, -st, this.heightAt(l.atX, l.atZ) + liftOf(l) - gone, -sy, cy * st, cy * ct, l.atZ, 0, 0, 0, 1)
      o.setMatrixAt(i, this.m)
    }
    if (n || o.count) o.instanceMatrix.needsUpdate = true
    o.count = n
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
    this.mesh.dispose()
  }
}

/** Colour by the vertex, lighter and darker along the grain; earth on what stands in it. */
function stain(g: THREE.BufferGeometry, hex: number, rng: () => number, rough: number): THREE.BufferGeometry {
  g.deleteAttribute('uv')
  const at = g.getAttribute('position')
  const c = new THREE.Color(hex)
  const out = new Float32Array(at.count * 3)
  for (let i = 0; i < at.count; i++) {
    const foot = Math.min(1, 0.62 + at.getY(i) * 0.5)
    const k = (1 - rough / 2 + rng() * rough) * Math.max(0.5, foot)
    out[i * 3] = c.r * k
    out[i * 3 + 1] = c.g * k
    out[i * 3 + 2] = c.b * k
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3))
  return g
}

/** Two split poles that were trees, rungs lashed on with cord, iron hooks at the tips. Its foot at 0, up along +y, the wall at +z. */
function ladder(): THREE.BufferGeometry {
  const rng = makeRng(61)
  const parts: THREE.BufferGeometry[] = []
  for (const s of [-1, 1]) {
    const pole = new THREE.CylinderGeometry(0.05, 0.078, LONG, 8, 18).translate(0, LONG / 2, 0)
    const at = pole.getAttribute('position')
    // (no tree is straight)
    for (let i = 0; i < at.count; i++) {
      const y = at.getY(i)
      at.setXYZ(i, at.getX(i) + s * (WIDE + 0.05 * (1 - y / LONG)) + 0.022 * Math.sin(y * 1.7 + s), y, at.getZ(i) + 0.02 * Math.sin(y * 1.1 + s * 2))
    }
    pole.computeVertexNormals()
    parts.push(stain(pole, 0x7a5a3a, rng, 0.42))
    parts.push(stain(new THREE.BoxGeometry(0.07, 0.34, 0.07).translate(s * WIDE, LONG - 0.12, 0), 0x43444a, rng, 0.3))
    parts.push(stain(new THREE.BoxGeometry(0.06, 0.06, 0.42).translate(s * WIDE, LONG + 0.02, 0.2), 0x43444a, rng, 0.3))
    parts.push(stain(new THREE.BoxGeometry(0.06, 0.2, 0.06).translate(s * WIDE, LONG - 0.06, 0.4), 0x43444a, rng, 0.3))
  }
  const n = Math.floor((LONG - 0.3) / 0.38)
  for (let i = 1; i <= n; i++) {
    const y = i * 0.38
    const tip = (rng() - 0.5) * 0.06
    parts.push(stain(new THREE.CylinderGeometry(0.03, 0.034, 2 * WIDE + 0.24 + rng() * 0.08, 7).rotateZ(Math.PI / 2 + tip).translate(0, y, -0.05), 0x8b6a46, rng, 0.4))
    for (const s of [-1, 1]) parts.push(stain(new THREE.TorusGeometry(0.072, 0.02, 5, 8).rotateX(Math.PI / 2 + 0.5).translate(s * (WIDE + 0.03), y + s * tip * 0.4, -0.02), 0xa08a62, rng, 0.35))
  }
  const all = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))
  for (const g of parts) g.dispose()
  return all
}
