// Moves the drawn hips up or down over boots that stand still.
import { Quaternion, Vector3, type Object3D } from 'three'

const at = new Vector3()
const size = new Vector3()
const over = new Quaternion()
const own = new Quaternion()
const turn = new Quaternion()
const from = new Vector3()
const to = new Vector3()

/** A leg is never pulled straighter than this share of its length. */
const FULL = 0.992

export class Leg {
  // Where hip, knee and ankle are in the world.
  private readonly p = new Float64Array(9)
  private thigh: Object3D
  private calf: Object3D
  private foot: Object3D
  ball: Object3D

  constructor(thigh: Object3D, calf: Object3D, foot: Object3D, ball: Object3D) {
    this.thigh = thigh
    this.calf = calf
    this.foot = foot
    this.ball = ball
  }

  read(): void {
    const { p } = this
    for (let i = 0; i < 3; i++) {
      const e = (i === 0 ? this.thigh : i === 1 ? this.calf : this.foot).matrixWorld.elements
      p[i * 3] = e[12]
      p[i * 3 + 1] = e[13]
      p[i * 3 + 2] = e[14]
    }
  }

  /** How far up the hip may go before this leg is as good as straight (m). A leg that already is gives nothing. */
  room(): number {
    const { p } = this
    const x = p[6] - p[0]
    const z = p[8] - p[2]
    const long = (span(p, 0, 3) + span(p, 3, 6)) * FULL
    return Math.max(0, Math.sqrt(Math.max(0, long * long - x * x - z * z)) - (p[1] - p[7]))
  }

  /** The hip has gone up by `by` (m): the knee gives way in its own plane, ankle and boot stay as they were read, or go
   *  straight up by `lift` as they leave the ground. */
  stand(by: number, lift: number): void {
    const { p } = this
    by -= lift
    const l1 = span(p, 0, 3)
    const l2 = span(p, 3, 6)
    const hy = p[1] + by
    // the thigh's and the shin's own line, and the hinge between them
    const tx = p[3] - p[0], ty = p[4] - p[1], tz = p[5] - p[2]
    const sx = p[6] - p[3], sy = p[7] - p[4], sz = p[8] - p[5]
    let nx = ty * sz - tz * sy, ny = tz * sx - tx * sz, nz = tx * sy - ty * sx
    if (nx * nx + ny * ny + nz * nz < 1e-8) return
    let ux = p[6] - p[0], uy = p[7] - hy, uz = p[8] - p[2]
    const d = Math.sqrt(ux * ux + uy * uy + uz * uz)
    if (d >= l1 + l2 || d <= Math.abs(l1 - l2) || d < 1e-6) return
    ux /= d
    uy /= d
    uz /= d
    const lean = nx * ux + ny * uy + nz * uz
    nx -= ux * lean
    ny -= uy * lean
    nz -= uz * lean
    const n = Math.sqrt(nx * nx + ny * ny + nz * nz)
    if (n < 1e-6) return
    // the side the knee is on
    const kx = (uy * nz - uz * ny) / n, ky = (uz * nx - ux * nz) / n, kz = (ux * ny - uy * nx) / n
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
    const out = Math.sqrt(Math.max(0, l1 * l1 - along * along)) * (kx * tx + ky * ty + kz * tz < 0 ? -1 : 1)
    const x = ux * along + kx * out, y = uy * along + ky * out, z = uz * along + kz * out

    // Each bone turns the short way onto its new line. The boot keeps the way it points in the world.
    this.thigh.parent!.matrixWorld.decompose(at, over, size)
    this.thigh.matrixWorld.decompose(at, own, size)
    turn.setFromUnitVectors(from.set(tx, ty, tz).divideScalar(l1), to.set(x, y, z).divideScalar(l1))
    own.premultiply(turn)
    this.thigh.quaternion.copy(over.invert()).multiply(own)
    over.copy(own)
    this.calf.matrixWorld.decompose(at, own, size)
    turn.setFromUnitVectors(from.set(sx, sy, sz).divideScalar(l2),
      to.set(p[6] - p[0] - x, p[7] - hy - y, p[8] - p[2] - z).normalize())
    own.premultiply(turn)
    this.calf.quaternion.copy(over.invert()).multiply(own)
    over.copy(own)
    this.foot.matrixWorld.decompose(at, own, size)
    this.foot.quaternion.copy(over.invert()).multiply(own)
  }
}

function span(p: Float64Array, a: number, b: number): number {
  const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2]
  return Math.sqrt(x * x + y * y + z * z)
}
