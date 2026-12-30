// The shapes: a guard slab that goes on into the ground, and the ground it has broken open. Built once, behind the loading
// screen. No DOM, no scene.
import * as THREE from 'three'
import { rockGeometry } from '../../game/earth-visuals.ts'
import { creaseNormals, faceUvs } from '../../game/rock-look.ts'
import { makeRng } from '../../bases/core/index.ts'

export const FOOT = {
  /** the slab is reshaped from this height down (its own half-heights: 0 is its waist), wholly by the second number */
  from: 0.05,
  whole: -0.3,
  /** how deep it goes; the ground is at about -0.8 when it is up */
  deep: -1.2,
  /** the share of the way down that keeps the slab's full girth: past it, it closes (under the ground) */
  wall: 0.86,
  /** it widens this much toward the ground */
  flare: 0.1,
  /** soil caked on it, from this height down */
  soil: [-0.45, -0.85],
} as const

export const HEAVE = {
  /** broken pieces round the foot of one slab */
  pieces: 9,
  /** half the slab's width and depth where it comes out (m, before a duel's widening) */
  half: [0.4, 0.25],
  /** how big a piece is (m), smallest and largest */
  size: [0.07, 0.17],
} as const

/** How far round the waist the rock reaches, by the way it lies (a share of a turn). */
function girth(at: ArrayLike<number>): (turn: number) => number {
  const n = 20
  const far = new Array<number>(n).fill(0)
  for (let i = 0; i < at.length; i += 3) {
    if (Math.abs(at[i + 1]) > 0.35) continue
    const turn = Math.atan2(at[i + 2], at[i]) / (Math.PI * 2) + 0.5
    const k = Math.floor(turn * n) % n
    far[k] = Math.max(far[k], Math.sqrt(at[i] * at[i] + at[i + 2] * at[i + 2]))
  }
  return (turn) => {
    const u = (turn * n - 0.5 + n) % n
    const k = Math.floor(u)
    return far[k] + (far[(k + 1) % n] - far[k]) * (u - k)
  }
}
const ease = (x: number): number => {
  const u = Math.min(1, Math.max(0, x))
  return u * u * (3 - 2 * u)
}

/**
 * The guard's own rock with the same top, but its underside goes straight on down instead of closing to a point above the
 * ground. `rock`: not indexed, as earth-visuals.ts makes them. It is left as it is.
 */
export function footedSlab(rock: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry()
  const at = Float32Array.from(rock.getAttribute('position').array)
  const shade = Float32Array.from(rock.getAttribute('aRock').array)
  const wide = girth(at)
  for (let i = 0; i < at.length; i += 3) {
    const x = at[i]
    const y = at[i + 1]
    const z = at[i + 2]
    if (y >= FOOT.from) continue
    const out = Math.sqrt(x * x + z * z)
    // 0 at the waist, 1 at the very bottom, by the angle below it
    const down = Math.atan2(-y, out) / (Math.PI / 2)
    const level = Math.min(1, down / FOOT.wall)
    // (its ledges stay: a corner that stood out from a smooth rock stands out from the foot)
    const crag = Math.sqrt(out * out + (y * 1.25) * (y * 1.25)) / wide(Math.atan2(z, x) / (Math.PI * 2) + 0.5)
    const grain = 1 + Math.max(-0.12, Math.min(0.12, (crag - 0.95) * 0.7))
    const closing = 1 - ease((down - FOOT.wall) / (1 - FOOT.wall))
    const r = wide(Math.atan2(z, x) / (Math.PI * 2) + 0.5) * grain * (1 + FOOT.flare * level) * closing
    const k = ease((FOOT.from - y) / (FOOT.from - FOOT.whole))
    const near = out > 1e-4 ? r / out : 0
    at[i] = x * (1 + (near - 1) * k)
    at[i + 2] = z * (1 + (near - 1) * k)
    at[i + 1] = y + (FOOT.deep * level - y) * k
    const soil = ease((FOOT.soil[0] - at[i + 1]) / (FOOT.soil[0] - FOOT.soil[1]))
    shade[i + 2] = Math.max(shade[i + 2], soil * 0.85)
  }
  geo.setAttribute('position', new THREE.BufferAttribute(at, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(creaseNormals(at), 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(faceUvs(at), 2))
  geo.setAttribute('aRock', new THREE.BufferAttribute(shade, 3))
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return geo
}

/** The ground broken open round one slab, in metres: plates pushed up and tipped outward, 0 is the ground. */
export function heavedGround(seed = 41): THREE.BufferGeometry {
  const rng = makeRng(seed)
  const [hx, hz] = HEAVE.half
  const at: number[] = []
  const normal: number[] = []
  const shade: number[] = []
  const v = new THREE.Vector3()
  const n = new THREE.Vector3()
  const m = new THREE.Matrix4()
  const turn = new THREE.Matrix3()
  const q = new THREE.Quaternion()
  const tip = new THREE.Quaternion()
  const Y = new THREE.Vector3(0, 1, 0)
  for (let i = 0; i < HEAVE.pieces; i++) {
    const a = ((i + (rng() - 0.5) * 0.7) / HEAVE.pieces) * Math.PI * 2
    const c = Math.cos(a)
    const s = Math.sin(a)
    const size = HEAVE.size[0] + (HEAVE.size[1] - HEAVE.size[0]) * rng()
    const rock = rockGeometry(1, 50 + i, 1)
    // a flat piece, its outer edge down and the edge at the slab pushed up
    q.setFromAxisAngle(Y, rng() * Math.PI * 2)
    tip.setFromAxisAngle(v.set(s, 0, -c), -(0.3 + rng() * 0.45))
    m.compose(new THREE.Vector3(c * (hx + size * 0.45), size * 0.12, s * (hz + size * 0.45)), tip.multiply(q), new THREE.Vector3(size * 1.25, size * 0.6, size))
    turn.getNormalMatrix(m)
    const p = rock.getAttribute('position')
    const pn = rock.getAttribute('normal')
    const pr = rock.getAttribute('aRock')
    for (let j = 0; j < p.count; j++) {
      v.fromBufferAttribute(p, j).applyMatrix4(m)
      n.fromBufferAttribute(pn, j).applyMatrix3(turn).normalize()
      at.push(v.x, v.y, v.z)
      normal.push(n.x, n.y, n.z)
      shade.push(pr.getX(j), pr.getY(j), Math.max(pr.getZ(j), 0.35))
    }
    rock.dispose()
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(faceUvs(at), 2))
  geo.setAttribute('aRock', new THREE.Float32BufferAttribute(shade, 3))
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return geo
}
