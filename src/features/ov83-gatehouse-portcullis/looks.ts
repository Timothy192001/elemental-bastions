// The portcullis as it is seen: two leaves of iron on one chain, one before the doors and one behind them, in a timber gantry
// over the gate; four chains, a winch in the yard, and the pikes of whoever holds the gateway. Five draw calls, no light,
// everything made once before the siege is first drawn; a frame only moves what is there.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FACTION_COLORS, makeRng, type FactionId } from '../../bases/core/index.ts'
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { HOLD, IRON, WINCH, stageOf, type Beat, type Iron, type Stage } from './rules.ts'

type Ground = (x: number, z: number) => number
/** The pool every billow of dust is made of (`src/game/plumes.ts`), as far as this needs it. */
export interface Dust {
  count(n: number): number
  smoke(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, floor: number, hex?: number, strength?: number, lift?: number): void
}
/** What is drawn, as far as this needs it (`Portcullis` fits). */
export interface Shown {
  readonly iron: Iron
  readonly fallen: boolean
  readonly pikes: readonly { x: number; z: number; out: number }[]
  readonly pikesN: number
}

const STEEL = 0x596068
const WORN = 0x8d949b
const RUST = 0x6d4a35
const WOOD = 0x5a4128
const HEMP = 0x8a744e
/** Where the two leaves hang (m in from the wall's face), and half their widths: the inner one hangs between the towers. */
const LEAVES = [{ z: 0.42, half: 4.95 }, { z: 3.35, half: 4.4 }] as const
/** Height of the gantry's beam, and of the drum on it. */
const BEAM = 10.35
/** Seconds it swings and shakes after a blow; seconds the wreck takes to fall. */
const SHAKE = 0.45
const TOPPLE = 0.9
const DUST = 0x9a8a72
/** How far it can be pushed in (m) before it lies against the doors. */
const DEEP = 0.36

// ---- shapes ----

class Shape {
  private readonly parts: THREE.BufferGeometry[] = []

  put(g: THREE.BufferGeometry, hex: number, shade = 1): this {
    const flat = g.index ? g.toNonIndexed() : g
    if (flat !== g) g.dispose()
    flat.deleteAttribute('uv')
    const c = new THREE.Color(hex).multiplyScalar(shade)
    const n = flat.getAttribute('position').count
    const rgb = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) rgb.set([c.r, c.g, c.b], i * 3)
    flat.setAttribute('color', new THREE.BufferAttribute(rgb, 3))
    this.parts.push(flat)
    return this
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, hex: number, shade = 1, rz = 0): this {
    return this.put(new THREE.BoxGeometry(w, h, d).rotateZ(rz).translate(x, y, z), hex, shade)
  }

  done(): THREE.BufferGeometry {
    const all = mergeGeometries(this.parts)!
    for (const g of this.parts) g.dispose()
    return all
  }
}

/** Where a ram has been: the middle of it on the leaf (m), how wide, and how far it is pushed in. */
interface Dent { x: number; y: number; r: number; by: number }
const DENTS: Readonly<Record<Stage, readonly Dent[]>> = {
  0: [],
  1: [{ x: -0.6, y: 1.5, r: 1.3, by: 0.3 }, { x: 2.3, y: 2.3, r: 0.8, by: 0.16 }],
  2: [{ x: -0.7, y: 1.5, r: 1.7, by: 0.62 }, { x: 2.4, y: 2.2, r: 1.2, by: 0.42 }, { x: -3.2, y: 2.7, r: 0.9, by: 0.26 }],
  3: [{ x: -0.7, y: 1.7, r: 2.3, by: 1.05 }, { x: 2.5, y: 2.3, r: 1.6, by: 0.75 }, { x: -3.2, y: 2.9, r: 1.2, by: 0.5 }],
}
/** What is torn out of it, by stage: places on the leaf and how wide. */
const GAPS: Readonly<Record<Stage, readonly { x: number; y: number; r: number }[]>> = {
  0: [], 1: [], 2: [{ x: -0.4, y: 1.3, r: 0.62 }], 3: [{ x: -0.5, y: 1.4, r: 1.5 }, { x: 2.6, y: 2.2, r: 0.85 }],
}

/** One leaf, 10 m wide and `IRON.tall` high with its feet at y = 0: bars, bands, rivets and points, as beaten as `stage` says. */
export function leafShape(stage: Stage): THREE.BufferGeometry {
  const g = new Shape()
  const rng = makeRng(83 + stage)
  const H = IRON.tall
  const half = LEAVES[0].half
  const bars = 11
  const step = 0.44
  const torn = (x: number, y: number): boolean => GAPS[stage].some((q) => Math.hypot(x - q.x, y - q.y) < q.r)
  for (let i = 0; i < bars; i++) {
    const x = -half + 0.12 + (i * (2 * half - 0.24)) / (bars - 1)
    // (short pieces one on the other, so that a bar can give in the middle)
    for (let y = 0.42; y < H - 0.05; y += step) if (!torn(x, y + step / 2)) g.box(0.13, step + 0.02, 0.13, x, y + step / 2, 0, STEEL, 0.9 + 0.2 * rng())
    if (!torn(x, 0.2)) g.put(new THREE.ConeGeometry(0.11, 0.46, 4).rotateX(Math.PI).rotateY(Math.PI / 4).translate(x, 0.22, 0), WORN, 1)
  }
  for (const y of [0.62, 1.62, 2.62, 3.62, 4.62]) for (let i = 0; i + 1 < bars * 2 - 1; i++) {
    const w = (2 * half) / (bars * 2 - 2)
    const x = -half + w * (i + 0.5)
    if (torn(x, y)) continue
    g.box(w + 0.02, 0.17, 0.09, x, y, -0.08, STEEL, 0.8 + 0.15 * rng())
    if (i % 2 === 0) g.box(0.09, 0.09, 0.07, x - w / 2 + 0.06, y, -0.15, WORN, 0.95)
  }
  // the head beam the chains hold
  g.box(2 * half, 0.26, 0.24, 0, H - 0.1, 0, RUST, 0.8)
  const all = g.done()
  beat(all, stage)
  all.computeVertexNormals()
  return all
}

/** Pushes the dents in, and shows bare metal and rust where the iron has given. */
function beat(g: THREE.BufferGeometry, stage: Stage): void {
  const at = g.getAttribute('position')
  const col = g.getAttribute('color')
  const bright = new THREE.Color(0xb9bfc4)
  const rust = new THREE.Color(RUST)
  const c = new THREE.Color()
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i)
    const y = at.getY(i)
    let by = 0
    let pull = 0
    for (const d of DENTS[stage]) {
      const k = Math.exp(-((x - d.x) ** 2 + (y - d.y) ** 2) / (d.r * d.r))
      by += d.by * k
      pull += (d.x - x) * k * 0.16 * stage
    }
    // (what is pushed in comes a little nearer together, and hangs lower; the doors are close behind and stop it)
    let z = at.getZ(i) + DEEP * (1 - Math.exp(-by / DEEP))
    // (round a hole the torn ends are splayed out again, towards who stands before it)
    for (const q of GAPS[stage]) {
      const k = Math.exp(-(((Math.hypot(x - q.x, y - q.y) - q.r) / 0.42) ** 2))
      z -= k * (0.2 + 0.22 * stage) * (0.5 + 0.5 * Math.sin(x * 9 + y * 5))
    }
    at.setXYZ(i, x + pull, y - by * 0.14, z)
    if (by < 0.05) continue
    const k = Math.min(1, by / 0.7)
    c.fromBufferAttribute(col as THREE.BufferAttribute, i).lerp(i % 5 < 2 ? rust : bright, 0.2 + 0.4 * k)
    col.setXYZ(i, c.r, c.g, c.b)
  }
}

/** The gantry over the gate, its guides in the gateway, and the winch's stand in the yard. World places, but for the ground's height. */
function gantryShape(faction: FactionId): THREE.BufferGeometry {
  const g = new Shape()
  const { main, accent } = FACTION_COLORS[faction]
  const [front, back] = LEAVES
  const z0 = FACE + front.z
  const z1 = FACE + back.z
  for (const s of [-1, 1]) {
    // posts on the wall before, guides from the ground up behind: the leaf runs in them
    g.box(0.36, BEAM - 6.6, 0.4, s * 5.25, (BEAM + 6.6) / 2, z0, WOOD)
    g.box(0.3, BEAM, 0.44, s * (back.half + 0.1), BEAM / 2, z1 + 0.05, WOOD, 0.9)
    g.box(0.12, 5.3, 0.5, s * (front.half + 0.02), 2.6, z0, STEEL, 0.7)
    g.box(0.3, 0.3, z1 - z0 + 0.9, s * 5.05, BEAM - 0.32, (z0 + z1) / 2, WOOD, 1.1)
    // a brace to each side
    g.box(0.18, 2.1, 0.18, s * 4.55, BEAM - 0.95, z0, WOOD, 0.85, s * -0.78)
    g.box(0.18, 1.9, 0.18, s * 3.75, BEAM - 0.9, z1 + 0.05, WOOD, 0.85, s * -0.78)
    // the side's colours, hung from the beam's ends
    g.box(0.66, 1.5, 0.05, s * 3.1, BEAM - 1.05, z0 - 0.3, main, 0.95).box(0.66, 0.16, 0.06, s * 3.1, BEAM - 1.82, z0 - 0.3, accent, 0.8)
  }
  for (const z of [z0, z1 + 0.05]) g.box(11, 0.42, 0.42, 0, BEAM, z, WOOD, 1.05)
  // a drum across, and the sheaves the chains run over
  g.put(new THREE.CylinderGeometry(0.24, 0.24, 7.4, 10).rotateZ(Math.PI / 2).translate(0, BEAM + 0.42, (z0 + z1) / 2), WOOD, 0.8)
  for (const x of [-2.6, 2.6]) {
    for (const z of [z0, z1]) g.put(new THREE.CylinderGeometry(0.3, 0.3, 0.16, 10).rotateZ(Math.PI / 2).translate(x, BEAM + 0.34, z), STEEL, 0.9)
    g.put(new THREE.CylinderGeometry(0.33, 0.33, 0.5, 10).rotateZ(Math.PI / 2).translate(x, BEAM + 0.42, (z0 + z1) / 2), HEMP)
    g.box(0.07, 0.07, z1 - z0, x, BEAM + 0.62, (z0 + z1) / 2, STEEL, 0.7)
  }
  // the winch's stand: two cheeks, a foot, and the rope that goes up the guide
  const { x } = WINCH
  const z = FACE + WINCH.behind
  for (const s of [-1, 1]) {
    g.box(0.14, 1.35, 0.16, x + s * 0.42, 0.62, z - 0.22, WOOD, 1, 0).box(0.14, 1.35, 0.16, x + s * 0.42, 0.62, z + 0.22, WOOD, 0.92)
    g.box(0.18, 0.14, 1.15, x + s * 0.42, 0.06, z, WOOD, 0.8).box(0.16, 0.2, 0.62, x + s * 0.42, 1.2, z, STEEL, 0.9)
  }
  g.box(1.0, 0.12, 0.14, x, 0.12, z + 0.45, WOOD, 0.85)
  const run = Math.hypot(z - z1, BEAM - 1.2)
  g.put(new THREE.BoxGeometry(0.06, run, 0.06).rotateX(Math.atan2(z - z1, BEAM - 1.2)).translate(x, (BEAM + 1.2) / 2, (z + z1) / 2), HEMP, 0.8)
  return g.done()
}

/** The winch's drum with its four spokes a side, about its own axle (x). */
function wheelShape(accent: number): THREE.BufferGeometry {
  const g = new Shape()
  g.put(new THREE.CylinderGeometry(0.2, 0.2, 0.72, 10).rotateZ(Math.PI / 2), HEMP)
  for (const s of [-1, 1]) {
    g.put(new THREE.CylinderGeometry(0.28, 0.28, 0.06, 10).rotateZ(Math.PI / 2).translate(s * 0.33, 0, 0), STEEL)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      g.put(new THREE.BoxGeometry(0.07, 0.74, 0.07).translate(0, 0.37, 0).rotateX(a).translate(s * 0.6, 0, 0), WOOD, 1.25)
      g.put(new THREE.BoxGeometry(0.1, 0.12, 0.1).translate(0, 0.76, 0).rotateX(a).translate(s * 0.6, 0, 0), accent, 0.85)
    }
  }
  return g.done()
}

/** Its butt at the origin, its point `PIKE` m along -z. */
const PIKE = 4.7
function pikeShape(): THREE.BufferGeometry {
  const g = new Shape()
  g.put(new THREE.CylinderGeometry(0.03, 0.038, PIKE - 0.5, 6).rotateX(Math.PI / 2).translate(0, 0, -(PIKE - 0.5) / 2), WOOD, 1.35)
  g.put(new THREE.ConeGeometry(0.075, 0.5, 4).rotateX(-Math.PI / 2).translate(0, 0, -PIKE + 0.25), WORN, 1.15)
  return g.box(0.22, 0.05, 0.05, 0, 0, -PIKE + 0.56, STEEL).done()
}

// ---- the lot ----

export class PortcullisLooks {
  readonly group = new THREE.Group()
  private readonly of: Shown
  private readonly ground: Ground
  private readonly dust: () => Dust | null
  private readonly shapes: readonly THREE.BufferGeometry[]
  private readonly leaf: THREE.InstancedMesh
  private readonly frame: THREE.Mesh
  private readonly chains: THREE.InstancedMesh
  private readonly wheel: THREE.Mesh
  private readonly pikes: THREE.InstancedMesh
  private readonly mats: readonly THREE.Material[]
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler()
  private readonly v = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  /** the sill's height under each leaf */
  private readonly sill: readonly number[]
  private stage: Stage = 0
  private shake = 0
  private hard = 0
  private broke = 0
  private fell = 0
  private shown = -1
  private time = 0

  constructor(of: Shown, faction: FactionId, ground: Ground, dust: () => Dust | null = () => null, shadows = true) {
    this.of = of
    this.ground = ground
    this.dust = dust
    this.group.name = 'ov83-portcullis'
    const iron = new THREE.MeshStandardMaterial({ name: 'ov83-iron', vertexColors: true, metalness: 0.45, roughness: 0.52, flatShading: true })
    const timber = new THREE.MeshStandardMaterial({ name: 'ov83-timber', vertexColors: true, roughness: 0.85, flatShading: true })
    this.mats = [iron, timber]
    this.sill = LEAVES.map((l) => ground(0, FACE + l.z))
    this.shapes = ([0, 1, 2, 3] as const).map(leafShape)
    const many = (g: THREE.BufferGeometry, mat: THREE.Material, n: number, name: string): THREE.InstancedMesh => {
      const o = new THREE.InstancedMesh(g, mat, n)
      o.name = name
      o.castShadow = o.receiveShadow = shadows
      o.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      this.group.add(o)
      return o
    }
    const one = (g: THREE.BufferGeometry, name: string): THREE.Mesh => {
      const o = new THREE.Mesh(g, timber)
      o.name = name
      o.castShadow = o.receiveShadow = shadows
      this.group.add(o)
      return o
    }
    this.leaf = many(this.shapes[0], iron, LEAVES.length, 'ov83-leaf')
    // (it never leaves the gate: one sphere for wherever it hangs or lies)
    this.leaf.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 5, FACE + 2), 11)
    this.frame = one(gantryShape(faction), 'ov83-gantry')
    this.frame.position.y = this.sill[1]
    this.chains = many(new THREE.BoxGeometry(0.09, 1, 0.09).translate(0, 0.5, 0), iron, LEAVES.length * 2, 'ov83-chains')
    const pale = new Float32Array(this.chains.geometry.getAttribute('position').count * 3).fill(0.12)
    this.chains.geometry.setAttribute('color', new THREE.BufferAttribute(pale, 3))
    this.chains.boundingSphere = this.leaf.boundingSphere
    this.wheel = one(wheelShape(FACTION_COLORS[faction].accent), 'ov83-winch')
    this.wheel.position.set(WINCH.x, ground(WINCH.x, FACE + WINCH.behind) + 1.2, FACE + WINCH.behind)
    this.pikes = many(pikeShape(), timber, HOLD.pikes, 'ov83-pikes')
    // (never left out, so that its shader is ready before anybody holds one; with nobody there it draws nothing)
    this.pikes.count = 0
    this.pikes.frustumCulled = false
    this.place()
  }

  /** What has just happened to it: it shakes, and dust flies. */
  beat(b: Beat | 'thrust'): void {
    if (b === 'thrust' || b === 'home' || b === 'released') return
    this.shake = SHAKE
    this.hard = b === 'slam' ? 1 : b === 'break' || b === 'buckle' ? 1.6 : b === 'clang' ? 0.7 : 0.18
    if (b === 'slam' || b === 'break') this.cloud(b === 'slam' ? 14 : 20)
    else if (b === 'buckle') this.cloud(6)
  }

  private cloud(n: number): void {
    const pool = this.dust()
    if (!pool) return
    for (let i = pool.count(n); i > 0; i--) {
      const k = i % 2
      const x = (Math.random() * 2 - 1) * LEAVES[k].half
      const z = FACE + LEAVES[k].z
      const y = this.sill[k]
      const out = k ? 1 : -1
      pool.smoke(x, y + 0.2, z + out * 0.3, x * 0.12, 0.5 + Math.random() * 0.8, out * (0.8 + Math.random() * 1.4), 1 + Math.random() * 0.8, 0.9 + Math.random() * 0.8, y, DUST, 0.42, 0.25)
    }
  }

  /** Once a frame; `dt` 0 while the game stands still. */
  update(dt: number): void {
    if (!(dt > 0)) return
    this.time += dt
    const { iron, fallen } = this.of
    const stage = stageOf(iron)
    if (stage !== this.stage) this.leaf.geometry = this.shapes[(this.stage = stage)]
    if (iron.phase === 'broken') this.broke = Math.min(1, this.broke + dt / TOPPLE)
    if (fallen) {
      if (!this.fell) {
        // the span it hung on is gone
        this.leaf.geometry = this.shapes[3]
        this.frame.visible = this.chains.visible = this.wheel.visible = false
        this.cloud(24)
      }
      this.fell = Math.min(1, this.fell + dt / TOPPLE)
    }
    this.shake = Math.max(0, this.shake - dt)
    const now = iron.down * 7 + this.shake + this.broke * 3 + this.fell * 3
    if (now !== this.shown) {
      this.shown = now
      this.place()
    }
    this.hold()
  }

  private place(): void {
    const { iron, fallen } = this.of
    const { m, q, e, v, s } = this
    const k = this.shake / SHAKE
    const jolt = k * k * Math.sin(this.time * 70) * 0.05 * this.hard
    for (let i = 0; i < LEAVES.length; i++) {
      const l = LEAVES[i]
      const y = this.sill[i] + (1 - iron.down) * IRON.lift
      if (fallen) {
        // flat on the road, the outer one outwards and the inner one into the yard
        const u = this.fell * this.fell
        e.set((i ? 1 : -1) * u * 1.5, 0, (i ? 0.05 : -0.08) * u)
        v.set(0, y + (this.sill[i] + 0.12 - y) * u, FACE + l.z + (i ? 0.4 : -0.6) * u)
      } else {
        // (broken, it hangs by one chain and leans)
        const u = this.broke * this.broke * (3 - 2 * this.broke)
        e.set(jolt + u * 0.05, 0, u * (i ? -0.05 : 0.075) + jolt * 0.4)
        v.set(0, y + u * 0.12, FACE + l.z + jolt)
      }
      this.leaf.setMatrixAt(i, m.compose(v, q.setFromEuler(e), s.set(l.half / LEAVES[0].half, 1, 1)))
      const top = y + IRON.tall - 0.1
      for (let c = 0; c < 2; c++) {
        // (the chain that broke swings short from the beam)
        const cut = this.broke > 0 && c === i
        const from = cut ? BEAM + this.sill[1] - 1.4 : top
        v.set(c ? 2.6 : -2.6, from, FACE + l.z)
        this.chains.setMatrixAt(i * 2 + c, m.compose(v, q.identity(), s.set(1, Math.max(0.05, BEAM + this.sill[1] + 0.3 - from), 1)))
      }
    }
    this.leaf.instanceMatrix.needsUpdate = this.chains.instanceMatrix.needsUpdate = true
    // (six turns of the winch from the sill to the top)
    this.wheel.rotation.x = iron.down * Math.PI * 12
  }

  /** The pikes, each at its soldier's shoulder. */
  private hold(): void {
    const { pikes: list, pikesN } = this.of
    const { m, pikes } = this
    for (let i = 0; i < pikesN; i++) {
      const p = list[i]
      const z = p.z - 0.05 - 1.5 * p.out
      // (levelled at the breast of whoever stands before the doors)
      pikes.setMatrixAt(i, m.makeRotationX(-0.02).setPosition(p.x + 0.24, this.ground(p.x, p.z) + 1.28, z))
    }
    if (pikesN) pikes.instanceMatrix.needsUpdate = true
    pikes.count = pikesN
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const g of this.shapes) g.dispose()
    for (const o of [this.frame, this.chains, this.wheel, this.pikes]) o.geometry.dispose()
    for (const o of [this.leaf, this.chains, this.pikes]) o.dispose()
    for (const m of this.mats) m.dispose()
  }
}
