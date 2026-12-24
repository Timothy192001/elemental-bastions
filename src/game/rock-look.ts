// The thrown and risen rock's finer look (Tim, 13 Dec: "the finer details of the elements themselves"),
// pure. Every Earth rock (chunks, spikes, boulders, slabs, the wall, the fist shells) shares one
// material (`earth-visuals.ts` `rockMaterial`); these rules shape its geometry and the per-corner
// shading the material reads:
// - crease normals: smooth across the lumpy faces, sharp where a split face meets the rest, so a rock
//   reads as broken stone instead of a low-poly ball;
// - per-face texture coordinates (each triangle projected along its own facing), so the normal map
//   never stretches round the sides;
// - `aRock` per corner: x how deep in a hollow (darker), y on a fresh split face (paler, cleaner),
//   z caked soil (it came up out of the ground: the lower side and a spike's foot).
// No three.js here: flat number arrays in, flat number arrays out.

export const ROCK_LOOK = {
  /** faces meeting at less than this many degrees are shaded as one smooth surface */
  crease: 38,
  /** texture tiles per unit of the geometry, for the normal map's per-face projection */
  uvScale: 0.55,
  /** colour texture tiles per unit (the shader's triplanar look) */
  triScale: 0.95,
  /** how dark a corner pushed this far in (k below 1) gets: darkness = (1 - k) * cavity, at most 1 */
  cavity: 2.6,
  /** soil on a rock: from this local height down (of the radius), full at `soilFull` */
  soilFrom: -0.05,
  soilFull: -0.85,
  /** most soil on a rock's underside (it is still mostly stone) */
  soilMost: 0.7,
  /** a spike: soil from its foot up to this share of its height */
  spikeSoil: 0.34,
  /** shader numbers (GLSL in earth-visuals.ts): darkest hollow, fresh-face lift, tone swing, soil colour (linear) */
  hollowDark: 0.5,
  freshLift: 0.16,
  toneSwing: 0.26,
  soil: [0.105, 0.078, 0.052] as readonly number[],
  /** the material's base colour (multiplies the scanned rock, which is pale) */
  color: 0x8f8a82,
} as const

const keyOf = (x: number, y: number, z: number): string => `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`

/** One face normal per triangle (unit length, or 0 for a degenerate one), and its area. */
function faces(pos: ArrayLike<number>): { n: Float64Array; area: Float64Array } {
  const tris = Math.floor(pos.length / 9)
  const n = new Float64Array(tris * 3)
  const area = new Float64Array(tris)
  for (let t = 0; t < tris; t++) {
    const o = t * 9
    const ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2]
    const bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2]
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx
    const l = Math.hypot(cx, cy, cz)
    area[t] = l / 2
    if (l > 1e-12) { n[t * 3] = cx / l; n[t * 3 + 1] = cy / l; n[t * 3 + 2] = cz / l }
  }
  return { n, area }
}

/**
 * Normals for a non-indexed triangle list: each corner takes the area-weighted mean of the faces that
 * share its position and lie within `creaseDeg` of its own face; past that the edge stays sharp.
 */
export function creaseNormals(pos: ArrayLike<number>, creaseDeg: number = ROCK_LOOK.crease): Float32Array {
  const { n, area } = faces(pos)
  const tris = area.length
  const at = new Map<string, number[]>()
  for (let t = 0; t < tris; t++) for (let c = 0; c < 3; c++) {
    const o = t * 9 + c * 3
    const k = keyOf(pos[o], pos[o + 1], pos[o + 2])
    let l = at.get(k)
    if (!l) at.set(k, (l = []))
    l.push(t)
  }
  const cos = Math.cos((creaseDeg * Math.PI) / 180)
  const out = new Float32Array(tris * 9)
  for (let t = 0; t < tris; t++) {
    const ox = n[t * 3], oy = n[t * 3 + 1], oz = n[t * 3 + 2]
    for (let c = 0; c < 3; c++) {
      const o = t * 9 + c * 3
      let sx = 0, sy = 0, sz = 0
      for (const u of at.get(keyOf(pos[o], pos[o + 1], pos[o + 2]))!) {
        const ux = n[u * 3], uy = n[u * 3 + 1], uz = n[u * 3 + 2]
        if (u !== t && ux * ox + uy * oy + uz * oz < cos) continue
        sx += ux * area[u]; sy += uy * area[u]; sz += uz * area[u]
      }
      const l = Math.hypot(sx, sy, sz)
      if (l > 1e-12) { out[o] = sx / l; out[o + 1] = sy / l; out[o + 2] = sz / l }
      else { out[o] = ox; out[o + 1] = oy; out[o + 2] = oz }
    }
  }
  return out
}

/**
 * Texture coordinates for a non-indexed triangle list: each triangle is projected along the axis it
 * faces most, so no face is stretched. `scale` tiles per unit.
 */
export function faceUvs(pos: ArrayLike<number>, scale: number = ROCK_LOOK.uvScale): Float32Array {
  const { n } = faces(pos)
  const tris = Math.floor(pos.length / 9)
  const out = new Float32Array(tris * 6)
  for (let t = 0; t < tris; t++) {
    const ax = Math.abs(n[t * 3]), ay = Math.abs(n[t * 3 + 1]), az = Math.abs(n[t * 3 + 2])
    // the two axes across the facing one
    const [i, j] = ax >= ay && ax >= az ? [2, 1] : ay >= az ? [0, 2] : [0, 1]
    for (let c = 0; c < 3; c++) {
      const o = t * 9 + c * 3
      out[t * 6 + c * 2] = pos[o + i] * scale
      out[t * 6 + c * 2 + 1] = pos[o + j] * scale
    }
  }
  return out
}

/** A rock corner's shading: pushed in to `k` (1 = the rock's mean surface), on a split face or not, at local height `y` of radius 1. */
export function rockShade(k: number, fresh: boolean, y: number): [number, number, number] {
  const hollow = Math.max(0, Math.min(1, (1 - k) * ROCK_LOOK.cavity))
  const t = (y - ROCK_LOOK.soilFrom) / (ROCK_LOOK.soilFull - ROCK_LOOK.soilFrom)
  const s = Math.max(0, Math.min(1, t))
  // fresh split faces broke after the soil fell off: less soil on them
  const soil = s * s * (3 - 2 * s) * ROCK_LOOK.soilMost * (fresh ? 0.35 : 1)
  return [hollow, fresh ? 1 : 0, soil]
}

/** A spike corner's soil: thick at its foot (height share 0), gone by `spikeSoil` of the way up. */
export function spikeSoil(h: number): number {
  const s = Math.max(0, Math.min(1, 1 - h / ROCK_LOOK.spikeSoil))
  return s * s * (3 - 2 * s) * 0.85
}

/**
 * A thrown chunk's proportions from two rolls 0..1: a third are flakes (flat), a third shards (long), a
 * third lumps; the volume stays about the same, so its size still reads as its size.
 */
export function chunkShape(kind: number, roll: number, out = { sx: 1, sy: 1, sz: 1 }): { sx: number; sy: number; sz: number } {
  const v = 0.15 + roll * 0.25
  let sx = 1, sy = 1, sz = 1
  if (kind < 1 / 3) { sy = 1 - v * 1.6; sx = 1 + v * 0.5; sz = 1 + v }
  else if (kind < 2 / 3) { sz = 1 + v * 2; sx = 1 - v * 0.6; sy = 1 - v * 0.5 }
  else { sx = 1 + v * 0.3; sy = 1 - v * 0.2; sz = 1 - v * 0.2 }
  const k = Math.cbrt(sx * sy * sz)
  out.sx = sx / k
  out.sy = sy / k
  out.sz = sz / k
  return out
}
