// The barricade and the drop over the gate as they look. Everything is made once, hung in the gate's own group and worn
// with its materials; it reads the rules' numbers each frame and decides nothing. No lights: the scene's count of lights
// must not change during a fight. Smoke, flame and wind are cards from the game's own pool (`plumes()`), if there is one.
import * as THREE from 'three'
import { plumes } from '../../../game/plumes.ts'
import type { WarGateModule } from '../../city-details/walls-gates-towers/index.ts'
import { clamp, makeRng, type FactionId } from '../../core/index.ts'
import type { GateFrame } from './gateFrame.ts'
import type { PortcullisEvent } from './portcullisGate.ts'
import { pourGeometry, pourMaterial, poolMaterial, pourUniforms, type Liquid, type PourUniforms } from './pourMaterials.ts'
import { DROP, type DropEvent, type RampartDrop } from './rampartDefenseDrop.ts'
import { boulder, chockIron, chockTimber, halfBeam, halfBeamIron, iceChunk, outriggers, Shape, vessel, type Surface } from './shapes.ts'
import { BRACES, type BraceEvent, type BracePiece, type TimberBraces } from './timberBraces.ts'

const UP = new THREE.Vector3(0, 1, 0)
const smooth = (t: number): number => {
  const c = clamp(t, 0, 1)
  return c * c * (3 - 2 * c)
}
const LIQUID: Partial<Record<FactionId, Liquid>> = { flame: 'pitch', tide: 'frost' }
/** The loose pieces a vessel holds: how many, their size, how fast they leave the rim, how long they lie. */
const LOOSE = {
  stone: { each: 4, small: 0.34, large: 0.5, out: 1.4, spread: 1.1, lie: 6 },
  tide: { each: 9, small: 0.13, large: 0.27, out: 1.2, spread: 1.3, lie: 5 },
} as const
/** The curtain runs this long (s), and leaves the lip this fast (m/s). */
const POUR = { time: 0.75, out: 1.5 }
/** How far each vessel turns, and where the horn rests and blows. */
const TIP = 1.95
const HORN = { rest: -0.35, blow: 1.0 }

interface Pose { from: THREE.Vector3; to: THREE.Vector3 }
interface PiecePlan { away: Pose; set: Pose; halves: THREE.InstancedMesh[]; index: number; len: number; rest: { p: THREE.Vector3; q: THREE.Quaternion }[] }
interface Loose { rig: number; at: THREE.Vector3; out: THREE.Vector3; r: number; turn: THREE.Quaternion; axis: THREE.Vector3 }

export class ReinforcementVisuals {
  /** Everything it draws; a child of the gate's group. */
  readonly root = new THREE.Group()
  private readonly frame: GateFrame
  private readonly faction: FactionId
  private readonly own: { dispose(): void }[] = []
  private readonly shadows: boolean
  private readonly plans: PiecePlan[] = []
  private readonly chocks: THREE.InstancedMesh[]
  private readonly ropes: THREE.InstancedMesh
  private readonly rigs: THREE.Group[] = []
  private readonly fills: THREE.Mesh[] = []
  private readonly rigX: number[]
  private readonly rigY: number
  private readonly rigZ: number
  private readonly loose: Loose[] = []
  private readonly looseMesh: THREE.InstancedMesh | null = null
  private readonly pour: THREE.Mesh | null = null
  private readonly pool: THREE.Mesh | null = null
  private readonly u: PourUniforms
  /** Cards owed since the last one. */
  private owed = 0
  private time = 0

  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly q2 = new THREE.Quaternion()
  private readonly p = new THREE.Vector3()
  private readonly a = new THREE.Vector3()
  private readonly b = new THREE.Vector3()
  private readonly s = new THREE.Vector3(1, 1, 1)

  constructor(gate: Pick<WarGateModule, 'group' | 'faction'>, frame: GateFrame, reach: number, shadows = true) {
    this.frame = frame
    this.faction = gate.faction
    this.shadows = shadows
    const { half, back, deck, front, doorTop } = frame
    const rnd = makeRng(83)
    this.root.name = 'gate-reinforcements'
    this.root.position.set(frame.localX, 0, frame.localZ)
    const worn = new Map<string, THREE.Material>()
    gate.group.traverse((o) => {
      if (o instanceof THREE.Mesh && !Array.isArray(o.material)) worn.set(o.material.name, o.material)
    })
    const wear = (s: Surface | 'glow'): THREE.Material => {
      const m = worn.get(`fort-${s}`)
      if (!m) throw new Error(`gate reinforcements: the gate wears no fort-${s}`)
      return m
    }

    // ---------- the barricade ----------
    const barHalf = half + 0.75
    const thick = { bar: [0.3, 0.32], shore: [0.24, 0.26] } as const
    const barZ = back - 0.21
    const [low, high] = [doorTop * 0.25, doorTop * 0.55]
    const head = new THREE.Vector3(0, high - 0.02, barZ - 0.3)
    const foot = new THREE.Vector3(0, 0.12, head.z - high * 0.95)
    const shoreHalf = head.distanceTo(foot) / 2
    const pairOf = (n: number, len: number, [w, d]: readonly [number, number]): THREE.InstancedMesh[] =>
      [this.copies(halfBeam(len, w, d), wear('timber'), n * 2), this.copies(halfBeamIron(len, w, d), wear('iron'), n * 2)]
    const bars = pairOf(2, barHalf, thick.bar)
    const shores = pairOf(4, shoreHalf, thick.shore)
    const hung = [deck - 2.2, deck - 1.7]
    ;[low, high].forEach((y, i) => {
      const line = (h: number): Pose => ({ from: new THREE.Vector3(-barHalf, h, barZ), to: new THREE.Vector3(barHalf, h, barZ) })
      this.plan(line(hung[i]), line(y), bars, i, barHalf, rnd)
    })
    ;[-0.72, 0.72, -0.27, 0.27].forEach((k, i) => {
      const x = k * half
      const side = Math.sign(k) * (half + (i < 2 ? 1.75 : 1.2))
      // put away: stood up against the towers beside the passage
      this.plan(
        { from: new THREE.Vector3(side, 0, back - 1), to: new THREE.Vector3(side, shoreHalf * 2, back - 0.3) },
        { from: new THREE.Vector3(x, foot.y, foot.z), to: new THREE.Vector3(x, head.y, head.z) },
        shores, i, shoreHalf, rnd,
      )
    })
    this.chocks = [this.copies(chockTimber(), wear('timber'), 4), this.copies(chockIron(), wear('iron'), 4)]
    this.ropes = this.copies(new Shape('timber').rod(0.022, 1, [0, -0.5, 0], undefined, 5).done(), wear('timber'), 4)
    // brackets in the jambs, and the arms the bars hang from
    const fixed = new Shape('iron')
    for (const s of [-1, 1]) {
      const x = s * (half + 0.45)
      for (const y of [low, high]) {
        const z0 = barZ - 0.24
        fixed.box(0.14, 0.12, 1, [x, y - 0.23, z0 + 0.5]).box(0.14, 0.44, 0.07, [x, y - 0.07, z0])
      }
      fixed.box(0.1, 0.12, 1.1, [s * half * 0.62, deck + 1.18, barZ + 0.48])
    }
    this.mesh(fixed.done(), wear('iron'))

    // ---------- the rig over the gate ----------
    // the battlements leave gaps `pitch` apart: a beam goes out through the gap on either side of a vessel
    const merlons = Math.round((half * 2) / 1.95)
    const pitch = (half * 2) / merlons
    const skip = Math.floor((merlons - 1) / 4)
    this.rigX = [skip, merlons - 1 - skip].map((i) => -half + (i + 0.5) * pitch)
    this.rigY = deck + 1.42
    this.rigZ = front + 1.75
    const beams = [...new Set(this.rigX.flatMap((x) => [x - pitch / 2, x + pitch / 2]).map((x) => Math.round(x * 1000) / 1000))]
    const out = outriggers(beams, deck, front, this.rigZ)
    this.mesh(out.timber, wear('timber'))
    this.mesh(out.iron, wear('iron'))
    const r = Math.min(0.84, pitch * 0.42)
    const parts = vessel(this.faction, r, pitch)
    const liquid = LIQUID[this.faction]
    this.u = pourUniforms(half + DROP.side, (reach + DROP.under) / 2)
    this.own.push(parts.iron)
    if (parts.timber) this.own.push(parts.timber)
    const surface = liquid && this.keep(new THREE.CircleGeometry(r * 0.83, 24).rotateX(-Math.PI / 2))
    // full of glowing pitch; the frost basin's water is as pale as the gate's own ice
    const inside = liquid && wear(liquid === 'pitch' ? 'glow' : 'cap')
    if (surface) {
      const white = new Uint8Array(surface.attributes.position.count * 4).fill(255)
      surface.setAttribute('color', new THREE.BufferAttribute(white, 4, true))
    }
    for (const x of this.rigX) {
      const g = new THREE.Group()
      g.position.set(x, this.rigY, this.rigZ)
      g.add(this.cast(new THREE.Mesh(parts.iron, wear('iron'))))
      if (parts.timber) g.add(this.cast(new THREE.Mesh(parts.timber, wear('timber'))))
      if (surface && inside) {
        const fill = new THREE.Mesh(surface, inside)
        g.add(fill)
        this.fills.push(fill)
      }
      this.root.add(g)
      this.rigs.push(g)
    }

    // ---------- what falls ----------
    if (this.faction === 'stone' || this.faction === 'tide') {
      const kind = LOOSE[this.faction]
      this.rigX.forEach((x, rig) => {
        for (let i = 0; i < kind.each; i++) {
          const size = kind.small + (kind.large - kind.small) * rnd()
          const a = (i / kind.each) * Math.PI * 2 + rnd()
          const far = r * (this.faction === 'stone' ? 0.42 : 0.25 + rnd() * 0.3)
          this.loose.push({
            rig, r: size,
            at: new THREE.Vector3(x + Math.cos(a) * far, this.faction === 'stone' ? -0.1 + (i % 2) * 0.3 : 0.02 + rnd() * 0.12, Math.sin(a) * far),
            out: new THREE.Vector3((rnd() - 0.5) * 2 * kind.spread, 0, kind.out + (rnd() - 0.5) * kind.spread),
            turn: new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6)),
            axis: new THREE.Vector3(1, 0, (rnd() - 0.5) * 0.8).normalize(),
          })
        }
      })
      this.looseMesh = this.copies(this.faction === 'stone' ? boulder(7) : iceChunk(), wear(this.faction === 'stone' ? 'dressed' : 'cap'), this.loose.length)
    }
    if (liquid) {
      this.pour = new THREE.Mesh(this.keep(pourGeometry(this.rigX)), this.keep(pourMaterial(liquid, this.u, deck + DROP.over, this.rigZ + 0.75, POUR.out, r * 0.62)))
      this.pool = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)), this.keep(poolMaterial(liquid, this.u)))
      this.pool.position.set(0, 0.05, front + (reach - DROP.under) / 2)
      this.pool.receiveShadow = true
      for (const m of [this.pour, this.pool]) {
        // (the shaders move them, so three cannot tell where they are)
        m.frustumCulled = false
        m.visible = false
        this.root.add(m)
      }
    }
    gate.group.add(this.root)
    this.root.updateWorldMatrix(true, true)
  }

  // ---------- building ----------

  private keep<T extends { dispose(): void }>(o: T): T {
    this.own.push(o)
    return o
  }

  private cast<T extends THREE.Mesh>(m: T): T {
    m.castShadow = m.receiveShadow = this.shadows
    return m
  }

  private mesh(g: THREE.BufferGeometry, m: THREE.Material): void {
    this.root.add(this.cast(new THREE.Mesh(this.keep(g), m)))
  }

  private copies(g: THREE.BufferGeometry, m: THREE.Material, n: number): THREE.InstancedMesh {
    const mesh = this.cast(new THREE.InstancedMesh(this.keep(g), m, n))
    mesh.frustumCulled = false
    this.keep(mesh)
    this.root.add(mesh)
    return mesh
  }

  private plan(away: Pose, set: Pose, halves: THREE.InstancedMesh[], index: number, len: number, rnd: () => number): void {
    // where each half comes to lie when it breaks: in the yard, away from the doors
    const mid = set.from.clone().add(set.to).multiplyScalar(0.5)
    const rest = [set.from, set.to].map((end) => {
      const at = end.clone().add(mid).multiplyScalar(0.5)
      const flat = new THREE.Vector3(rnd() - 0.5, 0, -(0.5 + rnd())).normalize()
      if (Math.abs(set.from.x - set.to.x) > 1) flat.set(Math.sign(mid.x - end.x), 0, (rnd() - 0.5) * 0.9).normalize()
      const p = new THREE.Vector3(at.x, 0.16, Math.min(at.z, this.frame.back - 0.6) - 0.4 - rnd() * 1.4)
      return { p: p.addScaledVector(flat, -len / 2), q: new THREE.Quaternion().setFromUnitVectors(UP, flat) }
    })
    this.plans.push({ away, set, halves, index, len, rest })
  }

  // ---------- each frame ----------

  update(dt: number, braces: TimberBraces, drop: Pick<RampartDrop, 'since' | 'spec' | 'fall' | 'lands' | 'readiness'>): void {
    this.time += dt
    this.u.uTime.value = this.time % 1000
    this.drawBraces(braces)
    this.drawDrop(dt, drop)
  }

  private drawBraces(braces: TimberBraces): void {
    const j = braces.sinceBlow / BRACES.jolt
    const jolt = j < 1 ? Math.sin(j * 25) * (1 - j) ** 2 * 0.06 : 0
    braces.pieces.forEach((piece, i) => this.drawPiece(piece, this.plans[i], jolt))
    const dirty = new Set(this.plans.flatMap((p) => p.halves))
    for (const m of [...dirty, ...this.chocks, this.ropes]) m.instanceMatrix.needsUpdate = true
  }

  private drawPiece(piece: BracePiece, plan: PiecePlan, jolt: number): void {
    const { away, set, halves, index, len } = plan
    const bar = piece.kind === 'bar'
    const k = smooth(piece.set)
    // a shore is lifted clear of the ground on its way
    const lift = bar ? 0 : Math.sin(k * Math.PI) * 0.35
    this.a.lerpVectors(away.from, set.from, k)
    this.b.lerpVectors(away.to, set.to, k)
    this.b.sub(this.a).normalize()
    this.a.y += lift
    if (piece.set === 1) this.a.z += jolt
    this.q.setFromUnitVectors(UP, this.b)
    for (const end of [0, 1]) {
      // the far half is the near one turned round
      this.q2.copy(this.q)
      this.p.copy(this.a)
      if (end) {
        this.p.addScaledVector(this.b, len * 2)
        this.q2.multiply(HALF_TURN)
      }
      if (piece.broken >= 0) {
        const { p, q } = plan.rest[end]
        const t = piece.broken
        const time = 0.35 + Math.sqrt(Math.max(0, this.p.y - 0.16) / 4.9)
        const u = Math.min(1, t / time)
        const y = Math.max(0.16, this.p.y + (this.p.y > 1 ? 0.6 * t : 0) - 4.9 * t * t)
        this.p.lerp(p, smooth(u))
        this.p.y = u < 1 ? Math.max(y, 0.16) : 0.16
        this.q2.slerp(q, u * u)
      }
      this.m.compose(this.p, this.q2, this.s.setScalar(1))
      for (const h of halves) h.setMatrixAt(index * 2 + end, this.m)
    }
    if (bar) {
      // two ropes, from the arms over the parapet to wherever the bar is; gone with a broken one
      const top = this.frame.deck + 1.18
      for (const [n, s] of [-1, 1].entries()) {
        const long = piece.broken >= 0 ? 0.6 : Math.max(0.01, top - this.a.y)
        this.m.compose(this.p.set(s * this.frame.half * 0.62 + index * 0.07, top, set.from.z), this.q2.identity(), this.s.set(1, long, 1))
        this.ropes.setMatrixAt(index * 2 + n, this.m)
      }
      return
    }
    // the chock is driven in as the shore arrives, and stays when it breaks
    const in01 = smooth((piece.set - 0.75) * 4)
    this.m.compose(this.p.set(set.from.x, (in01 - 1) * 0.6, set.from.z), this.q2.identity(), this.s.setScalar(in01 > 0 ? 1 : 0))
    for (const c of this.chocks) c.setMatrixAt(index, this.m)
  }

  private drawDrop(dt: number, drop: Pick<RampartDrop, 'since' | 'spec' | 'fall' | 'lands' | 'readiness'>): void {
    const { tip, cooldown, lasts } = drop.spec
    const t = drop.since
    const ready = t === Infinity
    // over at the end of `tip`, held while it empties, wound back; filled again over the last part of the cooldown
    const over = ready ? 0 : t < tip ? smooth(t / tip) ** 1.5 : 1 - smooth((t - tip - 1.3) / 1.8)
    const full = ready ? 1 : t < tip ? 1 : smooth((t - cooldown * 0.7) / (cooldown * 0.25))
    const blow = !ready && t > tip ? Math.exp(-(t - tip) * 5) : 0
    for (const g of this.rigs) {
      g.rotation.x = this.faction === 'gale' ? HORN.rest + (HORN.blow - HORN.rest) * over : TIP * over
      g.position.z = this.rigZ - (this.faction === 'gale' ? blow * 0.3 : 0)
    }
    for (const f of this.fills) {
      f.visible = full > 0.02
      f.position.y = -0.62 + 0.66 * full
      f.scale.setScalar(0.72 + 0.28 * full)
    }
    if (this.looseMesh) this.drawLoose(this.looseMesh, ready ? 0 : t, tip, cooldown, over)
    if (this.pour && this.pool) {
      const air = t - tip
      this.pour.visible = !ready && air > 0 && air - POUR.time < drop.fall
      this.u.uHead.value = Math.min(air, drop.fall + 0.05)
      this.u.uTail.value = Math.max(0, air - POUR.time)
      const lain = t - drop.lands
      const stays = lasts?.time ?? 0
      this.pool.visible = !ready && lain > 0 && lain < stays + 6
      this.u.uPool.value.set(smooth(lain / 0.7), clamp(1 - (lain - stays + 0.8) / 1.6, 0, 1), clamp((stays + 6 - lain) / 4.5, 0, 1))
    }
    this.cards(dt, drop, ready)
  }

  private drawLoose(mesh: THREE.InstancedMesh, t: number, tip: number, cooldown: number, over: number): void {
    const kind = LOOSE[this.faction as 'stone' | 'tide']
    const g = DROP.gravity
    // new ones come up during the last part of the cooldown, once those on the ground are gone
    const fresh = smooth((t - cooldown * 0.75) / (cooldown * 0.2))
    this.loose.forEach((o, i) => {
      const air = t - tip
      let size = o.r
      this.q.copy(o.turn)
      if (air < 0 || fresh > 0) {
        // in the vessel, turning over with it
        const a = TIP * (fresh > 0 ? 0 : over)
        this.p.set(o.at.x, this.rigY + o.at.y * Math.cos(a) - o.at.z * Math.sin(a), this.rigZ + o.at.y * Math.sin(a) + o.at.z * Math.cos(a))
        this.q.premultiply(this.q2.setFromAxisAngle(X, a))
        if (fresh > 0) size *= fresh
      } else {
        const y0 = this.frame.deck + DROP.over
        const down = Math.sqrt((2 * (y0 - o.r)) / g)
        const hop = 2.2 * (0.6 + o.r)
        const hopTime = (2 * hop) / g
        let y = o.r * 0.8
        let along: number
        if (air < down) {
          y = Math.max(y, y0 - 0.5 * g * air * air)
          along = air
        } else {
          const s = air - down
          if (s < hopTime) y += hop * s - 0.5 * g * s * s
          along = down + (1 - Math.exp(-2.4 * s)) / 1.6
        }
        this.p.set(o.at.x + o.out.x * along, y, this.rigZ + 0.8 + o.at.z * 0.3 + o.out.z * along)
        this.q.premultiply(this.q2.setFromAxisAngle(o.axis, (along * o.out.z) / o.r))
        // sinks into the ground at the end
        const gone = smooth((air - down - kind.lie) / 1.5)
        this.p.y -= gone * o.r * 2
        if (gone >= 1) size = 0
      }
      mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s.setScalar(size)))
    })
    mesh.instanceMatrix.needsUpdate = true
  }

  // ---------- smoke, flame, wind ----------

  /** A place in the gate's frame, in the world; the ground's height there comes back as `floor`. */
  private spot(x: number, y: number, z: number): { x: number; y: number; z: number; floor: number } {
    this.p.set(x, 0, z).applyMatrix4(this.root.matrixWorld)
    return { x: this.p.x, y: this.p.y + y, z: this.p.z, floor: this.p.y }
  }

  /** The same for a speed. */
  private way(x: number, y: number, z: number): [number, number, number] {
    this.a.set(x, y, z).transformDirection(this.root.matrixWorld).multiplyScalar(Math.hypot(x, y, z))
    return [this.a.x, this.a.y, this.a.z]
  }

  private puff(n: number, y: number, z: number, speed: number, size: number, hex: number, strength = 0.5): void {
    const pool = plumes()
    if (!pool) return
    for (let i = pool.count(n); i > 0; i--) {
      const s = this.spot((Math.random() * 2 - 1) * this.frame.half, y, z)
      const side = Math.random() < 0.5 ? -1 : 1
      const [vx, vy, vz] = this.way((Math.random() - 0.5) * speed, 0.3 + Math.random() * 0.5, side * speed * (0.4 + Math.random() * 0.6))
      pool.smoke(s.x, s.y, s.z, vx, vy, vz, 0.9 + Math.random() * 0.8, size * (0.7 + Math.random() * 0.6), s.floor, hex, strength, 0.15)
    }
  }

  private cards(dt: number, drop: Pick<RampartDrop, 'since' | 'spec' | 'fall' | 'lands'>, ready: boolean): void {
    const pool = plumes()
    if (!pool || (this.faction !== 'flame' && this.faction !== 'tide')) return
    const lain = drop.since - drop.lands
    const lying = !ready && lain > 0.1 && lain < (drop.spec.lasts?.time ?? 0)
    this.owed += dt * (lying ? (this.faction === 'flame' ? 34 : 9) : ready ? 2.5 : 0)
    for (; this.owed >= 1; this.owed--) {
      if (Math.random() >= pool.count(1)) continue
      if (!lying) {
        // hot pitch smokes in its cauldron, the frost spills over its rim
        const s = this.spot(this.rigX[Math.random() < 0.5 ? 0 : 1] + (Math.random() - 0.5) * 0.8, this.rigY + 0.25, this.rigZ)
        if (this.faction === 'flame') pool.smoke(s.x, s.y, s.z, 0, 0.7, 0, 1.6, 0.6, s.floor, 0x3a332e, 0.35)
        else pool.smoke(s.x, s.y, s.z, 0, -0.5, 0, 1.4, 0.6, s.floor, 0xe6f2f8, 0.3, -0.4)
        continue
      }
      const deep = this.u.uSize.value.y * 0.85
      const s = this.spot((Math.random() * 2 - 1) * this.frame.half * 0.92, 0.05, this.pool!.position.z + (Math.random() * 2 - 1) * deep)
      if (this.faction === 'tide') pool.smoke(s.x, s.y + 0.2, s.z, 0, 0.2, 0, 1.6, 1.1, s.floor, 0xe6f2f8, 0.3, 0.05)
      else if (Math.random() < 0.8) pool.flame(s.x, s.y, s.z, 0, 0.7 + Math.random() * 0.8, 0, 0.45 + Math.random() * 0.35, 0.45 + Math.random() * 0.45, s.floor)
      else pool.smoke(s.x, s.y + 0.9, s.z, 0, 1.2, 0, 1.5, 1, s.floor, 0x2c2723, 0.4)
    }
  }

  /** What happened, from any of the three rule sets. */
  event(e: PortcullisEvent | BraceEvent | DropEvent): void {
    const pool = plumes()
    if (!pool) return
    const { front, back, half } = this.frame
    const gz = front - 0.75
    switch (e.type) {
      case 'slammed': return this.puff(16, 0.15, gz, 2.6, 1, 0x9a8f7e)
      // dust shaken out of the slot it hangs in
      case 'clank': return this.puff(1.5, this.frame.doorTop, gz, 0.3, 0.45, 0x9a8f7e, 0.35)
      case 'snapped': return this.puff(4, 0.8, back - 1, 1.2, 0.7, 0xa98f6c)
      case 'poured':
        if (this.faction === 'gale') {
          for (const x of this.rigX) {
            for (let i = pool.count(22); i > 0; i--) {
              const s = this.spot(x + (Math.random() - 0.5) * 0.9, this.rigY - 0.8, this.rigZ + 0.7)
              const [vx, vy, vz] = this.way((Math.random() - 0.5) * 12, -26 - Math.random() * 14, 3 + Math.random() * 16)
              pool.wisp(s.x, s.y, s.z, vx, vy, vz, 0.3 + Math.random() * 0.15, 0.5 + Math.random() * 0.4, s.floor, 6, 0xeaf4f6, 0.7)
            }
          }
        }
        return
      case 'landed': {
        if (this.faction === 'gale') {
          for (const x of [-half * 0.55, half * 0.55]) {
            const s = this.spot(x, 0, front + 2.4)
            pool.gust(s.x, s.z, s.floor, 1.5)
          }
          return this.puff(12, 0.3, front + 3, 7, 1.5, 0xc8bda6)
        }
        if (this.faction === 'flame') {
          for (const x of this.rigX) {
            const s = this.spot(x, 0.6, front + 2.8)
            pool.fireball(s.x, s.y, s.z, s.floor, 1, true)
          }
          return
        }
        return this.puff(20, 0.3, front + 2.6, 4.5, 1.5, this.faction === 'tide' ? 0xe6f2f8 : 0x9a8f7e, 0.6)
      }
    }
  }

  dispose(): void {
    this.root.removeFromParent()
    // the materials are the gate's, but for the pour's and the pool's
    for (const o of this.own.splice(0)) o.dispose()
  }
}

const X = new THREE.Vector3(1, 0, 0)
const HALF_TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI)
