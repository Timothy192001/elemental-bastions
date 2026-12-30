// The shapes: one basket (drawn many times over) and, for each line, the earth and brushwood that run along it.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import { BANK, BUNDLES, WORKS, type Line } from './rules.ts'
import { BAND } from './weave.ts'

type RGB = readonly [number, number, number]
const WILLOW: RGB = [0.62, 0.55, 0.45]
const STICKS: RGB = [0.5, 0.42, 0.33]
const CUT: RGB = [1, 0.86, 0.62]

/** The picture of the earth goes up and down again across a bank, or it would be drawn out into straw. */
const fold = (j: number) => Math.abs(((j / 2 + 1) % 2) - 1)

const up = (band: readonly [number, number], t: number) => band[0] + (band[1] - band[0]) * t

class Shape {
  private readonly p: number[] = []
  private readonly uv: number[] = []
  private readonly c: number[] = []
  private readonly ix: number[] = []

  /** A sheet of (n + 1) x (m + 1) corners. `at` gives place, picture and colour. */
  sheet(n: number, m: number, at: (i: number, j: number) => { p: RGB; uv: readonly [number, number]; c: RGB; k?: number }): void {
    const from = this.p.length / 3
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
      const d = at(i, j)
      this.p.push(...d.p)
      this.uv.push(...d.uv)
      this.c.push(...d.c.map((v) => v * (d.k ?? 1)))
    }
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const a = from + j * (n + 1) + i, b = a + n + 1
      this.ix.push(a, a + 1, b + 1)
      // (where a sheet runs together in a point there is no second triangle)
      if (!this.same(b, b + 1)) this.ix.push(a, b + 1, b)
    }
  }

  private same(a: number, b: number): boolean {
    const { p } = this
    return Math.abs(p[a * 3] - p[b * 3]) + Math.abs(p[a * 3 + 1] - p[b * 3 + 1]) + Math.abs(p[a * 3 + 2] - p[b * 3 + 2]) < 1e-6
  }

  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3))
    g.setIndex(this.ix)
    g.computeVertexNormals()
    weld(g)
    return g
  }
}

/** Gives corners at the same place and of nearly the same facing one facing, so that no seam shows down a basket. */
function weld(g: THREE.BufferGeometry): void {
  const p = g.getAttribute('position'), n = g.getAttribute('normal')
  const at = new Map<string, number[]>()
  for (let i = 0; i < p.count; i++) {
    const key = `${Math.round(p.getX(i) * 2e3)} ${Math.round(p.getY(i) * 2e3)} ${Math.round(p.getZ(i) * 2e3)}`
    const lot = at.get(key)
    if (lot) lot.push(i)
    else at.set(key, [i])
  }
  const sum = new THREE.Vector3(), one = new THREE.Vector3(), other = new THREE.Vector3()
  for (const lot of at.values()) {
    if (lot.length < 2) continue
    const facings = lot.map((i) => {
      one.fromBufferAttribute(n, i)
      sum.set(0, 0, 0)
      // (a corner no triangle uses has no facing of its own)
      for (const k of lot) if (other.fromBufferAttribute(n, k).dot(one) > 0.5 || one.lengthSq() < 0.5) sum.add(other)
      return (sum.lengthSq() > 1e-6 ? sum.normalize() : sum.set(0, 1, 0)).clone()
    })
    lot.forEach((i, k) => n.setXYZ(i, facings[k].x, facings[k].y, facings[k].z))
  }
}

/** A woven basket without a bottom, filled with earth, its stakes cut slanting above the rim. Its foot is at y 0. */
export function basket(low: boolean, soil: RGB): THREE.BufferGeometry {
  const s = new Shape()
  const around = low ? 8 : 12, turn = (i: number) => (i / around) * Math.PI * 2
  const { radius: R, height, sunk } = WORKS.basket
  const H = height
  // the belly: a little wider in the middle, drawn in at the rim
  const wide = (t: number) => R * (0.93 + 0.1 * Math.sin(Math.PI * Math.min(1, t * 1.08)))
  const rings = low ? 2 : 3
  s.sheet(around, rings, (i, j) => {
    const t = j / rings, a = -turn(i), r = wide(t)
    return { p: [Math.cos(a) * r, -sunk + t * (H + sunk), Math.sin(a) * r], uv: [(i / around) * 2, up(BAND.weave, t)], c: WILLOW, k: 0.5 + 0.5 * Math.min(1, t * 2.2) }
  })
  // over the rim and down inside, then the earth heaped in it
  const inside: readonly (readonly [number, number, number])[] = [[1, 0, 1], [0.87, 0.005, 0.8], [0.84, -0.07, 0.35]]
  s.sheet(around, 2, (i, j) => {
    const a = -turn(i), [k, y, light] = inside[j], r = wide(1) * k
    return { p: [Math.cos(a) * r, H + y, Math.sin(a) * r], uv: [(i / around) * 2, up(BAND.brush, 0.1 + j * 0.3)], c: WILLOW, k: light }
  })
  const heap = low ? 1 : 2
  s.sheet(around, heap, (i, j) => {
    const a = -turn(i), t = j / heap, r = wide(1) * 0.86 * (1 - t)
    const y = H - 0.05 + 0.1 * Math.sin(t * Math.PI / 2) + (j === 1 && !low ? 0.022 * Math.sin(a * 3 + 1) : 0)
    return { p: [Math.cos(a) * r, y, Math.sin(a) * r], uv: [0.5 + Math.cos(a) * r, up(BAND.earth, 0.5 + Math.sin(a) * r * 1.4)], c: soil, k: 0.62 + 0.38 * t }
  })
  // stakes: where the picture has every second of its own
  const stakes = low ? 4 : 8
  for (let q = 0; q < stakes; q++) {
    const a = -(q / stakes) * Math.PI * 2, r = wide(1) * 0.95
    const tall = 0.055 + 0.05 * ((q * 5) % 8) / 8
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    s.sheet(3, 1, (i, j) => {
      const b = -(i / 3) * Math.PI * 2, cut = j ? tall + 0.02 * Math.cos(b) : -0.03
      return { p: [x + Math.cos(b) * 0.024, H + cut, z + Math.sin(b) * 0.024], uv: [q * 0.13 + j * 0.1, up(BAND.brush, i / 3)], c: WILLOW, k: 0.9 }
    })
    s.sheet(3, 1, (i, j) => {
      const b = -(i / 3) * Math.PI * 2, w = j ? 0 : 0.024
      return { p: [x + Math.cos(b) * w, H + tall + (j ? 0 : 0.02 * Math.cos(b)), z + Math.sin(b) * w], uv: [0.3, up(BAND.brush, 0.3)], c: CUT, k: 1.1 }
    })
  }
  return s.done()
}

/** The bank of earth and the bundles of brushwood along one line, on the ground as it lies. */
export function along(line: Line, ground: (x: number, z: number) => number, seed: number, low: boolean, soil: RGB): THREE.BufferGeometry {
  const s = new Shape()
  const rng = makeRng(seed ^ 0x2b7f)
  for (const run of line.runs) {
    const long = run.x1 - run.x0
    const n = run.bays * (low ? 2 : 4)
    const rough = Array.from({ length: (n + 1) * BANK.length }, () => rng() - 0.5)
    // it runs out round at both ends
    const full = (x: number) => {
      const t = Math.min(1, (Math.min(x - run.x0, run.x1 - x) + 0.12) / 0.55)
      return Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)))
    }
    s.sheet(n, BANK.length - 1, (i, j) => {
      const [z, y, light] = BANK[j]
      const x = run.x0 + (i / n) * long
      const f = full(x), r = rough[j * (n + 1) + i], r2 = rough[((j * (n + 1) + i) * 7 + 3) % rough.length]
      const open = j > 2 ? 1 : 0.3
      const px = x + (i && i < n ? r2 * 0.16 : 0)
      const pz = run.z + z * (z < 0 ? 0.55 + 0.45 * f : 1) + r * 0.13 * open
      const lift = j === BANK.length - 1 ? y : (y + r2 * 0.12 * open) * f - 0.05 * (1 - f)
      return { p: [px, ground(px, pz) + lift, pz], uv: [px * 0.9, up(BAND.earth, fold(j))], c: soil, k: light * (0.9 + r * 0.3) }
    })
    for (const [z, y, r] of BUNDLES) {
      const sides = low ? 5 : 8
      const steps = run.bays * (low ? 1 : 3)
      const sway = rng() * 6
      const a0 = run.x0 + 0.06 + rng() * 0.1, a1 = run.x1 - 0.06 - rng() * 0.1
      const centre = (t: number): RGB => {
        const x = a0 + (a1 - a0) * t
        const cz = run.z + z + 0.022 * Math.sin(x * 2.3 + sway)
        return [x, ground(x, cz) + y + 0.014 * Math.sin(x * 3.1 + sway * 2), cz]
      }
      s.sheet(steps, sides, (i, j) => {
        const c = centre(i / steps), b = (j / sides) * Math.PI * 2
        // tied in at every other step
        const w = r * (!low && i % 3 === 1 ? 0.88 : 1)
        return { p: [c[0], c[1] + Math.cos(b) * w, c[2] + Math.sin(b) * w], uv: [c[0] * 0.9 + sway, up(BAND.brush, j / sides)], c: STICKS, k: 0.72 + 0.28 * Math.cos(b) }
      })
      // the cut ends of its sticks
      for (const end of [0, 1]) {
        const c = centre(end)
        s.sheet(sides, 1, (i, j) => {
          const b = (end ? 1 : -1) * (i / sides) * Math.PI * 2, w = j ? 0 : r
          return { p: [c[0] + (end ? 1 : -1) * (j ? 0.03 : 0), c[1] - Math.cos(b) * w, c[2] + Math.sin(b) * w], uv: [i / sides, up(BAND.brush, j)], c: CUT, k: 0.55 }
        })
      }
    }
  }
  return s.done()
}

