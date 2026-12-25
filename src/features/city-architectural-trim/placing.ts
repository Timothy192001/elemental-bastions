// Lays a faction's pieces along what the survey found: one matrix a piece, in the building's own frame. Pure.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import type { V3 } from '../../bases/city-details/modular-buildings/mesh-kit.ts'
import type { PieceLook } from './looks.ts'
import type { Run, Spot, Survey } from './survey.ts'

const X = new THREE.Vector3()
const Y = new THREE.Vector3()
const Z = new THREE.Vector3()
const P = new THREE.Vector3()

/** A piece between two points of a run, square to it and stretched to fill it. */
function between(a: V3, b: V3, out: V3, long: number, tall: number): THREE.Matrix4 {
  Z.set(...out)
  X.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
  const wide = X.length() / long
  X.normalize()
  // the piece keeps its right hand on its right, whichever way the run was drawn
  Y.crossVectors(Z, X)
  if (Y.y < 0) {
    X.negate()
    Y.negate()
  }
  Y.normalize()
  Z.crossVectors(X, Y)
  P.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
  return new THREE.Matrix4().makeBasis(X.multiplyScalar(wide), Y.multiplyScalar(tall), Z).setPosition(P)
}

/** The point `d` metres along a run; past its ends it goes straight on. */
function along(points: readonly V3[], sums: readonly number[], d: number): V3 {
  let i = 1
  while (i < points.length - 1 && sums[i] < d) i++
  const k = (d - sums[i - 1]) / (sums[i] - sums[i - 1])
  const a = points[i - 1]
  const b = points[i]
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
}

function fillRun(run: Run, look: PieceLook, tall: () => number): THREE.Matrix4[] {
  const sums = [0]
  run.points.forEach((p, i) => {
    const q = run.points[i - 1]
    if (q) sums.push(sums[i - 1] + Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]))
  })
  const from = look.inset ?? 0
  const length = sums[sums.length - 1] - from * 2
  if (length < look.long * 0.6) return []
  const n = Math.max(1, Math.round(length / look.long))
  // Two walls' cornices cross at the corner: one of them a hair lower and shallower, or their faces would flicker.
  const less = from < 0 && Math.abs(run.out[0]) > 0.7 ? 0.985 : 1
  return Array.from({ length: n }, (_, i) => {
    const m = between(along(run.points, sums, from + (i / n) * length), along(run.points, sums, from + ((i + 1) / n) * length), run.out, look.long, tall() * less)
    return less < 1 ? m.scale(P.set(1, 1, less)) : m
  })
}

/** A row of pieces centred on a spot, `wider` than its opening on each side. */
function fillSpot(spot: Spot, look: PieceLook, tall: () => number): THREE.Matrix4[] {
  const [x, y, z] = spot.at
  // to the right of somebody the piece looks at: Y x Z
  const right: V3 = [spot.out[2], 0, -spot.out[0]]
  const wide = look.place === 'corners' ? look.long : look.place === 'aprons' ? Math.min(look.long, spot.width) : spot.width + (look.wider ?? 0) * 2
  const n = Math.max(1, Math.round(wide / look.long))
  const at = (k: number): V3 => [x + right[0] * k, y, z + right[2] * k]
  return Array.from({ length: n }, (_, i) => between(at((i / n - 0.5) * wide), at(((i + 1) / n - 0.5) * wide), spot.out, look.long, tall()))
}

/** Where every copy of one piece stands on one building. */
export function place(found: Survey, look: PieceLook, seed: number): THREE.Matrix4[] {
  const rnd = makeRng(seed + look.shape.length * 71)
  const [least, most] = look.tall ?? [1, 1]
  const tall = (): number => (least === most ? least : least + (most - least) * rnd())
  switch (look.place) {
    case 'eaves': case 'ridges': case 'barges': case 'heads':
      return found[look.place].flatMap((run) => fillRun(run, look, tall))
    default:
      return found[look.place].flatMap((spot) => fillSpot(spot, look, tall))
  }
}
