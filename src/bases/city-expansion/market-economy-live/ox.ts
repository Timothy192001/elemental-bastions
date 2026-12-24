// The oxen as they are drawn: one skin and one set of clothes for every ox of a coat, a skeleton for each animal.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { GAIT, OX_BONES, OxBody, bendLeg, footAt, skinOf, type V3 } from './ox-shape.ts'
import { CARAVAN_THEMES } from './theme.ts'

interface Raw { p: number[]; n: number[]; c: number[]; gloss: number[]; si: number[]; sw: number[]; i: number[] }
const HEAD = 2, TAIL = 3
const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** Everything of an ox in one shape. `cell`: how fine its skin is (m). Can be laid down at every `yield`. */
export function* oxGeometry(faction: FactionId, cell: number): Generator<void, THREE.BufferGeometry> {
  const t = CARAVAN_THEMES[faction], look = t.ox
  const body = new OxBody(look.shag)
  const skin = yield* skinOf(body, cell)
  const r: Raw = { p: [...skin.points], n: [...skin.normals], c: [], gloss: [], si: [], sw: [], i: [...skin.index] }
  const C = (hex: number): THREE.Color => new THREE.Color(hex)
  const coat = C(look.coat), back = C(look.back), points = C(look.points), muzzle = C(look.muzzle), pale = C(look.coat).lerp(C(0xffffff), 0.2)
  const c = new THREE.Color()
  for (let i = 0; i < r.p.length; i += 3) {
    if (i % 900 === 0) yield
    const [x, y, z] = [r.p[i], r.p[i + 1], r.p[i + 2]]
    const blot = Math.sin(x * 9 + z * 5.1) * Math.sin(y * 7.3 - z * 3.7) * 0.5 + Math.sin(z * 14.3 + y * 11) * 0.18
    c.copy(coat).lerp(back, smooth(1.02, 1.36, y + blot * 0.07) * (z < 1 ? 1 : 0.5))
    c.lerp(pale, smooth(0.8, 0.62, y - blot * 0.03) * smooth(0.21, 0.05, Math.abs(x)) * (z < 0.62 ? 0.7 : 0.3))
    c.lerp(points, smooth(0.5, 0.2, y + blot * 0.05) * 0.85)
    if (z > 1) {
      const nose = smooth(1.3, 1.42, z)
      c.lerp(points, smooth(1.02, 1.25, z) * 0.35 * (1 - nose))
      c.lerp(muzzle, nose * 0.9)
    }
    c.multiplyScalar(1 + blot * 0.07)
    r.c.push(c.r, c.g, c.b)
    r.gloss.push(0)
    const w = body.carriers(x, y, z)
    r.si.push(...w.bones)
    r.sw.push(...w.shares)
  }
  yield
  // hooves: two claws each
  for (const [bone, x, z] of [[6, 0.18, 0.475], [9, -0.18, 0.475], [12, 0.17, -0.745], [15, -0.17, -0.745]] as const) for (const s of [-1, 1]) {
    tube(r, 0x1d1815, [[x + s * 0.024, 0.115, z - 0.012], [x + s * 0.027, 0.06, z + 0.012], [x + s * 0.029, 0, z + 0.03]], [0.03, 0.036, 0.043], 9, 1.35, bone, 0.4)
  }
  for (const s of [-1, 1]) {
    tube(r, 0xb7a98c, hornLine(look.horn, s), HORN.map((k) => 0.04 * k), 10, 1, HEAD, 0.6, 0x2a231d)
    // ears: thin, cupped, held out to the side
    const ear: V3[] = [[s * 0.1, 1.355, 1.035], [s * 0.15, 1.352, 1.025], [s * 0.2, 1.335, 1.01], [s * 0.25, 1.308, 1.005], [s * 0.285, 1.285, 1.005]]
    tube(r, look.back, ear, [0.02, 0.04, 0.05, 0.036, 0.006], 10, 0.34, HEAD, 0)
    ball(r, 0x0d0807, body.out([s * 0.06, 1.283, 1.165], [s * 0.91, 0.06, 0.41], -0.0135), 0.021, HEAD)
  }
  // the tail: a cord with a switch at its end
  const tail: V3[] = [[0, 1.25, -0.9], [0, 1.24, -0.97], [0, 1.12, -1.015], [0, 0.95, -1.02], [0, 0.78, -1.015], [0, 0.66, -1.01], [0, 0.55, -1.005], [0, 0.44, -1.0]]
  tube(r, look.coat, tail, [0.042, 0.036, 0.028, 0.022, 0.02, 0.042, 0.046, 0.004], 9, 1, TAIL, 0, look.points)
  // a rope halter that lies on the skin: round the muzzle, round the poll, along the cheeks, and a tassel at the brow
  const rope = 0x86693f
  const ring = (at: V3, up: V3, side: V3, n = 22): V3[] => Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI * 2
    const d: V3 = [0, 1, 2].map((q) => side[q] * Math.cos(a) + up[q] * Math.sin(a)) as V3
    return body.out(at, d, 0.004)
  })
  tube(r, rope, ring([0, 1.125, 1.29], [0, 0.83, 0.55], [1, 0, 0]), 0.0105, 6, 1, HEAD, 0)
  tube(r, rope, ring([0, 1.27, 1.1], [0, 0.9, -0.44], [1, 0, 0]), 0.0105, 6, 1, HEAD, 0)
  for (const s of [-1, 1]) tube(r, rope, Array.from({ length: 7 }, (_, i) => { const k = i / 6; return body.out([0, 1.1 + 0.14 * k, 1.29 - 0.17 * k], [s, 0, 0], 0.004) }), 0.0095, 6, 1, HEAD, 0)
  const brow = body.out([0, 1.27, 1.12], [0, 0.55, 0.83], 0.006)
  for (const [dx, hex] of [[-0.022, t.clothB], [0, t.trim], [0.022, t.clothA]] as const) tube(r, hex, [[dx * 0.4, brow[1] + 0.03, brow[2] - 0.01], [dx, brow[1] - 0.03, brow[2] + 0.02], [dx * 1.6, brow[1] - 0.09, brow[2] + 0.05]], [0.007, 0.013, 0.011], 6, 1, HEAD, 0)

  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(r.p, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(r.n, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(r.c, 3))
  g.setAttribute('aGloss', new THREE.Float32BufferAttribute(r.gloss, 1))
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(r.si, 4))
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(r.sw, 4))
  g.setIndex(r.i)
  return g
}

const HORN = [1.1, 1, 0.92, 0.8, 0.62, 0.4, 0.1]
function hornLine(kind: 'up' | 'wide' | 'down' | 'tall', s: number): V3[] {
  // each point: out, up, ahead of the horn's foot
  const line: Record<typeof kind, V3[]> = {
    up: [[0, 0, 0], [0.06, 0.012, 0], [0.12, 0.03, 0.012], [0.17, 0.07, 0.03], [0.2, 0.12, 0.045], [0.21, 0.18, 0.05], [0.2, 0.235, 0.04]],
    wide: [[0, 0, 0], [0.08, 0.005, 0], [0.17, 0.02, 0.01], [0.26, 0.055, 0.03], [0.335, 0.12, 0.05], [0.375, 0.2, 0.05], [0.38, 0.29, 0.03]],
    down: [[0, 0, 0], [0.055, -0.004, 0.004], [0.105, -0.03, 0.02], [0.14, -0.075, 0.05], [0.155, -0.115, 0.095], [0.15, -0.13, 0.145], [0.14, -0.115, 0.185]],
    tall: [[0, 0, 0], [0.05, 0.03, -0.005], [0.095, 0.085, -0.01], [0.13, 0.16, -0.01], [0.15, 0.245, 0], [0.145, 0.33, 0.01], [0.12, 0.41, 0.01]],
  }
  return line[kind].map(([x, y, z]) => [s * (0.075 + x), 1.415 + y, 1.06 + z])
}

const A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), S = new THREE.Vector3(), U = new THREE.Vector3()
function tube(r: Raw, hex: number, line: readonly V3[], radius: number | readonly number[], sides: number, flat: number, bone: number, gloss: number, tip = hex): void {
  const from = new THREE.Color(hex), to = new THREE.Color(tip), c = new THREE.Color()
  const start = r.p.length / 3, n = line.length
  S.set(0, 0, 0)
  for (let i = 0; i < n; i++) {
    D.copy(A.set(...line[Math.min(n - 1, i + 1)])).sub(B.set(...line[Math.max(0, i - 1)])).normalize()
    if (i === 0) S.set(0, Math.abs(D.y) > 0.9 ? 0 : 1, Math.abs(D.y) > 0.9 ? 1 : 0)
    S.addScaledVector(D, -S.dot(D)).normalize()
    U.crossVectors(D, S)
    const R = typeof radius === 'number' ? radius : radius[i]
    c.copy(from).lerp(to, smooth(0.4, 0.95, i / (n - 1)))
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a) * flat
      r.p.push(line[i][0] + (S.x * x + U.x * y) * R, line[i][1] + (S.y * x + U.y * y) * R, line[i][2] + (S.z * x + U.z * y) * R)
      A.set(0, 0, 0).addScaledVector(S, x * flat).addScaledVector(U, Math.sin(a)).normalize()
      r.n.push(A.x, A.y, A.z)
      r.c.push(c.r, c.g, c.b)
      r.gloss.push(gloss)
      r.si.push(bone, 0, 0, 0)
      r.sw.push(1, 0, 0, 0)
    }
  }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < sides; j++) {
    const a = start + i * (sides + 1) + j, b = a + sides + 1
    r.i.push(a, a + 1, b + 1, a, b + 1, b)
  }
}

function ball(r: Raw, hex: number, at: V3, radius: number, bone: number): void {
  const line: V3[] = [], rs: number[] = []
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI; line.push([at[0], at[1] + Math.cos(a) * radius, at[2]]); rs.push(Math.max(0.0005, Math.sin(a) * radius)) }
  const from = r.n.length
  tube(r, hex, line, rs, 10, 1, bone, 1)
  for (let i = from; i < r.n.length; i += 3) {
    const n = A.set(r.p[i] - at[0], r.p[i + 1] - at[1], r.p[i + 2] - at[2]).normalize()
    r.n[i] = n.x; r.n[i + 1] = n.y; r.n[i + 2] = n.z
  }
}

/** One ox: walks at the speed it is told, stands and breathes, looks about, flicks its tail. */
export class Ox {
  readonly mesh: THREE.SkinnedMesh
  private readonly bones: THREE.Bone[]
  private phase: number
  private time: number
  private stride = 0

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, seed: number) {
    this.phase = (seed % 97) / 97
    this.time = (seed % 1013) / 10
    this.bones = OX_BONES.map(([name, up, at]) => {
      const b = new THREE.Bone()
      b.name = name
      const o = up < 0 ? [0, 0, 0] : (OX_BONES[up as number]![2] as readonly number[])
      b.position.set(at[0] - o[0], at[1] - o[1], at[2] - o[2])
      return b
    })
    OX_BONES.forEach(([, up], i) => { if (up >= 0) this.bones[up].add(this.bones[i]) })
    this.mesh = new THREE.SkinnedMesh(geometry, material)
    this.mesh.name = 'caravan-ox'
    this.mesh.add(this.bones[0])
    this.mesh.updateMatrixWorld(true)
    this.mesh.bind(new THREE.Skeleton(this.bones), new THREE.Matrix4())
    this.mesh.castShadow = this.mesh.receiveShadow = true
    // (a walking ox never leaves this ball)
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.85, 0.2), 1.7)
    this.mesh.scale.setScalar(0.97 + ((seed >>> 8) % 7) / 100)
  }

  /** `speed`: m/s over the ground. */
  update(dt: number, speed: number): void {
    this.time += dt
    this.phase = (this.phase + (speed * dt) / GAIT.round / this.mesh.scale.x) % 1
    const want = Math.min(1, speed / 0.5)
    this.stride += (want - this.stride) * (1 - Math.exp(-dt * 5))
    const k = this.stride, t = this.time, b = this.bones
    const still = 1 - k
    const breath = Math.sin(t * 1.7)
    const sway = Math.sin(this.phase * Math.PI * 2)
    // sinks a little so that the reaching legs meet the ground
    const drop = 0.03 * k + 0.008 * k * Math.cos(this.phase * Math.PI * 4)
    b[0].position.y = OX_BONES[0][2][1] - drop
    b[0].rotation.set(0.006 * k * Math.cos(this.phase * Math.PI * 4), 0.012 * k * sway, 0.018 * k * sway + 0.004 * Math.sin(t * 0.4) * still)
    b[0].scale.set(1 + 0.006 * breath * still, 1, 1)
    const graze = still * (0.5 + 0.5 * Math.sin(t * 0.13 + this.mesh.scale.x * 90))
    b[1].rotation.set(0.05 * k * Math.cos(this.phase * Math.PI * 4 + 0.6) + 0.1 * graze + 0.06 * k, 0.12 * still * Math.sin(t * 0.21) , 0)
    b[2].rotation.set(0.04 * k * Math.cos(this.phase * Math.PI * 4 + 1.2) - 0.05 * graze, 0.16 * still * Math.sin(t * 0.21 + 0.4) + 0.05 * Math.sin(t * 0.7) * still, 0.03 * still * Math.sin(t * 2.6) * (graze > 0.4 ? 1 : 0.2))
    const flick = Math.max(0, Math.sin(t * 0.9)) ** 6
    b[3].rotation.set(0.05 + 0.03 * Math.sin(t * 1.1), 0, 0.1 * k * sway + 0.75 * flick * Math.sin(t * 4.2))
    for (const [at, which, beat] of [[4, 'fore', GAIT.beat.fl], [7, 'fore', GAIT.beat.fr], [10, 'hind', GAIT.beat.hl], [13, 'hind', GAIT.beat.hr]] as const) {
      const f = footAt(which, this.phase - beat, k)
      const a = bendLeg(which, f.dz, f.dy + drop, f.curl)
      b[at].rotation.x = a.upper
      b[at + 1].rotation.x = a.lower
      b[at + 2].rotation.x = a.foot
    }
  }

  dispose(): void {
    this.mesh.skeleton.dispose()
    this.mesh.removeFromParent()
  }
}
