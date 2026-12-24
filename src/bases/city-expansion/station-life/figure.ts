// The people of the stations. Everybody of one station is one mesh and one draw call: the bones go to the graphics card in a
// small texture, and each person shows only the clothes and tools that are theirs.
import {
  BufferAttribute, BufferGeometry, Color, CylinderGeometry, DataTexture, DoubleSide, FloatType, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh,
  MeshDepthMaterial, MeshStandardMaterial, NearestFilter, RGBADepthPacking, RGBAFormat, Sphere, SphereGeometry, Vector3, type IUniform, type WebGLProgramParametersWithUniforms,
} from 'three'
import { BODY, JOINT, JOINTS, makeBones, solve, type Bones, type Pose } from './pose.ts'
import { bar, block, move, ramp, rings, scale, sheet, smooth, turnX, turnZ } from './shapes.ts'

/** Things only some people have, one bit each. */
export const GEAR = {
  robe: 1, jacket: 2, apron: 4, sleeves: 8, bun: 16, hood: 32, band: 64, straw: 128, beard: 256, hammer: 512, tongs: 1024,
  fist: 2048, palm: 4096, basket: 8192, short: 16384, bare: 32768, bellows: 65536, ware: 131072,
} as const

/** What a point is coloured by: the first six are each person's own, the rest are everybody's. */
const SLOT = { skin: 0, coat: 1, under: 2, trim: 3, leather: 4, hair: 5, iron: 6, wood: 7, hot: 8, dark: 9, white: 10, straw: 11 } as const
type Slot = keyof typeof SLOT

type Hold = readonly [number, number, number]
const on = (j: number): Hold => [j, j, 0]

interface Piece {
  slot: Slot
  hold: Hold | ((p: Vector3) => Hold)
  gear?: number
  shade?: (p: Vector3) => number
}

class Gather {
  private pos: number[] = []
  private nor: number[] = []
  private bone: number[] = []
  private wear: number[] = []
  private index: number[] = []

  add(g: BufferGeometry, o: Piece, place?: Matrix4): this {
    if (place) g.applyMatrix4(place)
    const flip = place !== undefined && place.determinant() < 0
    const base = this.pos.length / 3
    const p = new Vector3()
    const n = new Vector3()
    const [position, normal] = [g.getAttribute('position'), g.getAttribute('normal')]
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i)
      n.fromBufferAttribute(normal, i).normalize()
      const h = typeof o.hold === 'function' ? o.hold(p) : o.hold
      this.pos.push(p.x, p.y, p.z)
      this.nor.push(n.x, n.y, n.z)
      this.bone.push(h[0], h[1], h[2], SLOT[o.slot])
      this.wear.push(o.gear ?? 0, o.shade?.(p) ?? 1)
    }
    const ix = g.getIndex()
    const count = ix ? ix.count : position.count
    for (let i = 0; i < count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => base + (ix ? ix.getX(i + k) : i + k))
      this.index.push(a, flip ? c : b, flip ? b : c)
    }
    g.dispose()
    return this
  }

  build(): BufferGeometry {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3))
    g.setAttribute('aBone', new BufferAttribute(new Float32Array(this.bone), 4))
    g.setAttribute('aWear', new BufferAttribute(new Float32Array(this.wear), 2))
    g.setIndex(this.index)
    return g
  }
}

const trunk = (p: Vector3): Hold => [JOINT.pelvis, JOINT.chest, ramp(0.98, 1.14, p.y)]
/** A coat's skirt goes with the thigh under it, more so toward the hem. */
const skirt = (from: number, to: number, most: number) => (p: Vector3): Hold =>
  [JOINT.pelvis, p.x > 0 ? JOINT.thighL : JOINT.thighR, most * ramp(from, to, p.y) * ramp(0, 0.07, Math.abs(p.x))]

function folded(g: BufferGeometry, rows: number, from: number, to: number, deep: number, folds: number): BufferGeometry {
  const at = g.getAttribute('position')
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)]
    const k = 1 + deep * ramp(from, to, y) * Math.sin(Math.atan2(x, z) * folds)
    at.setXYZ(i, x * k, y, z * k)
  }
  return smooth(g, rows)
}

/** `fine`: seen from nearby; otherwise a third of the triangles. */
export function personGeometry(fine: boolean): BufferGeometry {
  const m = new Gather()
  const n = fine ? 18 : 9
  const limb = fine ? 10 : 6
  const B = BODY

  // ----- the trunk: a crossed coat over a shirt, or a bare chest -----
  const torso: [number, number, number, number?][] = [
    [0.93, 0.155, 0.112, -0.006], [1.03, 0.142, 0.103, 0], [1.13, 0.152, 0.112, 0.004], [1.25, 0.176, 0.128, 0.008], [1.35, 0.186, 0.126, 0.002],
    [1.42, 0.168, 0.106, -0.006], [1.465, 0.105, 0.08, -0.01], [1.485, 0.066, 0.064, -0.008],
  ]
  const wrap = torso.map(([y, w, d, z = 0]) => [y, w + 0.012, d + 0.012, z] as [number, number, number, number])
  m.add(rings(n, torso), { slot: 'skin', hold: trunk, gear: GEAR.bare })
  m.add(rings(n, wrap), { slot: 'coat', hold: trunk, gear: GEAR.robe | GEAR.jacket | GEAR.short, shade: (p) => 0.78 + 0.22 * ramp(0.95, 1.25, p.y) })
  // the collar's two sides, crossing left over right
  for (const s of [1, -1]) {
    const depth = (x: number, y: number): number => {
      let i = 0
      while (i < wrap.length - 2 && wrap[i + 1][0] < y) i++
      const [a, b] = [wrap[i], wrap[i + 1]]
      const k = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0])))
      const [w, d, z] = [1, 2, 3].map((c) => a[c]! + (b[c]! - a[c]!) * k)
      return z + d * Math.sqrt(Math.max(0, 1 - (x / w) ** 2))
    }
    const c = sheet(0.05, 0.42, 1, fine ? 8 : 4, () => [0, 0, 0])
    const at = c.getAttribute('position')
    for (let i = 0; i < at.count; i++) {
      const v = -at.getY(i) / 0.42
      const y = 1.482 - v * 0.42
      const x = s * (0.066 - 0.135 * v) + at.getX(i)
      at.setXYZ(i, x, y, depth(x, y) + (s > 0 ? 0.011 : 0.006))
    }
    c.computeVertexNormals()
    m.add(c, { slot: 'trim', hold: trunk, gear: GEAR.robe | GEAR.jacket | GEAR.short })
  }
  // sash, with its knot and ends
  m.add(rings(n, [[0.985, 0.158, 0.12], [0.995, 0.166, 0.127], [1.05, 0.162, 0.123], [1.062, 0.153, 0.114]]), { slot: 'trim', hold: on(JOINT.pelvis) })
  if (fine) {
    m.add(block(0.05, 0.045, 0.03), { slot: 'trim', hold: on(JOINT.pelvis) }, move(0.03, 1.02, 0.132))
    for (const s of [0, 1]) m.add(block(0.032, 0.2 + s * 0.05, 0.007, 0.002), { slot: 'trim', hold: (p) => [JOINT.pelvis, JOINT.thighL, 0.55 * ramp(1, 0.8, p.y)] }, move(0.02 + s * 0.035, 0.9 - s * 0.02, 0.142).multiply(turnZ(0.1 - s * 0.24)))
  }

  // ----- below the sash -----
  const long = 8
  const robe = rings(fine ? 34 : 14, [[0.13, 0.235, 0.215], [0.32, 0.222, 0.198], [0.55, 0.2, 0.172], [0.78, 0.182, 0.146], [0.93, 0.168, 0.125], [1.02, 0.156, 0.115]])
  m.add(folded(robe, 6, 0.95, 0.4, 0.06, long), {
    slot: 'coat', gear: GEAR.robe,
    // the hem goes with the shins of a long robe, but never all the way: cloth lags
    hold: (p) => (p.y > 0.5 ? skirt(0.98, 0.6, 0.74)(p) : [p.x > 0 ? JOINT.thighL : JOINT.thighR, JOINT.pelvis, 0.26 + 0.2 * ramp(0.5, 0.13, p.y) + 0.14 * (1 - ramp(0, 0.1, Math.abs(p.x)))]),
    shade: (p) => 0.86 + 0.14 * Math.sin(Math.atan2(p.x, p.z) * long) * ramp(0.95, 0.4, p.y),
  })
  const tails = rings(fine ? 28 : 12, [[0.68, 0.225, 0.172], [0.76, 0.218, 0.162], [0.86, 0.202, 0.146], [0.94, 0.18, 0.13], [1.02, 0.158, 0.116]])
  m.add(folded(tails, 5, 1, 0.7, 0.035, 6), { slot: 'coat', hold: skirt(0.99, 0.82, 0.96), gear: GEAR.jacket | GEAR.short, shade: (p) => 0.74 + 0.26 * ramp(0.98, 0.7, p.y) })
  m.add(rings(n, [[0.84, 0.15, 0.115], [0.93, 0.152, 0.112], [1.02, 0.146, 0.106]]), { slot: 'under', hold: on(JOINT.pelvis) })
  const apron = sheet(0.3, 0.78, fine ? 6 : 2, fine ? 10 : 4, () => [0, 0, 0])
  const ap = apron.getAttribute('position')
  for (let i = 0; i < ap.count; i++) {
    const y = 1.33 + ap.getY(i)
    const x = ap.getX(i) * (y > 1.05 ? 0.72 : 1.05)
    ap.setXYZ(i, x, y, (y > 1.02 ? 0.15 : 0.15 + 0.07 * ramp(1.02, 0.55, y)) - 1.35 * x * x)
  }
  apron.computeVertexNormals()
  m.add(apron, { slot: 'leather', hold: (p) => (p.y > 1.0 ? trunk(p) : skirt(1, 0.6, 0.62)(p)), gear: GEAR.apron, shade: (p) => 0.9 + 0.1 * ramp(0.6, 1, p.y) })

  for (const s of [1, -1] as const) {
    const [T, C, F, U, A, H] = s > 0
      ? [JOINT.thighL, JOINT.shinL, JOINT.footL, JOINT.armL, JOINT.foreL, JOINT.handL]
      : [JOINT.thighR, JOINT.shinR, JOINT.footR, JOINT.armR, JOINT.foreR, JOINT.handR]
    const [hx, sx] = [s * B.hipX, s * B.shoulderX]
    const kneeY = B.hipY - B.thigh
    const elbowY = B.shoulderY - B.upper
    const wristY = elbowY - B.fore
    const knee = (p: Vector3): Hold => [T, C, ramp(kneeY + 0.07, kneeY - 0.07, p.y)]
    const elbow = (p: Vector3): Hold => [U, A, ramp(elbowY + 0.055, elbowY - 0.055, p.y)]
    // loose trousers tucked into bound boots; under a long robe only their lower half, so that no knee comes through
    m.add(rings(limb, [[0.2, 0.046, 0.05], [0.3, 0.071, 0.078, -0.01], [0.42, 0.073, 0.078], [0.47, 0.04, 0.04]], hx), { slot: 'under', hold: knee, gear: GEAR.robe })
    m.add(rings(limb, [[0.2, 0.046, 0.05], [0.3, 0.071, 0.078, -0.01], [0.42, 0.075, 0.08], [0.55, 0.076, 0.082], [0.7, 0.078, 0.084], [0.82, 0.072, 0.078], [0.94, 0.066, 0.074]], hx), { slot: 'under', hold: knee, gear: GEAR.jacket | GEAR.short | GEAR.bare, shade: (p) => 1 - 0.35 * ramp(0.6, 0.9, p.y) })
    m.add(rings(limb, [[0.05, 0.043, 0.052, -0.004], [0.14, 0.044, 0.05, -0.004], [0.25, 0.058, 0.064, -0.01], [0.275, 0.05, 0.056, -0.01]], hx), { slot: 'leather', hold: (p) => [F, C, ramp(0.07, 0.13, p.y)] })
    const boot = new SphereGeometry(1, fine ? 12 : 7, fine ? 8 : 5)
    const at = boot.getAttribute('position')
    for (let i = 0; i < at.count; i++) if (at.getY(i) < -0.38) at.setY(i, -0.38)
    boot.computeVertexNormals()
    m.add(boot, { slot: 'leather', hold: on(F), shade: () => 0.85 }, move(hx + s * 0.005, 0.034, 0.05).multiply(scale(0.048, 0.088, 0.135)))

    // the arm in skin, and what covers it
    m.add(new SphereGeometry(1, limb, 6), { slot: 'skin', hold: [JOINT.chest, U, 0.6], gear: GEAR.bare }, move(sx - s * 0.014, 1.398, 0).multiply(scale(0.062, 0.062, 0.066)))
    m.add(rings(limb, [[wristY - 0.005, 0.025, 0.028], [wristY + 0.1, 0.034, 0.038], [elbowY - 0.05, 0.041, 0.044], [elbowY, 0.037, 0.041], [elbowY + 0.12, 0.049, 0.053, 0.004], [1.4, 0.052, 0.058], [1.45, 0.03, 0.035]], sx), { slot: 'skin', hold: elbow })
    const cuff = (list: [number, number, number, number?][], gear: number): void => {
      m.add(rings(limb, list, sx), { slot: 'coat', hold: (p) => (p.y > 1.38 ? [JOINT.chest, U, ramp(1.47, 1.36, p.y)] : elbow(p)), gear, shade: (p) => 0.84 + 0.16 * ramp(0.95, 1.2, p.y) })
    }
    // wide sleeves that hang below the wrist; narrow ones; ones that end above the elbow
    cuff([[0.9, 0.052, 0.06], [0.905, 0.07, 0.098, -0.03], [1.02, 0.064, 0.08, -0.016], [1.14, 0.06, 0.066], [1.28, 0.064, 0.07], [1.4, 0.074, 0.08], [1.465, 0.04, 0.05]], GEAR.sleeves)
    cuff([[0.905, 0.036, 0.04], [0.91, 0.044, 0.048], [1.14, 0.051, 0.055], [1.28, 0.06, 0.066], [1.4, 0.072, 0.078], [1.465, 0.04, 0.05]], GEAR.jacket)
    cuff([[1.17, 0.052, 0.057], [1.175, 0.066, 0.072], [1.28, 0.064, 0.07], [1.4, 0.073, 0.079], [1.465, 0.04, 0.05]], GEAR.short)
    m.add(rings(limb, [[wristY + 0.015, 0.032, 0.035], [wristY + 0.02, 0.037, 0.04], [wristY + 0.12, 0.045, 0.049], [wristY + 0.125, 0.04, 0.044]], sx), { slot: 'leather', hold: on(A), gear: GEAR.short | GEAR.bare })

    // ----- hands, modelled about the hand's own middle: +y the fingers or the shaft, +z the push -----
    m.add(new SphereGeometry(1, limb, 7), { slot: 'skin', hold: on(H), gear: GEAR.fist }, scale(0.036, 0.046, 0.042))
    if (fine) {
      for (let k = 0; k < 4; k++) m.add(new SphereGeometry(1, 7, 5), { slot: 'skin', hold: on(H), gear: GEAR.fist, shade: () => 0.94 }, move(-s * 0.004, -0.03 + k * 0.02, 0.031).multiply(scale(0.022, 0.0115, 0.017)))
      m.add(new SphereGeometry(1, 7, 5), { slot: 'skin', hold: on(H), gear: GEAR.fist, shade: () => 0.92 }, move(-s * 0.026, 0.012, 0.018).multiply(turnX(0.5)).multiply(scale(0.012, 0.028, 0.013)))
    }
    m.add(new SphereGeometry(1, limb, 7), { slot: 'skin', hold: on(H), gear: GEAR.palm }, move(0, 0.018, 0).multiply(scale(0.038, 0.046, 0.017)))
    if (fine) {
      for (let k = 0; k < 4; k++) m.add(bar([(k - 1.5) * 0.017, 0.045, 0], [(k - 1.5) * 0.02, 0.112 - Math.abs(k - 1.4) * 0.011, 0.006], 0.0088, 0.007, 6), { slot: 'skin', hold: on(H), gear: GEAR.palm })
      m.add(bar([-s * 0.03, 0.005, 0.004], [-s * 0.055, 0.05, 0.014], 0.011, 0.008, 6), { slot: 'skin', hold: on(H), gear: GEAR.palm })
    } else m.add(block(0.07, 0.07, 0.014), { slot: 'skin', hold: on(H), gear: GEAR.palm }, move(0, 0.085, 0.004))
  }

  // ----- the head -----
  const head = on(JOINT.head)
  m.add(rings(limb, [[1.44, 0.056, 0.058, -0.01], [1.5, 0.05, 0.052, -0.004], [1.57, 0.05, 0.052, 0]]), { slot: 'skin', hold: [JOINT.chest, JOINT.head, 0.5], shade: () => 0.82 })
  const hn = fine ? 18 : 9
  m.add(rings(hn, [[1.525, 0.004, 0.004, 0.052], [1.53, 0.026, 0.026, 0.045], [1.555, 0.049, 0.062, 0.022], [1.59, 0.062, 0.081, 0.01], [1.64, 0.07, 0.09, 0.004], [1.69, 0.074, 0.093, 0], [1.735, 0.069, 0.088, -0.004], [1.77, 0.05, 0.065, -0.006], [1.788, 0.004, 0.004, -0.008]]),
    { slot: 'skin', hold: head, shade: (p) => 0.86 + 0.14 * ramp(1.53, 1.6, p.y) })
  if (fine) {
    const nose = new SphereGeometry(1, 8, 6)
    m.add(nose, { slot: 'skin', hold: head, shade: () => 0.96 }, move(0, 1.635, 0.096).multiply(turnX(-0.25)).multiply(scale(0.0125, 0.026, 0.016)))
    m.add(new SphereGeometry(1, 8, 4), { slot: 'skin', hold: head, shade: () => 0.62 }, move(0, 1.592, 0.0855).multiply(scale(0.021, 0.0045, 0.006)))
    for (const s of [1, -1]) {
      m.add(new SphereGeometry(1, 8, 6), { slot: 'white', hold: head }, move(s * 0.029, 1.664, 0.0795).multiply(scale(0.0135, 0.0075, 0.007)))
      m.add(new SphereGeometry(1, 8, 6), { slot: 'dark', hold: head }, move(s * 0.0285, 1.664, 0.0845).multiply(scale(0.0062, 0.0072, 0.004)))
      m.add(bar([s * 0.014, 1.683, 0.0895], [s * 0.046, 1.687, 0.077], 0.0042, 0.003, 5), { slot: 'hair', hold: head })
      m.add(new SphereGeometry(1, 6, 5), { slot: 'skin', hold: head, shade: () => 0.9 }, move(s * 0.073, 1.648, -0.004).multiply(scale(0.009, 0.02, 0.013)))
    }
  }
  // hair: a cap that leaves the face free, and a knot on the crown
  const cap = new SphereGeometry(1, hn, fine ? 10 : 6)
  const c = cap.getAttribute('position')
  for (let i = 0; i < c.count; i++) {
    const [x, y, z] = [c.getX(i), c.getY(i), c.getZ(i)]
    // the hairline: high over the brow, down to the nape behind
    const low = z > 0 ? 0.42 - 0.75 * Math.abs(x) ** 2 : -0.62
    const k = y < low ? 0.86 : 1
    c.setXYZ(i, x * 0.08 * k, Math.max(y, low) * 0.1, z * 0.098 * k)
  }
  cap.computeVertexNormals()
  m.add(cap, { slot: 'hair', hold: head, gear: GEAR.bun | GEAR.band }, move(0, 1.697, -0.006))
  m.add(new SphereGeometry(1, limb, 6), { slot: 'hair', hold: head, gear: GEAR.bun }, move(0, 1.812, -0.035).multiply(scale(0.034, 0.03, 0.034)))
  m.add(new CylinderGeometry(0.018, 0.022, 0.014, limb), { slot: 'trim', hold: head, gear: GEAR.bun }, move(0, 1.79, -0.032))
  m.add(rings(hn, [[1.7, 0.077, 0.094, -0.003], [1.703, 0.0835, 0.1015, -0.004], [1.728, 0.082, 0.1, -0.005], [1.731, 0.074, 0.092, -0.005]]), { slot: 'trim', hold: head, gear: GEAR.band })
  if (fine) for (const s of [0, 1]) m.add(block(0.022, 0.15, 0.005, 0.0015), { slot: 'trim', hold: [JOINT.head, JOINT.chest, 0.3], gear: GEAR.band }, move(0.012 - s * 0.028, 1.64, -0.112).multiply(turnZ(0.12 - s * 0.3)).multiply(turnX(0.12)))
  // beard
  m.add(rings(hn, [[1.475, 0.004, 0.004, 0.07], [1.5, 0.028, 0.022, 0.062], [1.545, 0.05, 0.05, 0.04], [1.59, 0.064, 0.074, 0.02], [1.625, 0.068, 0.076, 0.009]]), { slot: 'hair', hold: head, gear: GEAR.beard })
  // hood: up over the head, open in front, its cape on the shoulders
  const hood = new SphereGeometry(1, fine ? 22 : 11, fine ? 14 : 7)
  const q = hood.getAttribute('position')
  for (let i = 0; i < q.count; i++) {
    const [x, y, z] = [q.getX(i), q.getY(i), q.getZ(i)]
    // the front is pushed in: what is left of it is the opening's edge
    const open = z > 0.35 ? 0.35 + (z - 0.35) * 0.05 : z
    q.setXYZ(i, x * 0.108, y * 0.15 + (y > 0 && z < 0 ? 0.012 * -z : 0), open * 0.135)
  }
  hood.computeVertexNormals()
  m.add(hood, { slot: 'coat', hold: head, gear: GEAR.hood, shade: (p) => (p.z > 0.02 ? 0.45 : 1) }, move(0, 1.675, 0.004))
  m.add(rings(n, [[1.36, 0.235, 0.165, -0.008], [1.4, 0.215, 0.15, -0.008], [1.47, 0.14, 0.115, -0.01], [1.53, 0.088, 0.098, -0.008]]), { slot: 'coat', hold: (p) => [JOINT.chest, JOINT.head, 0.5 * ramp(1.44, 1.56, p.y)], gear: GEAR.hood })
  // a broad straw hat
  m.add(rings(fine ? 22 : 10, [[1.7, 0.09, 0.105], [1.705, 0.235, 0.235], [1.716, 0.236, 0.236], [1.78, 0.115, 0.115], [1.845, 0.022, 0.022], [1.85, 0.001, 0.001]]), { slot: 'straw', hold: head, gear: GEAR.straw, shade: (p) => (p.y < 1.708 ? 0.6 : 1) })

  // ----- what is in the hands -----
  const R = on(JOINT.handR)
  const L = on(JOINT.handL)
  m.add(bar([0, -0.09, 0], [0, 0.36, 0], 0.0145, 0.013, limb), { slot: 'wood', hold: R, gear: GEAR.hammer })
  m.add(block(0.056, 0.056, 0.1, 0.008), { slot: 'iron', hold: R, gear: GEAR.hammer }, move(0, 0.35, 0.02))
  m.add(rings(8, [[-0.05, 0.02, 0.02], [0.0, 0.028, 0.028]]), { slot: 'iron', hold: R, gear: GEAR.hammer }, move(0, 0.35, -0.03).multiply(turnX(Math.PI / 2)))
  for (const s of [1, -1]) {
    m.add(bar([s * 0.018, -0.12, 0], [-s * 0.004, 0.24, 0], 0.007, 0.007, 6), { slot: 'iron', hold: L, gear: GEAR.tongs })
    m.add(bar([-s * 0.004, 0.24, 0], [-s * 0.017, 0.36, 0], 0.008, 0.007, 6), { slot: 'iron', hold: L, gear: GEAR.tongs })
  }
  m.add(block(0.034, 0.32, 0.017, 0.004), { slot: 'hot', hold: L, gear: GEAR.tongs, shade: (p) => ramp(0.3, 0.42, p.y) }, move(0, 0.47, 0))
  m.add(bar([-0.13, 0, 0], [0.13, 0, 0], 0.016, 0.016, limb), { slot: 'wood', hold: R, gear: GEAR.bellows })
  // a jar to show round
  m.add(rings(limb + 2, [[-0.001, 0.001, 0.001], [0, 0.034, 0.034], [0.05, 0.056, 0.056], [0.1, 0.045, 0.045], [0.125, 0.026, 0.026], [0.14, 0.032, 0.032], [0.139, 0.02, 0.02]]), { slot: 'trim', hold: R, gear: GEAR.ware }, move(0, 0.05, 0.03).multiply(turnX(0.15)))
  // a basket in the crook of the left arm
  const B0 = move(0.24, 0.86, 0.02)
  m.add(rings(fine ? 16 : 8, [[0, 0.004, 0.004], [0.001, 0.09, 0.07], [0.12, 0.125, 0.1], [0.135, 0.13, 0.105], [0.134, 0.115, 0.09], [0.1, 0.1, 0.08]]), { slot: 'straw', hold: on(JOINT.pelvis), gear: GEAR.basket, shade: (p) => 0.8 + 0.2 * Math.sin(p.y * 190) }, B0.clone())
  for (let k = 0; k < (fine ? 6 : 3); k++) m.add(new SphereGeometry(1, 7, 5), { slot: k % 2 ? 'trim' : 'coat', hold: on(JOINT.pelvis), gear: GEAR.basket }, B0.clone().multiply(move(Math.sin(k * 2.2) * 0.06, 0.125, Math.cos(k * 2.2) * 0.045)).multiply(scale(0.038, 0.036, 0.038)))
  if (fine) {
    let was: [number, number, number] | null = null
    for (let k = 0; k <= 8; k++) {
      const a = (k / 8) * Math.PI
      const p: [number, number, number] = [0.24, 0.98 + Math.sin(a) * 0.17, 0.02 + Math.cos(a) * 0.1]
      if (was) m.add(bar(was, p, 0.009, 0.009, 6), { slot: 'straw', hold: on(JOINT.pelvis), gear: GEAR.basket })
      was = p
    }
  }
  return m.build()
}

// ---------- the material ----------

/** Texels of a person: three rows for every joint, then six colours. */
const COLORS = 6
const WIDE = JOINTS * 3 + COLORS

const BONES_GLSL = /* glsl */ `
uniform highp sampler2D uBones;
attribute vec4 aBone;
attribute vec2 aWear;
attribute vec3 aWho;
mat4 ebJoint(int j) {
  int x = j * 3;
  int y = int(aWho.x + 0.5);
  vec4 a = texelFetch(uBones, ivec2(x, y), 0);
  vec4 b = texelFetch(uBones, ivec2(x + 1, y), 0);
  vec4 c = texelFetch(uBones, ivec2(x + 2, y), 0);
  return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0);
}
mat4 ebBody() {
  return ebJoint(int(aBone.x + 0.5)) * (1.0 - aBone.z) + ebJoint(int(aBone.y + 0.5)) * aBone.z;
}
// What this person does not wear shrinks to nothing.
float ebWorn() {
  int bits = int(aWear.x + 0.5);
  return bits == 0 || (bits & int(aWho.y + 0.5)) != 0 ? 1.0 : 0.0;
}
`

/** The light of a station's two fires on whatever stands near: xyz where each is, w how strong. No real lights: their
 *  number would change every material of the scene. `uHot`: how hot the iron in the tongs is, 0-1. */
export interface FireLight { uFire: IUniform<Float32Array>; uHot: IUniform<number> }
export const makeFireLight = (): FireLight => ({ uFire: { value: new Float32Array(8) }, uHot: { value: 0 } })

export const FIRE_GLSL = /* glsl */ `
uniform vec4 uFire[2];
vec3 ebFireLight(vec3 at, vec3 color) {
  float near = 0.0;
  for (int i = 0; i < 2; i++) { vec3 d = at - uFire[i].xyz; near += uFire[i].w / (1.0 + 2.6 * dot(d, d)); }
  return color * vec3(1.0, 0.42, 0.12) * near;
}
float ebHash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float ebGrain(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(ebHash(i), ebHash(i + vec3(1, 0, 0)), f.x), mix(ebHash(i + vec3(0, 1, 0)), ebHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(ebHash(i + vec3(0, 0, 1)), ebHash(i + vec3(1, 0, 1)), f.x), mix(ebHash(i + vec3(0, 1, 1)), ebHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
`

export function personMaterial(bones: DataTexture, light: FireLight): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ roughness: 0.85, metalness: 0, side: DoubleSide })
  mat.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, light, { uBones: { value: bones } })
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${BONES_GLSL}\nvarying vec3 vTone; varying vec3 vAt; varying vec3 vOwn; flat varying int vSlot; varying float vShade;`)
      .replace('#include <beginnormal_vertex>', 'mat4 ebM = ebBody();\nvec3 objectNormal = mat3(ebM) * normal;')
      .replace('#include <begin_vertex>', /* glsl */ `
        vec3 transformed = (ebM * vec4(position, 1.0)).xyz * ebWorn();
        vAt = transformed; vOwn = position;
        vSlot = int(aBone.w + 0.5);
        vShade = aWear.y;
        vTone = vSlot < ${COLORS} ? texelFetch(uBones, ivec2(${JOINTS * 3} + vSlot, int(aWho.x + 0.5)), 0).rgb : vec3(0.0);`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FIRE_GLSL}\nuniform float uHot;\nvarying vec3 vTone; varying vec3 vAt; varying vec3 vOwn; flat varying int vSlot; varying float vShade;`)
      .replace('#include <color_fragment>', /* glsl */ `
        vec3 tone = vTone;
        if (vSlot == ${SLOT.iron}) tone = vec3(0.13, 0.135, 0.145);
        if (vSlot == ${SLOT.wood}) tone = vec3(0.19, 0.105, 0.05);
        if (vSlot == ${SLOT.hot}) tone = vec3(0.10, 0.095, 0.095);
        if (vSlot == ${SLOT.dark}) tone = vec3(0.012, 0.008, 0.006);
        if (vSlot == ${SLOT.white}) tone = vec3(0.6, 0.57, 0.52);
        if (vSlot == ${SLOT.straw}) tone = vec3(0.50, 0.35, 0.14);
        // weave and wear
        bool cloth = vSlot >= ${SLOT.coat} && vSlot <= ${SLOT.leather};
        if (cloth) tone *= 0.84 + 0.2 * ebGrain(vOwn * 34.0) + 0.1 * ebGrain(vOwn * 9.0);
        if (vSlot == ${SLOT.hair}) tone *= 0.7 + 0.6 * ebGrain(vOwn * vec3(150.0, 22.0, 60.0));
        diffuseColor.rgb = tone * (vSlot == ${SLOT.hot} ? 1.0 : vShade);`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = vSlot == ${SLOT.iron} ? 0.42 : vSlot == ${SLOT.skin} ? 0.58 : vSlot == ${SLOT.leather} || vSlot == ${SLOT.hair} ? 0.6 : vSlot == ${SLOT.dark} ? 0.15 : 0.9;`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = vSlot == ${SLOT.iron} ? 0.75 : 0.0;`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `
        totalEmissiveRadiance += ebFireLight(vAt, diffuseColor.rgb);
        if (vSlot == ${SLOT.hot}) {
          float h = uHot * vShade;
          totalEmissiveRadiance += vec3(2.6, 0.62 * h + 0.08, 0.16 * h * h) * h * h;
        }`)
  }
  mat.customProgramCacheKey = () => 'eb-station-person'
  return mat
}

function shadowMaterial(bones: DataTexture): MeshDepthMaterial {
  const mat = new MeshDepthMaterial({ depthPacking: RGBADepthPacking })
  mat.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    s.uniforms.uBones = { value: bones }
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${BONES_GLSL}`)
      .replace('#include <begin_vertex>', 'vec3 transformed = (ebBody() * vec4(position, 1.0)).xyz * ebWorn();')
  }
  mat.customProgramCacheKey = () => 'eb-station-person-shadow'
  return mat
}

// ---------- the people of a station ----------

export interface PersonSpec {
  gear: number
  /** 0xrrggbb, in the order of the first six slots. */
  colors: readonly [skin: number, coat: number, under: number, trim: number, leather: number, hair: number]
  /** 1 is 1.79 m. */
  size?: number
}

/** The two shapes everybody is drawn from; one pair for all stations. */
export interface PersonShapes { near: BufferGeometry; far: BufferGeometry }
export const makePersonShapes = (): PersonShapes => ({ near: personGeometry(true), far: personGeometry(false) })

function crowdOf(shape: BufferGeometry, who: InstancedBufferAttribute, count: number): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry()
  for (const [name, a] of Object.entries(shape.attributes)) g.setAttribute(name, a)
  g.setIndex(shape.index)
  g.setAttribute('aWho', who)
  g.instanceCount = count
  return g
}

export class People {
  readonly mesh: Mesh
  private readonly data: Float32Array<ArrayBuffer>
  private readonly texture: DataTexture
  private readonly shapes: [InstancedBufferGeometry, InstancedBufferGeometry]
  private readonly sizes: number[]
  private readonly bones: Bones = makeBones()
  /** For everybody: the left hand, the right hand, and the ends of a 0.35 m tool in each (x, y, z). */
  readonly hands: Float32Array

  constructor(specs: readonly PersonSpec[], shapes: PersonShapes, light: FireLight, shadows: boolean) {
    const n = specs.length
    this.data = new Float32Array(WIDE * n * 4)
    this.hands = new Float32Array(n * 12)
    this.sizes = specs.map((s) => s.size ?? 1)
    this.texture = new DataTexture(this.data, WIDE, n, RGBAFormat, FloatType)
    this.texture.minFilter = this.texture.magFilter = NearestFilter
    const who = new Float32Array(n * 3)
    const c = new Color()
    specs.forEach((s, i) => {
      who[i * 3] = i
      who[i * 3 + 1] = s.gear
      s.colors.forEach((hex, k) => {
        c.set(hex)
        this.data.set([c.r, c.g, c.b, 1], (i * WIDE + JOINTS * 3 + k) * 4)
      })
    })
    const whoAt = new InstancedBufferAttribute(who, 3)
    this.shapes = [crowdOf(shapes.near, whoAt, n), crowdOf(shapes.far, whoAt, n)]
    this.mesh = new Mesh(this.shapes[0], personMaterial(this.texture, light))
    this.mesh.customDepthMaterial = shadowMaterial(this.texture)
    this.mesh.castShadow = shadows
    this.mesh.receiveShadow = true
  }

  /** The ground all of them stay on, for culling. */
  bounds(x: number, y: number, z: number, r: number): void {
    for (const g of this.shapes) g.boundingSphere = new Sphere(new Vector3(x, y + 1, z), r)
  }

  detail(near: boolean): void {
    this.mesh.geometry = this.shapes[near ? 0 : 1]
  }

  /** Puts person `i` at a place, holding themselves as `p` says. */
  set(i: number, p: Pose, x: number, y: number, z: number, yaw: number, lookYaw = 0, lookPitch = 0): void {
    const k = this.sizes[i]
    const [c, s] = [Math.cos(yaw) * k, Math.sin(yaw) * k]
    const { m, hand } = solve(p, this.bones, lookYaw, lookPitch)
    let at = i * WIDE * 4
    for (let j = 0; j < JOINTS; j++) {
      const f = j * 12
      for (let v = 0; v < 4; v++) {
        const [mx, my, mz] = [m[f + v], m[f + 4 + v], m[f + 8 + v]]
        this.data[at + v] = c * mx + s * mz + (v === 3 ? x : 0)
        this.data[at + 4 + v] = k * my + (v === 3 ? y : 0)
        this.data[at + 8 + v] = -s * mx + c * mz + (v === 3 ? z : 0)
      }
      at += 12
    }
    const h = i * 12
    for (let e = 0; e < 4; e++) {
      const side = (e % 2) * 3
      const reach = e < 2 ? 0 : 0.35
      const [hx, hy, hz] = [0, 1, 2].map((v) => hand[side + v] + hand[6 + side + v] * reach)
      this.hands[h + e * 3] = x + c * hx + s * hz
      this.hands[h + e * 3 + 1] = y + k * hy
      this.hands[h + e * 3 + 2] = z - s * hx + c * hz
    }
  }

  /** Only the first `n` are drawn. */
  show(n: number): void {
    for (const g of this.shapes) g.instanceCount = n
  }

  flush(): void {
    this.texture.needsUpdate = true
  }

  dispose(): void {
    for (const g of this.shapes) g.dispose()
    ;(this.mesh.material as MeshStandardMaterial).dispose()
    this.mesh.customDepthMaterial?.dispose()
    this.texture.dispose()
  }
}
