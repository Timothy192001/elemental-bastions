// The repair crews on screen: people in aprons and straw hats with hammers, boards and buckets. One material and one
// instanced mesh for each thing they are made of, so ten people cost nine draw calls, as a hundred would.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FACTION_COLORS, type FactionId } from '../../core/index.ts'
import { CREW, type Worker } from './repairCrewAi.ts'

const HIP = 0.88
const KNEE = 0.43
const SHOULDER = 1.4

type Piece = 'body' | 'thigh' | 'shin' | 'arm' | 'fore' | 'hammer' | 'bucket' | 'board' | 'hat'
const EACH: Readonly<Record<Piece, number>> = { body: 1, thigh: 2, shin: 2, arm: 2, fore: 2, hammer: 1, bucket: 1, board: 1, hat: 1 }

function paint(g: THREE.BufferGeometry, hex: number, k = 1): THREE.BufferGeometry {
  const f = g.index ? g.toNonIndexed() : g
  f.deleteAttribute('uv')
  const c = new THREE.Color(hex).multiplyScalar(k), n = f.getAttribute('position').count
  const a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3)
  return f.setAttribute('color', new THREE.BufferAttribute(a, 3))
}
const tube = (top: number, foot: number, h: number, n = 10): THREE.BufferGeometry => new THREE.CylinderGeometry(top, foot, h, n)
const ball = (r: number): THREE.BufferGeometry => new THREE.SphereGeometry(r, 12, 8)

function shapes(faction: FactionId): Record<Piece, THREE.BufferGeometry> {
  // (work clothes: the faction's colour, washed out)
  const f = FACTION_COLORS[faction], c = { ...f, main: new THREE.Color(f.main).lerp(new THREE.Color(0x8a8272), 0.4).getHex() }
  const [skin, leather, wood, iron, straw, cloth] = [0xb98562, 0x5a3c25, 0x7a5836, 0x5c6066, 0xc2a565, 0x6d6250]
  const m = (...g: THREE.BufferGeometry[]): THREE.BufferGeometry => {
    const out = mergeGeometries(g)
    for (const p of g) p.dispose()
    if (!out) throw new Error('crew figure: parts do not merge')
    return out
  }
  const staves = tube(0.15, 0.12, 0.26, 12).translate(0, -0.3, 0)
  return {
    // from the hips (at 0) up
    body: m(
      paint(tube(0.2, 0.165, 0.36, 12).scale(1, 1, 0.68).translate(0, 0.42, 0), c.main, 0.62),
      paint(ball(0.2).scale(1.02, 0.6, 0.68).translate(0, 0.58, 0), c.main, 0.62),
      paint(tube(0.168, 0.185, 0.24, 12).scale(1, 1, 0.74).translate(0, 0.14, 0), c.main, 0.55),
      paint(tube(0.186, 0.25, 0.26, 12).scale(1, 1, 0.8).translate(0, -0.08, 0), c.main, 0.5),
      paint(tube(0.182, 0.182, 0.07, 12).scale(1, 1, 0.77).translate(0, 0.15, 0), c.dark),
      // the apron, and the strap round the neck
      paint(new THREE.BoxGeometry(0.27, 0.3, 0.03).translate(0, 0.38, 0.135), leather),
      paint(new THREE.CylinderGeometry(0.21, 0.275, 0.46, 8, 1, true, -0.85, 1.7).scale(1, 1, 0.82).translate(0, -0.1, 0.012), leather),
      paint(tube(0.058, 0.066, 0.12, 8).translate(0, 0.69, 0), skin, 0.9),
      paint(ball(0.106).scale(0.92, 1.14, 1).translate(0, 0.83, 0.01), skin),
      paint(new THREE.ConeGeometry(0.02, 0.05, 5).rotateX(-0.5).translate(0, 0.825, 0.118), skin, 0.92),
      paint(ball(0.112).scale(0.95, 0.9, 0.95).translate(0, 0.87, -0.022), 0x241a14),
    ),
    hat: m(
      paint(new THREE.ConeGeometry(0.29, 0.17, 18, 1, true).translate(0, 0.98, 0), straw),
      paint(new THREE.ConeGeometry(0.285, 0.15, 18).translate(0, 0.98, 0), straw, 0.45),
      paint(new THREE.TorusGeometry(0.115, 0.012, 5, 14).rotateX(Math.PI / 2).translate(0, 1.005, 0), c.accent, 0.7),
    ),
    thigh: paint(tube(0.088, 0.068, KNEE + 0.06).translate(0, -KNEE / 2, 0), cloth),
    shin: m(
      paint(tube(0.066, 0.05, 0.38).translate(0, -0.19, 0), cloth, 0.72),
      paint(new THREE.BoxGeometry(0.095, 0.085, 0.24).translate(0, -0.408, 0.045), leather, 0.7),
    ),
    arm: paint(tube(0.062, 0.048, 0.3).translate(0, -0.13, 0), c.main, 0.62),
    fore: m(paint(tube(0.046, 0.036, 0.26).translate(0, -0.12, 0), skin), paint(ball(0.046).translate(0, -0.27, 0), skin)),
    // held at 0, its head up +y
    hammer: m(paint(tube(0.017, 0.02, 0.44, 7).translate(0, 0.12, 0), wood), paint(new THREE.BoxGeometry(0.085, 0.085, 0.18).translate(0, 0.33, 0), iron)),
    bucket: m(
      paint(staves, wood),
      paint(new THREE.TorusGeometry(0.146, 0.011, 5, 14).rotateX(Math.PI / 2).translate(0, -0.21, 0), iron),
      paint(new THREE.TorusGeometry(0.128, 0.011, 5, 14).rotateX(Math.PI / 2).translate(0, -0.38, 0), iron),
      paint(new THREE.TorusGeometry(0.15, 0.009, 4, 12, Math.PI).translate(0, -0.17, 0), iron),
      paint(new THREE.CircleGeometry(0.143, 12).rotateX(-Math.PI / 2).translate(0, -0.185, 0), 0x3d7f98),
    ),
    board: m(
      paint(new THREE.BoxGeometry(0.2, 0.05, 2.3), 0xa98253),
      paint(new THREE.BoxGeometry(0.17, 0.045, 2.05).translate(0.02, 0.05, 0.06), 0x94703f),
    ),
  }
}

const UNIT = new THREE.Vector3(1, 1, 1)

export class CrewFigures {
  readonly group = new THREE.Group()
  private readonly material = new THREE.MeshStandardMaterial({ name: 'repair-crew', vertexColors: true, roughness: 0.82 })
  private readonly meshes: Record<Piece, THREE.InstancedMesh>
  private readonly count: Record<Piece, number>
  private readonly root = new THREE.Matrix4()
  private readonly a = new THREE.Matrix4()
  private readonly b = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ')
  private readonly p = new THREE.Vector3()

  constructor(faction: FactionId, most: number, shadows: boolean) {
    this.group.name = 'repair-crews'
    const s = shapes(faction)
    const make = (k: Piece): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(s[k], this.material, Math.max(1, most * EACH[k]))
      m.name = `repair-crew-${k}`
      m.count = 0
      m.frustumCulled = false
      m.castShadow = shadows
      m.receiveShadow = true
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      this.group.add(m)
      return m
    }
    this.meshes = Object.fromEntries((Object.keys(EACH) as Piece[]).map((k) => [k, make(k)])) as Record<Piece, THREE.InstancedMesh>
    this.count = Object.fromEntries(Object.keys(EACH).map((k) => [k, 0])) as Record<Piece, number>
  }

  /** `dt` ahead of nothing: everything is drawn from the workers' own clocks. */
  update(workers: readonly Worker[], ground: (x: number, z: number) => number): void {
    for (const k of Object.keys(this.count) as Piece[]) this.count[k] = 0
    for (const w of workers) if (w.task !== 'indoors' && w.task !== 'waiting') this.pose(w, ground(w.x, w.z))
    for (const k of Object.keys(this.count) as Piece[]) {
      const m = this.meshes[k]
      if (!m.count && !this.count[k]) continue
      m.count = this.count[k]
      m.instanceMatrix.needsUpdate = true
    }
  }

  get drawn(): number {
    return this.meshes.body.count
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const m of Object.values(this.meshes)) {
      m.geometry.dispose()
      m.dispose()
    }
    this.material.dispose()
  }

  /** A joint's frame inside `on`: moved to (x, y, z), then turned. */
  private joint(out: THREE.Matrix4, on: THREE.Matrix4, x: number, y: number, z: number, rx: number, ry = 0, rz = 0): THREE.Matrix4 {
    out.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz)), UNIT)
    return out.premultiply(on)
  }

  private put(k: Piece, m: THREE.Matrix4): void {
    this.meshes[k].setMatrixAt(this.count[k]++, m)
  }

  private pose(w: Worker, y: number): void {
    const moving = w.speed > 0.1, fast = Math.min(1, Math.max(0, (w.speed - 2) / 3))
    // a stride of the length the ground goes by at, so a planted foot stays where it is
    const stride = 1.45 + fast * 0.95
    const ph = (w.walked / stride) * Math.PI * 2 + w.id
    const reach = moving ? Math.asin(Math.min(0.9, stride / 4 / HIP)) : 0
    let lean = moving ? 0.05 + fast * 0.16 : 0.02 + Math.sin(w.t * 1.7 + w.id) * 0.01
    let twist = moving ? Math.sin(ph) * 0.12 : 0
    let sink = moving ? 0.03 + 0.025 * Math.cos(ph * 2) : 0.012
    // arms as [forward, elbow, out]
    let right = [moving ? -Math.sin(ph) * (0.45 + fast * 0.3) : 0, 0.35 + fast * 0.9, 0.12]
    let left = [moving ? Math.sin(ph) * (0.45 + fast * 0.3) : 0, 0.35 + fast * 0.9, 0.12]
    let wrist = 0.9
    let split = 0
    const bearing = w.trade === 'bearer'
    if (w.task === 'mending') {
      // up slowly, down hard, a small bounce
      const u = (w.t / CREW.blow) % 1
      const up = u < CREW.lands ? (u < 0.38 ? ease(u / 0.38) : 1 - ((u - 0.38) / (CREW.lands - 0.38)) ** 2) : Math.sin(((u - CREW.lands) / (1 - CREW.lands)) * Math.PI) * 0.16
      right = [1.15 + up * 1.25, 0.5 + up * 0.95, 0.1]
      left = [1.25, 0.55, 0.18]
      wrist = 1.35 - up * 0.5
      lean = 0.16 - up * 0.12
      twist = 0.1 - up * 0.32
      sink = 0.05
      split = 0.3
    } else if (w.task === 'dousing') {
      // a swing back low, and the whole bucket thrown
      const u = (w.t / CREW.bucket) % 1
      const back = ease(u / 0.38) * (1 - ease((u - 0.38) / 0.17)), out = ease((u - 0.38) / 0.17) * (1 - ease((u - 0.62) / 0.3))
      right = [0.35 - back * 0.75 + out * 1.35, 0.35 - out * 0.15, -0.12]
      left = [0.35 - back * 0.6 + out * 1.35, 0.4 - out * 0.15, -0.12]
      lean = 0.12 + out * 0.2 + back * 0.05
      twist = -back * 0.5 + out * 0.15
      sink = 0.06 + out * 0.03
      split = 0.34
    } else if (bearing && moving) {
      // boards over the shoulder, a hand on them
      right = [2.35, 1.75, 0.35]
    }
    this.root.compose(this.p.set(w.x, y + HIP - sink, w.z), this.q.setFromEuler(this.e.set(0, w.yaw, 0)), UNIT)
    for (const side of [1, -1]) {
      const s = moving ? Math.sin(ph + (side > 0 ? 0 : Math.PI)) : side * (split ? 1 : 0)
      const swing = moving ? s * reach : s * split
      // the knee folds as the leg comes through, never while it is planted
      const coming = moving ? Math.max(0, Math.cos(ph + (side > 0 ? 0 : Math.PI))) : 0
      const bend = moving ? 0.12 + coming * (0.75 + fast * 0.75) : 0.1 + sink * 2.2
      this.joint(this.a, this.root, side * 0.095, 0, 0, -swing - bend * (moving ? 0.35 : 0.5), 0, side * 0.03)
      this.put('thigh', this.a)
      this.put('shin', this.joint(this.b, this.a, 0, -KNEE, 0, bend))
    }
    const body = this.joint(new THREE.Matrix4(), this.root, 0, 0, 0, lean, twist, 0)
    this.put('body', body)
    this.put('hat', body)
    const hands: THREE.Matrix4[] = []
    for (const [side, [fore, elbow, out]] of [[-1, right], [1, left]] as const) {
      this.joint(this.a, body, side * 0.225, SHOULDER - HIP, 0, -fore, 0, side * out)
      this.put('arm', this.a)
      this.put('fore', this.joint(this.b, this.a, 0, -0.27, 0, -elbow))
      hands.push(this.b.clone())
    }
    if (w.task === 'dousing') this.put('bucket', this.joint(this.a, hands[0], 0.2, -0.2, 0.02, lerpTilt(w), 0, 0))
    else if (bearing && moving) this.put('board', this.joint(this.a, body, -0.2, 0.7, -0.05, 0.08, 0.06, 0))
    else this.put('hammer', this.joint(this.a, hands[0], 0, -0.27, 0, moving ? 1.7 : wrist))
  }
}

const ease = (k: number): number => {
  const t = Math.min(1, Math.max(0, k))
  return t * t * (3 - 2 * t)
}

/** The bucket hangs level, and tips as it is thrown. */
function lerpTilt(w: Worker): number {
  const u = (w.t / CREW.bucket) % 1
  return 0.6 - ease((u - 0.42) / 0.14) * (1 - ease((u - 0.7) / 0.25)) * 1.7
}
