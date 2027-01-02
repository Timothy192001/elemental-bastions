// The shapes of what is thrown, pure. One faction and one seed is one shape, always the same, 1 m from its middle to its side on
// the whole. Everything the shader wants to know lies at the corners, so that the look turns with the stone.
import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { noise3 } from '../../game/bending-crag.ts'
import { creaseNormals, faceUvs } from '../../game/rock-look.ts'

interface Cut {
  /** how square it is (2: a ball), flat faces split off it and how deep, hollows broad and small */
  square: number
  splits: number
  deep: number
  broad: number
  fine: number
  /** beds it was laid down in: how many across it, how far one stands back */
  beds: number
  step: number
  /** degrees past which an edge stays sharp */
  crease: number
  /** its colour, what lies in its hollows, what clings to its lower side and how much of it is covered */
  skin: number
  hollow: number
  cling: number
  much: number
}

export const CUTS: Readonly<Record<FactionId, Cut>> = {
  // torn out of the field: soil still on it
  stone: { square: 2.7, splits: 9, deep: 0.17, broad: 0.13, fine: 0.09, beds: 2.6, step: 0.05, crease: 30, skin: 0xb9b3a6, hollow: 0x6d675d, cling: 0x5a4229, much: 0.42 },
  // a pot of pitch and coals: round, crusted
  flame: { square: 2.1, splits: 5, deep: 0.08, broad: 0.09, fine: 0.11, beds: 0, step: 0, crease: 44, skin: 0x4a403c, hollow: 0x1d1715, cling: 0x2a211d, much: 0.3 },
  // a block out of a frozen river
  tide: { square: 3.6, splits: 12, deep: 0.24, broad: 0.05, fine: 0.03, beds: 0, step: 0, crease: 14, skin: 0xd8eef6, hollow: 0x86bcd6, cling: 0xf4fbff, much: 0.35 },
  // sandstone, rounded and grooved by the wind
  gale: { square: 2.2, splits: 4, deep: 0.1, broad: 0.1, fine: 0.05, beds: 4.6, step: 0.1, crease: 40, skin: 0xd9bd8b, hollow: 0x9c7a4c, cling: 0xeeddb6, much: 0.3 },
}
/** A piece broke just now: flat faces and sharp edges, whatever it broke off. */
const BROKEN = { square: 2.6, splits: 9, deep: 0.36, broad: 0.09, fine: 0.04, beds: 0, step: 0, crease: 16 } as const
const SEED: Readonly<Record<FactionId, number>> = { stone: 3, flame: 11, tide: 5, gale: 8 }
const IRON = 0x3b3a3c

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** One lump. `aHurled`: x how deep in a hollow, y how much it can glow. */
export function lump(f: FactionId, seed: number, detail: number, C: Cut = CUTS[f]): THREE.BufferGeometry {
  const rng = makeRng(seed * 7919 + 29)
  const ball = new THREE.IcosahedronGeometry(1, detail)
  ball.deleteAttribute('normal')
  ball.deleteAttribute('uv')
  const geo = mergeVertices(ball, 1e-4)
  ball.dispose()
  const pos = geo.getAttribute('position') as THREE.BufferAttribute
  // (spread evenly over the ball, then each knocked a little aside)
  const splits: number[][] = []
  const spun = rng() * 6
  for (let i = 0; i < C.splits; i++) {
    const up = 1 - (2 * (i + 0.5)) / C.splits + (rng() - 0.5) * 0.3
    const y = Math.max(-1, Math.min(1, up))
    const r = Math.sqrt(1 - y * y)
    const a = spun + i * 2.39996 + (rng() - 0.5) * 0.7
    splits.push([Math.cos(a) * r, y, Math.sin(a) * r, 1 - C.deep * (0.5 + rng())])
  }
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(rng() * 6, rng() * 6, rng() * 6))
  const p = new THREE.Vector3()
  const q = new THREE.Vector3()
  const deep = new Float32Array(pos.count)
  let sum = 0
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).normalize()
    q.copy(p).applyQuaternion(turn)
    p.multiplyScalar(1 / (Math.abs(q.x) ** C.square + Math.abs(q.y) ** C.square + Math.abs(q.z) ** C.square) ** (1 / C.square))
    for (const s of splits) {
      const past = p.x * s[0] + p.y * s[1] + p.z * s[2] - s[3]
      if (past > 0) p.addScaledVector(q.set(s[0], s[1], s[2]), -past)
    }
    const big = noise3(p.x * 1.6 + 9, p.y * 1.6, p.z * 1.6, seed) - 0.5
    const small = noise3(p.x * 4.3, p.y * 4.3 + 4, p.z * 4.3, seed + 5) - 0.5
    let bed = 0
    if (C.beds) {
      const lay = p.y * C.beds + big * 0.9
      const at = lay - Math.floor(lay)
      bed = (smooth(0, 0.35, at) * smooth(1, 0.65, at) - 0.6) * smooth(1, 0.6, Math.abs(p.y))
    }
    const push = big * C.broad * 2 + small * C.fine * 2 + bed * C.step
    deep[i] = Math.min(1, Math.max(0, 0.5 - small * 1.5 - big * 0.5 - bed * 0.6))
    p.multiplyScalar(1 + push)
    sum += p.length()
    pos.setXYZ(i, p.x, p.y, p.z)
  }
  geo.scale(pos.count / sum, pos.count / sum, pos.count / sum)
  return dress(geo, f, C, deep, seed)
}

function dress(geo: THREE.BufferGeometry, f: FactionId, C: Cut, deep: Float32Array, seed: number): THREE.BufferGeometry {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute
  const index = geo.index!.array
  const flat: number[] = []
  const more: number[] = []
  const rgb: number[] = []
  const skin = new THREE.Color(C.skin), hollow = new THREE.Color(C.hollow), cling = new THREE.Color(C.cling), c = new THREE.Color()
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3()
  for (let t = 0; t < index.length; t += 3) {
    a.fromBufferAttribute(pos, index[t])
    b.fromBufferAttribute(pos, index[t + 1])
    d.fromBufferAttribute(pos, index[t + 2])
    // (a triangle without area, lit, is a white-hot dot under the bloom)
    if (b.clone().sub(a).cross(d.clone().sub(a)).lengthSq() < 1e-12) continue
    for (let k = 0; k < 3; k++) {
      const i = index[t + k]
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
      flat.push(x, y, z)
      more.push(deep[i], f === 'flame' ? smooth(0.32, 0.72, noise3(x * 1.9, y * 1.9, z * 1.9 + 3, seed + 21)) * (0.45 + deep[i] * 0.55) : 0)
      const on = smooth(1 - C.much, 1 - C.much + 0.3, 0.5 - y * 0.42 + (noise3(x * 2.4, y * 2.4, z * 2.4, seed + 40) - 0.5) * 0.9)
      c.copy(skin).lerp(hollow, smooth(0.45, 0.95, deep[i])).lerp(cling, on)
      rgb.push(c.r, c.g, c.b)
    }
  }
  geo.dispose()
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3))
  out.setAttribute('normal', new THREE.BufferAttribute(creaseNormals(flat, C.crease), 3))
  out.setAttribute('uv', new THREE.BufferAttribute(faceUvs(flat, 0.42), 2))
  out.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
  out.setAttribute('aHurled', new THREE.Float32BufferAttribute(more, 2))
  return out
}

/** The iron straps that hold a fire pot together. */
function straps(): THREE.BufferGeometry {
  const c = new THREE.Color(IRON)
  const parts = [0, 1, 2].map((i) => {
    const ring = new THREE.TorusGeometry(1.02, 0.075, 5, 26).toNonIndexed()
    if (i) ring.rotateY(i === 1 ? 0 : Math.PI / 2)
    else ring.rotateX(Math.PI / 2)
    const n = ring.getAttribute('position').count
    ring.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, k) => [c.r, c.g, c.b][k % 3]), 3))
    ring.setAttribute('aHurled', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2))
    return ring
  })
  const all = mergeGeometries(parts)!
  for (const g of parts) g.dispose()
  return all
}

/** What the trebuchets of a faction throw. */
export function shotShape(f: FactionId, detail: number): THREE.BufferGeometry {
  const body = lump(f, SEED[f], detail)
  if (f !== 'flame') return body
  const iron = straps()
  const all = mergeGeometries([body, iron])!
  body.dispose()
  iron.dispose()
  return all
}

/** A piece of it, about as deep as wide; whoever draws it stretches it. */
export const pieceShape = (f: FactionId, detail: number): THREE.BufferGeometry => lump(f, SEED[f] + 60, detail, { ...CUTS[f], ...BROKEN })
