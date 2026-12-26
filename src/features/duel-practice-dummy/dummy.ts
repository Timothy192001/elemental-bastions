// The practice dummy itself: a straw fighter on a sprung post, in the faction's sash, with a ring of light at its foot in
// the colour of the element that lies on it. Everything that changes in a bout is a number in a material that is there
// from the start: no light, no new shader.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import type { AuraKind, Reaction } from '../../game/aura.ts'
import { Particles, type Grain } from './particles.ts'
import type { Blow } from './rules.ts'

type V3 = readonly [number, number, number]

/** One element's hit: its colour, what flies, how hard it leans the dummy and how far it turns it. */
interface HitLook { color: number; grain: Grain; n: number; push: number; twist: number; up: number }

const grain = (color: number, o: Partial<Grain>): Grain => ({ color, size: 0.06, grow: 0, life: 0.6, fall: 6, drag: 1, glow: 0, soft: 0.4, alpha: 1, ...o })
const G = {
  ember: grain(0xff8a2a, { size: 0.055, life: 0.75, fall: -1.4, drag: 2, glow: 1, soft: 0.7 }),
  flame: grain(0xff5a14, { size: 0.24, grow: -0.3, life: 0.42, fall: -3.5, drag: 3, glow: 0.9, soft: 1, alpha: 0.8 }),
  drop: grain(0x8fd4f4, { size: 0.055, life: 0.7, fall: 9, drag: 0.6, glow: 0.35, soft: 0.35, alpha: 0.9 }),
  ice: grain(0xdff6ff, { size: 0.075, life: 0.8, fall: 9, glow: 0.4, soft: 0 }),
  chip: grain(0x8a7355, { size: 0.075, life: 0.9, fall: 11, drag: 0.4, soft: 0 }),
  dust: grain(0xb59a72, { size: 0.3, grow: 0.5, life: 0.8, fall: -0.3, drag: 3, soft: 1, alpha: 0.4 }),
  wind: grain(0xe6fff4, { size: 0.16, grow: 0.5, life: 0.45, fall: 0, drag: 2.5, glow: 0.5, soft: 1, alpha: 0.4 }),
  leaf: grain(0x9cc47a, { size: 0.07, life: 1.1, fall: 1.4, drag: 2.2, soft: 0.1 }),
  steam: grain(0xe8eef2, { size: 0.35, grow: 0.8, life: 1.1, fall: -1.4, drag: 2.4, soft: 1, alpha: 0.42 }),
  straw: grain(0xd8b765, { size: 0.045, life: 0.9, fall: 5, drag: 2, soft: 0 }),
} as const

const HIT: Readonly<Record<FactionId, HitLook>> = {
  flame: { color: 0xff7a24, grain: G.ember, n: 11, push: 1, twist: 0.6, up: 1.2 },
  tide: { color: 0x5cc0f0, grain: G.drop, n: 13, push: 0.85, twist: 0.8, up: 1.7 },
  stone: { color: 0xd9a55a, grain: G.chip, n: 8, push: 1.5, twist: 0.3, up: 1.6 },
  gale: { color: 0xc4ffe4, grain: G.leaf, n: 6, push: 0.7, twist: 2.4, up: 1.1 },
}

/** What a reaction throws up, twice as much of it as of a hit. */
const REACT: Readonly<Record<Reaction, readonly Grain[]>> = {
  steam: [G.steam, G.drop], quench: [G.steam, G.drop], melt: [G.steam, G.flame], freeze: [G.ice], shatter: [G.ice, G.ice], magma: [G.flame, G.chip],
  mire: [G.dust, G.drop], mudlock: [G.dust, G.chip], swirl: [G.wind, G.leaf], sandblast: [G.dust, G.wind],
}

/** The ring's colour and the cloth's under each aura, and how it shines. */
const AURA: Readonly<Record<AuraKind, { ring: number; cloth: number; rough: number; glow: number; drift: Grain; every: number }>> = {
  scorched: { ring: 0xff7a24, cloth: 0x8a6a58, rough: 0.95, glow: 0.22, drift: G.ember, every: 0.11 },
  soaked: { ring: 0x3aa2e6, cloth: 0x7f95a6, rough: 0.3, glow: 0, drift: G.drop, every: 0.13 },
  chilled: { ring: 0xa8e8ff, cloth: 0xbfdcea, rough: 0.35, glow: 0.05, drift: G.steam, every: 0.4 },
  dusted: { ring: 0xe0b86a, cloth: 0xd0b088, rough: 1, glow: 0, drift: G.dust, every: 0.36 },
}

const SPRING = { omega: 10, damping: 0.16, most: 0.62, push: 2.6, spin: 5 } as const
const FLASH = { fade: 6, ring: 0.32 } as const

/** Pieces painted corner by corner and merged. */
class Maker {
  private readonly list: THREE.BufferGeometry[] = []
  private readonly rnd = makeRng(41)

  add(shape: THREE.BufferGeometry, color: THREE.ColorRepresentation, at: V3, turn: V3 = [0, 0, 0]): this {
    const g = shape.index ? shape.toNonIndexed() : shape
    if (g !== shape) shape.dispose()
    const c = new THREE.Color(color).multiplyScalar(0.92 + this.rnd() * 0.16)
    const n = g.attributes.position.count
    const colors = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) c.toArray(colors, i * 3)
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

/** Woven straw and rough cloth, close enough up: one small tile without a seam. */
function weave(): THREE.DataTexture {
  const N = 32
  const rnd = makeRng(17)
  const px = new Uint8Array(N * N * 4)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const over = ((x >> 2) + (y >> 2)) % 2 === 0
    const k = over ? Math.sin(((x % 4) + 0.5) / 4 * Math.PI) : Math.sin(((y % 4) + 0.5) / 4 * Math.PI)
    const v = 176 + 62 * k + rnd() * 17
    px.set([v, v, v, 255], (y * N + x) * 4)
  }
  const t = new THREE.DataTexture(px, N, N)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(5, 5)
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

const WOOD = 0x6b4a2e
const DARK = 0x3b2b21
const STRAW = 0xc9a557
const LINEN = 0xd8c9a4
const IRON = 0x6a6d72

/** What stands still: a stone foot with an iron collar. */
function footShape(stone: THREE.ColorRepresentation): THREE.BufferGeometry {
  const m = new Maker()
  m.add(new THREE.CylinderGeometry(0.44, 0.5, 0.16, 12), stone, [0, 0.08, 0])
  m.add(new THREE.CylinderGeometry(0.3, 0.36, 0.1, 12), stone, [0, 0.2, 0])
  m.add(new THREE.TorusGeometry(0.17, 0.035, 6, 16), IRON, [0, 0.26, 0], [Math.PI / 2, 0, 0])
  for (let i = 0; i < 6; i++) m.add(new THREE.SphereGeometry(0.028, 6, 4), IRON, [Math.sin((i * Math.PI) / 3) * 0.41, 0.165, Math.cos((i * Math.PI) / 3) * 0.41])
  return m.done()
}

/** What swings, from the post's foot up; its face is +z. */
function bodyShape(dye: THREE.ColorRepresentation, metal: THREE.ColorRepresentation): THREE.BufferGeometry {
  const m = new Maker()
  m.add(new THREE.CylinderGeometry(0.07, 0.085, 0.78, 8), WOOD, [0, 0.36, 0])
  for (let i = 0; i < 4; i++) m.add(new THREE.TorusGeometry(0.105 - i * 0.004, 0.02, 5, 12), IRON, [0, 0.06 + i * 0.06, 0], [Math.PI / 2 + 0.12, 0, 0])
  // hips, trunk and shoulders of bound straw, a jacket over them
  m.add(new THREE.CylinderGeometry(0.2, 0.24, 0.2, 12), STRAW, [0, 0.78, 0])
  for (let i = 0; i < 14; i++) m.add(new THREE.ConeGeometry(0.035, 0.24, 4), STRAW, [Math.sin(i * 0.449) * 0.21, 0.63, Math.cos(i * 0.449) * 0.2], [0, 0, Math.PI])
  m.add(new THREE.CapsuleGeometry(0.24, 0.4, 5, 14).scale(1.08, 1, 0.82), LINEN, [0, 1.12, 0])
  m.add(new THREE.TorusGeometry(0.236, 0.045, 6, 20).scale(1.06, 0.86, 1), dye, [0, 0.88, 0], [Math.PI / 2, 0, 0])
  m.add(new THREE.BoxGeometry(0.1, 0.34, 0.03), dye, [0.09, 0.72, 0.21], [0.1, 0, 0.12]).add(new THREE.BoxGeometry(0.1, 0.27, 0.03), dye, [0.0, 0.74, 0.225], [0.1, 0, -0.14])
  for (const s of [-1, 1]) m.add(new THREE.BoxGeometry(0.075, 0.5, 0.025), dye, [s * 0.085, 1.27, 0.175], [-0.12, 0, s * 0.33])
  // the pad to strike: three rings on the chest
  for (const [i, col] of [DARK, metal, dye].entries()) m.add(new THREE.CylinderGeometry(0.135 - i * 0.042, 0.135 - i * 0.042, 0.04, 16), col, [0, 1.1, 0.205 + i * 0.016], [Math.PI / 2, 0, 0])
  // arms on a yoke, wrapped hands out in a guard
  m.add(new THREE.CylinderGeometry(0.045, 0.045, 0.86, 8), WOOD, [0, 1.36, 0], [0, 0, Math.PI / 2])
  for (const s of [-1, 1]) {
    m.add(new THREE.CapsuleGeometry(0.085, 0.16, 4, 10), LINEN, [s * 0.32, 1.36, 0], [0, 0, Math.PI / 2])
    m.add(new THREE.CylinderGeometry(0.05, 0.06, 0.36, 8), STRAW, [s * 0.4, 1.31, 0.17], [1.25, s * -0.25, 0])
    m.add(new THREE.SphereGeometry(0.085, 10, 8), LINEN, [s * 0.36, 1.25, 0.36])
    m.add(new THREE.TorusGeometry(0.066, 0.017, 5, 12), dye, [s * 0.375, 1.27, 0.29], [0.3, s * -0.25, 0])
  }
  // a head of sacking with a plain mask, a band round the brow and its two ends
  m.add(new THREE.CylinderGeometry(0.075, 0.09, 0.12, 8), STRAW, [0, 1.52, 0])
  m.add(new THREE.SphereGeometry(0.15, 14, 11).scale(0.94, 1.14, 0.96), LINEN, [0, 1.69, 0])
  m.add(new THREE.SphereGeometry(0.152, 14, 8, 0, Math.PI, 0.75, 1.5).scale(0.88, 1.1, 0.95), WOOD, [0, 1.67, 0.02])
  for (const s of [-1, 1]) m.add(new THREE.BoxGeometry(0.06, 0.016, 0.02), DARK, [s * 0.052, 1.7, 0.16], [0, s * 0.3, s * 0.16])
  m.add(new THREE.TorusGeometry(0.146, 0.02, 6, 18).scale(0.96, 1, 1.3), dye, [0, 1.775, 0], [Math.PI / 2, 0, 0])
  for (const s of [-1, 1]) m.add(new THREE.BoxGeometry(0.045, 0.25, 0.012), dye, [s * 0.045, 1.67, -0.165], [0.24, 0, s * 0.2])
  return m.done()
}

export class Dummy {
  /** Foot at its origin, face +z. */
  readonly group = new THREE.Group()
  /** World to picture as it was last drawn, for the numbers on the page. (Kept, not asked of the camera: between two
   * pictures the walk moves that to and fro.) */
  readonly eye = new THREE.Matrix4()
  seen = false
  /** right before each picture it is in */
  onDraw: ((renderer: THREE.WebGLRenderer, scene: THREE.Object3D) => void) | null = null
  private readonly body: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly shell: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly wave: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly foot: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly map = weave()
  private readonly bits: Particles
  private readonly calm: boolean
  private readonly rest: THREE.Color
  private readonly cloth = new THREE.Color(1, 1, 1)
  private readonly glow = new THREE.Color()
  /** lean back (away from its face) and to its side, the turn, and how fast */
  private lean = 0
  private side = 0
  private turn = 0
  private vLean = 0
  private vSide = 0
  private vTurn = 0
  private flash = 0
  private waveT = 1
  private waveSize = 1
  private drift = 0
  private hand: 1 | -1 = 1

  constructor(faction: FactionId, o: { calm: boolean; light: boolean }) {
    const { materials: m, details, hud } = FACTION_TOKENS[faction]
    this.calm = o.calm
    this.rest = new THREE.Color(hud.accent)
    this.group.name = 'duel-practice-dummy'
    const cloth = new THREE.MeshStandardMaterial({ name: 'practice-dummy', vertexColors: true, map: this.map, bumpMap: this.map, bumpScale: 0.6, roughness: 0.9 })
    this.body = new THREE.Mesh(bodyShape(details.banner, m.metal.albedo), cloth)
    this.body.position.y = 0.24
    this.body.rotation.order = 'YXZ'
    this.foot = new THREE.Mesh(footShape(m.primaryStone.albedo), cloth.clone())
    // (a city without a shadow map asks nobody; one that has it finds them, on a phone too)
    for (const x of [this.body, this.foot]) x.castShadow = x.receiveShadow = true
    this.shell = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1, 1).scale(0.52, 0.86, 0.46).translate(0, 1.02, 0.06),
      new THREE.MeshStandardMaterial({ name: 'practice-dummy-ice', color: 0xbdeaff, roughness: 0.08, metalness: 0.05, transparent: true, opacity: 0.5, flatShading: true, depthWrite: false }),
    )
    this.shell.visible = false
    this.body.add(this.shell)
    const flat = (inner: number, name: string, additive: boolean): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> => new THREE.Mesh(
      new THREE.RingGeometry(inner, 1, 40),
      new THREE.MeshBasicMaterial({ name, color: hud.accent, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }),
    )
    this.ring = flat(0.88, 'practice-dummy-ring', false)
    this.ring.rotation.x = -Math.PI / 2
    this.ring.position.y = 0.025
    this.ring.scale.setScalar(0.68)
    this.wave = flat(0.84, 'practice-dummy-wave', true)
    this.wave.position.set(0, 1.3, 0.42)
    this.wave.visible = false
    this.bits = new Particles((o.light ? 0.6 : 1) * (o.calm ? 0.6 : 1))
    this.body.onBeforeRender = (renderer, scene, camera) => {
      this.onDraw?.(renderer, scene)
      this.eye.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      this.seen = true
    }
    this.group.add(this.foot, this.body, this.ring, this.wave, this.bits.points)
    this.update(0, null, false)
  }

  /** Where the last blow went in, in the dummy's own space. */
  readonly at = new THREE.Vector3(0, 1.3, 0.3)

  struck(b: Blow): void {
    const look = HIT[b.of]
    const big = b.burst ? 1.7 : b.finisher ? 1.4 : 1
    this.hand = this.hand === 1 ? -1 : 1
    const { hand, at, bits } = this
    at.set(hand * 0.08, b.foot ? 1.12 : 1.34, 0.3)
    const k = SPRING.push * look.push * big * (this.calm ? 0.5 : 1)
    this.vLean += k
    this.vSide += k * 0.35 * hand
    this.vTurn += SPRING.spin * look.twist * hand * big * (this.calm ? 0.35 : 1)
    this.flash = 1
    this.glow.set(look.color)
    this.waveT = 0
    this.waveSize = b.reaction ? 1.15 : 0.42 * big
    this.wave.material.color.set(look.color)
    this.wave.position.y = at.y
    bits.burst(look.n * big, look.grain, at.x, at.y, at.z, hand * 0.5, look.up, 1.6, 1.7)
    bits.burst(4, G.straw, at.x, at.y, at.z, 0, 1.2, 0.8, 1.2)
    if (b.of === 'flame') bits.burst(4 * big, G.flame, at.x, at.y, at.z, 0, 1, 0.4, 0.8, 0.14)
    else if (b.of === 'stone') bits.burst(3 * big, G.dust, at.x, at.y, at.z, 0, 0.4, 0.6, 0.8, 0.14)
    else if (b.of === 'gale') bits.burst(4 * big, G.wind, at.x, at.y, at.z, hand * 1.4, 0.5, 0.3, 1, 0.2)
    else if (b.burst) bits.burst(9, G.ice, at.x, at.y, at.z, 0, 1.4, 1.2, 1.8)
    if (b.reaction) for (const g of REACT[b.reaction]) bits.burst(14, g, 0, 1.2, 0.12, 0, 1.1, 0.5, 2, 0.28)
  }

  /** `dt` seconds of its own time. */
  update(dt: number, aura: AuraKind | null, frozen: boolean): void {
    const { body, bits, shell, ring, wave } = this
    this.shell.visible = frozen
    if (frozen) {
      // (held fast: it only shudders)
      const keep = Math.exp(-14 * dt)
      this.vLean *= keep
      this.vSide *= keep
      this.vTurn *= keep
      shell.material.opacity = 0.5 + this.flash * 0.3
    }
    // the spring at a step of its own: a slow frame must not throw it over
    const steps = Math.min(16, Math.ceil(dt * 120))
    for (let i = 0; i < steps; i++) {
      const h = dt / steps
      const { omega: w, damping: d, most } = SPRING
      this.vLean += (-this.lean * w * w - 2 * d * w * this.vLean) * h
      this.vSide += (-this.side * w * w - 2 * d * w * this.vSide) * h
      this.vTurn += (-this.turn * 42 - 2.6 * this.vTurn) * h
      this.lean = THREE.MathUtils.clamp(this.lean + this.vLean * h, -most, most)
      this.side = THREE.MathUtils.clamp(this.side + this.vSide * h, -most, most)
      this.turn += this.vTurn * h
    }
    body.rotation.set(-this.lean, this.turn, this.side)

    this.flash = Math.max(0, this.flash - dt * FLASH.fade)
    const look = aura && AURA[aura]
    const ease = dt > 0 ? 1 - Math.exp(-7 * dt) : 1
    const m = body.material
    this.cloth.set(frozen ? 0xb8dcec : look ? look.cloth : 0xffffff)
    m.color.lerp(this.cloth, ease)
    m.roughness += ((frozen ? 0.25 : look ? look.rough : 0.9) - m.roughness) * ease
    m.emissive.copy(this.glow)
    m.emissiveIntensity = this.flash * (this.calm ? 0.2 : 0.5)
    if (look && look.glow > 0 && this.flash < 0.4) {
      m.emissive.set(look.ring)
      m.emissiveIntensity = Math.max(m.emissiveIntensity, look.glow)
    }
    if (frozen) ring.material.color.set(AURA.chilled.ring)
    else if (look) ring.material.color.set(look.ring)
    else ring.material.color.copy(this.rest)
    ring.material.opacity = look || frozen ? 0.95 : 0.4

    this.waveT = Math.min(1, this.waveT + dt / FLASH.ring)
    wave.visible = this.waveT < 1
    wave.scale.setScalar(this.waveSize * (0.25 + 0.75 * (1 - (1 - this.waveT) ** 2)))
    wave.material.opacity = (1 - this.waveT) ** 2 * 0.55

    if (look && !frozen) {
      this.drift += dt
      if (this.drift > look.every) {
        this.drift = 0
        bits.burst(1, look.drift, 0, 1.05, 0.06, 0, 0, 0, 0.25, 0.3)
      }
    }
    bits.update(dt)
  }

  /** What throws a shadow. */
  get solid(): readonly THREE.Object3D[] {
    return [this.foot, this.body]
  }

  /** For checks. */
  info() {
    return { lean: this.lean, turn: this.turn, bits: this.bits.live, shell: this.shell.visible, ring: this.ring.material.color.getHex() }
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const x of [this.foot, this.body, this.shell, this.ring, this.wave]) {
      x.geometry.dispose()
      x.material.dispose()
    }
    this.map.dispose()
    this.bits.dispose()
  }
}
