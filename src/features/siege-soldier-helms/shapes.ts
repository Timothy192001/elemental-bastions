// The helms' shapes, each a few hundred triangles coloured at their corners. Measured in heads: 0 is the middle of the head at
// the level of the eyes; 1 is as far as the head (with its hood) goes to the side (x), up to the crown (y) and ahead (z), and the
// chin is at about -1. `aStuff` says what a corner is made of: 0 the faction's metal, 1 the side's dye, 2 its own colour.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Helm } from './rules.ts'

const METAL = 0, DYE = 1, OWN = 2
const DEG = Math.PI / 180
/** a place round the head: degrees from straight ahead, how far out (1 the head), how high */
type Spot = readonly [round: number, out: number, up: number]
type Tone = readonly [shade: number, stuff: number]

const place = ([a, r, y]: Spot): [number, number, number] => [Math.sin(a * DEG) * r, y, Math.cos(a * DEG) * r]

function finish(g: THREE.BufferGeometry, [hex, stuff]: Tone): THREE.BufferGeometry {
  const o = g.index ? g.toNonIndexed() : g
  o.deleteAttribute('uv')
  const n = o.getAttribute('position').count
  const c = new THREE.Color(hex)
  const colour = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) c.toArray(colour, i * 3)
  o.setAttribute('color', new THREE.BufferAttribute(colour, 3))
  o.setAttribute('aStuff', new THREE.BufferAttribute(new Float32Array(n).fill(stuff), 1))
  return o
}

/** A plate laid through `rows` by `across + 1` points each. */
function plate(rows: number, across: number, at: (row: number, u: number) => Spot, tone: Tone): THREE.BufferGeometry {
  const pos: number[] = []
  const index: number[] = []
  const w = across + 1
  for (let r = 0; r < rows; r++) for (let c = 0; c < w; c++) pos.push(...place(at(r, c / across)))
  for (let r = 0; r + 1 < rows; r++) for (let c = 0; c < across; c++) {
    const i = r * w + c
    index.push(i, i + w, i + 1, i + 1, i + w, i + w + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return finish(g, tone)
}
/** All the way round through the given heights, from the top down. */
const ring = (rows: readonly (readonly [out: number, up: number])[], tone: Tone, across = 16): THREE.BufferGeometry => plate(rows.length, across, (r, u) => [u * 360, rows[r][0], rows[r][1]], tone)
/** From one side of the head to the other through the back; `from` degrees at the first row, `to` at the last. */
const behind = (rows: readonly (readonly [out: number, up: number])[], from: number, to: number, tone: Tone, across = 9): THREE.BufferGeometry =>
  plate(rows.length, across, (r, u) => {
    const a = from + ((to - from) * r) / (rows.length - 1)
    return [a + (360 - 2 * a) * u, rows[r][0], rows[r][1]]
  }, tone)

/** The bowl over the crown, ribbed when `rib` is not 0. */
const bowl = (high: number, tone: Tone, rib = 0): THREE.BufferGeometry =>
  plate(5, 16, (r, u) => {
    const t = (r / 4) * 90 * DEG
    return [u * 360, 1.13 * Math.sin(t) * (1 + (Math.round(u * 16) % 2 ? -rib : rib) * Math.sin(2 * t)), 0.28 + (high - 0.28) * Math.cos(t)]
  }, tone)

/** A thin blade that stands on the head from front to back: `line` its foot, `top` its edge (z, y). */
function crest(foot: readonly (readonly [number, number])[], top: readonly (readonly [number, number])[], half: number, tone: Tone): THREE.BufferGeometry {
  const pos: number[] = []
  const tri = (a: readonly number[], b: readonly number[], c: readonly number[]): void => void pos.push(...a, ...b, ...c)
  for (let i = 0; i + 1 < foot.length; i++) for (const s of [-1, 1]) {
    const f0 = [s * half, foot[i][1], foot[i][0]], f1 = [s * half, foot[i + 1][1], foot[i + 1][0]]
    const t0 = [0, top[i][1], top[i][0]], t1 = [0, top[i + 1][1], top[i + 1][0]]
    if (s > 0) (tri(f0, f1, t0), tri(t0, f1, t1))
    else (tri(f1, f0, t0), tri(f1, t0, t1))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3))
  g.computeVertexNormals()
  return finish(g, tone)
}

const BRIGHT: Tone = [0xffffff, METAL]
const DULL: Tone = [0xa2a2a2, METAL]
const DARK: Tone = [0x5c5c5c, METAL]
const CLOTH: Tone = [0xe4e4e4, DYE]
const DEEP: Tone = [0x8c8c8c, DYE]
const HIDE: Tone = [0x4a3323, OWN]
const HORN: Tone = [0xe2d6bb, OWN]

/** A cheek plate on both sides, from the band down beside the jaw. */
const cheeks = (from: number, to: number, down: number, tone: Tone): THREE.BufferGeometry[] =>
  [-1, 1].map((s) => plate(3, 2, (r, u) => [s * (from + (to - from) * u + r * 3), 1.16 - r * 0.05, 0.16 + (down - 0.16) * (r / 2)], tone))

/** Lames down the neck, each a little further out than the one above it. */
const lames = (n: number, flare: number, from: number, tones: readonly Tone[]): THREE.BufferGeometry[] =>
  Array.from({ length: n }, (_, i) => behind([[(i ? 1.18 : 1.08) + i * flare, 0.2 - i * 0.36], [1.27 + (i + 0.9) * flare, 0.2 - (i + 1.08) * 0.36]], from + i * 5, from + 4 + i * 5, tones[i % tones.length]))

/** Vanguard: a ribbed bowl, a peak over the eyes, and a crest from brow to nape. */
function crested(): THREE.BufferGeometry[] {
  const line = [-62, -38, -10, 20, 54, 88].map((a) => a * DEG)
  const over = [0.08, 0.36, 0.5, 0.56, 0.5, 0.3]
  return [
    bowl(1.2, BRIGHT, 0.03),
    ring([[1.17, 0.4], [1.21, 0.27], [1.2, 0.14]], DEEP),
    plate(2, 8, (r, u) => [-68 + 136 * u, r ? 1.2 + 0.42 * Math.sin(u * Math.PI) ** 0.6 : 1.17, r ? 0.24 - 0.1 * Math.sin(u * Math.PI) : 0.32], DULL),
    ...lames(3, 0.13, 72, [DULL, CLOTH, DULL]),
    ...cheeks(48, 78, -0.72, DULL),
    crest(line.map((a) => [-Math.sin(a) * 1.1, 0.24 + Math.cos(a) * 0.93]), line.map((a, i) => [-Math.sin(a) * (1.13 + over[i]), 0.26 + Math.cos(a) * (0.95 + over[i])]), 0.13, CLOTH),
  ]
}

/** Shieldbearer: the heavy one, with dyed plates that stand out beside the brow, a nose guard and a deep neck. */
function winged(): THREE.BufferGeometry[] {
  return [
    bowl(1.28, DULL),
    ring([[1.19, 0.46], [1.24, 0.28], [1.21, 0.1]], BRIGHT),
    plate(3, 2, (r, u) => [-7 + 14 * u, [1.22, 1.24, 1.2][r], [0.3, -0.02, -0.34][r]], BRIGHT),
    ...lames(4, 0.17, 62, [CLOTH, DULL]),
    ...cheeks(27, 66, -0.98, DULL),
    // the plates beside the brow, bent out of the neck guard
    ...[-1, 1].map((s) => plate(3, 3, (r, u) => [s * (78 - 24 * u), 1.22 + 0.5 * u ** 1.5, [0.5 + 0.14 * u, 0.28 + 0.04 * u, 0.02 + 0.12 * u][r]], CLOTH)),
    crest([-0.95, -0.5, 0, 0.5, 0.95].map((z) => [z, 0.28 + 0.98 * Math.sqrt(1 - (z / 1.13) ** 2)]), [-1.08, -0.6, 0, 0.6, 1.08].map((z, i) => [z, [0.62, 1.24, 1.42, 1.24, 0.62][i]]), 0.11, BRIGHT),
  ]
}

/** Ranged: a wide war hat that keeps the sun off, a dyed band and rim, and cloth down the neck. */
function broad(): THREE.BufferGeometry[] {
  const hat = (r: number): number => 1.42 - 0.64 * r ** 0.72
  return [
    ring([[0.03, hat(0)], [0.55, hat(0.45)], [1.15, hat(1.05)], [1.72, hat(1.72)], [2.0, hat(2.05)]], DULL, 16),
    ring([[2.0, hat(2.05)], [2.14, hat(2.22)], [2.12, hat(2.4)]], CLOTH, 16),
    ring([[0.6, hat(0.45) + 0.02], [0.92, hat(0.75) + 0.03]], CLOTH, 12),
    ring([[1.16, 0.62], [1.14, 0.2]], HIDE, 12),
    behind([[1.13, 0.36], [1.2, -0.3], [1.34, -1.1]], 74, 84, DEEP, 8),
  ]
}

/** Breacher: closed all round but for the eyes, with two horns. */
function closed(): THREE.BufferGeometry[] {
  const horn = (s: number): THREE.BufferGeometry => {
    const way = new THREE.CatmullRomCurve3([[0.98, 0.62, 0.42], [1.5, 0.8, 0.52], [1.86, 1.25, 0.5], [1.84, 1.78, 0.34]].map(([x, y, z]) => new THREE.Vector3(s * x, y, z)))
    const g = new THREE.TubeGeometry(way, 5, 0.2, 5)
    const p = g.getAttribute('position') as THREE.BufferAttribute
    const c = new THREE.Vector3()
    for (let i = 0; i < p.count; i++) {
      const u = Math.floor(i / 6) / 5
      way.getPointAt(u, c)
      const k = 1 - 0.88 * u
      p.setXYZ(i, c.x + (p.getX(i) - c.x) * k, c.y + (p.getY(i) - c.y) * k, c.z + (p.getZ(i) - c.z) * k)
    }
    g.computeVertexNormals()
    return finish(g, HORN)
  }
  return [
    bowl(1.22, DULL),
    ring([[1.17, 0.42], [1.22, 0.3], [1.2, 0.16]], CLOTH),
    // under the slit: a plate that comes to an edge before the mouth
    plate(4, 8, (r, u) => [-78 + 156 * u, [1.17, 1.19, 1.13, 1.0][r] + [0.04, 0.16, 0.12, 0.02][r] * (1 - Math.abs(u * 2 - 1)) ** 1.6, [-0.16, -0.4, -0.82, -1.06][r]], DULL),
    plate(2, 2, (r, u) => [-5 + 10 * u, 1.22, r ? -0.16 : 0.22], BRIGHT),
    behind([[1.18, 0.2], [1.2, -0.4], [1.36, -1.1]], 60, 74, DARK, 8),
    ...cheeks(56, 76, -0.2, DULL),
    horn(-1), horn(1),
  ]
}

const MAKE: Readonly<Record<Helm, () => THREE.BufferGeometry[]>> = { crested, winged, broad, closed }
export function shapeOf(h: Helm): THREE.BufferGeometry {
  const parts = MAKE[h]()
  const g = mergeGeometries(parts)!
  for (const p of parts) p.dispose()
  return g
}
