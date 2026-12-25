// The faction's bird on its perch: looks about, turns to whoever comes near, starts when the bell goes, and leans into a
// hand. Five meshes of one material.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp, clamp01, smooth, wrap } from '../../game/motion-math.ts'
import { makeRng, type FactionId } from '../../bases/core/index.ts'

interface Plumage {
  /** back, breast, wing, the wing's and tail's tips, beak, legs, eye */
  back: number; breast: number; wing: number; tip: number; beak: number; legs: number; eye: number
  /** the beak's length and thickness; the tail's length and width; the wings' length (m); how stout it is */
  bill: readonly [number, number]
  tail: readonly [number, number]
  span: number
  stout: number
  hooked?: boolean
  forked?: boolean
}

/** Crow, gull, hawk and swift: the birds that circle over the same cities. */
const LOOK: Readonly<Record<FactionId, Plumage>> = {
  flame: { back: 0x2b2730, breast: 0x3a3238, wing: 0x211d27, tip: 0xc2401c, beak: 0x1d1a1c, legs: 0x2a2526, eye: 0xff9a4a, bill: [0.085, 0.024], tail: [0.17, 0.07], span: 0.25, stout: 1 },
  tide: { back: 0xf1f4f6, breast: 0xffffff, wing: 0x8fa6b8, tip: 0x2c3a47, beak: 0xe9a93a, legs: 0xe0905a, eye: 0x20262c, bill: [0.085, 0.019], tail: [0.12, 0.07], span: 0.27, stout: 1.02 },
  stone: { back: 0x6e4a2e, breast: 0xe6d2ac, wing: 0x59391f, tip: 0x2d1d12, beak: 0x3a3634, legs: 0xd9a93e, eye: 0xf0b53c, bill: [0.05, 0.024], tail: [0.17, 0.08], span: 0.26, stout: 1.1, hooked: true },
  gale: { back: 0x2f8f94, breast: 0xf4e7cd, wing: 0x1f6d78, tip: 0xe6bd72, beak: 0x3b3431, legs: 0x8a5e48, eye: 0x1c1a1a, bill: [0.045, 0.016], tail: [0.2, 0.05], span: 0.3, stout: 0.92, forked: true },
}
/** All of it is made this much larger than life: it is seen from behind somebody's back. */
const SCALE = 1.3
/** The top of its back over the perch, where a hand lies (m). */
export const BACK = 0.34 * SCALE

type Paint = (x: number, y: number, z: number) => THREE.Color
const C = new THREE.Color()

function painted(g: THREE.BufferGeometry, paint: Paint): THREE.BufferGeometry {
  const made = g.index ? g.toNonIndexed() : g
  if (made !== g) g.dispose()
  const p = made.attributes.position
  const colors = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) paint(p.getX(i), p.getY(i), p.getZ(i)).toArray(colors, i * 3)
  made.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return made
}
const plain = (hex: number): Paint => () => C.set(hex)

/** A ball drawn out: half sizes, and how much narrower it is toward -z. */
function egg(x: number, y: number, z: number, narrow: number, fine = 14): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, fine, Math.round(fine * 0.75))
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const k = 1 - narrow * clamp01(-p.getZ(i))
    p.setXYZ(i, p.getX(i) * x * k, p.getY(i) * y * k, p.getZ(i) * z)
  }
  g.computeVertexNormals()
  return g
}

function join(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(list)
  if (!g) throw new Error('these feathers do not go together')
  for (const old of list) old.dispose()
  return g
}

function shapes(l: Plumage): Record<'body' | 'head' | 'wing' | 'tail' | 'lids', THREE.BufferGeometry> {
  const mix = new THREE.Color()
  const blend = (a: number, b: number, k: number): THREE.Color => C.set(a).lerp(mix.set(b), k)
  const s = l.stout
  // the breast is paler than the back; a hawk's is barred
  const coat: Paint = (_x, y, z) => blend(l.back, l.breast, smooth(clamp01((z * 0.9 - y * 1.6 + 0.045) / 0.11)) * (l.hooked && Math.sin((y - z) * 130) > 0.45 ? 0.45 : 1))
  const body = painted(egg(0.098 * s, 0.104 * s, 0.175, 0.62), coat).rotateX(-0.55).translate(0, 0.185, 0)
  const legs: THREE.BufferGeometry[] = []
  for (const x of [-0.04, 0.04]) {
    legs.push(painted(egg(0.03, 0.045, 0.03, 0, 8), plain(l.breast)).translate(x, 0.095, 0.012))
    legs.push(painted(new THREE.CylinderGeometry(0.0085, 0.0085, 0.075, 6), plain(l.legs)).translate(x, 0.038, 0.012))
    for (const a of [-0.45, 0, 0.45, Math.PI]) legs.push(painted(new THREE.CylinderGeometry(0.004, 0.008, 0.05, 5).rotateX(Math.PI / 2).translate(0, 0.006, 0.026).rotateY(a), plain(l.legs)).translate(x, 0, 0.012))
  }
  const r = 0.068
  const [long, thick] = l.bill
  const head: THREE.BufferGeometry[] = [
    painted(egg(r, r * 0.98, r * 1.12, 0.1), (_x, y, z) => blend(l.back, l.breast, smooth(clamp01((z * 0.35 - y + 0.004) / 0.03)))).translate(0, 0.045, 0.018),
    // (into the neck)
    painted(egg(0.058 * s, 0.075, 0.06 * s, 0, 12), (_x, _y, z) => blend(l.back, l.breast, smooth(clamp01((z + 0.012) / 0.04)))).translate(0, -0.006, 0),
    painted(new THREE.ConeGeometry(thick, long, 8).rotateX(Math.PI / 2 + (l.hooked ? 0.35 : 0.08)), plain(l.beak)).translate(0, 0.034, 0.082 + long / 2),
  ]
  if (l.hooked) head.push(painted(new THREE.ConeGeometry(0.011, 0.034, 6).rotateX(Math.PI), plain(l.beak)).translate(0, 0.012, 0.128))
  for (const x of [-1, 1]) {
    head.push(painted(new THREE.SphereGeometry(0.0165, 10, 8), plain(l.eye)).translate(x * 0.05, 0.058, 0.056))
    head.push(painted(new THREE.SphereGeometry(0.0105, 8, 6), plain(0x0c0a0a)).translate(x * 0.0575, 0.059, 0.0625))
    head.push(painted(new THREE.SphereGeometry(0.0038, 6, 4), plain(0xffffff)).translate(x * 0.063, 0.065, 0.069))
  }
  const lids = join([-1, 1].map((x) => painted(new THREE.SphereGeometry(0.0195, 10, 8), plain(l.back)).translate(x * 0.05, 0.058, 0.056)))
  // the left wing, folded along the body from its shoulder (the origin) back; the right one is its mirror
  const feathers: THREE.BufferGeometry[] = []
  const row = (n: number, from: number, to: number, down: number, out: number, wide: number, tip: number): void => {
    for (let i = 0; i < n; i++) {
      const k = n > 1 ? i / (n - 1) : 0
      const len = from + (to - from) * k
      feathers.push(painted(egg(0.007, wide, len / 2, 0.55, 8), (_x, _y, z) => blend(l.wing, l.tip, smooth(clamp01((-z / len + 0.5 - (1 - tip)) / 0.16)))).translate(out - i * 0.0035, -down * k, -len / 2 + 0.02))
    }
  }
  feathers.push(painted(egg(0.022, 0.056, 0.082, 0.3, 10), (_x, y) => blend(l.wing, l.back, clamp01(y * 9 + 0.4))).translate(0.002, -0.028, -0.035))
  row(4, l.span * 0.95, l.span * 0.52, 0.075, 0.012, 0.021, 0.3)
  row(3, l.span * 0.55, l.span * 0.4, 0.055, 0.024, 0.021, 0.12)
  const tail: THREE.BufferGeometry[] = []
  const [reach, spread] = l.tail
  for (let i = -2; i <= 2; i++) {
    const len = reach * (l.forked ? 0.62 + Math.abs(i) * 0.19 : 1 - Math.abs(i) * 0.07)
    tail.push(painted(egg(spread * 0.27, 0.006, len / 2, 0.15, 8), (_x, _y, z) => blend(l.back, l.tip, smooth(clamp01((-z / len + 0.2) / 0.25)))).translate(0, -Math.abs(i) * 0.002, -len / 2).rotateY(-i * (spread / reach) * 0.42))
  }
  return { body: join([body, ...legs]), head: join(head), wing: join(feathers), tail: join(tail), lids }
}

export class Bird {
  readonly group = new THREE.Group()
  readonly material: THREE.MeshStandardMaterial
  /** how close its eyes are shut, and how far it leans into a hand (for checks) */
  shut = 0
  private readonly own: THREE.BufferGeometry[]
  private readonly trunk = new THREE.Group()
  private readonly head = new THREE.Group()
  private readonly tail = new THREE.Group()
  private readonly lids: THREE.Mesh
  private readonly wings: THREE.Group[] = []
  private readonly rnd = makeRng(911)
  private readonly calm: boolean
  private time = 0
  private home: number
  /** the head: where it looks, and when it looks elsewhere */
  private look = { yaw: 0, pitch: 0, tilt: 0, left: 1 }
  private at = { yaw: 0, pitch: 0, tilt: 0 }
  private blink = 2
  private hop = 1
  private flap = 0
  private pet = 0

  constructor(faction: FactionId, yaw: number, calm: boolean) {
    const g = shapes(LOOK[faction])
    this.own = Object.values(g)
    this.calm = calm
    this.home = yaw
    this.material = new THREE.MeshStandardMaterial({ name: 'ambient-bird', vertexColors: true, roughness: 0.72, metalness: 0, side: THREE.DoubleSide })
    const mesh = (shape: THREE.BufferGeometry, parent: THREE.Object3D, name: string): THREE.Mesh => {
      const m = new THREE.Mesh(shape, this.material)
      m.name = `bird-${name}`
      m.castShadow = m.receiveShadow = true
      parent.add(m)
      return m
    }
    this.group.name = 'ambient-bird'
    this.group.rotation.y = yaw
    this.group.scale.setScalar(SCALE)
    this.group.add(this.trunk)
    mesh(g.body, this.trunk, 'body')
    this.head.position.set(0, 0.292, 0.088)
    mesh(g.head, this.head, 'head')
    this.lids = mesh(g.lids, this.head, 'lids')
    this.lids.visible = false
    this.tail.position.set(0, 0.115, -0.125)
    mesh(g.tail, this.tail, 'tail')
    this.trunk.add(this.head, this.tail)
    for (const s of [1, -1]) {
      const wing = new THREE.Group()
      wing.position.set(s * 0.083, 0.245, 0.055)
      wing.scale.x = s
      mesh(g.wing, wing, s > 0 ? 'wing-l' : 'wing-r')
      this.wings.push(wing)
      this.trunk.add(wing)
    }
    this.update(0, null, 0)
  }

  /** Something sudden: up with a beat of the wings. */
  startle(): void {
    this.hop = 0
    this.flap = this.calm ? 0 : 0.7
    this.look.left = 0
  }

  /** `near`: the player, against the bird's own place, or null; `stroked`: a hand is on it, 0..1. */
  update(dt: number, near: { x: number; z: number } | null, stroked: number, along = 0): void {
    this.time += dt
    const { group, trunk, head, tail, rnd, look, at, calm, time } = this
    this.pet += (stroked - this.pet) * Math.min(1, dt * 6)
    const { pet } = this
    const d = near ? Math.hypot(near.x, near.z) : Infinity
    // it turns on its perch only when somebody is really off to one side, with a hop
    const to = near && d < 5 ? Math.atan2(near.x, near.z) : this.home
    const off = wrap(to - group.rotation.y)
    if (Math.abs(off) > 0.6 && this.hop >= 1 && pet < 0.2) this.hop = 0
    if (this.hop < 1) {
      this.hop = Math.min(1, this.hop + dt / 0.34)
      group.rotation.y += off * Math.min(1, dt * 12)
    }
    trunk.position.y = Math.sin(this.hop * Math.PI) * (calm ? 0.02 : 0.07) * (this.hop < 1 ? 1 : 0)

    look.left -= dt
    if (look.left <= 0) {
      const seen = near && d < 6 && rnd() < 0.7
      look.yaw = seen ? clamp(wrap(Math.atan2(near!.x, near!.z) - group.rotation.y), -1.4, 1.4) : (rnd() - 0.5) * 2.2
      look.pitch = seen ? -0.24 * clamp01(2 / Math.max(d, 1)) : (rnd() - 0.6) * 0.4
      look.tilt = (rnd() - 0.5) * (seen ? 0.7 : 0.25)
      look.left = 0.7 + rnd() * 2.2
    }
    // quick, as birds do it, and softly under a hand
    const k = 1 - Math.exp(-dt * (pet > 0.3 ? 7 : 20))
    at.yaw += ((pet > 0.3 ? 0.15 : look.yaw) - at.yaw) * k
    at.pitch += ((pet > 0.3 ? 0.18 + along * 0.12 : look.pitch) - at.pitch) * k
    at.tilt += ((pet > 0.3 ? 0.3 : look.tilt) - at.tilt) * k
    head.rotation.set(at.pitch, at.yaw, at.tilt)

    this.blink -= dt
    if (this.blink < -0.12) this.blink = 1.5 + rnd() * 3
    this.shut = pet > 0.45 || this.blink < 0 ? 1 : 0
    this.lids.visible = this.shut > 0

    const breath = Math.sin(time * 2.6) * 0.012
    // under the hand it sinks a little and fluffs up
    trunk.scale.set(1 + breath + pet * 0.07, 1 - pet * 0.05 + breath * 0.5, 1 + pet * 0.02)
    trunk.rotation.set(pet * 0.1, 0, pet * 0.09 * Math.sin(time * 3))
    tail.rotation.set(-0.42 + Math.sin(time * 1.3) * 0.05 - pet * 0.12, pet * Math.sin(time * 17) * (calm ? 0.05 : 0.2), 0)
    this.flap = Math.max(0, this.flap - dt)
    const open = smooth(clamp01(this.flap / 0.22))
    const beat = Math.sin(time * 34)
    for (const [i, w] of this.wings.entries()) {
      const s = i ? -1 : 1
      // folded, it lies on the slope of the back; beating, it is out to the side
      w.rotation.set(-0.5 + open * 0.4, s * (0.06 + open * -1.2), s * (0.12 + open * (0.35 + beat * 0.7)))
    }
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const g of this.own) g.dispose()
    this.material.dispose()
  }
}
