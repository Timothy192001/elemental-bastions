// The faint air of its element about a champion: a soft light on the ground and a few small bits that go round it. Two draw
// calls, no light, nothing made after the start.
import * as THREE from 'three'
import { SIEGE_BOSSES } from '../../bases/city-expansion/faction-siege-bosses/bossConfig.ts'
import type { FactionId } from '../../bases/core/index.ts'

interface Drift {
  /** turns a second, m from its middle, from where to where up (share of its height), and rises a second (0: it hovers) */
  turn: number
  out: number
  low: number
  high: number
  rise: number
  bit: () => THREE.BufferGeometry
}

export const AURA = {
  bits: 12,
  /** how strong: a breath, not a beacon; more while it winds a strike up */
  halo: 0.2,
  glow: 0.42,
  charge: 0.6,
  drift: {
    // slivers of ice, wheeling slowly
    tide: { turn: 0.09, out: 1.5, low: 0.15, high: 0.85, rise: 0, bit: () => new THREE.OctahedronGeometry(0.1, 0).scale(0.55, 1.9, 0.55) },
    // pebbles held a little over the ground
    stone: { turn: 0.045, out: 1.75, low: 0.05, high: 0.4, rise: 0, bit: () => new THREE.DodecahedronGeometry(0.11, 0).scale(1, 0.75, 1.15) },
    // cinders on their way up
    flame: { turn: 0.06, out: 1.25, low: 0, high: 1.15, rise: 0.28, bit: () => new THREE.TetrahedronGeometry(0.075) },
    // blades of wind, quick and flat
    gale: { turn: 0.34, out: 1.65, low: 0.12, high: 0.95, rise: 0, bit: () => new THREE.BoxGeometry(0.62, 0.018, 0.05) },
  } satisfies Record<FactionId, Drift>,
} as const

export class Aura {
  readonly root = new THREE.Group()
  private readonly halo: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly bits: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly d: Drift
  private readonly height: number
  private readonly wide: number
  private readonly at = new THREE.Object3D()
  private time = 0

  /** `height`, `radius`: the champion's, in metres. */
  constructor(faction: FactionId, height: number, radius: number) {
    this.d = AURA.drift[faction]
    this.height = height
    this.wide = radius
    this.root.name = 'siege-champion-aura'
    const look = { color: SIEGE_BOSSES[faction].glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, forceSinglePass: true }
    // dark at its middle and at its rim (additive: black is nothing)
    const ring = new THREE.RingGeometry(radius * 0.4, radius * 2.7, 40, 4).rotateX(-Math.PI / 2)
    const p = ring.getAttribute('position')
    const shade = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) shade.fill(Math.sin(Math.PI * Math.min(1, Math.max(0, (Math.hypot(p.getX(i), p.getZ(i)) / radius - 0.4) / 2.3))) ** 1.5, i * 3, i * 3 + 3)
    ring.setAttribute('color', new THREE.BufferAttribute(shade, 3))
    this.halo = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ ...look, name: 'siege-champion-halo', vertexColors: true, opacity: AURA.halo }))
    this.halo.position.y = 0.14
    this.bits = new THREE.InstancedMesh(this.d.bit(), new THREE.MeshBasicMaterial({ ...look, name: 'siege-champion-bits', opacity: AURA.glow }), AURA.bits)
    this.bits.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    // (they are never far from it: no use measuring them)
    this.bits.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, height / 2, 0), height + radius * 3)
    this.root.add(this.halo, this.bits)
    this.root.visible = false
  }

  /** `share` 0..1 how much of it there is, `charge` 0..1 of a wind-up; `still`: Reduce motion. */
  update(dt: number, x: number, y: number, z: number, share: number, charge: number, still: boolean): void {
    this.time += dt * (still ? 0.2 : 1)
    this.root.position.set(x, y, z)
    const { d, at, time: t } = this
    const k = share * (1 + AURA.charge * charge)
    this.halo.material.opacity = AURA.halo * k * (still ? 1 : 0.88 + 0.12 * Math.sin(t * 2.1))
    this.bits.material.opacity = AURA.glow * k
    for (let i = 0; i < AURA.bits; i++) {
      const own = (i * 0.618034) % 1
      const a = (i / AURA.bits + t * d.turn * (0.8 + 0.4 * own)) * Math.PI * 2
      const up = d.rise ? (own + t * d.rise * (0.7 + 0.6 * own)) % 1 : own + 0.05 * Math.sin(t * 1.3 + i)
      const r = this.wide * d.out * (0.85 + 0.3 * ((i * 0.37) % 1))
      at.position.set(Math.sin(a) * r, this.height * (d.low + (d.high - d.low) * up), Math.cos(a) * r)
      at.rotation.set(d.turn > 0.2 ? 0 : t * 0.5 + i, a + Math.PI / 2, 0)
      // (one that rises comes and goes small)
      at.scale.setScalar(Math.max(1e-3, share * (d.rise ? Math.sin(Math.PI * up) : 1) * (0.75 + 0.5 * own)))
      at.updateMatrix()
      this.bits.setMatrixAt(i, at.matrix)
    }
    this.bits.instanceMatrix.needsUpdate = true
  }

  dispose(): void {
    this.root.removeFromParent()
    for (const m of [this.halo, this.bits]) {
      m.geometry.dispose()
      m.material.dispose()
    }
    this.bits.dispose()
  }
}
