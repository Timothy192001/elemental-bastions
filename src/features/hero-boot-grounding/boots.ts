// One hero's boots: the leather, the soles set down on the floor, and the shadow where they touch it (the match field's own
// contact-shadow.ts, which the city never had). Met right after the hero has been posed; no bone is moved.
import * as THREE from 'three'
import type { BaseHero } from '../../bases/hero/index.ts'
import { ContactShadows } from '../../game/contact-shadow.ts'
import { BootLayer, bootUniforms } from './leather.ts'
import { settleSole, type SolePlace } from './rules.ts'

/** What is needed of a `BaseHero`. */
export type Wearer = Pick<BaseHero, 'root' | 'state'> & { captain: { animator: Pick<BaseHero['captain']['animator'], 'touching' | 'lite'> } }

type Skinned = THREE.SkinnedMesh<THREE.BufferGeometry, THREE.Material>

const LOOK = {
  /** seconds between two looks for leather that is new on the body, or was undressed */
  every: 1,
  /** places measured under each boot: slices from heel to toes, at its inside and outside edge. The edge is what is seen;
   *  the sole's middle was made 3 mm lower and gives way, out of sight */
  slices: 7,
  /** the contact shadow lies this much lower than on the field, whose ground is not flat (m) */
  lower: 0.011,
  /** these soles are broader than the field's fighters' */
  size: 1.16,
  /** the body's own soft shade between the boots: radius, and how high its middle is taken to be (m) */
  shade: 0.2,
  over: 0.4,
} as const

const _v = new THREE.Vector3()
const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const UP = { x: 0, y: 1, z: 0 }
const EYE = new THREE.Object3D() as THREE.Camera

interface Place extends SolePlace {
  index: number
}

export class Boots {
  readonly uniforms = bootUniforms()
  readonly shadows: ContactShadows
  private readonly hero: Wearer
  private readonly layers = new Map<THREE.Material, BootLayer>()
  private mesh: Skinned | null = null
  private soles: [Place[], Place[]] = [[], []]
  private wait = 0
  private readonly down: [number, number] = [0, 0]

  constructor(hero: Wearer, scene: THREE.Scene) {
    this.hero = hero
    this.look()
    this.shadows = new ContactShadows(scene, true)
    this.shadows.mesh.name = 'hero-boot-contact'
    this.shadows.mesh.position.y = -LOOK.lower
  }

  /** Finds the boots, and puts the layer on leather that has none. */
  private look(): void {
    this.wait = LOOK.every
    let boots: Skinned | null = null
    this.hero.root.traverse((o) => {
      const m = o as Skinned
      if (boots || !m.isSkinnedMesh || Array.isArray(m.material) || m.material.name !== 'leather') return
      if (m === this.mesh || this.measure(m)) boots = m
    })
    this.mesh = boots
    if (!boots) return
    const { material } = boots as Skinned
    const had = this.layers.get(material)
    if (!had || had.lost) this.layers.set(material, new BootLayer(material, this.uniforms))
  }

  /** The shape of the boots as they were made; false if there are none in this mesh. */
  private measure(m: Skinned): boolean {
    const { position } = m.geometry.attributes
    let low = Infinity
    for (let i = 0; i < position.count; i++) low = Math.min(low, _v.fromBufferAttribute(position, i).applyMatrix4(m.bindMatrix).y)
    if (!(low < 0.05)) return false
    let back = Infinity
    let front = -Infinity
    let sides = 0
    const under: { index: number; x: number; z: number }[] = []
    for (let index = 0; index < position.count; index++) {
      _v.fromBufferAttribute(position, index).applyMatrix4(m.bindMatrix)
      if (_v.y > low + 0.004) continue
      under.push({ index, x: _v.x, z: _v.z })
      back = Math.min(back, _v.z)
      front = Math.max(front, _v.z)
      sides += Math.abs(_v.x)
    }
    if (front - back < 0.1) return false
    this.uniforms.uBootFrame.value.set(low, back, front, sides / under.length)
    this.soles = [1, -1].map((side) => {
      const own = under.filter((p) => p.x * side > 0)
      const found = new Set<(typeof own)[number]>()
      for (let k = 0; k < LOOK.slices; k++) {
        const slice = own.filter((p) => Math.min(LOOK.slices - 1, Math.floor(((p.z - back) / (front - back)) * LOOK.slices)) === k)
        if (!slice.length) continue
        found.add(slice.reduce((a, b) => (b.x < a.x ? b : a))).add(slice.reduce((a, b) => (b.x > a.x ? b : a)))
      }
      return [...found].map(({ index, z }) => ({ index, along: (z - back) / (front - back), gap: 0 }))
    }) as [Place[], Place[]]
    return true
  }

  /** The hero has just been posed. */
  update(dt: number): void {
    if ((this.wait -= dt) <= 0) this.look()
    const { state, root } = this.hero
    const { animator } = this.hero.captain
    const base = root.matrixWorld.elements[13]
    const ground = state.groundAt
    const firm = state.alive && state.grounded && !state.flying && !state.dodging && !state.sliding && state.downT < 0
    const d = this.uniforms.uBootDown.value
    d.set(0, 0, 0, 0)
    const { mesh, shadows } = this
    if (mesh && firm) {
      for (let s = 0; s < 2; s++) {
        for (const p of this.soles[s]) {
          mesh.getVertexPosition(p.index, _v).applyMatrix4(mesh.matrixWorld)
          p.gap = _v.y - (ground ? ground(_v.x, _v.z) : base)
        }
        const [heel, toe] = settleSole(this.soles[s], this.down)
        d.setComponent(s * 2, heel)
        d.setComponent(s * 2 + 1, toe)
      }
    }
    shadows.begin(EYE, UP, 0)
    if (state.alive && root.visible && !animator.lite) {
      const { boots } = animator.touching()
      let x = 0
      let z = 0
      for (const { foot, ball } of boots) {
        _a.setFromMatrixPosition(foot.matrixWorld)
        _b.setFromMatrixPosition(ball.matrixWorld)
        x += (_a.x + _b.x) / 4
        z += (_a.z + _b.z) / 4
        shadows.boot(_a, _b, ground ? ground(_a.x, _a.z) : base, ground ? ground(_b.x, _b.z) : base, 1, LOOK.size)
      }
      if (boots.length === 2) {
        const y = ground ? ground(x, z) : base
        shadows.part(x, y + LOOK.over + Math.max(0, base - y), z, y, LOOK.shade, 1)
      }
    }
    shadows.end()
  }

  /** For checks: how far each part of the soles is over the floor as posed, and as drawn (m). */
  gauge(): { posed: [number, number]; drawn: [number, number] } {
    const posed: [number, number] = [Infinity, Infinity]
    const drawn: [number, number] = [Infinity, Infinity]
    const d = this.uniforms.uBootDown.value
    for (let s = 0; s < 2; s++) for (const p of this.soles[s]) {
      posed[s] = Math.min(posed[s], p.gap)
      drawn[s] = Math.min(drawn[s], p.gap - THREE.MathUtils.lerp(d.getComponent(s * 2), d.getComponent(s * 2 + 1), p.along))
    }
    return { posed, drawn }
  }

  off(): void {
    this.uniforms.uBootOn.value = 0
    for (const l of this.layers.values()) l.off()
    this.layers.clear()
    const { mesh } = this.shadows
    mesh.removeFromParent()
    mesh.geometry.dispose()
    ;(mesh.material as THREE.Material).dispose()
    mesh.dispose()
  }
}
