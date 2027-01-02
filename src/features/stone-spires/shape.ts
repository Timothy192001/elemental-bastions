// A spire of rock as it breaks out of the ground, as flat number arrays (no three.js): one leaning crag of stepped beds with
// broken corners and a split-off top, and shards that came up with it. It keeps to the room of the game's own spike (a cone
// one unit high and about one wide), for who is hit is worked out from that.
import { makeRng } from '../../bases/core/index.ts'
import { creaseNormals, faceUvs, rockShade, spikeSoil } from '../../game/rock-look.ts'

export const SPIRE = {
  /** the drawn spike is this many times higher than it is wide */
  stretch: 3.6,
  /** no corner is further from its middle line than this */
  most: 1.2,
  seed: 23,
} as const

export interface Shape { position: Float32Array; normal: Float32Array; uv: Float32Array; rock: Float32Array }
type P3 = [number, number, number]

interface Crag { sides: number; beds: number; wide: number; high: number; at: [number, number]; lean: [number, number]; top: number }

/** Triangles of one crag: nine numbers each, and for each whether it is a fresh split. */
function crag(c: Crag, rnd: () => number, tris: P3[][], fresh: boolean[]): void {
  const { sides, beds } = c
  const turn = Array.from({ length: sides }, (_, i) => ((i + (rnd() - 0.5) * 0.62) / sides) * Math.PI * 2)
  // a rib or a hollow runs all the way up a corner
  const rib = turn.map(() => 0.82 + rnd() * 0.36)
  // the beds: thick ones and thin ones
  const thick = Array.from({ length: beds }, () => 0.45 + rnd())
  const all = thick.reduce((a, b) => a + b)
  // each corner breaks off at its own height, so the top is an edge of teeth and not a point
  const stop = turn.map((a) => 0.76 + 0.24 * Math.max(0, Math.cos(a - 0.9)) - rnd() * 0.14)
  const rings: P3[][] = []
  const ring = (h: number, k: number): void => {
    // (it keeps its girth for a while and then goes in quickly: a tower that broke, not a tent)
    const slim = (1 - 0.55 * h - 0.45 * h * h * h) * (1 - c.top) + c.top
    rings.push(turn.map((a, i) => {
      const y = h * stop[i]
      const r = c.wide * slim * rib[i] * k * (0.95 + rnd() * 0.1)
      return [c.at[0] + c.lean[0] * y + Math.cos(a) * r, y * c.high, c.at[1] + c.lean[1] * y + Math.sin(a) * r]
    }))
  }
  let h = 0
  for (let j = 0; j < beds; j++) {
    // a bed stands out over the one under it or steps back from it, and keeps its width up to its own top edge
    const out = j === 0 ? 1.04 : (j % 2 ? 0.86 : 1.0) + rnd() * 0.12
    ring(h, out)
    h += thick[j] / all
    ring(h - 0.02, out * (0.93 + rnd() * 0.06))
  }
  const face = (a: P3, b: P3, d: P3, split: boolean): void => {
    tris.push([a, b, d])
    fresh.push(split)
  }
  for (let j = 0; j + 1 < rings.length; j++) {
    for (let i = 0; i < sides; i++) {
      const n = (i + 1) % sides
      const [a, b, d, e] = [rings[j][i], rings[j][n], rings[j + 1][n], rings[j + 1][i]]
      const split = rnd() < 0.2
      if (rnd() < 0.5) { face(a, e, b, split); face(b, e, d, split) } else { face(a, e, d, split); face(a, d, b, split) }
    }
  }
  const last = rings[rings.length - 1]
  const mid = last.reduce<P3>((s, p) => [s[0] + p[0] / sides, s[1] + p[1] / sides, s[2] + p[2] / sides], [0, 0, 0])
  for (let i = 0; i < sides; i++) face(last[i], mid, last[(i + 1) % sides], true)
}

export function spire(sides = 7, beds = 6): Shape {
  const rnd = makeRng(SPIRE.seed)
  const tris: P3[][] = []
  const fresh: boolean[] = []
  crag({ sides, beds, wide: 0.76, high: 1, at: [0, 0], lean: [0.2, -0.1], top: 0.34 }, rnd, tris, fresh)
  for (const [a, high, wide, d] of [[0.5, 0.42, 0.34, 0.62], [2.4, 0.3, 0.36, 0.66], [3.7, 0.52, 0.3, 0.55], [5.2, 0.24, 0.32, 0.72]]) {
    crag({ sides: 5, beds: 2, wide, high, at: [Math.cos(a) * d, Math.sin(a) * d], lean: [Math.cos(a) * 0.24, Math.sin(a) * 0.24], top: 0.3 }, rnd, tris, fresh)
  }
  const n = tris.length * 9
  const position = new Float32Array(n)
  const rock = new Float32Array(n)
  tris.forEach((t, f) => t.forEach(([x, y, z], c) => {
    const k = Math.min(1, SPIRE.most / Math.max(1e-6, Math.hypot(x, z)))
    const at = f * 9 + c * 3
    position.set([x * k, Math.min(1, y), z * k], at)
    // (hollows between the ribs near the ground, where little light comes)
    rock.set([rockShade(1 - 0.06 * (1 - y), fresh[f], 1)[0], fresh[f] ? 0.7 : 0, spikeSoil(y)], at)
  }))
  // turned and textured as it will stand, not squat as it is kept here
  const tall = position.slice()
  for (let i = 1; i < n; i += 3) tall[i] *= SPIRE.stretch
  const normal = creaseNormals(tall)
  // three.js turns a facing by the inverse of the stretch when it draws: give it back what that takes
  for (let i = 0; i < n; i += 3) {
    const y = normal[i + 1] * SPIRE.stretch
    const l = Math.hypot(normal[i], y, normal[i + 2]) || 1
    normal[i] /= l
    normal[i + 1] = y / l
    normal[i + 2] /= l
  }
  return { position, normal, uv: faceUvs(tall), rock }
}
