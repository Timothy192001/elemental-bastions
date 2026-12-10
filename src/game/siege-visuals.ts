// Fortress Siege 10.9 looks for the siege tools (chat B; the rules, where each may go and how long it lasts, are
// chat A's `siege-tools.ts`): the scaling ladder and its raising, the ram (a roofed cart with a log on ropes), the
// Earth ramp (rocks rising out of the ground to a wall's top), the ice bridge (blocks of ice crystallising across a
// moat) and the Air updraft (a column of swirling wind). Each tool is made once per id and moved or stepped by the
// game: nothing here decides anything. All of it is drawn with materials the game already compiles (vertex-coloured
// wood and iron, the Earth rock, the kit's ice) plus one additive material for the updraft (`warm` compiles it).

import * as THREE from 'three'
import { LOOK, Sink, cyl, hash, mergeAll, pick, rod } from './fortress-visuals.ts'
import { rockGeometry, rockMaterial } from './earth-visuals.ts'
import { waterMaterial } from './water-visuals.ts'
import { heightAt, surfaceAt } from './terrain.ts'

/** Every number the siege tools' looks use. */
export const SIEGE_LOOK = {
  ladder: { width: 0.62, rail: 0.07, rung: 0.4, over: 0.9, lying: -Math.PI / 2 + 0.06 },
  ram: { len: 6.2, wide: 2.7, roof: 3.4, log: 7.4, logR: 0.32, rope: 1.5, swing: 0.42, wheelR: 0.62 },
  ramp: { width: 3.6, talus: 3.2, cols: 11, step: 1.1, sink: 0.8, lag: 0.55 },
  bridge: { width: 3, block: 1.4, thick: 0.55, arch: 1.4, lag: 0.6 },
  updraft: { r: 1.7, h: 11, turns: 2.4, spin: 2.6, ribbons: 3 },
}

const WOOD = [0x6b5236, 0x5d4730, 0x76603f]
const ease = (t: number) => {
  const c = Math.min(1, Math.max(0, t))
  return c * c * (3 - 2 * c)
}
const gy = (x: number, z: number) => Math.max(heightAt(x, z), surfaceAt(x, z))

/** One vertex-coloured mesh from a sink's plain parts (its geometry is merged once). */
function plainMesh(s: Sink, mat: THREE.Material): THREE.Mesh {
  const g = mergeAll(s.plain)
  g.computeBoundingSphere()
  const m = new THREE.Mesh(g, mat)
  m.castShadow = true
  m.receiveShadow = true
  return m
}

interface Ladder {
  root: THREE.Group
  tilt: THREE.Group
  lean: number
}
interface Ram {
  root: THREE.Group
  log: THREE.Object3D
  ropes: THREE.Object3D[]
}
interface Ramp {
  root: THREE.Group
  deck: THREE.Mesh
  rocks: THREE.InstancedMesh
  /** per deck vertex: the ground under it (sunk), how far it rises, and its share along the ramp */
  ground: Float32Array
  lift: Float32Array
  rowS: Float32Array
  spots: { x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number; rx: number; at: number; drop: number }[]
  t: number
}
interface Bridge {
  mesh: THREE.InstancedMesh
  spots: { m: THREE.Matrix4; at: number }[]
  t: number
}
interface Updraft {
  root: THREE.Group
  level: number
}

const M4 = new THREE.Matrix4()
const Q = new THREE.Quaternion()
const E = new THREE.Euler()
const V = new THREE.Vector3()
const S = new THREE.Vector3()

export class SiegeVisuals {
  private readonly scene: THREE.Scene
  private readonly wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.05 })
  private readonly ice = waterMaterial('ice', false, false, 0.7)
  private readonly wind = new THREE.MeshBasicMaterial({ color: 0xe8f2ff, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  private readonly ladders = new Map<string, Ladder>()
  private readonly rams = new Map<string, Ram>()
  private readonly ramps = new Map<string, Ramp>()
  private readonly bridges = new Map<string, Bridge>()
  private readonly drafts = new Map<string, Updraft>()
  private time = 0

  constructor(scene: THREE.Scene) {
    this.scene = scene
  }

  // ---------------- the ladder ----------------

  /**
   * A scaling ladder from `foot` (on the ground) to a wall's top at `top` (world; y is the top's height). Made lying
   * on the ground, its top away from the wall; `raise(id, t)` swings it up.
   */
  ladder(id: string, foot: { x: number; z: number }, top: { x: number; y: number; z: number }): void {
    this.drop(id)
    const L = SIEGE_LOOK.ladder
    const y0 = gy(foot.x, foot.z)
    const d = Math.hypot(top.x - foot.x, top.z - foot.z)
    const h = top.y - y0
    const len = Math.hypot(d, h) + L.over
    const s = new Sink(null)
    const seed = hash(id.length * 3.1 + foot.x * 0.37 + foot.z * 0.11)
    for (const side of [-1, 1]) {
      // rails of rough poles, a little uneven
      s.add('plain', rod((side * L.width) / 2, 0, 0, (side * L.width) / 2 + side * 0.03, len, 0, L.rail, 6), pick(WOOD, seed + side))
    }
    for (let y = 0.35, i = 0; y < len - 0.2; y += L.rung, i++) {
      const g = new THREE.CylinderGeometry(0.035, 0.035, L.width + 0.12, 5).rotateZ(Math.PI / 2)
      g.rotateY((hash(seed + i) - 0.5) * 0.06)
      s.add('plain', g.translate(0, y, 0), pick(WOOD, seed + i * 0.7))
      // rope lashings at the rails
      if (i % 3 === 0) for (const side of [-1, 1]) s.add('plain', new THREE.CylinderGeometry(0.085, 0.085, 0.09, 6).translate((side * L.width) / 2, y, 0), 0xa48d63)
    }
    // iron hooks over the top, to bite the parapet
    for (const side of [-1, 1]) {
      s.add('plain', cyl(0.04, 0.04, 0.5, 5).translate((side * L.width) / 2, len + 0.2, 0), LOOK.iron)
      s.add('plain', new THREE.BoxGeometry(0.08, 0.08, 0.42).translate((side * L.width) / 2, len + 0.43, 0.19), LOOK.iron)
      s.add('plain', new THREE.ConeGeometry(0.06, 0.24, 4).rotateX(Math.PI).translate((side * L.width) / 2, len + 0.32, 0.4), LOOK.iron)
    }
    const root = new THREE.Group()
    const tilt = new THREE.Group()
    tilt.add(plainMesh(s, this.wood))
    root.add(tilt)
    root.position.set(foot.x, y0, foot.z)
    // local +z towards the wall
    root.rotation.y = Math.atan2(top.x - foot.x, top.z - foot.z)
    const lean = Math.atan2(d, h)
    tilt.rotation.x = L.lying
    root.name = `ladder-${id}`
    this.scene.add(root)
    this.ladders.set(id, { root, tilt, lean })
  }

  /** Raise a ladder: 0 lying on the ground, 1 against the wall (eased; a little rock as it lands). */
  raise(id: string, t: number): void {
    const l = this.ladders.get(id)
    if (!l) return
    const L = SIEGE_LOOK.ladder
    const k = ease(t)
    const settle = t >= 1 ? 0 : Math.sin(Math.min(1, t) * Math.PI) * 0.04
    l.tilt.rotation.x = L.lying + (l.lean - L.lying) * k - settle
  }

  // ---------------- the ram ----------------

  /** The ram: a roofed cart on four wheels, a capped log hung from the ridge on ropes. Place it with `ramAt`. */
  ram(id: string): void {
    this.drop(id)
    const R = SIEGE_LOOK.ram
    const s = new Sink(null)
    const hw = R.wide / 2
    const hl = R.len / 2
    // the bed: two long beams and cross pieces, on two axles
    for (const side of [-1, 1]) s.add('plain', new THREE.BoxGeometry(0.28, 0.3, R.len).translate(side * (hw - 0.14), R.wheelR + 0.1, 0), pick(WOOD, side))
    for (const z of [-hl + 0.3, 0, hl - 0.3]) s.add('plain', new THREE.BoxGeometry(R.wide, 0.22, 0.24).translate(0, R.wheelR + 0.1, z), pick(WOOD, z))
    for (const z of [-hl + 0.9, hl - 0.9]) {
      s.add('plain', cyl(0.08, 0.08, R.wide + 0.5, 6).rotateZ(Math.PI / 2).translate(0, R.wheelR, z), LOOK.iron)
      for (const side of [-1, 1]) {
        // solid plank wheels with an iron tyre
        s.add('plain', cyl(R.wheelR, R.wheelR, 0.2, 14).rotateZ(Math.PI / 2).translate(side * (hw + 0.18), R.wheelR, z), pick(WOOD, z + side))
        s.add('plain', new THREE.TorusGeometry(R.wheelR, 0.04, 4, 18).rotateY(Math.PI / 2).translate(side * (hw + 0.18), R.wheelR, z), LOOK.iron)
      }
    }
    // posts and the gable roof (hides on it), open at the front and back
    const top = R.roof
    for (const z of [-hl + 0.2, -hl / 3, hl / 3, hl - 0.2]) {
      for (const side of [-1, 1]) s.add('plain', new THREE.BoxGeometry(0.18, top - R.wheelR, 0.18).translate(side * (hw - 0.12), (top + R.wheelR) / 2, z), pick(WOOD, z * 2 + side))
      s.add('plain', new THREE.BoxGeometry(R.wide, 0.16, 0.16).translate(0, top, z), pick(WOOD, z))
    }
    const slope = Math.atan2(1.1, hw + 0.3)
    const sl = Math.hypot(1.1, hw + 0.3)
    for (const side of [-1, 1]) {
      const g = new THREE.BoxGeometry(sl, 0.12, R.len + 0.5)
      g.translate((side * sl) / 2, 0, 0)
      g.rotateZ(-side * slope)
      g.translate(0, top + 1.1, 0)
      s.add('plain', g, side < 0 ? 0x5a4434 : 0x4f3c2e)
      // hides hung over the roof's edge
      for (let z = -hl; z < hl; z += 1.3) s.add('plain', new THREE.BoxGeometry(0.05, 0.7, 1.2).translate(side * (hw + 0.32), top - 0.25, z + 0.65), pick([0x6e5a44, 0x7a6550, 0x5f4c39], z + side))
    }
    s.add('plain', new THREE.BoxGeometry(0.22, 0.22, R.len + 0.5).translate(0, top + 1.1, 0), pick(WOOD, 3))
    const root = new THREE.Group()
    root.add(plainMesh(s, this.wood))
    // the log and its ropes: hung from the ridge, swung along z
    const ls = new Sink(null)
    ls.add('plain', cyl(R.logR, R.logR * 1.08, R.log, 10).rotateX(Math.PI / 2), 0x5b4530)
    ls.add('plain', new THREE.ConeGeometry(R.logR * 1.25, 0.9, 10).rotateX(Math.PI / 2).translate(0, 0, R.log / 2 + 0.4), LOOK.iron)
    for (const z of [-R.log / 4, R.log / 4, R.log / 2 - 0.2]) ls.add('plain', new THREE.TorusGeometry(R.logR + 0.02, 0.05, 4, 14).translate(0, 0, z), LOOK.iron)
    const log = plainMesh(ls, this.wood)
    root.add(log)
    const ropes: THREE.Object3D[] = []
    for (const z of [-R.log / 4, R.log / 4]) {
      const rs = new Sink(null)
      rs.add('plain', cyl(0.04, 0.04, R.rope, 5).translate(0, -R.rope / 2, 0), 0xa48d63)
      const rope = plainMesh(rs, this.wood)
      rope.position.set(0, top + 0.9, z)
      rope.userData.z = z
      root.add(rope)
      ropes.push(rope)
    }
    root.name = `ram-${id}`
    this.scene.add(root)
    this.rams.set(id, { root, log, ropes })
    this.ramAt(id, 0, 0, 0, 0)
  }

  /** Put the ram at (x, z) facing `yaw` (its log points along (sin yaw, cos yaw)); `swing` -1 drawn back .. 1 struck. */
  ramAt(id: string, x: number, z: number, yaw: number, swing: number): void {
    const r = this.rams.get(id)
    if (!r) return
    const R = SIEGE_LOOK.ram
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    // sit on the ground under both axles, pitched to the slope
    const yf = gy(x + fx * (R.len / 2 - 0.9), z + fz * (R.len / 2 - 0.9))
    const yb = gy(x - fx * (R.len / 2 - 0.9), z - fz * (R.len / 2 - 0.9))
    r.root.position.set(x, (yf + yb) / 2, z)
    r.root.rotation.set(-Math.atan2(yf - yb, R.len - 1.8), yaw, 0, 'YXZ')
    // two parallel ropes: the log stays level and rises at the ends of its swing
    const a = Math.max(-1, Math.min(1, swing)) * R.swing
    const top = R.roof + 0.9
    r.log.position.set(0, top - Math.cos(a) * R.rope, Math.sin(a) * R.rope)
    for (const rope of r.ropes) rope.rotation.x = a
  }

  // ---------------- the Earth ramp ----------------

  /**
   * An Earth ramp from `a` (ground) up to `b` (world; y the wall top): a packed-earth embankment whose deck climbs
   * straight to the wall and whose sides slump to the ground as scree, with boulders bedded along both edges. It
   * heaves up out of the ground from the foot to the wall with `rampRise`.
   */
  ramp(id: string, a: { x: number; z: number }, b: { x: number; y: number; z: number }): void {
    this.drop(id)
    const P = SIEGE_LOOK.ramp
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    const ux = (b.x - a.x) / len
    const uz = (b.z - a.z) / len
    const rows = Math.max(4, Math.ceil(len / P.step)) + 1
    const cols = P.cols
    const ya = gy(a.x, a.z)
    const half = P.width / 2 + P.talus
    const count = rows * cols
    const pos = new Float32Array(count * 3)
    const uv = new Float32Array(count * 2)
    const ground = new Float32Array(count)
    const lift = new Float32Array(count)
    const rowS = new Float32Array(count)
    for (let i = 0; i < rows; i++) {
      const s = i / (rows - 1)
      for (let j = 0; j < cols; j++) {
        const u = (j / (cols - 1)) * 2 - 1
        const side = u * half
        const x = a.x + ux * len * s + uz * side
        const z = a.z + uz * len * s - ux * side
        const g = gy(x, z)
        const top = ya + (b.y - ya) * s
        // flat deck in the middle, then a scree slope down to the ground; lumpy everywhere but the walk
        const edge = Math.abs(u) * half
        const deck = edge <= P.width / 2 ? 1 : Math.max(0, 1 - (edge - P.width / 2) / P.talus)
        const lump = (hash(i * 7.3 + j * 3.1 + len) - 0.5) * (edge <= P.width / 2 ? 0.12 : 0.5)
        const h = Math.max(0, top - g) * Math.pow(deck, 0.8) + (deck > 0 ? lump : -0.2)
        const k = i * cols + j
        pos[k * 3] = x
        pos[k * 3 + 2] = z
        ground[k] = g - P.sink
        lift[k] = h + P.sink
        rowS[k] = s
        uv[k * 2] = u * half * 0.35
        uv[k * 2 + 1] = s * len * 0.35
      }
    }
    const index: number[] = []
    for (let i = 0; i < rows - 1; i++) {
      for (let j = 0; j < cols - 1; j++) {
        const k = i * cols + j
        index.push(k, k + 1, k + cols, k + 1, k + cols + 1, k + cols)
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    geo.setIndex(index)
    // the winding has to face up whichever way the ramp runs
    const tri = new THREE.Triangle(
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(uz * half * 2 / (cols - 1), 0, -ux * half * 2 / (cols - 1)),
      new THREE.Vector3(ux * len / (rows - 1), 0, uz * len / (rows - 1)),
    )
    if (tri.getNormal(V).y < 0) {
      for (let t = 0; t < index.length; t += 3) [index[t + 1], index[t + 2]] = [index[t + 2], index[t + 1]]
      geo.setIndex(index)
    }
    const deck = new THREE.Mesh(geo, rockMaterial())
    deck.castShadow = true
    deck.receiveShadow = true
    deck.frustumCulled = false
    // boulders bedded along both edges of the deck and in the scree
    const spots: Ramp['spots'] = []
    const n = rows - 1
    for (let i = 0; i < n; i++) {
      for (const sd of [-1, 1]) {
        const seed = hash(i * 4.1 + sd * 9.7 + len)
        if (seed < 0.25) continue
        const s = (i + 0.5) / n
        const side = sd * (P.width / 2 + seed * P.talus * 0.6)
        const x = a.x + ux * len * s + uz * side
        const z = a.z + uz * len * s - ux * side
        const top = ya + (b.y - ya) * s
        const g = gy(x, z)
        const deckH = Math.max(0, top - g) * Math.pow(Math.max(0, 1 - (Math.abs(side) - P.width / 2) / P.talus), 0.8)
        const r = 0.45 + hash(seed * 13) * 0.6
        spots.push({ x, y: g + deckH + r * 0.25, z, sx: r * 1.3, sy: r, sz: r * 1.1, ry: seed * 6.3, rx: (hash(seed * 5) - 0.5) * 0.6, at: s * P.lag, drop: deckH + r + P.sink })
      }
    }
    const rocks = new THREE.InstancedMesh(rockGeometry(1, 7), rockMaterial(), Math.max(1, spots.length))
    rocks.count = spots.length
    rocks.castShadow = true
    rocks.receiveShadow = true
    rocks.frustumCulled = false
    const root = new THREE.Group()
    root.name = `ramp-${id}`
    root.add(deck, rocks)
    this.scene.add(root)
    this.ramps.set(id, { root, deck, rocks, ground, lift, rowS, spots, t: -1 })
    this.rampRise(id, 0)
  }

  /** 0 under the ground .. 1 risen; the earth heaves up from the foot to the wall. */
  rampRise(id: string, t: number): void {
    const r = this.ramps.get(id)
    if (!r || r.t === t) return
    r.t = t
    const P = SIEGE_LOOK.ramp
    const pos = r.deck.geometry.attributes.position as THREE.BufferAttribute
    const arr = pos.array as Float32Array
    for (let k = 0; k < r.ground.length; k++) arr[k * 3 + 1] = r.ground[k] + r.lift[k] * ease((t - r.rowS[k] * P.lag) / (1 - P.lag))
    pos.needsUpdate = true
    r.deck.geometry.computeVertexNormals()
    r.deck.visible = t > 0
    r.spots.forEach((p, i) => {
      const k = ease((t - p.at) / (1 - P.lag))
      Q.setFromEuler(E.set(p.rx, p.ry, 0, 'YXZ'))
      V.set(p.x, p.y - (1 - k) * p.drop, p.z)
      S.set(p.sx, p.sy, p.sz)
      r.rocks.setMatrixAt(i, M4.compose(V, Q, S))
    })
    r.rocks.instanceMatrix.needsUpdate = true
  }

  // ---------------- the ice bridge ----------------

  /** An ice bridge from `a` to `b` (world, y the walk height at each end): an arch of ice blocks, grown with `bridgeGrow`. */
  bridge(id: string, a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): void {
    this.drop(id)
    const B = SIEGE_LOOK.bridge
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    const yaw = Math.atan2(b.x - a.x, b.z - a.z)
    const n = Math.max(3, Math.ceil(len / B.block))
    const spots: Bridge['spots'] = []
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) / n
      const y = a.y + (b.y - a.y) * s + Math.sin(s * Math.PI) * B.arch
      const x = a.x + (b.x - a.x) * s
      const z = a.z + (b.z - a.z) * s
      const pitch = -Math.atan2(b.y - a.y + Math.cos(s * Math.PI) * Math.PI * B.arch, len)
      // the deck, and a jagged rail of ice each side
      for (let k = 0; k < 3; k++) {
        const seed = hash(i * 5.7 + k * 2.3 + len)
        const side = k === 0 ? 0 : (k === 1 ? -1 : 1) * (B.width / 2 - 0.15)
        const w = k === 0 ? B.width : 0.35
        const h = k === 0 ? B.thick : 0.5 + seed * 0.8
        const off = k === 0 ? -B.thick / 2 : h / 2
        Q.setFromEuler(E.set(pitch, yaw, (seed - 0.5) * 0.08, 'YXZ'))
        V.set(side, off, 0).applyQuaternion(Q).add(new THREE.Vector3(x, y, z))
        spots.push({ m: new THREE.Matrix4().compose(V.clone(), Q.clone(), new THREE.Vector3(w, h, B.block * (0.95 + seed * 0.12))), at: s * B.lag })
      }
    }
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.ice, spots.length)
    mesh.frustumCulled = false
    mesh.name = `bridge-${id}`
    this.scene.add(mesh)
    const br = { mesh, spots, t: -1 }
    this.bridges.set(id, br)
    this.bridgeGrow(id, 0)
  }

  /** 0 nothing .. 1 whole: blocks crystallise from `a` to `b`, each growing from nothing. */
  bridgeGrow(id: string, t: number): void {
    const br = this.bridges.get(id)
    if (!br || br.t === t) return
    br.t = t
    const B = SIEGE_LOOK.bridge
    br.spots.forEach((p, i) => {
      const k = ease((t - p.at) / (1 - B.lag))
      p.m.decompose(V, Q, S)
      S.multiplyScalar(Math.max(0.0001, k))
      br.mesh.setMatrixAt(i, M4.compose(V, Q, S))
    })
    br.mesh.instanceMatrix.needsUpdate = true
  }

  // ---------------- the updraft ----------------

  /** An Air updraft at (x, z): a column of wind ribbons spiralling up, with a dust ring at its foot. */
  updraft(id: string, x: number, z: number): void {
    this.drop(id)
    const U = SIEGE_LOOK.updraft
    const root = new THREE.Group()
    for (let k = 0; k < U.ribbons; k++) {
      const pts: THREE.Vector3[] = []
      for (let i = 0; i <= 40; i++) {
        const s = i / 40
        const a = (k / U.ribbons) * Math.PI * 2 + s * U.turns * Math.PI * 2
        // wider at the top, as the wind spreads
        const r = U.r * (0.7 + s * 0.6)
        pts.push(new THREE.Vector3(Math.cos(a) * r, s * U.h, Math.sin(a) * r))
      }
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.06 + k * 0.015, 4, false)
      root.add(new THREE.Mesh(tube, this.wind))
    }
    root.add(new THREE.Mesh(new THREE.RingGeometry(U.r * 0.6, U.r * 1.5, 28).rotateX(-Math.PI / 2).translate(0, 0.08, 0), this.wind))
    root.position.set(x, gy(x, z), z)
    root.name = `updraft-${id}`
    this.scene.add(root)
    this.drafts.set(id, { root, level: 1 })
  }

  /** The updraft's strength 0..1 (fades it in and out). */
  draftLevel(id: string, level: number): void {
    const d = this.drafts.get(id)
    if (!d) return
    d.level = level
    d.root.visible = level > 0.01
    d.root.scale.set(0.6 + level * 0.4, 0.3 + level * 0.7, 0.6 + level * 0.4)
  }

  // ---------------- every frame, and the rest ----------------

  /** Spin the updrafts and move the ice's shimmer (game time). */
  update(time: number): void {
    const dt = Math.min(0.1, Math.max(0, time - this.time))
    this.time = time
    this.ice.uniforms.uTime.value = time
    for (const d of this.drafts.values()) d.root.rotation.y += dt * SIEGE_LOOK.updraft.spin * (0.4 + d.level * 0.6)
    this.wind.opacity = 0.22 + 0.08 * Math.sin(time * 5.3)
  }

  /** Take a tool away (any kind). */
  drop(id: string): void {
    const gone: THREE.Object3D[] = []
    const l = this.ladders.get(id)
    if (l) gone.push(l.root)
    const r = this.rams.get(id)
    if (r) gone.push(r.root)
    const p = this.ramps.get(id)
    if (p) gone.push(p.root)
    const b = this.bridges.get(id)
    if (b) gone.push(b.mesh)
    const d = this.drafts.get(id)
    if (d) gone.push(d.root)
    for (const o of gone) {
      this.scene.remove(o)
      o.traverse((m) => {
        const mesh = m as THREE.Mesh
        if (mesh.isMesh) mesh.geometry.dispose()
      })
    }
    this.ladders.delete(id)
    this.rams.delete(id)
    this.ramps.delete(id)
    this.bridges.delete(id)
    this.drafts.delete(id)
  }

  clear(): void {
    for (const id of [...this.ladders.keys(), ...this.rams.keys(), ...this.ramps.keys(), ...this.bridges.keys(), ...this.drafts.keys()]) this.drop(id)
  }

  /** Compile the tools' shaders before a match (the menu warm-up): one of each, out of sight, then taken away. */
  async warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    const far = { x: 0, z: -5000 }
    this.ladder('__warm-l', far, { x: 0, y: 5, z: -4995 })
    this.ram('__warm-r')
    this.ramp('__warm-p', far, { x: 0, y: 4, z: -4990 })
    this.bridge('__warm-b', { x: 0, y: 1, z: -5000 }, { x: 0, y: 1, z: -4990 })
    this.updraft('__warm-u', 0, -5000)
    await renderer.compileAsync(scene, camera)
    for (const id of ['__warm-l', '__warm-r', '__warm-p', '__warm-b', '__warm-u']) this.drop(id)
  }

  info(): { ladders: number; rams: number; ramps: number; bridges: number; updrafts: number } {
    return { ladders: this.ladders.size, rams: this.rams.size, ramps: this.ramps.size, bridges: this.bridges.size, updrafts: this.drafts.size }
  }
}
