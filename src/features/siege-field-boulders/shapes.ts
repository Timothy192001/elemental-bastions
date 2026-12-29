// The boulders' shapes, pure: a rounded block split along flat faces, stepped along the beds it was laid down in, worn at
// its rims. One seed is one shape, always the same. A shape stands on y = 0, is about 1 m from its middle to its side
// where a body walks into it, and 1 m high: the siege's own circles stay what they were.
import * as THREE from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { makeRng } from '../../bases/core/index.ts'
import { creaseNormals } from '../../game/rock-look.ts'

export const BOULDER = {
  /** how finely the big ones are cut, by the quality the siege begins with, and the loose stones round them (20 x (n + 1) x
   *  (n + 1) triangles, less what is under the ground) */
  detail: { low: 5, medium: 7, high: 9 },
  small: 2,
  /** how square the block is before it is split (2: a ball) */
  square: 3.1,
  /** split faces round its sides, and how much of what stands past one is taken off */
  splits: [5, 8],
  cut: 0.99,
  /** beds in its height, and how far one stands back behind the next */
  beds: 3.4,
  step: 0.1,
  /** broad hollows, small ones (share of its size) */
  broad: 0.05,
  fine: 0.034,
  /** how deep it goes on into the ground (share of its height) */
  sunk: 0.22,
  /** degrees past which an edge stays sharp */
  crease: 24,
  /** how much of the way each side is brought to its circle */
  round: 0.5,
  /** a body walks into it up to this share of its height: there it is as wide as its circle */
  waist: 0.55,
} as const

/** Smooth noise in space, 0..1. */
export function noiseOf(seed: number): (x: number, y: number, z: number) => number {
  const at = (x: number, y: number, z: number): number => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(seed, 1274126177)
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
  }
  const ease = (t: number): number => t * t * (3 - 2 * t)
  const mix = (a: number, b: number, t: number): number => a + (b - a) * t
  return (x, y, z) => {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z)
    const u = ease(x - i), v = ease(y - j), w = ease(z - k)
    const row = (b: number, c: number): number => mix(at(i, b, c), at(i + 1, b, c), u)
    return mix(mix(row(j, k), row(j + 1, k), v), mix(row(j, k + 1), row(j + 1, k + 1), v), w)
  }
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** One boulder. Attribute `aHollow`: 0 on a rim, 0.5 on a flat face, 1 deep in a joint. */
export function boulder(seed: number, detail: number = BOULDER.detail.medium): THREE.BufferGeometry {
  const B = BOULDER
  const rng = makeRng(seed * 7919 + 13)
  const noise = noiseOf(seed)
  const ball = new THREE.IcosahedronGeometry(1, detail)
  ball.deleteAttribute('normal')
  ball.deleteAttribute('uv')
  const geo = mergeVertices(ball, 1e-4)
  ball.dispose()
  const pos = geo.getAttribute('position') as THREE.BufferAttribute
  const turn = rng() * Math.PI
  const wide = 0.86 + rng() * 0.28
  const splits: THREE.Vector4[] = []
  const n = B.splits[0] + Math.floor(rng() * (B.splits[1] - B.splits[0] + 1))
  for (let i = 0; i < n; i++) {
    const a = ((i + (rng() - 0.5) * 0.9) / n) * Math.PI * 2
    const up = -0.1 + rng() * 0.75
    const r = Math.sqrt(1 - up * up)
    splits.push(new THREE.Vector4(Math.cos(a) * r, up, Math.sin(a) * r, 0.68 + rng() * 0.2))
  }
  // its top is a face of its own, never quite level
  const lean = rng() * Math.PI * 2
  splits.push(new THREE.Vector4(Math.cos(lean) * 0.3, 0.95, Math.sin(lean) * 0.3, 0.68 + rng() * 0.12))
  const bed = new THREE.Vector3((rng() - 0.5) * 0.5, 1, (rng() - 0.5) * 0.5).normalize()
  const p = new THREE.Vector3()
  const cos = Math.cos(turn), sin = Math.sin(turn)
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).normalize()
    const dx = p.x * cos - p.z * sin, dz = p.x * sin + p.z * cos
    p.multiplyScalar(1 / (Math.abs(dx) ** B.square + Math.abs(p.y) ** B.square + Math.abs(dz) ** B.square) ** (1 / B.square))
    p.x *= wide
    p.z /= wide
    for (const s of splits) {
      const past = p.x * s.x + p.y * s.y + p.z * s.z - s.w
      if (past > 0) p.addScaledVector(s as unknown as THREE.Vector3, -past * B.cut)
    }
    const out = Math.hypot(p.x, p.z) || 1
    const big = noise(p.x * 1.7 + 9, p.y * 1.7, p.z * 1.7) - 0.5
    const small = noise(p.x * 5.1, p.y * 5.1 + 4, p.z * 5.1) - 0.5
    // beds: each stands a little further out or back than the next, only on the sides and not all the way round
    const lay = p.dot(bed) * B.beds + big * 1.3
    const id = Math.floor(lay)
    const at = lay - id
    const back = (k: number): number => noise(k * 3.7 + 0.5, 0.5, 0.5) - 0.5
    const step = back(id) + (back(id + 1) - back(id)) * smooth(0.8, 0.95, at)
    const side = smooth(0.95, 0.4, Math.abs(p.y)) * smooth(0.3, 0.6, noise(p.x * 1.1, 7, p.z * 1.1))
    const push = big * B.broad * 2 + small * B.fine * 2 + step * B.step * 2 * side
    p.x += (p.x / out) * push
    p.z += (p.z / out) * push
    p.y += (big * B.broad + small * B.fine) * smooth(0.2, 0.7, p.y)
    pos.setXYZ(i, p.x, p.y, p.z)
  }
  // stand it on the ground, 1 m high, as wide as its circle where a body meets it
  geo.computeBoundingBox()
  const box = geo.boundingBox!
  const low = box.min.y + (box.max.y - box.min.y) * 0.3
  const tall = box.max.y - low
  const reach = outline(pos, low, low + tall * B.waist)
  // (a loose stone has too few corners for one in every direction: there it counts as wide as it is on the whole)
  const seen = reach.filter((v) => v > 0)
  const mean = seen.reduce((a, b) => a + b, 0) / seen.length
  reach.forEach((v, k) => (reach[k] = v || mean))
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i)
    // the circle is what stops a body: where a split went deep, the side is drawn out toward it again
    const at = ((Math.atan2(z, x) / (Math.PI * 2) + 1) % 1) * reach.length - 0.5
    const k = Math.floor(at)
    const here = reach[(k + reach.length) % reach.length] + (reach[(k + 1) % reach.length] - reach[(k + reach.length) % reach.length]) * smooth(0, 1, at - k)
    const f = (1 + (mean / here - 1) * B.round) / mean
    pos.setXYZ(i, x * f, Math.max(-B.sunk, (pos.getY(i) - low) / tall), z * f)
  }
  return dress(geo)
}

/** How far it reaches from its middle in each of 24 directions, between two heights; 0 where it has no corner. */
export function outline(pos: THREE.BufferAttribute, from: number, to: number): number[] {
  const out = new Array<number>(24).fill(0)
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i)
    if (y < from || y > to) continue
    const x = pos.getX(i), z = pos.getZ(i)
    const k = Math.floor(((Math.atan2(z, x) / (Math.PI * 2) + 1) % 1) * 24) % 24
    out[k] = Math.max(out[k], Math.hypot(x, z))
  }
  return out
}

/** Its hollows, and normals that are smooth over a face and sharp at a split. Triangles without area are left out. */
function dress(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.computeVertexNormals()
  const pos = geo.getAttribute('position') as THREE.BufferAttribute
  const nor = geo.getAttribute('normal') as THREE.BufferAttribute
  const index = geo.index!.array
  const sum = new Float32Array(pos.count * 3)
  const count = new Uint16Array(pos.count)
  for (let t = 0; t < index.length; t += 3) for (let c = 0; c < 3; c++) {
    const a = index[t + c], b = index[t + ((c + 1) % 3)]
    for (const [i, j] of [[a, b], [b, a]]) {
      sum[i * 3] += pos.getX(j) - pos.getX(i)
      sum[i * 3 + 1] += pos.getY(j) - pos.getY(i)
      sum[i * 3 + 2] += pos.getZ(j) - pos.getZ(i)
      count[i]++
    }
  }
  const raw = new Float32Array(pos.count)
  for (let i = 0; i < pos.count; i++) raw[i] = (sum[i * 3] * nor.getX(i) + sum[i * 3 + 1] * nor.getY(i) + sum[i * 3 + 2] * nor.getZ(i)) / Math.max(1, count[i])
  const edge = 2.2 / Math.sqrt(pos.count)
  // (a round stone bulges everywhere: what counts is how much more or less than the rest of it)
  const usual = Float32Array.from(raw).sort()[raw.length >> 1]
  const hollow = raw.map((v) => Math.min(1, Math.max(0, 0.5 + ((v - usual) / edge) * 1.6)))
  const flat: number[] = []
  const deep: number[] = []
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  for (let t = 0; t < index.length; t += 3) {
    a.fromBufferAttribute(pos, index[t])
    b.fromBufferAttribute(pos, index[t + 1])
    c.fromBufferAttribute(pos, index[t + 2])
    // (flat on its buried underside: nobody sees it)
    if (Math.max(a.y, b.y, c.y) <= -BOULDER.sunk + 1e-6) continue
    if (b.clone().sub(a).cross(c.clone().sub(a)).lengthSq() < 1e-14) continue
    for (let k = 0; k < 3; k++) {
      const i = index[t + k]
      flat.push(pos.getX(i), pos.getY(i), pos.getZ(i))
      deep.push(hollow[i])
    }
  }
  geo.dispose()
  const loose = new THREE.BufferGeometry()
  loose.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3))
  loose.setAttribute('normal', new THREE.BufferAttribute(creaseNormals(flat, BOULDER.crease), 3))
  loose.setAttribute('aHollow', new THREE.Float32BufferAttribute(deep, 1))
  const out = mergeVertices(loose, 1e-4)
  loose.dispose()
  out.computeBoundingSphere()
  return out
}
