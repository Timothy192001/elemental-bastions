// A soldier of the watch in the bind pose, as one mesh with everything any of them may carry; the shader leaves out what a
// soldier does not. Three levels of detail: 0 close by, 1 across a yard, 2 far off. No DOM.
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, ExtrudeGeometry, LatheGeometry, Matrix4, Shape, SphereGeometry, Vector2, Vector3 } from 'three'
import type { FactionId } from '../../core/index.ts'
import type { SoldierKind } from './gatehouseGuards.ts'
import { FIGURE, JOINT } from './poses.ts'

export type Detail = 0 | 1 | 2

/** Things only some soldiers have, one bit each. */
export const GEAR = { body: 0, patrolSpear: 1, backShield: 2, gateSpear: 4, gateShield: 8, torch: 16, banner: 32, cloak: 64, plume: 128 } as const

export const GEAR_OF: Readonly<Record<SoldierKind, number>> = {
  spear: GEAR.patrolSpear | GEAR.backShield,
  guard: GEAR.gateSpear | GEAR.gateShield,
  torch: GEAR.torch | GEAR.backShield,
  banner: GEAR.banner,
  officer: GEAR.cloak | GEAR.plume,
}

/** What a surface is made of, for the shader: how it shines and what its grain is. */
export const STUFF = { metal: 0, cloth: 1, leather: 2, wood: 3, dark: 4 } as const
type Stuff = keyof typeof STUFF

export interface WatchLook {
  plate: number
  trim: number
  coat: number
  under: number
  leather: number
  wood: number
  flag: number
  mark: number
  flame: number
  crest: 'ridge' | 'tongues' | 'wing' | 'fin'
  /** Outline of the gate shield, half of it, from the top down: [half width, height over the grip]. */
  shield: readonly (readonly [number, number])[]
}

export const WATCH_LOOKS: Readonly<Record<FactionId, WatchLook>> = {
  stone: {
    plate: 0x858a80, trim: 0x9a7a45, coat: 0x46683a, under: 0x4a4132, leather: 0x51381f, wood: 0x80603c, flag: 0x3a6530, mark: 0xdcd3a4,
    flame: 0xffa347, crest: 'ridge', shield: [[0.3, 0.42], [0.35, 0.36], [0.35, -0.56], [0.3, -0.62], [0, -0.62]],
  },
  flame: {
    plate: 0x5a5453, trim: 0xa8612f, coat: 0x96261f, under: 0x2b2422, leather: 0x35241c, wood: 0x4c3426, flag: 0xa3211d, mark: 0xf4b860,
    flame: 0xff7a2c, crest: 'tongues', shield: [[0.1, 0.46], [0.33, 0.38], [0.37, 0], [0.3, -0.36], [0, -0.66]],
  },
  gale: {
    plate: 0xbfc7cd, trim: 0xc2ab74, coat: 0xa9b7c1, under: 0x586672, leather: 0x6b5640, wood: 0xa58a61, flag: 0xc3ccd3, mark: 0x43586b,
    flame: 0xffc27a, crest: 'wing', shield: [[0, 0.48], [0.2, 0.44], [0.34, 0.24], [0.33, -0.1], [0.2, -0.44], [0, -0.66]],
  },
  tide: {
    plate: 0x8ba1af, trim: 0x9fd3dc, coat: 0x2a628a, under: 0x2a3d4e, leather: 0x433833, wood: 0x5f5247, flag: 0x235f8c, mark: 0xe2f3f7,
    flame: 0x9fe0ff, crest: 'fin', shield: [[0.16, 0.44], [0.33, 0.34], [0.36, -0.1], [0.3, -0.5], [0.15, -0.62], [0, -0.64]],
  },
}

/** Joints a point goes with: the second one by `share`. */
type Hold = readonly [number, number, number]
const held = (j: number): Hold => [j, j, 0]
const ramp = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

interface Piece {
  color: number
  stuff: Stuff
  hold: Hold | ((p: Vector3) => Hold)
  gear?: number
  /** Darker toward the inside of things. */
  shade?: (p: Vector3) => number
  /** Emblem on it: where a point lies on the mark, 0-1 each way. Outside of that there is none. */
  mark?: (p: Vector3) => [number, number]
  /** How freely it moves in the wind, 0-1. */
  sway?: (p: Vector3) => number
}

const NO_MARK: [number, number] = [-1, -1]

/** Gathers pieces into one mesh. */
class Gather {
  private pos: number[] = []
  private nor: number[] = []
  private uv: number[] = []
  private paint: number[] = []
  private joint: number[] = []
  private stuff: number[] = []
  private index: number[] = []
  private readonly c = new Color()

  add(g: BufferGeometry, o: Piece, place?: Matrix4): this {
    if (place) g.applyMatrix4(place)
    const flip = place !== undefined && place.determinant() < 0
    const from = this.pos.length / 3
    const p = new Vector3()
    const n = new Vector3()
    const position = g.getAttribute('position')
    const normal = g.getAttribute('normal')
    this.c.set(o.color).convertLinearToSRGB()
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i)
      n.fromBufferAttribute(normal, i).normalize()
      const h = typeof o.hold === 'function' ? o.hold(p) : o.hold
      const s = o.shade?.(p) ?? 1
      const [u, v] = o.mark?.(p) ?? NO_MARK
      this.pos.push(p.x, p.y, p.z)
      this.nor.push(n.x, n.y, n.z)
      this.uv.push(u, v)
      this.paint.push(this.c.r * 255, this.c.g * 255, this.c.b * 255, s * 255)
      this.joint.push(h[0], h[1], h[2] * 255, (o.gear ?? GEAR.body))
      this.stuff.push(STUFF[o.stuff], (o.sway?.(p) ?? 0) * 255, 0, 0)
    }
    const ix = g.getIndex()
    const count = ix ? ix.count : position.count
    for (let i = 0; i < count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => from + (ix ? ix.getX(i + k) : i + k))
      this.index.push(a, flip ? c : b, flip ? b : c)
    }
    g.dispose()
    return this
  }

  build(): BufferGeometry {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3))
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2))
    g.setAttribute('aPaint', new BufferAttribute(Uint8Array.from(this.paint, Math.round), 4, true))
    g.setAttribute('aJoint', new BufferAttribute(Uint8Array.from(this.joint, Math.round), 4))
    g.setAttribute('aStuff', new BufferAttribute(Uint8Array.from(this.stuff, Math.round), 4))
    g.setIndex(this.index)
    return g
  }
}

const move = (x: number, y: number, z: number): Matrix4 => new Matrix4().makeTranslation(x, y, z)
const size = (x: number, y: number, z: number): Matrix4 => new Matrix4().makeScale(x, y, z)

/** Rings up the y axis: [height, half width, half depth, how far ahead]. */
function rings(sides: number, list: readonly (readonly [number, number, number, number?])[], x = 0): BufferGeometry {
  const g = new LatheGeometry(list.map(([y]) => new Vector2(1, y)), sides, Math.PI)
  const at = g.getAttribute('position')
  // A lathe's points run ring by ring within each segment.
  for (let i = 0; i < at.count; i++) {
    const [y, w, d, z = 0] = list[i % list.length]
    at.setXYZ(i, x + at.getX(i) * w, y, z + at.getZ(i) * d)
  }
  g.computeVertexNormals()
  // The seam's two edges share their normals.
  const n = g.getAttribute('normal')
  const last = at.count - list.length
  for (let i = 0; i < list.length; i++) {
    const v = new Vector3().fromBufferAttribute(n, i).add(new Vector3().fromBufferAttribute(n, last + i)).normalize()
    n.setXYZ(i, v.x, v.y, v.z)
    n.setXYZ(last + i, v.x, v.y, v.z)
  }
  return g
}

/** A plate cut to an outline in x and y, bevelled, its middle at z 0. */
function plate(outline: readonly (readonly [number, number])[], thick: number, bevel: number): BufferGeometry {
  const s = new Shape(outline.map(([x, y]) => new Vector2(x, y)))
  return new ExtrudeGeometry(s, { depth: thick, steps: 1, curveSegments: 1, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 1 })
    .translate(0, 0, -thick / 2)
}

const both = (half: readonly (readonly [number, number])[]): [number, number][] => {
  const out: [number, number][] = half.map(([x, y]) => [x, y])
  for (const [x, y] of [...half].reverse()) if (x > 0) out.push([-x, y])
  return out
}

/** A flat sheet cut finely enough to be bent. */
function sheet(w: number, h: number, nx: number, ny: number, bend: (x: number, y: number) => number): BufferGeometry {
  const pos: number[] = []
  const index: number[] = []
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const x = (i / nx - 0.5) * w
    const y = -(j / ny) * h
    pos.push(x, y, bend(x, y))
    if (i < nx && j < ny) {
      const a = j * (nx + 1) + i
      index.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

const trunk = (p: Vector3): Hold => [JOINT.pelvis, JOINT.chest, ramp(1.0, 1.2, p.y)]
/** A coat's skirt goes with the thigh under it, more so toward the hem. */
const skirt = (p: Vector3): Hold => [JOINT.pelvis, p.x > 0 ? JOINT.thighL : JOINT.thighR, 0.75 * ramp(1.02, 0.68, p.y) * ramp(0, 0.09, Math.abs(p.x))]

export const FLAG = { width: 0.72, height: 1.25, top: 2.02, crossbar: 2.05, staff: [-0.95, 2.3] } as const

function body(m: Gather, l: WatchLook, d: Detail): void {
  const n = [20, 10, 6][d]
  const inner = (p: Vector3): number => 0.6 + 0.4 * ramp(0.95, 1.15, p.y)
  // Breastplate with a waist, over a coat whose skirt flares to the knee.
  m.add(rings(n, d === 2
    ? [[1.0, 0.16, 0.12], [1.3, 0.2, 0.145, 0.01], [1.5, 0.09, 0.085]]
    : [[0.99, 0.162, 0.12], [1.05, 0.156, 0.117], [1.12, 0.164, 0.127, 0.004], [1.23, 0.187, 0.146, 0.012], [1.34, 0.199, 0.149, 0.012], [1.42, 0.186, 0.13, 0.002], [1.475, 0.13, 0.1, -0.004], [1.505, 0.086, 0.082, -0.006]]),
  { color: l.plate, stuff: 'metal', hold: trunk, shade: inner })
  const folds = 8
  const cloth = rings([40, 16, 7][d], d === 2
    ? [[0.64, 0.215, 0.195], [1.05, 0.165, 0.124]]
    : [[0.62, 0.222, 0.2], [0.72, 0.21, 0.186], [0.84, 0.194, 0.166], [0.95, 0.176, 0.142], [1.05, 0.164, 0.124]])
  if (d < 2) {
    const at = cloth.getAttribute('position')
    for (let i = 0; i < at.count; i++) {
      const k = 1 + 0.06 * ramp(1.0, 0.7, at.getY(i)) * Math.sin(Math.atan2(at.getX(i), at.getZ(i)) * folds)
      at.setXYZ(i, at.getX(i) * k, at.getY(i), at.getZ(i) * k)
    }
    cloth.computeVertexNormals()
  }
  m.add(cloth, { color: l.coat, stuff: 'cloth', hold: skirt, shade: (p) => (0.62 + 0.38 * ramp(1.05, 0.7, p.y)) * (1 - 0.2 * ramp(1.0, 0.7, p.y) * (0.5 - 0.5 * Math.sin(Math.atan2(p.x, p.z) * folds))) })
  if (d < 2) {
    m.add(rings(n, [[1.0, 0.17, 0.129], [1.008, 0.176, 0.135], [1.05, 0.173, 0.132], [1.058, 0.165, 0.125]]), { color: l.leather, stuff: 'leather', hold: held(JOINT.pelvis) })
    m.add(rings(n, [[1.46, 0.152, 0.118], [1.485, 0.122, 0.108], [1.5, 0.08, 0.07]]), { color: l.trim, stuff: 'metal', hold: [JOINT.chest, JOINT.head, 0.25] })
    // Plates over the hips, each a little proud of the one below; the lower rim of the breastplate.
    for (let k = d === 0 ? 2 : 0; k >= 0; k--) {
      const y = 0.985 - k * 0.042
      m.add(rings(n, [[y - 0.05, 0.192 + k * 0.009, 0.158 + k * 0.01], [y - 0.044, 0.197 + k * 0.009, 0.163 + k * 0.01], [y, 0.176 + k * 0.009, 0.14 + k * 0.01]]), { color: l.plate, stuff: 'metal', hold: skirt, shade: () => 0.92 - 0.04 * k })
    }
    if (d === 0) {
      m.add(rings(n, [[1.066, 0.16, 0.121], [1.074, 0.167, 0.128, 0.001], [1.086, 0.166, 0.128, 0.002], [1.092, 0.16, 0.121, 0.002]]), { color: l.trim, stuff: 'metal', hold: trunk })
      m.add(new BoxGeometry(0.052, 0.046, 0.016), { color: l.trim, stuff: 'metal', hold: held(JOINT.pelvis) }, move(0, 1.028, 0.137))
    }
  }

  for (const s of [1, -1] as const) {
    const [T, C, F, U, A] = s > 0 ? [JOINT.thighL, JOINT.shinL, JOINT.footL, JOINT.armL, JOINT.foreL] : [JOINT.thighR, JOINT.shinR, JOINT.footR, JOINT.armR, JOINT.foreR]
    const hx = s * FIGURE.hip.x
    const sx = s * FIGURE.shoulder.x
    const limb = [12, 7, 4][d]
    const knee = (p: Vector3): Hold => [T, C, ramp(FIGURE.knee + 0.06, FIGURE.knee - 0.06, p.y)]
    const elbow = (p: Vector3): Hold => [U, A, ramp(FIGURE.elbow + 0.05, FIGURE.elbow - 0.05, p.y)]
    m.add(rings(limb, d === 2 ? [[0.1, 0.05, 0.055], [0.5, 0.062, 0.07], [0.92, 0.08, 0.09]]
      : [[0.12, 0.045, 0.048], [0.33, 0.057, 0.066, -0.014], [0.45, 0.054, 0.06], [0.55, 0.062, 0.068], [0.75, 0.079, 0.085], [0.93, 0.084, 0.093]], hx),
    { color: d === 2 ? l.plate : l.under, stuff: d === 2 ? 'metal' : 'cloth', hold: knee, shade: (p) => 1 - 0.5 * ramp(0.5, 0.85, p.y) })
    if (d < 2) {
      m.add(rings(limb, [[0.13, 0.056, 0.062, 0], [0.16, 0.06, 0.066, 0], [0.3, 0.067, 0.076, -0.008], [0.43, 0.064, 0.071, 0], [0.45, 0.058, 0.064, 0]], hx), { color: l.plate, stuff: 'metal', hold: held(C) })
      m.add(new SphereGeometry(1, limb, 6), { color: l.trim, stuff: 'metal', hold: [T, C, 0.5] }, move(hx, 0.505, 0.022).multiply(size(0.062, 0.062, 0.062)))
    }
    // Boot.
    const boot = new SphereGeometry(1, [12, 8, 5][d], [8, 5, 3][d])
    const at = boot.getAttribute('position')
    for (let i = 0; i < at.count; i++) if (at.getY(i) < -0.35) at.setY(i, -0.35)
    boot.computeVertexNormals()
    m.add(boot, { color: l.leather, stuff: 'leather', hold: held(F), shade: () => 0.85 }, move(hx + s * 0.006, 0.034, 0.055).multiply(size(0.052, 0.097, 0.145)))
    m.add(rings(limb, [[0.05, 0.05, 0.058, -0.004], [0.15, 0.056, 0.062, -0.004]], hx), { color: l.leather, stuff: 'leather', hold: (p) => [F, C, ramp(0.08, 0.14, p.y)] })

    // Arm, vambrace, closed fist, pauldron.
    m.add(rings(limb, d === 2 ? [[0.86, 0.04, 0.042], [1.155, 0.046, 0.05], [1.45, 0.058, 0.064]]
      : [[0.9, 0.032, 0.034], [1.08, 0.043, 0.046], [1.155, 0.044, 0.049], [1.25, 0.05, 0.055], [1.4, 0.06, 0.066], [1.47, 0.04, 0.045]], sx),
    { color: d === 2 ? l.plate : l.under, stuff: d === 2 ? 'metal' : 'cloth', hold: elbow })
    if (d < 2) {
      m.add(rings(limb, [[0.9, 0.041, 0.043], [0.91, 0.045, 0.047], [1.07, 0.055, 0.057], [1.08, 0.05, 0.052]], sx), { color: l.plate, stuff: 'metal', hold: held(A) })
      m.add(new SphereGeometry(1, limb, 6), { color: l.trim, stuff: 'metal', hold: [U, A, 0.5] }, move(sx, FIGURE.elbow, -0.006).multiply(size(0.054, 0.052, 0.058)))
    }
    m.add(new SphereGeometry(1, [10, 6, 4][d], [7, 4, 3][d]), { color: l.leather, stuff: 'leather', hold: held(A) }, move(sx, FIGURE.fist + 0.005, 0.002).multiply(size(0.041, 0.054, 0.05)))
    if (d === 0) {
      // Knuckles, so a hand round a shaft reads as one.
      for (let k = 0; k < 4; k++) m.add(new SphereGeometry(1, 6, 5), { color: l.leather, stuff: 'leather', hold: held(A), shade: () => 0.92 }, move(sx - s * 0.03, FIGURE.fist - 0.022 + k * 0.017, 0.026).multiply(size(0.017, 0.0095, 0.028)))
    }
    const lames = [3, 2, 1][d]
    for (let k = lames - 1; k >= 0; k--) {
      const cap = new SphereGeometry(1, [14, 8, 5][d], [6, 4, 2][d], 0, Math.PI * 2, 0, Math.PI * 0.5)
      m.add(cap, { color: k === 0 ? l.plate : k === 1 ? l.trim : l.plate, stuff: 'metal', hold: [JOINT.chest, U, k === 0 ? 0.5 : 0.85], shade: () => 1 - 0.07 * k },
        move(sx + s * (0.012 + 0.008 * k), 1.4 - 0.05 * k, 0).multiply(new Matrix4().makeRotationZ(-s * 0.42)).multiply(size(0.1 - 0.008 * k, 0.1, 0.112 - 0.006 * k)))
    }
  }
}

function helm(m: Gather, l: WatchLook, d: Detail): void {
  const H = held(JOINT.head)
  const n = [20, 10, 6][d]
  // Closed helm: a dark opening behind a brow, cheeks that come forward to an edge.
  m.add(rings(n, d === 2 ? [[1.54, 0.085, 0.1, 0.01], [1.7, 0.104, 0.128, 0.006], [1.8, 0.085, 0.1], [1.87, 0.001, 0.001]]
    : [[1.535, 0.078, 0.092, 0.012], [1.58, 0.088, 0.112, 0.014], [1.645, 0.095, 0.121, 0.01], [1.7, 0.1, 0.126, 0.006], [1.76, 0.097, 0.12, 0.002], [1.81, 0.08, 0.099], [1.848, 0.05, 0.063], [1.866, 0.001, 0.001]]),
  { color: l.plate, stuff: 'metal', hold: H, shade: (p) => 0.75 + 0.25 * ramp(1.55, 1.64, p.y) })
  const slit = sheet(0.142, 0.026, [8, 4, 2][d], 1, (x) => Math.sqrt(1 - (x / 0.104) ** 2) * 0.1295 + 0.006)
  m.add(slit, { color: 0x050505, stuff: 'dark', hold: H }, move(0, 1.692, 0.0025))
  if (d === 2) return
  m.add(rings(n, [[1.7, 0.101, 0.1275, 0.006], [1.705, 0.108, 0.137, 0.007], [1.727, 0.107, 0.135, 0.006], [1.732, 0.1, 0.126, 0.005]]), { color: l.trim, stuff: 'metal', hold: H })
  const nose: [number, number][] = [[-0.011, 1.725], [0.011, 1.725], [0.015, 1.62], [0, 1.585], [-0.015, 1.62]]
  m.add(plate(nose, 0.014, 0.003), { color: l.trim, stuff: 'metal', hold: H }, move(0, 0, 0.134))
  // Neck guard, falling back over the collar.
  m.add(rings(n, [[1.5, 0.128, 0.142, -0.022], [1.54, 0.105, 0.124, -0.012], [1.6, 0.092, 0.115, -0.002]]), { color: l.plate, stuff: 'metal', hold: H, shade: () => 0.8 })
  // The faction's crest, cut in the plane between left and right.
  const side = new Matrix4().makeRotationY(-Math.PI / 2)
  const cut = (outline: [number, number][], thick: number, x = 0): void => {
    m.add(plate(outline, thick, thick * 0.3), { color: l.trim, stuff: 'metal', hold: H }, move(x, 0, 0).multiply(side))
  }
  switch (l.crest) {
    case 'ridge':
      cut([[0.12, 1.75], [0.125, 1.8], [0.06, 1.88], [-0.06, 1.885], [-0.125, 1.82], [-0.13, 1.7], [-0.09, 1.76], [0, 1.84], [0.08, 1.8]], 0.03)
      break
    case 'tongues':
      cut([[0.09, 1.8], [0.075, 1.88], [0.03, 1.94], [0.01, 1.89], [-0.03, 2.0], [-0.06, 1.9], [-0.115, 1.95], [-0.115, 1.8], [-0.05, 1.82], [0.03, 1.84]], 0.016)
      break
    case 'wing':
      for (const s of [1, -1]) cut([[0.05, 1.7], [0.02, 1.76], [-0.06, 1.88], [-0.15, 1.95], [-0.12, 1.85], [-0.17, 1.84], [-0.12, 1.76], [-0.14, 1.72], [-0.06, 1.68]], 0.012, s * 0.108)
      break
    case 'fin':
      cut([[0.11, 1.78], [0.09, 1.85], [0.03, 1.91], [-0.06, 1.93], [-0.16, 1.87], [-0.11, 1.83], [-0.17, 1.77], [-0.11, 1.74], [-0.05, 1.8], [0.03, 1.83]], 0.014)
      break
  }
}

const BLADE: Readonly<Record<WatchLook['crest'], readonly (readonly [number, number])[]>> = {
  ridge: [[0, 0.3], [0.034, 0.2], [0.034, 0.05], [0.016, 0]],
  tongues: [[0, 0.34], [0.02, 0.24], [0.045, 0.17], [0.026, 0.09], [0.034, 0.03], [0.014, 0]],
  wing: [[0, 0.36], [0.026, 0.12], [0.05, 0.06], [0.014, 0]],
  fin: [[0, 0.32], [0.028, 0.2], [0.02, 0.1], [0.055, 0.11], [0.03, 0.02], [0.014, 0]],
}

function gear(m: Gather, l: WatchLook, d: Detail): void {
  const rod = [8, 5, 3][d]
  const shaft = (gear: number, joint: number, from: number, to: number, r: number): void => {
    m.add(new CylinderGeometry(r * 0.9, r, to - from, rod, 1, d === 2), { color: l.wood, stuff: 'wood', hold: held(joint), gear }, move(0, (from + to) / 2, 0))
  }
  for (const [bit, joint, low] of [[GEAR.patrolSpear, JOINT.heldL, -1.02], [GEAR.gateSpear, JOINT.heldR, -1.04]] as const) {
    shaft(bit, joint, low, 1.12, 0.0155)
    m.add(plate(both(BLADE[l.crest]), 0.014, d === 0 ? 0.004 : 0), { color: l.plate, stuff: 'metal', hold: held(joint), gear: bit }, move(0, 1.12, 0))
    if (d < 2) {
      m.add(new CylinderGeometry(0.021, 0.024, 0.1, rod), { color: l.trim, stuff: 'metal', hold: held(joint), gear: bit }, move(0, 1.09, 0))
      m.add(new CylinderGeometry(0.018, 0.008, 0.09, rod), { color: l.trim, stuff: 'metal', hold: held(joint), gear: bit }, move(0, low - 0.02, 0))
      m.add(rings(rod, [[0.9, 0.034, 0.034], [0.97, 0.03, 0.03], [1.03, 0.02, 0.02]]), { color: l.coat, stuff: 'cloth', hold: held(joint), gear: bit })
    }
  }

  // Gate shield: curved, rimmed, the emblem across it.
  const curve = (g: BufferGeometry, k: number): BufferGeometry => {
    const at = g.getAttribute('position')
    for (let i = 0; i < at.count; i++) at.setZ(i, at.getZ(i) - k * at.getX(i) ** 2)
    g.computeVertexNormals()
    return g
  }
  const S = 0.29
  const shieldMark = (cy: number) => (p: Vector3): [number, number] => [p.x / (2 * S) + 0.5, (p.y - cy) / (2 * S) + 0.5]
  const cutSheet = (half: readonly (readonly [number, number])[], nx: number, ny: number): BufferGeometry => {
    // Rows across the outline, each as wide as the shield is there.
    const top = half[0][1]
    const low = half[half.length - 1][1]
    const width = (y: number): number => {
      for (let i = 1; i < half.length; i++) {
        const [a, b] = [half[i - 1], half[i]]
        if (y <= a[1] && y >= b[1] && a[1] > b[1]) return a[0] + ((b[0] - a[0]) * (a[1] - y)) / (a[1] - b[1])
      }
      return y >= top ? half[0][0] : half[half.length - 1][0]
    }
    const g = sheet(1, 1, nx, ny, () => 0)
    const at = g.getAttribute('position')
    for (let i = 0; i < at.count; i++) {
      const y = top + at.getY(i) * (top - low)
      at.setXYZ(i, at.getX(i) * 2 * Math.max(0.004, width(y)), y, 0)
    }
    return g
  }
  const [nx, ny] = [[10, 14], [6, 7], [2, 4]][d]
  for (const back of [false, true]) {
    m.add(curve(cutSheet(l.shield, nx, ny), 0.55), {
      color: back ? l.wood : l.flag, stuff: back ? 'wood' : 'cloth', hold: held(JOINT.heldL), gear: GEAR.gateShield,
      mark: back ? undefined : shieldMark(-0.06), shade: () => (back ? 0.6 : 1),
    }, move(0, 0, back ? 0.045 : 0.062))
  }
  if (d < 2) {
    // Short steps along the outline, so that the rim bends round with the sheet and does not cut across it.
    const corners = both(l.shield)
    const steps = [6, 2][d]
    const rim = corners.flatMap(([x, y], i) => {
      const [u, v] = corners[(i + 1) % corners.length]
      return Array.from({ length: steps }, (_, k) => [x + ((u - x) * k) / steps, y + ((v - y) * k) / steps] as const)
    })
    // Only the rim: a band along the outline, each step of it a front, an outer and an inner side.
    const mid = -0.08
    const ring = (kx: number, ky: number, z: number) => rim.map(([x, y]): [number, number, number] => [x * kx, mid + (y - mid) * ky, z])
    const loops = [ring(1.03, 1.02, 0), ring(1.03, 1.02, 0.034), ring(0.98, 0.985, 0.044), ring(0.92, 0.95, 0.034), ring(0.92, 0.95, 0)]
    // Seen from the front the outline runs one way or the other: the faces must look outward either way.
    const area = rim.reduce((sum, [x, y], k) => sum + x * rim[(k + 1) % rim.length][1] - rim[(k + 1) % rim.length][0] * y, 0)
    const corner: number[] = []
    for (let r = 0; r + 1 < loops.length; r++) {
      for (let k = 0; k < rim.length; k++) {
        const e = (k + 1) % rim.length
        const [a, b, c, f] = [loops[r][k], loops[r][e], loops[r + 1][e], loops[r + 1][k]]
        for (const v of area > 0 ? [a, b, c, a, c, f] : [a, c, b, a, f, c]) corner.push(...v)
      }
    }
    const band = new BufferGeometry()
    band.setAttribute('position', new BufferAttribute(new Float32Array(corner), 3))
    m.add(curve(band, 0.55), { color: l.trim, stuff: 'metal', hold: held(JOINT.heldL), gear: GEAR.gateShield }, move(0, 0, 0.038))
  }

  // Round shield slung on the back.
  const R = 0.255
  const dome = (sign: number): BufferGeometry => rings([24, 12, 7][d], sign > 0
    ? [[0.0, R, R], [0.02, R * 0.96, R * 0.96], [0.05, R * 0.6, R * 0.6], [0.064, 0.002, 0.002]]
    : [[0.0, R, R], [0.004, 0.002, 0.002]])
  const slung = move(0.02, 1.235, -0.185).multiply(new Matrix4().makeRotationX(-Math.PI / 2 - 0.08))
  m.add(dome(1), {
    color: l.flag, stuff: 'cloth', hold: held(JOINT.chest), gear: GEAR.backShield, mark: (p) => [0.5 - (p.x - 0.02) / (2 * R * 0.78), 0.5 + (p.y - 1.235) / (2 * R * 0.78)],
  }, slung)
  if (d < 2) {
    m.add(rings([24, 12][d], [[-0.008, R * 0.95, R * 0.95], [-0.008, R * 1.02, R * 1.02], [0.012, R * 1.03, R * 1.03], [0.026, R * 0.94, R * 0.94]]), { color: l.trim, stuff: 'metal', hold: held(JOINT.chest), gear: GEAR.backShield }, slung)
  }

  // Torch: a bound head in an iron cage.
  shaft(GEAR.torch, JOINT.heldR, -0.2, 0.36, 0.017)
  m.add(rings(rod + 2, [[0.3, 0.02, 0.02], [0.35, 0.044, 0.044], [0.44, 0.05, 0.05], [0.49, 0.03, 0.03], [0.5, 0.002, 0.002]]), { color: 0x1d1510, stuff: 'leather', hold: held(JOINT.heldR), gear: GEAR.torch })
  if (d === 0) {
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2
      m.add(new BoxGeometry(0.01, 0.21, 0.006), { color: 0x3a3634, stuff: 'metal', hold: held(JOINT.heldR), gear: GEAR.torch }, move(Math.sin(a) * 0.05, 0.4, Math.cos(a) * 0.05).multiply(new Matrix4().makeRotationY(a)).multiply(new Matrix4().makeRotationX(0.12)))
    }
  }

  // Banner: a tall staff, a crossbar, the cloth hung in front of it.
  shaft(GEAR.banner, JOINT.heldL, FLAG.staff[0], FLAG.staff[1], 0.019)
  m.add(new CylinderGeometry(0.013, 0.013, FLAG.width + 0.1, rod), { color: l.wood, stuff: 'wood', hold: held(JOINT.heldL), gear: GEAR.banner }, move(0, FLAG.crossbar, 0.026).multiply(new Matrix4().makeRotationZ(Math.PI / 2)))
  m.add(plate(both(BLADE[l.crest].map(([x, y]) => [x * 1.3, y * 0.7] as const)), 0.016, 0), { color: l.trim, stuff: 'metal', hold: held(JOINT.heldL), gear: GEAR.banner }, move(0, FLAG.staff[1], 0))
  const flag = sheet(FLAG.width, FLAG.height, [10, 6, 2][d], [18, 9, 3][d], () => 0)
  const at = flag.getAttribute('position')
  // Swallow-tailed.
  for (let i = 0; i < at.count; i++) {
    const v = -at.getY(i) / FLAG.height
    at.setY(i, at.getY(i) + 0.22 * Math.max(0, v - 0.6) / 0.4 * (1 - Math.abs(at.getX(i)) / (FLAG.width / 2)))
  }
  m.add(flag, {
    color: l.flag, stuff: 'cloth', hold: held(JOINT.heldL), gear: GEAR.banner,
    mark: (p) => [p.x / 0.56 + 0.5, (p.y - (FLAG.top - 0.48)) / 0.56 + 0.5],
    sway: (p) => ramp(0, 1, (FLAG.top - p.y) / FLAG.height),
  }, move(0, FLAG.top, 0.03))

  // An officer's cloak and plume.
  const cloak = sheet(1, 0.98, [14, 7, 3][d], [10, 5, 2][d], () => 0)
  const c = cloak.getAttribute('position')
  for (let i = 0; i < c.count; i++) {
    const u = c.getX(i) * 2
    const v = -c.getY(i) / 0.98
    const w = 0.17 + 0.13 * v
    const fold = 0.022 * v * Math.sin(u * 9)
    c.setXYZ(i, u * w, 1.47 - v * 0.98, -0.13 - 0.05 * v - (1 - u * u) * 0.035 + fold)
  }
  cloak.computeVertexNormals()
  m.add(cloak, { color: l.coat, stuff: 'cloth', hold: (p) => [JOINT.chest, JOINT.cloak, ramp(1.46, 1.25, p.y)], gear: GEAR.cloak, shade: (p) => 0.82 + 0.18 * ramp(0.6, 1.3, p.y) })
  const plume = new SphereGeometry(1, [12, 7, 4][d], [10, 6, 4][d])
  const q = plume.getAttribute('position')
  for (let i = 0; i < q.count; i++) {
    // Bent over the crown and down the back.
    const a = -q.getZ(i) * 1.15 + 0.35
    const r = 0.135 + 0.05 * q.getY(i)
    const thin = 0.4 + 0.6 * Math.sqrt(Math.max(0, 1 - q.getZ(i) ** 2))
    q.setXYZ(i, q.getX(i) * 0.024 * thin, 1.765 + Math.cos(a) * r, -Math.sin(a) * r - 0.01)
  }
  plume.computeVertexNormals()
  m.add(plume, { color: l.mark, stuff: 'cloth', hold: held(JOINT.head), gear: GEAR.plume })
}

export function soldierGeometry(faction: FactionId, detail: Detail): BufferGeometry {
  const m = new Gather()
  const look = WATCH_LOOKS[faction]
  body(m, look, detail)
  helm(m, look, detail)
  gear(m, look, detail)
  return m.build()
}
