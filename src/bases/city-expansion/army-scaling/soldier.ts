// One soldier's body and gear in the bind pose, at three levels of detail: 0 close by, 1 across a yard, 2 far off.
import { Vector3, type BufferGeometry } from 'three'
import type { FactionId } from '../../core/index.ts'
import { ARMY_LOOKS, type ArmyLook } from './looks.ts'
import { Mesher, on, type Paint, type Skin } from './mesher.ts'
import type { SoldierKind } from './posts.ts'
import { BODY, BONE } from './rig.ts'

export type Detail = 0 | 1 | 2
const PI = Math.PI
const vec = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z)
const ramp = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const DARK: Paint = { color: 0x0b0a0a, layer: 'leather', metal: 0 }

const trunk = (p: Vector3): Skin => [BONE.pelvis, BONE.chest, ramp(1.02, 1.2, p.y)]
/** The coat's skirt goes with whichever thigh is under it, more toward the hem. */
const skirtSkin = (p: Vector3): Skin => {
  const side = p.x > 0 ? BONE.thighL : BONE.thighR
  return [BONE.pelvis, side, 0.78 * ramp(1.02, 0.7, p.y) * ramp(0.01, 0.1, Math.abs(p.x))]
}

function torso(m: Mesher, look: ArmyLook, f: FactionId, d: Detail): void {
  const n = [22, 12, 6][d]
  const under = (p: Vector3): number => 0.72 + 0.28 * ramp(1.0, 1.2, p.y)
  // A breastplate comes to a soft keel down the front.
  const keel = (a: number): number => 1 + 0.045 * Math.exp(-((a / 0.34) ** 2))
  type Ring = [number, number, number, number]
  const wide: Ring[] = [
    [1.0, 0.158, 0.118, 0], [1.08, 0.15, 0.114, 0], [1.2, 0.174, 0.132, 0.006], [1.32, 0.197, 0.147, 0.01],
    [1.41, 0.194, 0.134, 0.002], [1.47, 0.142, 0.102, -0.006], [1.505, 0.09, 0.082, -0.008],
  ]
  let rings = d === 2 ? [wide[0], wide[2], wide[4], wide[6]] : wide
  const at = (y: number): Ring => {
    const i = Math.min(wide.length - 2, wide.findIndex((_, k) => k === wide.length - 1 || wide[k + 1][0] >= y))
    const t = (y - wide[i][0]) / (wide[i + 1][0] - wide[i][0])
    return wide[i].map((x, c) => x + (wide[i + 1][c] - x) * t) as Ring
  }
  const grown = (y: number, k: number): Ring => {
    const r = at(y)
    return [y, r[1] + k, r[2] + k, r[3]]
  }
  const bands = look.cuirass === 'lames' ? [1.04, 1.1, 1.16, 1.22, 1.28, 1.34] : look.cuirass === 'plate' ? [1.03, 1.08, 1.13, 1.18] : []
  if (d === 0 && bands.length) {
    // Lames: each band stands a little proud of the one under it.
    rings = [wide[0]]
    for (const y of bands) rings.push(grown(y - 0.004, 0.009), grown(y, 0))
    rings.push(...wide.filter((r) => r[0] > bands[bands.length - 1] + 0.03))
  }
  m.loft(n, rings, { paint: look.body, skin: trunk, shade: under, square: 2.35, shape: look.cuirass === 'coat' ? undefined : keel })
  if (look.cuirass === 'coat' || look.cuirass === 'scales') {
    // A lighter breastplate over the coat or the scales, front and back.
    const [nu, nv] = d === 0 ? [12, 6] : d === 1 ? [6, 3] : [3, 1]
    for (const s of d === 2 ? [1] : [1, -1]) {
      m.grid(nu, nv, (u, v) => {
        const a = (u - 0.5) * (1.9 - 0.5 * v * v)
        const y = 1.15 + v * 0.29 - (1 - v) * 0.05 * Math.cos(a * 1.6)
        const r = at(y)
        const k = 0.012 * Math.sqrt(Math.max(0, Math.sin(PI * Math.min(1, Math.max(0, 0.04 + u * 0.92))))) + 0.004
        const boxed = (x: number): number => Math.sign(x) * Math.abs(x) ** (2 / 2.35)
        return vec(s * boxed(Math.sin(a)) * (r[1] + k), y, r[3] + s * boxed(Math.cos(a)) * (r[2] + k) * (s > 0 ? keel(a) : 1))
      }, { paint: look.steel, skin: trunk })
    }
  }
  if (d < 2) {
    m.loft(n, [grown(1.468, 0.012), [1.5, 0.122, 0.118, -0.004], [1.522, 0.112, 0.114, -0.002]], { paint: look.trim, skin: on(BONE.chest) })
    // The mail collar hanging from the helmet.
    m.loft(n, [[1.455, 0.145, 0.118, -0.004], [1.5, 0.108, 0.108, -0.002], [1.56, 0.088, 0.1, 0.004], [1.6, 0.088, 0.105, 0.008]], {
      paint: { color: 0x9a9c9c, layer: 'mail', metal: 0.8 }, skin: (p) => [BONE.chest, BONE.head, ramp(1.47, 1.56, p.y)], shade: 0.8,
    })
  } else {
    m.loft(5, [[1.48, 0.1, 0.09], [1.58, 0.085, 0.09]], { paint: { color: 0x6d6e6e, layer: 'mail', metal: 0.6 }, skin: on(BONE.head), shade: 0.7 })
  }
  // The coat's skirt, in folds.
  const folds = f === 'gale' ? 11 : 9
  const hem = f === 'gale' ? 0.56 : 0.63
  const skirtR = (y: number): [number, number] => {
    const t = (1.05 - y) / (1.05 - hem)
    return [0.157 + 0.068 * t ** 0.8, 0.12 + 0.085 * t ** 0.8]
  }
  m.grid([34, 16, 7][d], [5, 3, 1][d], (u, v) => {
    const a = u * 2 * PI - PI
    const y = 1.05 - v * (1.05 - hem)
    const [rx, rz] = skirtR(y)
    const k = 1 + (d === 2 ? 0 : 0.055 * v * Math.sin(a * folds) + 0.02 * v * Math.sin(a * 4 + 1))
    return vec(Math.sin(a) * rx * k, y, Math.cos(a) * rz * k)
  }, {
    closed: true, flip: true, paint: look.coat, skin: skirtSkin,
    shade: (_, u, v) => (0.7 + 0.3 * v) * (1 - 0.16 * v * (0.5 - 0.5 * Math.sin((u * 2 * PI - PI) * folds))),
  })
  if (d < 2) {
    m.grid([34, 16][d], 1, (u, v) => {
      const a = u * 2 * PI - PI
      const y = hem + 0.012 + v * 0.034
      const [rx, rz] = skirtR(y)
      const t = (1.05 - y) / (1.05 - hem)
      const k = 1.02 + 0.055 * t * Math.sin(a * folds) + 0.02 * t * Math.sin(a * 4 + 1)
      return vec(Math.sin(a) * rx * k, y, Math.cos(a) * rz * k)
    }, { closed: true, paint: { ...look.plume, color: look.banner.mark, trim: 0 }, skin: skirtSkin, shade: 0.72 })
    m.loft(n, [[1.028, 0.166, 0.127], [1.034, 0.172, 0.133], [1.07, 0.17, 0.131], [1.076, 0.162, 0.124]], {
      paint: look.leather, skin: (p) => [BONE.pelvis, BONE.chest, 0.2 * ramp(1.0, 1.2, p.y)],
    })
    // Tassets: a plate over the front of each hip.
    for (const s of [1, -1]) {
      for (let k = 0; k < (d === 0 ? 3 : 1); k++) {
        const top = d === 0 ? 1.035 - k * 0.062 : 1.035
        const low = d === 0 ? top - 0.078 : 0.83
        m.grid(d === 0 ? 7 : 3, 2, (u, v) => {
          const a = s * (0.24 + (1 - u) * (1.12 - k * 0.05))
          const y = top - v * (top - low) - 0.012 * Math.sin(PI * u) * v
          const [rx, rz] = skirtR(y)
          const out = 1.075 + 0.05 * v - 0.02 * (2 * u - 1) ** 2
          return vec(Math.sin(a) * rx * out, y, Math.cos(a) * rz * out)
        }, { paint: look.steel, skin: skirtSkin, flip: s > 0, shade: 0.8 })
      }
    }
  }
  if (d === 0) {
    m.slab([[-0.026, -0.021], [0.026, -0.021], [0.026, 0.021], [-0.026, 0.021]], 0.014, (a, b, c) => vec(a, 1.052 + b, 0.137 + c), {
      paint: look.trim, skin: on(BONE.pelvis), edge: 0.2,
    })
    // A pouch on the right hip.
    m.loft(8, [[0.93, 0.03, 0.014, 0], [0.935, 0.042, 0.022, 0], [0.99, 0.044, 0.024, 0], [1.02, 0.04, 0.014, -0.004]], {
      paint: look.leather, skin: [BONE.pelvis, BONE.thighR, 0.35], x: -0.12, square: 4, shade: 0.9,
    })
  }
}

function legs(m: Mesher, look: ArmyLook, d: Detail): void {
  const n = [12, 7, 4][d]
  for (const s of [1, -1] as const) {
    const [T, C, F] = s > 0 ? [BONE.thighL, BONE.shinL, BONE.footL] : [BONE.thighR, BONE.shinR, BONE.footR]
    const x = s * BODY.hip.x
    const skin = (p: Vector3): Skin => [T, C, ramp(BODY.knee + 0.06, BODY.knee - 0.06, p.y)]
    m.loft(n, d === 2
      ? [[0.1, 0.045, 0.05, -0.005], [0.3, 0.056, 0.064, -0.012], [0.5, 0.06, 0.068, 0.006], [0.9, 0.082, 0.092]]
      : [[0.12, 0.043, 0.047, -0.004], [0.24, 0.05, 0.057, -0.012], [0.34, 0.058, 0.067, -0.016], [0.43, 0.054, 0.06, -0.004], [0.5, 0.057, 0.063, 0.004], [0.57, 0.063, 0.069, 0.004], [0.72, 0.078, 0.084, 0.004], [0.93, 0.085, 0.095]],
    { x, paint: d === 2 ? { ...look.leather, color: look.under.color } : look.under, skin, shade: (p) => 1 - 0.55 * ramp(0.5, 0.85, p.y) })
    if (d < 2) {
      // Greave, open at the calf, and a cupped plate over the knee.
      const [nu, nv] = d === 0 ? [10, 5] : [5, 2]
      m.grid(nu, nv, (u, v) => {
        const a = (u - 0.5) * 3.5
        const y = 0.13 + v * 0.31
        const r = 0.056 + 0.016 * Math.sin(PI * (0.15 + v * 0.75)) + 0.008 * v
        const keel = 1 + 0.1 * Math.exp(-((a / 0.3) ** 2))
        return vec(x + Math.sin(a) * r, y, -0.008 + Math.cos(a) * (r + 0.008) * keel)
      }, { paint: look.steel, skin: on(C) })
      m.grid(d === 0 ? 9 : 5, d === 0 ? 5 : 2, (u, v) => {
        const a = (u - 0.5) * 2.7
        const b = (v - 0.5) * 2.1
        return vec(x + Math.sin(a) * 0.067 * Math.cos(b * 0.6), BODY.knee + 0.008 + Math.sin(b) * 0.068, 0.004 + Math.cos(a) * 0.076 * Math.cos(b * 0.55) + 0.008 * Math.exp(-((a / 0.3) ** 2)))
      }, { paint: look.steel, skin: [T, C, 0.5] })
      if (d === 0) {
        // Straps behind the calf.
        for (const y of [0.2, 0.36]) {
          const r = y < 0.3 ? 0.06 : 0.072
          m.loft(12, [[y - 0.01, r, r + 0.004, -0.012], [y + 0.01, r, r + 0.004, -0.012]], { x, paint: look.leather, skin: on(C) })
        }
      }
    }
    // Boot: a shaft, and a foot rounded over a flat sole.
    if (d < 2) {
      m.loft(n, [[0.05, 0.043, 0.056, -0.006], [0.1, 0.046, 0.055, -0.006], [0.17, 0.052, 0.058, -0.008], [0.19, 0.055, 0.061, -0.008]], {
        x, paint: look.leather, skin: (p) => [F, C, ramp(0.08, 0.13, p.y)],
      })
    }
    // Heel to toe: where, half width, height of the top.
    const last: [number, number, number][] = [
      [-0.078, 0.001, 0.02], [-0.076, 0.02, 0.05], [-0.066, 0.036, 0.082], [-0.02, 0.041, 0.092], [0.04, 0.042, 0.088], [0.085, 0.046, 0.068], [0.13, 0.049, 0.052],
      [0.165, 0.046, 0.043], [0.19, 0.036, 0.037], [0.203, 0.018, 0.028], [0.205, 0.001, 0.019],
    ]
    const cuts = d === 0 ? last : d === 1 ? [0, 2, 4, 6, 8, 10].map((i) => last[i]) : [1, 4, 9].map((i) => last[i])
    m.grid([12, 6, 4][d], cuts.length - 1, (u, v) => {
      const a = u * 2 * PI
      const [z, w, top] = cuts[Math.round(v * (cuts.length - 1))]
      const c = Math.cos(a)
      return vec(x + s * 0.008 * v + Math.sin(a) * w, w < 0.01 ? top : c > 0 ? 0.018 + c * (top - 0.018) : 0.018 * (1 + c), z)
    }, { closed: true, paint: look.leather, skin: on(F), shade: 0.85, flip: true })
    if (d === 0) {
      // Lames over the instep.
      for (let k = 0; k < 3; k++) {
        m.grid(6, 1, (u, v) => {
          const a = (u - 0.5) * 2.5
          const z = 0.03 + k * 0.042 + v * 0.05
          const h = 0.082 - 0.044 * ramp(0.03, 0.17, z)
          return vec(x + s * 0.004 + Math.sin(a) * 0.052, 0.026 + Math.cos(a) * h, z)
        }, { paint: look.steel, skin: on(F), flip: true })
      }
    }
  }
}

function arms(m: Mesher, look: ArmyLook, d: Detail): void {
  const n = [12, 7, 4][d]
  for (const s of [1, -1] as const) {
    const [U, L, H] = s > 0 ? [BONE.upperL, BONE.foreL, BONE.handL] : [BONE.upperR, BONE.foreR, BONE.handR]
    const x = s * BODY.shoulder.x
    const E = BODY.elbow
    const skin = (p: Vector3): Skin => [U, L, ramp(E + 0.05, E - 0.05, p.y)]
    m.loft(n, d === 2
      ? [[0.9, 0.036, 0.034], [E, 0.044, 0.048], [1.46, 0.06, 0.066]]
      : [[0.9, 0.03, 0.03], [1.0, 0.038, 0.04], [1.1, 0.045, 0.047, 0.002], [E, 0.044, 0.049], [1.22, 0.047, 0.052], [1.32, 0.055, 0.06], [1.42, 0.062, 0.066], [1.49, 0.045, 0.05], [1.515, 0.008, 0.01]],
    { x, paint: d === 2 ? look.steel : look.under, skin, shade: d === 2 ? 1 : 0.9 })
    // Pauldron: lames down the upper arm.
    const lames = [3, 1, 1][d]
    for (let k = lames - 1; k >= 0; k--) {
      const [nu, nv] = [[12, 4], [7, 3], [4, 1]][d]
      m.grid(nu, nv, (u, v) => {
        const a = (u - 0.5) * 4.0
        const b = 1.32 - v * (d === 0 ? 1.2 : 1.6)
        if (k > 0) {
          // The lower lames close round the arm itself.
          const w = 0.077 - k * 0.003 + 0.006 * v
          return vec(x + s * (0.002 + Math.cos(a * 1.12) * w), 1.425 - 0.058 * k + 0.03 - v * 0.066, Math.sin(a * 1.12) * w * 1.06)
        }
        const r = 0.098 + 0.004 * v
        return vec(x + s * (0.004 + Math.cos(a) * Math.cos(b) * r * 1.02), 1.425 + Math.sin(b) * r * 0.98, Math.sin(a) * Math.cos(b) * r * 1.12)
      }, { paint: look.steel, skin: k === 0 ? [BONE.chest, U, 0.55] : on(U), flip: s > 0, shade: 1 - 0.06 * k })
    }
    if (d < 2) {
      // The pauldron's rolled rim, the elbow's cup, the vambrace and its cuffs.
      const rim = d === 0 ? 0.12 : -0.28
      m.tube(d === 0 ? 5 : 3, Array.from({ length: d === 0 ? 11 : 6 }, (_, i) => {
        const a = (i / (d === 0 ? 10 : 5) - 0.5) * 4.0
        return vec(x + s * (0.004 + Math.cos(a) * Math.cos(rim) * 0.105), 1.425 + Math.sin(rim) * 0.1, Math.sin(a) * Math.cos(rim) * 0.115)
      }), 0.0065, { paint: look.trim, skin: d === 0 ? [BONE.chest, U, 0.55] : on(U) })
      m.grid(d === 0 ? 9 : 5, d === 0 ? 5 : 2, (u, v) => {
        const a = (u - 0.5) * 3.1
        const b = (v - 0.5) * 2.2
        return vec(x - Math.sin(a) * 0.058 * Math.cos(b * 0.6), E + Math.sin(b) * 0.06, -Math.cos(a) * 0.064 * Math.cos(b * 0.6))
      }, { paint: look.trim, skin: [U, L, 0.5] })
      m.loft(n, [[0.925, 0.041, 0.042], [0.935, 0.045, 0.046], [1.0, 0.046, 0.048], [1.09, 0.054, 0.056], [1.1, 0.05, 0.052]], { x, paint: look.steel, skin: on(L) })
      m.loft(n, [[0.862, 0.036, 0.04], [0.88, 0.043, 0.046], [0.945, 0.054, 0.056], [0.95, 0.05, 0.052]], { x, paint: look.leather, skin: [H, L, 0.35] })
      if (d === 0) m.loft(n, [[0.936, 0.0565, 0.0585], [0.949, 0.0585, 0.0605]], { x, paint: look.trim, skin: [H, L, 0.35] })
    }
    // The hand, closed round something running fore and aft (thumb ahead), palm to the body.
    const cy = BODY.wrist - BODY.grip
    if (d === 0) {
      m.loft(8, [[cy - 0.004, 0.012, 0.036, 0], [cy + 0.02, 0.016, 0.043, 0], [cy + 0.05, 0.02, 0.04, 0], [cy + 0.075, 0.024, 0.03, 0]], {
        x: x + s * 0.02, paint: look.leather, skin: on(H), square: 2.6,
      })
      for (let i = 0; i < 4; i++) {
        const z = 0.032 - i * 0.0205
        const long = [0.96, 1, 0.97, 0.88][i]
        m.tube(5, Array.from({ length: 6 }, (_, k) => {
          const a = 0.15 - (k / 5) * 3.9 * long
          return vec(x + s * Math.cos(a) * 0.0265, cy + Math.sin(a) * 0.0275, z)
        }), (t) => 0.0112 - 0.0024 * t, { paint: look.leather, skin: on(H), shade: 0.95 })
      }
      m.tube(5, [[0.022, 0.05, 0.03], [0.006, 0.04, 0.05], [-0.014, 0.022, 0.052], [-0.028, 0.002, 0.044], [-0.03, -0.012, 0.036]].map(([a, b, c]) => vec(x + s * a, cy + b, c)), (t) => 0.0135 - 0.004 * t, {
        paint: look.leather, skin: on(H),
      })
    } else {
      m.loft(d === 1 ? 6 : 4, [[cy - 0.036, 0.018, 0.03], [cy, 0.037, 0.046], [cy + 0.05, 0.03, 0.036]], { x, paint: look.leather, skin: on(H) })
    }
  }
}

function helmet(m: Mesher, look: ArmyLook, f: FactionId, d: Detail, officer: boolean): void {
  const skin = on(BONE.head)
  // Half width, half depth and middle of the bowl at each height: jaw, cheeks, the eyes' slit, brow, crown.
  const peak = f === 'flame' || f === 'gale' ? 0.05 : f === 'tide' ? 0.025 : 0
  const rows: [number, number, number, number][] = [
    [1.548, 0.079, 0.108, 0.016], [1.6, 0.092, 0.121, 0.014], [1.66, 0.1, 0.128, 0.01], [1.692, 0.102, 0.129, 0.008],
    [1.74, 0.101, 0.126, 0.004], [1.79, 0.088, 0.11, 0], [1.832, 0.062, 0.078, -0.004], [1.855 + peak * 0.45, 0.032, 0.04, -0.006], [1.862 + peak, 0.001, 0.001, -0.006],
  ]
  if (d === 2) {
    m.loft(6, [rows[0], rows[3], rows[5], [1.862 + peak, 0.001, 0.001, -0.004]], { paint: look.steel, skin })
    m.grid(2, 1, (u, v) => vec((u - 0.5) * 0.13, 1.66 + v * 0.032, 0.1 + 0.036 * (1 - Math.abs(u - 0.5) * 1.1)), { paint: DARK, skin })
  } else {
    // Columns laid so the eye slits and the breath between the cheek plates fall on whole cells.
    const half = d === 0 ? [0, 0.075, 0.1, 0.36, 0.62, 0.8, 1.1, 1.5, 1.95, 2.4, 2.8, PI] : [0, 0.1, 0.8, 1.6, 2.4, PI]
    const cols = [...half.slice(1).reverse().map((a) => -a), ...half]
    const nu = cols.length - 1
    const slit = (i: number, j: number): boolean => {
      const a = Math.abs(cols[i] + cols[i + 1]) / 2
      if (j === 2) return a > 0.1 && a < 0.8
      return j < 2 && a < 0.1
    }
    const shape = (i: number, j: number, grow: number): Vector3 => {
      const [y, rx, rz, cz] = rows[j]
      const a = cols[i]
      // The cheeks come forward to an edge, the nose guard further still.
      const nose = 1 + (j >= 2 && j <= 4 ? 0.07 : j < 2 ? 0.05 : 0) * Math.exp(-((a / 0.22) ** 2))
      return vec(Math.sin(a) * (rx + grow), y - (j === 0 ? 0.028 * Math.exp(-((a / 0.8) ** 2)) : 0), cz + Math.cos(a) * (rz + grow) * nose)
    }
    const nv = rows.length - 1
    m.grid(nu, nv, (u, v) => shape(Math.round(u * nu), Math.round(v * nv), 0), { paint: look.steel, skin, skip: slit })
    // The dark behind the slits.
    m.loft(d === 0 ? 12 : 6, [[1.55, 0.06, 0.085, 0.012], [1.63, 0.078, 0.104, 0.008], [1.72, 0.082, 0.106, 0.004]], { paint: DARK, skin, shade: 0.5 })
    // The brow band, and its rivets close by.
    const brow = (v: number): [number, number, number, number] => [1.698 + v * 0.03, 0.1065 - v * 0.0005, 0.1345 - v * 0.002, 0.007 - v * 0.002]
    m.loft(d === 0 ? 24 : 10, [brow(0), brow(1)], { paint: look.trim, skin, shape: (a) => 1 + 0.06 * Math.exp(-((a / 0.22) ** 2)) })
    if (d === 0) {
      for (let k = 0; k < 12; k++) {
        const a = 0.35 + (k / 11) * (2 * PI - 0.7)
        const c = vec(Math.sin(a) * 0.1075, 1.712, 0.006 + Math.cos(a) * 0.1345)
        const o = vec(Math.sin(a), 0, Math.cos(a))
        const t = vec(Math.cos(a), 0, -Math.sin(a))
        m.grid(4, 1, (u, v) => c.clone().addScaledVector(o, v * 0.004).addScaledVector(t, Math.cos(u * 2 * PI) * 0.0055 * (1 - v)).add(vec(0, Math.sin(u * 2 * PI) * 0.0055 * (1 - v), 0)), {
          closed: true, paint: look.steel, skin,
        })
      }
    }
  }
  if (d === 2 && !officer) return
  // The faction's crest.
  const keel = (a: number, b: number, c: number): Vector3 => vec(c, b, a)
  const crest = (outline: [number, number][], thick: number, paint: Paint, edge = 0.12): void => {
    m.slab(outline, thick, keel, { paint, skin, edge })
  }
  if (officer) {
    // A horsehair plume along the crown and down the back.
    const path = [[0.1, 1.86], [0.055, 1.925], [-0.02, 1.955], [-0.1, 1.93], [-0.165, 1.85], [-0.195, 1.74], [-0.2, 1.62]].map(([z, y]) => vec(0, y + peak * 0.5, z))
    m.tube([9, 6, 3][d], d === 2 ? [path[0], path[2], path[4], path[6]] : path, (t) => 0.001 + 0.034 * Math.sin(PI * (0.02 + t * 0.96)) ** 0.7, {
      paint: look.plume, skin: (p) => [BONE.head, BONE.cape, 0.4 * ramp(1.85, 1.6, p.y)],
    })
    if (d < 2) crest([[0.1, 1.82], [0.09, 1.87], [0, 1.9 + peak], [-0.09, 1.86], [-0.12, 1.78], [0, 1.845]], 0.02, look.trim)
    return
  }
  switch (f) {
    case 'stone':
      crest([[0.122, 1.74], [0.128, 1.79], [0.092, 1.795], [0.088, 1.85], [0.04, 1.853], [0.034, 1.893], [-0.034, 1.893], [-0.04, 1.853], [-0.09, 1.848], [-0.094, 1.79], [-0.126, 1.785], [-0.124, 1.7], [-0.09, 1.76], [0, 1.84], [0.09, 1.78]], 0.022, look.trim)
      break
    case 'flame':
      crest([[0.075, 1.8], [0.06, 1.87], [0.02, 1.93], [0.012, 1.99], [-0.03, 1.955], [-0.06, 1.965], [-0.085, 2.0], [-0.108, 1.93], [-0.105, 1.87], [-0.14, 1.88], [-0.125, 1.79], [-0.06, 1.8], [0, 1.85]], 0.014, look.trim, 0.2)
      break
    case 'gale':
      // A wing laid back along each side.
      for (const s of [1, -1]) {
        m.slab([[0.05, 1.71], [0.02, 1.775], [-0.05, 1.835], [-0.16, 1.885], [-0.125, 1.83], [-0.185, 1.83], [-0.135, 1.78], [-0.18, 1.765], [-0.115, 1.73], [-0.03, 1.7]], 0.008,
          (a, b, c) => vec(s * (0.103 + 0.1 * Math.max(0, -a - 0.02) + c - 0.3 * Math.max(0, b - 1.76) * (a > -0.06 ? 1 : 0.2)), b, a), { paint: look.trim, skin, edge: 0.15 })
      }
      break
    case 'tide':
      crest([[0.115, 1.78], [0.105, 1.85], [0.06, 1.875], [0.045, 1.92], [0.005, 1.92], [-0.02, 1.955], [-0.06, 1.93], [-0.095, 1.935], [-0.12, 1.88], [-0.155, 1.86], [-0.145, 1.78], [-0.165, 1.7], [-0.11, 1.72], [-0.08, 1.8], [0, 1.85], [0.08, 1.8]], 0.012, look.trim, 0.14)
      break
  }
}

function spear(m: Mesher, look: ArmyLook, f: FactionId, d: Detail): void {
  const skin = on(BONE.weapon)
  const sides = [8, 5, 3][d]
  const rod = (y0: number, y1: number, r: number, paint: Paint, cells = 1): void => {
    m.tube(sides, Array.from({ length: cells + 1 }, (_, i) => vec(0, y0 + ((y1 - y0) * i) / cells, 0)), r, { paint, skin })
  }
  rod(-1.1, 1.22, 0.0155, look.wood, d === 0 ? 4 : 1)
  const flat = (a: number, b: number, c: number): Vector3 => vec(a, b, c)
  const steel = { ...look.steel, rough: -0.08 }
  const blade = (o: [number, number][], thick = 0.018): void => {
    m.slab(o, thick, flat, { paint: steel, skin, edge: d === 2 ? undefined : 0.34 })
  }
  switch (f) {
    case 'stone':
      // A broad leaf over a square hammer lug.
      blade([[0, 1.62], [0.05, 1.46], [0.056, 1.38], [0.02, 1.28], [-0.02, 1.28], [-0.056, 1.38], [-0.05, 1.46]], 0.024)
      if (d < 2) m.slab([[-0.075, 1.2], [0.075, 1.2], [0.075, 1.25], [-0.075, 1.25]], 0.045, flat, { paint: look.trim, skin, edge: 0.14 })
      break
    case 'flame':
      // A curved cutting blade.
      blade([[-0.018, 1.2], [0.018, 1.2], [0.062, 1.3], [0.075, 1.42], [0.06, 1.55], [0.01, 1.69], [0.012, 1.55], [-0.004, 1.42], [-0.024, 1.36], [-0.05, 1.34], [-0.03, 1.29]])
      break
    case 'gale':
      // A long needle with two small swept lugs.
      blade([[0, 1.74], [0.022, 1.5], [0.03, 1.34], [0.07, 1.36], [0.03, 1.26], [0.014, 1.2], [-0.014, 1.2], [-0.03, 1.26], [-0.07, 1.36], [-0.03, 1.34], [-0.022, 1.5]], 0.016)
      break
    case 'tide':
      blade([[0, 1.66], [0.02, 1.54], [0.012, 1.34], [0.055, 1.38], [0.062, 1.5], [0.085, 1.58], [0.098, 1.46], [0.085, 1.33], [0.02, 1.24], [-0.02, 1.24], [-0.085, 1.33], [-0.098, 1.46], [-0.085, 1.58], [-0.062, 1.5], [-0.055, 1.38], [-0.012, 1.34], [-0.02, 1.54]], 0.016)
      break
  }
  if (d === 2) return
  rod(1.1, 1.25, 0.021, look.trim)
  rod(-1.12, -1.02, 0.02, look.trim)
  rod(-0.13, 0.13, 0.0175, look.leather)
  if (d === 0) {
    // A tassel under the head, in the faction's colour.
    m.loft(9, [[1.0, 0.03, 0.03], [1.05, 0.036, 0.036], [1.1, 0.022, 0.022]], { paint: look.plume, skin, shape: (a) => 1 + 0.16 * Math.sin(a * 5) })
  }
}

/** The shield's outline: how far it reaches at an angle (0 to the side, a quarter turn up), as x and y. */
function rimOf(f: FactionId, a: number, w: number, h: number): [number, number] {
  const c = Math.cos(a)
  const s = Math.sin(a)
  const boxed = (e: number): [number, number] => [Math.sign(c) * Math.abs(c) ** (2 / e) * w, Math.sign(s) * Math.abs(s) ** (2 / e) * h]
  switch (f) {
    case 'stone':
      return boxed(7)
    case 'flame':
      return [c * w, s * h]
    case 'gale': {
      // A kite: round above, drawn to a point below.
      const y = s > 0 ? s * h * 0.62 : s * h * 1.15
      const t = Math.max(0, -s)
      return [c * w * (1 - 0.42 * t * t), y]
    }
    case 'tide': {
      const k = 1 + 0.045 * Math.abs(Math.sin(a * 5))
      return [c * w * k, s * h * k * (s > 0 ? 0.92 : 1.04)]
    }
  }
}

function shield(m: Mesher, look: ArmyLook, f: FactionId, d: Detail): void {
  const S = look.shield
  const skin = on(BONE.shield)
  const [nu, nv] = [[30, 5], [14, 2], [8, 1]][d]
  const dome = (k: number): number => 0.045 + S.dome * (1 - k * k)
  const at = (u: number, v: number, out = 0): Vector3 => {
    const [x, y] = rimOf(f, u * 2 * PI, S.width, S.height)
    const k = 1 - v
    return vec(x * k, y * k, (f === 'stone' ? 0.045 + S.dome * (1 - (x * k / S.width) ** 2) : dome(k)) + out)
  }
  // The mark is painted straight onto the front, so its texture is laid flat over it.
  const uv = (p: Vector3): [number, number] => [0.5 + p.x / (2 * S.width), 0.5 + p.y / (2 * S.width)]
  m.disc(nu, nv, (u, v) => at(u, v), uv, { paint: S.paint, skin })
  if (d < 2) m.disc(nu, 1, (u, v) => at(u, v, -0.012), undefined, { paint: look.wood, skin, flip: true, shade: 0.7 })
  const rim = [32, 14, 0][d]
  if (rim) {
    m.tube(d === 0 ? 6 : 4, Array.from({ length: rim + 1 }, (_, i) => at(i / rim, 0)), 0.0125, { paint: look.trim, skin })
  }
  if (d === 0) {
    // Rivets round the rim, and the grip behind.
    for (let k = 0; k < 14; k++) {
      const c = at((k + 0.5) / 14, 0.11)
      m.grid(5, 1, (u, v) => vec(c.x + Math.cos(u * 2 * PI) * 0.009 * (1 - v), c.y + Math.sin(u * 2 * PI) * 0.009 * (1 - v), c.z + 0.001 + 0.006 * v), { closed: true, paint: look.trim, skin })
    }
    m.tube(5, [vec(-0.07, 0, 0.05), vec(-0.05, 0, 0.004), vec(0.05, 0, 0.004), vec(0.07, 0, 0.05)], 0.011, { paint: look.leather, skin })
  }
}

function bow(m: Mesher, look: ArmyLook, d: Detail): void {
  const skin = on(BONE.weapon)
  const n = [14, 8, 4][d]
  const limb = (t: number): Vector3 => {
    const y = (t - 0.5) * 1.36
    const a = Math.abs(y) / 0.68
    // Belly toward the target, tips curling back out.
    return vec(0, y * (1 - 0.06 * a), 0.02 - 0.19 * a ** 1.7 + 0.13 * Math.max(0, a - 0.72) ** 1.2 * 2.4)
  }
  m.tube([6, 4, 3][d], Array.from({ length: n + 1 }, (_, i) => limb(i / n)), (t) => 0.0165 - 0.0085 * Math.abs(t - 0.5) * 2, { paint: look.wood, skin })
  if (d < 2) {
    m.tube(3, [limb(0.02), limb(0.98)], 0.0018, { paint: { color: 0xcfc4a6, layer: 'cloth', metal: 0 }, skin })
    m.tube(d === 0 ? 7 : 4, [vec(0, -0.075, 0.018), vec(0, 0, 0.02), vec(0, 0.075, 0.018)], 0.0205, { paint: look.leather, skin })
    for (const t of [0.045, 0.955]) m.tube(5, [limb(t - 0.03), limb(t + 0.03)], 0.0115, { paint: look.trim, skin })
  }
  // The quiver across the back, its strap over the chest, and the arrows' fletching.
  const chest = on(BONE.chest)
  const a = vec(0.11, 1.1, -0.175)
  const b = vec(-0.13, 1.5, -0.2)
  m.tube([9, 6, 4][d], [a, a.clone().lerp(b, 0.03), a.clone().lerp(b, 0.5), b], (t) => (t < 0.01 ? 0.012 : 0.044 + 0.012 * t), { paint: look.leather, skin: chest })
  if (d === 2) return
  const dir = b.clone().sub(a).normalize()
  m.tube(d === 0 ? 10 : 6, [b.clone().addScaledVector(dir, -0.025), b.clone().addScaledVector(dir, 0.006)], 0.0585, { paint: look.trim, skin: chest })
  for (let i = 0; i < (d === 0 ? 7 : 4); i++) {
    const r = i === 0 ? 0 : 0.032
    const c = b.clone().add(vec(Math.cos(i * 1.05) * r, Math.sin(i * 1.05) * r * 0.5, Math.sin(i * 1.05) * r))
    const top = c.clone().addScaledVector(dir, 0.13 + 0.02 * Math.sin(i * 7))
    m.tube(3, [c, top], 0.004, { paint: look.wood, skin: chest })
    for (let k = 0; k < (d === 0 ? 3 : 1); k++) {
      const o = vec(Math.cos(k * 2.1 + i), 0.2, Math.sin(k * 2.1 + i)).multiplyScalar(0.016)
      m.grid(1, 1, (u, v) => top.clone().addScaledVector(dir, -0.075 * (1 - v) - 0.005).addScaledVector(o, u * (0.55 + 0.45 * v)), { paint: look.plume, skin: chest })
    }
  }
  if (d === 0) {
    m.grid(20, 1, (u, v) => {
      const t = u * 2 * PI
      // A band over the right shoulder and under the left arm.
      const y = 1.3 + 0.165 * Math.sin(t) + (v - 0.5) * 0.034
      const lean = -Math.sin(t) * 0.13
      return vec(lean, y, Math.cos(t) * (0.162 - 0.02 * Math.abs(Math.sin(t))) + 0.004)
    }, { closed: true, paint: look.leather, skin: chest, flip: true })
  }
}

function officerKit(m: Mesher, look: ArmyLook, d: Detail): void {
  // A cloak from both shoulders, in deep folds.
  const cape = (p: Vector3): Skin => [BONE.chest, BONE.cape, ramp(1.46, 1.3, p.y)]
  const low = 0.3
  m.grid([26, 12, 5][d], [8, 4, 2][d], (u, v) => {
    const a = (u - 0.5) * (3.0 - 0.9 * v)
    const w = 0.2 + 0.1 * v ** 0.8
    const fold = d === 2 ? 0 : 0.02 * ramp(0.05, 0.6, v) * Math.sin(u * 2 * PI * 5 + 0.7) + 0.008 * v * Math.sin(u * 2 * PI * 11)
    const over = 0.075 * (1 - ramp(0, 0.22, v))
    return vec(Math.sin(a) * (w + fold), 1.5 - v * (1.5 - low) - 0.03 * Math.abs(Math.sin(a)) * (1 - v), -0.045 - Math.cos(a) * (0.13 + 0.09 * v + fold - over * 0.4))
  }, { paint: look.plume, skin: cape, shade: (_, u, v) => 0.9 - 0.2 * ramp(0.05, 0.6, v) * (0.5 - 0.5 * Math.sin(u * 2 * PI * 5 + 0.7)) })
  if (d < 2) {
    for (const s of [1, -1]) {
      m.grid(d === 0 ? 9 : 5, 2, (u, v) => {
        const r = 0.026 * (1 - v)
        return vec(s * 0.14 + Math.cos(u * 2 * PI) * r, 1.435 + Math.sin(u * 2 * PI) * r, 0.105 + 0.016 * v)
      }, { closed: true, paint: look.trim, skin: on(BONE.chest) })
    }
  }
  // The sword at the left hip: scabbard back and down, hilt ahead under the resting hand.
  const skin: Skin = [BONE.pelvis, BONE.pelvis, 0]
  const hilt = vec(0.225, 1.02, 0.13)
  const dir = vec(0.06, -0.62, -0.78).normalize()
  const side = new Vector3().crossVectors(dir, vec(1, 0, 0)).normalize()
  const out = new Vector3().crossVectors(side, dir).normalize()
  const place = (a: number, b: number, c: number): Vector3 => hilt.clone().addScaledVector(dir, b).addScaledVector(side, a).addScaledVector(out, c)
  m.slab([[-0.026, 0.13], [0.026, 0.13], [0.022, 0.78], [0, 0.84], [-0.022, 0.78]], 0.022, place, { paint: look.leather, skin, edge: 0.2 })
  if (d === 2) return
  m.slab([[-0.03, 0.12], [0.03, 0.12], [0.03, 0.17], [-0.03, 0.17]], 0.03, place, { paint: look.trim, skin, edge: 0.12 })
  m.slab([[-0.085, 0.095], [0.085, 0.095], [0.09, 0.118], [-0.09, 0.118]], 0.022, place, { paint: look.trim, skin, edge: 0.15 })
  m.tube(d === 0 ? 7 : 4, [place(0, -0.04, 0), place(0, 0.1, 0)], 0.0135, { paint: look.leather, skin })
  m.tube(d === 0 ? 8 : 5, [place(0, -0.066, 0), place(0, -0.06, 0), place(0, -0.045, 0), place(0, -0.03, 0)], (t) => (t < 0.05 ? 0.008 : t > 0.95 ? 0.012 : 0.023), { paint: look.trim, skin })
}

/** A soldier of one kind, body and gear in one mesh. */
export function soldierGeometry(faction: FactionId, kind: SoldierKind, detail: Detail): BufferGeometry {
  const look = ARMY_LOOKS[faction]
  const m = new Mesher()
  torso(m, look, faction, detail)
  legs(m, look, detail)
  arms(m, look, detail)
  helmet(m, look, faction, detail, kind === 'officer')
  if (kind === 'spear') {
    spear(m, look, faction, detail)
    shield(m, look, faction, detail)
  } else if (kind === 'archer') bow(m, look, detail)
  else officerKit(m, look, detail)
  return m.build()
}
