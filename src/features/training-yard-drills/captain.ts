// The sparring captain: an armoured training figure on a sprung post, with an arm that swings a staff. Vertex colours, no
// light and nothing that changes a shader: everything that moves in a drill is a number in a material made at the start.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { Particles, type Grain } from '../duel-practice-dummy/particles.ts'
import { FOOT } from './drill.ts'

type V3 = readonly [number, number, number]
const grain = (color: number, o: Partial<Grain>): Grain => ({ color, size: 0.06, grow: 0, life: 0.6, fall: 6, drag: 1, glow: 0, soft: 0.4, alpha: 1, ...o })
/** What flies off it, per element. */
const OFF: Readonly<Record<FactionId, Grain>> = {
  flame: grain(0xff8a2a, { fall: -1.4, drag: 2, glow: 1, soft: 0.7 }),
  tide: grain(0x8fd4f4, { fall: 9, glow: 0.35 }),
  stone: grain(0x9a8262, { size: 0.08, life: 0.8, fall: 11, soft: 0 }),
  gale: grain(0xc9f2dc, { size: 0.08, life: 0.9, fall: 0.6, drag: 2.4, glow: 0.4, soft: 0.8, alpha: 0.7 }),
}
const SPARK = grain(0xffe2a0, { size: 0.05, life: 0.45, fall: 7, glow: 1, soft: 0.2 })
const HIT_COLOR: Readonly<Record<FactionId, number>> = { flame: 0xff7a24, tide: 0x5cc0f0, stone: 0xd9a55a, gale: 0xc4ffe4 }

const WOOD = 0x6b4a2e
const DARK = 0x2c2622
const LINEN = 0xcdbd98

/** The staff arm's turn at the shoulder: at rest, drawn back, and where the blow lands. */
export const ARM = { rest: -0.75, back: -2.35, hit: 0.02 } as const
/** The last part of the wind-up is the blow itself. */
const SWING = 0.16
const SPRING = { omega: 10, damping: 0.18, most: 0.5, push: 2.3 } as const
/** The timing ring: from here down to the foot as the blow lands (m). */
const RING = { from: 2.1, to: FOOT + 0.18, wave: 0.3 } as const

/** The arm while a blow is on its way, `u` 0..1. */
export function armAt(u: number): number {
  if (u < 1 - SWING) {
    const k = Math.min(1, u / 0.55)
    return ARM.rest + (ARM.back - ARM.rest) * k * k * (3 - 2 * k)
  }
  const k = Math.min(1, (u - 1 + SWING) / SWING)
  return ARM.back + (ARM.hit - ARM.back) * k * k
}

/** Pieces painted corner by corner and merged. */
class Maker {
  private readonly list: THREE.BufferGeometry[] = []
  private readonly rnd = makeRng(43)

  add(shape: THREE.BufferGeometry, color: THREE.ColorRepresentation, at: V3, turn: V3 = [0, 0, 0]): this {
    const g = shape.index ? shape.toNonIndexed() : shape
    if (g !== shape) shape.dispose()
    g.deleteAttribute('uv')
    const c = new THREE.Color(color).multiplyScalar(0.92 + this.rnd() * 0.16)
    const colors = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i)
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...turn, 'YXZ')).setPosition(...at))
    this.list.push(g)
    return this
  }

  done(): THREE.BufferGeometry {
    const g = mergeGeometries(this.list)
    for (const p of this.list) p.dispose()
    return g
  }
}

const SHOULDER: V3 = [-0.33, 1.42, 0.02]

function footShape(stone: THREE.ColorRepresentation, metal: THREE.ColorRepresentation): THREE.BufferGeometry {
  return new Maker()
    .add(new THREE.CylinderGeometry(FOOT - 0.06, FOOT, 0.16, 8), stone, [0, 0.08, 0])
    .add(new THREE.CylinderGeometry(0.3, 0.36, 0.1, 12), stone, [0, 0.2, 0])
    .add(new THREE.TorusGeometry(0.16, 0.035, 6, 16), metal, [0, 0.26, 0], [Math.PI / 2, 0, 0])
    .done()
}

/** From the post up; its face is +z. */
function bodyShape(dye: THREE.ColorRepresentation, metal: THREE.ColorRepresentation): THREE.BufferGeometry {
  const m = new Maker()
  m.add(new THREE.CylinderGeometry(0.075, 0.09, 0.8, 8), WOOD, [0, 0.36, 0])
  // skirt plates round the hips
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    m.add(new THREE.BoxGeometry(0.17, 0.34, 0.03), i % 2 ? dye : DARK, [Math.sin(a) * 0.25, 0.7, Math.cos(a) * 0.22], [-0.2, a, 0])
      .add(new THREE.BoxGeometry(0.175, 0.03, 0.04), metal, [Math.sin(a) * 0.282, 0.56, Math.cos(a) * 0.252], [-0.2, a, 0])
  }
  // trunk, sash, breastplate in three laps, and the boss on it to strike at
  m.add(new THREE.CapsuleGeometry(0.23, 0.38, 5, 14).scale(1.06, 1, 0.8), LINEN, [0, 1.12, 0])
  m.add(new THREE.TorusGeometry(0.225, 0.05, 6, 20).scale(1.08, 0.86, 1), dye, [0, 0.89, 0], [Math.PI / 2, 0, 0])
  for (let i = 0; i < 3; i++) m.add(new THREE.CylinderGeometry(0.262 + i * 0.012, 0.25 + i * 0.012, 0.15, 18).scale(1.04, 1, 0.82), i === 1 ? dye : DARK, [0, 1.03 + i * 0.13, 0])
  for (let i = 0; i < 3; i++) m.add(new THREE.TorusGeometry(0.258 + i * 0.012, 0.011, 5, 24).scale(1.04, 0.82, 1), metal, [0, 0.96 + i * 0.13, 0], [Math.PI / 2, 0, 0])
  m.add(new THREE.CylinderGeometry(0.1, 0.115, 0.05, 18), metal, [0, 1.16, 0.225], [Math.PI / 2, 0, 0]).add(new THREE.SphereGeometry(0.05, 12, 8), dye, [0, 1.16, 0.25])
  // shoulder guards
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    m.add(new THREE.BoxGeometry(0.05, 0.12, 0.27), i === 1 ? DARK : dye, [s * (0.36 + i * 0.03), 1.44 - i * 0.1, 0], [0, 0, s * (0.55 - i * 0.12)])
  }
  // the left arm holds a round buckler before the ribs
  m.add(new THREE.CapsuleGeometry(0.06, 0.22, 4, 9), LINEN, [0.35, 1.28, 0.06], [-0.5, 0, 0.12])
  m.add(new THREE.CapsuleGeometry(0.052, 0.2, 4, 9), DARK, [0.32, 1.13, 0.2], [-1.35, -0.3, 0])
  m.add(new THREE.CylinderGeometry(0.17, 0.17, 0.035, 20), WOOD, [0.27, 1.12, 0.35], [Math.PI / 2, 0, 0])
    .add(new THREE.TorusGeometry(0.168, 0.018, 6, 22), metal, [0.27, 1.12, 0.355]).add(new THREE.SphereGeometry(0.045, 10, 7), metal, [0.27, 1.12, 0.37])
  // a plain wooden face under a captain's helmet with its crest
  m.add(new THREE.CylinderGeometry(0.07, 0.085, 0.12, 8), LINEN, [0, 1.54, 0])
  m.add(new THREE.SphereGeometry(0.14, 14, 11).scale(0.92, 1.14, 0.96), WOOD, [0, 1.69, 0.01])
  for (const s of [-1, 1]) m.add(new THREE.BoxGeometry(0.055, 0.014, 0.02), DARK, [s * 0.05, 1.69, 0.142], [0, s * 0.3, s * 0.18])
  m.add(new THREE.SphereGeometry(0.168, 16, 8, 0, Math.PI * 2, 0, 1.45).scale(1, 1.02, 1.05), DARK, [0, 1.73, 0])
  m.add(new THREE.CylinderGeometry(0.175, 0.255, 0.1, 18, 1, true, Math.PI * 0.36, Math.PI * 1.28), dye, [0, 1.68, 0])
    .add(new THREE.CylinderGeometry(0.255, 0.178, 0.1, 18, 1, true, Math.PI * 0.36, Math.PI * 1.28).scale(-1, 1, 1).rotateX(Math.PI), dye, [0, 1.679, 0])
  m.add(new THREE.TorusGeometry(0.172, 0.014, 6, 22).scale(1, 1.05, 1), metal, [0, 1.75, 0], [Math.PI / 2, 0, 0])
  for (const s of [-1, 1]) m.add(new THREE.ConeGeometry(0.026, 0.25, 6), metal, [s * 0.07, 1.89, 0.16], [0.18, 0, s * -0.42])
  m.add(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 12), metal, [0, 1.79, 0.182], [Math.PI / 2, 0, 0])
  return m.done()
}

/** Shoulder at the origin, reaching along +z. */
function armShape(dye: THREE.ColorRepresentation, metal: THREE.ColorRepresentation): THREE.BufferGeometry {
  const ahead: V3 = [Math.PI / 2, 0, 0]
  const m = new Maker()
    .add(new THREE.SphereGeometry(0.075, 10, 8), DARK, [0, 0, 0])
    .add(new THREE.CapsuleGeometry(0.058, 0.24, 4, 9), LINEN, [0, 0, 0.14], ahead)
    .add(new THREE.CylinderGeometry(0.066, 0.052, 0.2, 10), dye, [0, 0, 0.34], ahead)
    .add(new THREE.TorusGeometry(0.06, 0.012, 5, 14), metal, [0, 0, 0.42])
    .add(new THREE.SphereGeometry(0.066, 10, 8), DARK, [0, 0, 0.48])
    .add(new THREE.CylinderGeometry(0.02, 0.023, 1.15, 8), WOOD, [0, 0.03, 0.74], [Math.PI / 2 - 0.12, 0, 0])
  // (the wrapped end is what one is hit with)
  for (let i = 0; i < 4; i++) m.add(new THREE.TorusGeometry(0.03, 0.013, 5, 10), LINEN, [0, 0.074 + i * 0.005, 1.12 + i * 0.045])
  return m.done()
}

type Flat = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>

export class Captain {
  /** Foot at its origin, face +z. */
  readonly group = new THREE.Group()
  private readonly foot: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly body: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly arm: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly ring: Flat
  private readonly wave: Flat
  private readonly bits: Particles
  private readonly faction: FactionId
  private readonly calm: boolean
  private readonly accent: THREE.Color
  private lean = 0
  private side = 0
  private vLean = 0
  private vSide = 0
  private vArm = 0
  private flash = 0
  private waveT = 1
  private waveSize = 1
  private hand: 1 | -1 = 1

  constructor(faction: FactionId, o: { calm: boolean; light: boolean }) {
    const { materials: m, details, hud } = FACTION_TOKENS[faction]
    this.faction = faction
    this.calm = o.calm
    this.accent = new THREE.Color(hud.accent)
    this.group.name = 'training-captain'
    const paint = new THREE.MeshStandardMaterial({ name: 'training-captain', vertexColors: true, roughness: 0.62, metalness: 0.12 })
    this.foot = new THREE.Mesh(footShape(m.primaryStone.albedo, m.metal.albedo), paint.clone())
    this.body = new THREE.Mesh(bodyShape(details.banner, m.metal.albedo), paint)
    this.body.position.y = 0.2
    this.arm = new THREE.Mesh(armShape(details.banner, m.metal.albedo), paint)
    this.arm.position.set(...SHOULDER)
    this.arm.rotation.x = ARM.rest
    this.body.add(this.arm)
    for (const x of [this.foot, this.body, this.arm]) x.castShadow = x.receiveShadow = !o.light
    const flat = (inner: number): Flat => new THREE.Mesh(new THREE.RingGeometry(inner, 1, 44), new THREE.MeshBasicMaterial({ name: 'training-captain-ring', transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }))
    this.ring = flat(0.93)
    this.ring.rotation.x = -Math.PI / 2
    this.ring.position.y = 0.04
    this.wave = flat(0.84)
    this.wave.position.set(0, 1.36, 0.42)
    this.wave.visible = false
    this.bits = new Particles((o.light ? 0.6 : 1) * (o.calm ? 0.6 : 1))
    this.group.add(this.foot, this.body, this.ring, this.wave, this.bits.points)
    this.update(0, -1, false)
  }

  /** The player's blow lands; `power` 1 = a plain one. */
  struck(power: number, big: boolean): void {
    this.hand = this.hand === 1 ? -1 : 1
    const color = HIT_COLOR[this.faction]
    this.jolt(power, this.hand * 0.35, color, big ? 0.95 : 0.45)
    this.bits.burst((big ? 20 : 9) * Math.min(1.6, power), OFF[this.faction], this.hand * 0.08, 1.36, 0.32, this.hand * 0.5, 1.4, 1.5, 1.8)
    if (big) this.bits.burst(8, SPARK, 0, 1.36, 0.34, 0, 1.2, 1.8, 2.2)
  }

  /** Its own blow is turned away: the staff flies back, sparks where the two met. */
  parried(perfect: boolean): void {
    this.jolt(perfect ? 1.5 : 1.1, -0.3, perfect ? 0xffe2a0 : this.accent, perfect ? 1 : 0.6)
    this.vArm = -13
    this.bits.burst(perfect ? 22 : 12, SPARK, -0.2, 1.5, 1.1, 0, 1.4, -0.4, 2.4)
  }

  private jolt(power: number, side: number, color: THREE.ColorRepresentation, wave: number): void {
    const k = SPRING.push * power * (this.calm ? 0.5 : 1)
    this.vLean += k
    this.vSide += k * side
    this.flash = 1
    this.body.material.emissive.set(color)
    this.wave.material.color.set(color)
    this.waveT = 0
    this.waveSize = wave
  }

  /** `wind` 0..1: its blow on the way (-1: none); `open`: a guard raised now would turn it away. */
  update(dt: number, wind: number, open: boolean): void {
    const { body, arm, ring, wave } = this
    // the spring at a step of its own: a slow frame must not throw it over
    const steps = Math.min(16, Math.ceil(dt * 120))
    for (let i = 0; i < steps; i++) {
      const h = dt / steps
      const { omega: w, damping: d, most } = SPRING
      this.vLean += (-this.lean * w * w - 2 * d * w * this.vLean) * h
      this.vSide += (-this.side * w * w - 2 * d * w * this.vSide) * h
      this.lean = THREE.MathUtils.clamp(this.lean + this.vLean * h, -most, most)
      this.side = THREE.MathUtils.clamp(this.side + this.vSide * h, -most, most)
    }
    if (wind >= 0) {
      this.vArm = 0
      arm.rotation.x = armAt(wind)
    } else {
      this.vArm *= Math.exp(-9 * dt)
      const to = arm.rotation.x + this.vArm * dt
      arm.rotation.x = Math.max(ARM.back, to + (ARM.rest - to) * (1 - Math.exp(-5 * dt)))
    }
    // (it turns into its blow)
    const turn = (arm.rotation.x - ARM.rest) * 0.16
    body.rotation.set(-this.lean, turn, this.side, 'YXZ')

    this.flash = Math.max(0, this.flash - dt * 6)
    body.material.emissiveIntensity = this.flash * (this.calm ? 0.2 : 0.5)

    const coming = wind >= 0
    ring.scale.setScalar(coming ? RING.from + (RING.to - RING.from) * wind : RING.to)
    if (open) ring.material.color.set(0xffffff)
    else ring.material.color.copy(this.accent)
    ring.material.opacity = open ? 1 : coming ? 0.45 + 0.4 * wind : 0.4

    this.waveT = Math.min(1, this.waveT + dt / RING.wave)
    wave.visible = this.waveT < 1
    wave.scale.setScalar(this.waveSize * (0.25 + 0.75 * (1 - (1 - this.waveT) ** 2)))
    wave.material.opacity = (1 - this.waveT) ** 2 * 0.6
    this.bits.update(dt)
  }

  /** For checks. */
  info() {
    return { lean: this.lean, arm: this.arm.rotation.x, bits: this.bits.live, ring: this.ring.scale.x }
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const x of [this.foot, this.body, this.arm, this.ring, this.wave]) {
      x.geometry.dispose()
      x.material.dispose()
    }
    this.bits.dispose()
  }
}
