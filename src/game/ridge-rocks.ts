// The ridges' rocks and what blocks there (Tim, 16 Dec: "a lot of invisible paths and walls ... get rid of those"),
// pure. A ridge used to be a row of 6.6 m circles end to end along its crest (terrain.ts `ridgeColliders`), while
// the rocks drawn along it are scattered and many only knee-high: the open-looking gaps between the rocks were
// walls nobody could see (28 of the 71 circles on the Bastions map had nothing drawn taller than 0.9 m).
// Now each drawn rock that is tall enough to stop a fighter is its own collider, the size of its foot; the gaps
// between them are real paths. world.ts draws the rocks from `ridgeRocks()` (same seed and order as before, so
// the ridges look the same) and blocks with `ridgeRockColliders()`.

import { RIDGES, heightAt } from './terrain.ts'

export const RIDGE_ROCK = {
  /** metres between rows of rocks along a ridge, and rocks a row */
  step: 2.2,
  perRow: 2,
  seed: 4242,
  /** how far a rock's middle sits below the ground (share of its size) */
  sink: 0.35,
  /** a rock this tall above the ground (m) or taller blocks; lower ones are stepped over */
  block: 0.55,
  /** share of its foot's widest reach used as the collider (fighters have their own radius on top) */
  footK: 0.8,
}

export interface RidgeRock {
  x: number
  z: number
  /** the middle's height (sunk below the ground) */
  y: number
  /** size and the three scale factors of the drawn instance */
  size: number
  sx: number
  sy: number
  sz: number
  /** Euler angles, order XYZ (three.js default) */
  rx: number
  ry: number
  rz: number
  /** highest point above the ground under its middle (m) */
  top: number
  /** widest horizontal reach of the part above the ground (m) */
  foot: number
}

function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// What is drawn: world.ts swaps the stand-in dodecahedron for the scanned 'rock_07' (nature.ts useScannedRock:
// scaled x2, sunk by 42% of its height). These are the scan's outermost points after that, so the colliders fit the
// rock you see (tools: the support points of the scan in 96 directions).
const SCAN: readonly (readonly [number, number, number])[] = [[0.397,0.5,-0.645],[-0.024,0.457,-0.239],[0.229,0.509,-0.902],[0.394,0.364,0.191],[0.021,0.497,-0.879],[0.373,0.499,-0.764],[-0.313,0.122,0.814],[-0.463,0.139,0.642],[0.278,0.193,0.702],[0.467,0.483,-0.633],[-0.428,0.107,0.768],[0.123,0.51,-0.901],[0.483,0.073,0.742],[-0.455,0.276,-0.071],[-0.154,0.08,0.865],[-0.256,0.387,-0.626],[0.49,0.38,-0.725],[-0.364,0.03,0.848],[0.244,0.406,-0.956],[0.496,-0.193,0.863],[-0.157,0.404,-0.752],[0.492,0.425,-0.657],[-0.394,-0.068,0.865],[0.496,0.275,-0.749],[-0.315,-0.163,0.935],[0.001,0.436,-0.888],[0.507,-0.147,0.816],[-0.401,-0.163,0.892],[0.264,0.279,-0.963],[-0.411,0.118,-0.456],[-0.389,-0.245,0.915],[0.119,0.435,-0.942],[0.489,-0.274,0.869],[-0.461,-0.007,0.66],[0.377,0.135,-0.928],[-0.029,-0.322,0.963],[-0.4,-0.085,-0.431],[0.51,-0.291,0.798],[0.269,0.138,-0.95],[-0.404,-0.145,-0.359],[0.482,-0.25,-0.627],[-0.32,-0.319,0.921],[0.136,0.015,-0.876],[0.37,0.011,-0.906],[0.402,-0.304,0.885],[0.491,-0.28,-0.504],[0.266,0.009,-0.906],[-0.388,-0.243,-0.029],[-0.17,-0.329,0.956],[-0.156,-0.144,-0.637],[0.401,-0.283,-0.649],[0.115,-0.282,-0.623],[-0.328,-0.34,0.79],[-0.303,-0.288,-0.216],[0.509,-0.312,0.22],[0.257,-0.294,-0.649],[0.41,-0.348,0.789],[-0.326,-0.321,0.067],[0.407,-0.318,-0.5],[-0.162,-0.359,0.782]]

/** The rocks along every ridge, in the order and with the random numbers the drawing always used. */
export function ridgeRocks(): RidgeRock[] {
  const rand = mulberry32(RIDGE_ROCK.seed)
  const out: RidgeRock[] = []
  for (const r of RIDGES) {
    const len = Math.hypot(r.bx - r.ax, r.bz - r.az)
    const n = Math.ceil(len / RIDGE_ROCK.step)
    const nx = -(r.bz - r.az) / len
    const nz = (r.bx - r.ax) / len
    for (let i = 0; i <= n; i++) {
      const t = i / n
      for (let k = 0; k < RIDGE_ROCK.perRow; k++) {
        const side = (rand() * 2 - 1) * r.width * 0.45
        const x = r.ax + (r.bx - r.ax) * t + nx * side
        const z = r.az + (r.bz - r.az) * t + nz * side
        const size = (1.2 + rand() * 1.8) * (r.width / 6)
        const rx = rand() * 3
        const ry = rand() * 3
        const rz = rand() * 3
        const sx = 0.8 + rand() * 0.6
        const sy = 0.6 + rand() * 0.5
        const sz = 0.8 + rand() * 0.6
        const g = heightAt(x, z)
        const y = g - size * RIDGE_ROCK.sink
        const { top, foot } = shapeOf(size, sx, sy, sz, rx, ry, rz, y - g)
        out.push({ x, z, y, size, sx, sy, sz, rx, ry, rz, top, foot })
      }
    }
  }
  return out
}

/** Height above the ground and foot reach (of the scanned shape) of a rock whose middle is `dy` above the ground (negative: sunk). */
function shapeOf(size: number, sx: number, sy: number, sz: number, rx: number, ry: number, rz: number, dy: number): { top: number; foot: number } {
  // rotation matrix for Euler XYZ: R = Rx * Ry * Rz
  const a = Math.cos(rx), b = Math.sin(rx)
  const c = Math.cos(ry), d = Math.sin(ry)
  const e = Math.cos(rz), f = Math.sin(rz)
  const m00 = c * e, m01 = -c * f, m02 = d
  const m10 = a * f + b * e * d, m11 = a * e - b * f * d, m12 = -b * c
  const m20 = b * f - a * e * d, m21 = b * e + a * f * d, m22 = a * c
  let top = -Infinity
  let foot = 0
  for (const [vx, vy, vz] of SCAN) {
    const px = vx * size * sx
    const py = vy * size * sy
    const pz = vz * size * sz
    const wx = m00 * px + m01 * py + m02 * pz
    const wy = m10 * px + m11 * py + m12 * pz + dy
    const wz = m20 * px + m21 * py + m22 * pz
    top = Math.max(top, wy)
    if (wy > 0) foot = Math.max(foot, Math.hypot(wx, wz))
  }
  return { top, foot }
}

/** One circle per rock tall enough to stop a fighter. */
export function ridgeRockColliders(rocks: readonly RidgeRock[] = ridgeRocks()): { x: number; z: number; r: number }[] {
  const out: { x: number; z: number; r: number }[] = []
  for (const k of rocks) {
    if (k.top < RIDGE_ROCK.block || k.foot <= 0) continue
    out.push({ x: k.x, z: k.z, r: k.foot * RIDGE_ROCK.footK })
  }
  return out
}
