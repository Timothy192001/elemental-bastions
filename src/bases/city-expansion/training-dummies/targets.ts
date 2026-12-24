// The targets themselves, one shape per kind (shared by all of that kind), standing at their own foot and looking along
// +z. Sizes are a grown person's: a dummy is 1.8 m with its arms bent in a guard, never held out straight.
import type * as THREE from 'three'
import { makeRng, type FactionId } from '../../core/index.ts'
import { FACE_Y, type TargetKind } from './plan.ts'
import { Shapes, type Look, type V3 } from './shapes.ts'
import { PALETTES } from './surfaces.ts'

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

/** Half width of the stuffed body at a height (m): hips, waist, chest, shoulders. */
const BODY_LINE: readonly (readonly [number, number])[] = [
  [0.03, 0.8], [0.12, 0.82], [0.158, 0.9], [0.142, 1.03], [0.152, 1.15], [0.182, 1.3], [0.186, 1.4], [0.15, 1.475], [0.078, 1.525], [0.06, 1.56],
]
const FLAT = 0.74
const WIDE = 1.12

function girth(y: number): number {
  for (let i = 1; i < BODY_LINE.length; i++) {
    const [r1, y1] = BODY_LINE[i]
    const [r0, y0] = BODY_LINE[i - 1]
    if (y <= y1) {
      const t = Math.max(0, (y - y0) / (y1 - y0))
      return lerp(r0, r1, t * t * (3 - 2 * t))
    }
  }
  return 0.06
}
/** A point on the body, `a` round it from the front, `off` out from the skin. */
const skin = (a: number, y: number, off: number): V3 => [Math.sin(a) * (girth(y) + off) * WIDE, y, Math.cos(a) * (girth(y) + off) * FLAT]

/** The joints of an arm in its guard: shoulder, elbow, wrist, fist. */
export function guardArm(side: 1 | -1, high: number): { shoulder: V3; elbow: V3; wrist: V3; fist: V3 } {
  return {
    shoulder: [side * 0.195, 1.425, 0.005],
    elbow: [side * 0.315, 1.17 + high * 0.03, 0.075],
    wrist: [side * 0.18, 1.265 + high * 0.06, 0.325],
    fist: [side * 0.155, 1.3 + high * 0.075, 0.385],
  }
}
/** Degrees between upper arm and forearm: 180 would be a straight arm. */
export function elbowAngle(side: 1 | -1, high: number): number {
  const { shoulder: a, elbow: b, wrist: c } = guardArm(side, high)
  const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]]
  return (Math.acos((u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v))) * 180) / Math.PI
}

/** A closed band of rope round the body: `turns` times about it from one height to another. */
function wrap(s: Shapes, y0: number, y1: number, turns: number, r: number, look: Look, tilt = 0): void {
  const path: V3[] = []
  const n = Math.max(12, Math.round(turns * 12))
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const a = t * turns * Math.PI * 2 + 0.6
    path.push(skin(a, lerp(y0, y1, t) + Math.sin(a) * tilt, r * 0.7))
  }
  s.bar(path, r, 5, look, { steps: n * 2 })
}

function knot(s: Shapes, x: number, y: number, z: number, r: number, look: Look): void {
  s.at(x, y, z, [0.3, 0.2, 0.8], () => {
    s.lathe([[0.001, -r], [r * 0.9, -r * 0.5], [r, 0], [r * 0.85, r * 0.55], [0.001, r]], 7, look, { rings: 5 })
  })
  s.bar([[x, y, z], [x + r * 0.7, y - r * 2, z + r * 0.6], [x + r * 0.5, y - r * 4.4, z + r * 0.4]], r * 0.36, 5, look, { steps: 4 })
  s.bar([[x, y, z], [x - r * 0.8, y - r * 1.8, z + r * 0.5], [x - r * 0.9, y - r * 3.6, z + r * 0.5]], r * 0.36, 5, look, { steps: 4 })
}

function figure(s: Shapes, faction: FactionId, armoured: boolean, seed: number): void {
  const pal = PALETTES[faction]
  const rnd = makeRng(seed * 31 + (armoured ? 7 : 3))
  const sack: Look = { layer: 'sack', tint: armoured ? 0xd8cfc0 : 0xf2e6cf }
  const rope: Look = { layer: 'rope' }
  const wood: Look = { layer: 'wood', tint: pal.wood }
  const p1 = rnd() * 6
  const p2 = rnd() * 6

  // the post, with its leather collar at the foot and an iron band
  s.lathe([[0.056, 0.1], [0.054, 0.86]], 10, wood)
  s.lathe([[0.075, 0.09], [0.082, 0.13], [0.066, 0.2], [0.06, 0.215]], 12, { layer: 'hide', tint: pal.hide, k: 0.8 })
  s.lathe([[0.061, 0.6], [0.063, 0.605], [0.063, 0.645], [0.061, 0.65]], 12, { layer: 'iron', tint: pal.iron })

  // the body: packed unevenly, pulled in where it is tied
  s.lathe(BODY_LINE, 26, sack, {
    sx: WIDE, sz: FLAT, rings: 26,
    out: (a, y) => 1 + 0.028 * Math.sin(a * 3 + y * 9 + p1) + 0.02 * Math.sin(a * 5 - y * 17 + p2) + 0.012 * Math.sin(a * 13 + y * 5) * (y < 1.1 ? 1.6 : 1),
    shade: (_a, y) => 0.86 + 0.14 * Math.sin(y * 9 + 1),
  })
  // straw where the hem is tied off
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rnd() * 0.3
    const r = 0.06 + rnd() * 0.05
    const l = 0.07 + rnd() * 0.09
    s.bar([[Math.sin(a) * r, 0.84, Math.cos(a) * r * 0.8], [Math.sin(a) * (r + 0.045), 0.84 - l, Math.cos(a) * (r + 0.04) * 0.9]], 0.0055, 3, { layer: 'straw', tint: 0xfff0c8 }, { caps: false })
  }

  // the head: a sack over straw, tied at the neck, its frill below
  s.at(0, 1.665, 0.012, [0.07, rnd() * 0.3 - 0.15, rnd() * 0.12 - 0.06], () => {
    s.lathe([[0.052, -0.13], [0.072, -0.09], [0.1, -0.03], [0.108, 0.035], [0.088, 0.095], [0.045, 0.13], [0.002, 0.14]], 20, sack, {
      rings: 14, sz: 1.08, out: (a, y) => 1 + 0.022 * Math.sin(a * 4 + p2) + 0.03 * Math.sin(a * 9) * Math.max(0, -y * 6),
    })
    // a seam from brow to crown
    s.bar([[0, -0.08, 0.098], [0.004, 0.02, 0.121], [0, 0.09, 0.099], [0, 0.142, 0.02], [0, 0.11, -0.075]], 0.0045, 4, { layer: 'rope', k: 0.62 }, { steps: 14 })
  })
  s.lathe([[0.064, 1.555], [0.075, 1.548], [0.064, 1.54]], 14, rope, { rings: 4 })
  s.lathe([[0.066, 1.545], [0.088, 1.53], [0.118, 1.505]], 24, sack, { rings: 4, out: (a, y) => 1 + 0.09 * Math.sin(a * 9 + p1) * Math.max(0, (1.545 - y) * 25) })

  // the arms: padded, elbows well bent, one hand higher than the other
  for (const side of [-1, 1] as const) {
    const high = side === 1 ? 1 : 0
    const j = guardArm(side, high)
    const soft: V3 = [lerp(j.shoulder[0], j.elbow[0], 0.5) + side * 0.012, lerp(j.shoulder[1], j.elbow[1], 0.5), lerp(j.shoulder[2], j.elbow[2], 0.5) - 0.012]
    const fore: V3 = [lerp(j.elbow[0], j.wrist[0], 0.5) + side * 0.012, lerp(j.elbow[1], j.wrist[1], 0.5) - 0.008, lerp(j.elbow[2], j.wrist[2], 0.5)]
    s.bar([[side * 0.13, 1.43, 0], j.shoulder, soft, j.elbow, fore, j.wrist], (t) => {
      const upper = 0.064 - 0.012 * t
      const elbow = 0.006 * Math.exp(-(((t - 0.56) / 0.06) ** 2))
      return upper + elbow - 0.006 * Math.sin(t * 26) * 0.4 - Math.max(0, t - 0.86) * 0.05
    }, 12, sack, { steps: 26 })
    // the fist, bound in rope
    s.at(j.fist[0], j.fist[1], j.fist[2], [-0.7, side * -0.45, 0], () => {
      s.lathe([[0.002, -0.052], [0.04, -0.04], [0.053, 0], [0.045, 0.04], [0.002, 0.056]], 12, { layer: 'hide', tint: pal.hide }, { rings: 8, sx: 0.86, sz: 1.06 })
    })
    const u: V3 = [j.wrist[0] - fore[0], j.wrist[1] - fore[1], j.wrist[2] - fore[2]]
    const l = Math.hypot(...u)
    const ring = (t: number, r: number, w: number, look: Look): void => {
      const c: V3 = [fore[0] + u[0] * t, fore[1] + u[1] * t, fore[2] + u[2] * t]
      const e = w / 2 / l
      s.bar([[c[0] - u[0] * e, c[1] - u[1] * e, c[2] - u[2] * e], [c[0] + u[0] * e, c[1] + u[1] * e, c[2] + u[2] * e]], r, 12, look)
    }
    for (const t of [0.74, 0.84, 0.94]) ring(t, 0.053, 0.014, rope)
    ring(0.18, 0.061, 0.085, { layer: 'hide', tint: pal.hide, k: 0.86 })
    ring(0.02, 0.063, 0.012, { layer: 'iron', tint: pal.iron })
    ring(0.34, 0.0625, 0.012, { layer: 'iron', tint: pal.iron })
    // a turn of rope where the arm meets the body
    s.bar([[side * 0.172, 1.5, 0.05], [side * 0.2, 1.455, 0.075], [side * 0.205, 1.375, 0.05], [side * 0.18, 1.345, -0.02], [side * 0.185, 1.4, -0.075], [side * 0.175, 1.49, -0.05], [side * 0.172, 1.5, 0.05]], 0.011, 5, rope, { steps: 20 })
  }

  wrap(s, 1.0, 1.07, 3, 0.011, rope)
  knot(s, 0.05, 1.03, girth(1.03) * FLAT + 0.015, 0.02, rope)

  if (!armoured) {
    // the mark over the heart: painted sacking sewn on
    const patch = (r0: number, r1: number, tint: number, off: number): void => {
      s.sheet(20, 2, (u, v) => {
        const a = u * Math.PI * 2
        const r = lerp(r0, r1, v)
        return skin((Math.cos(a) * r) / 0.19, 1.285 + Math.sin(a) * r, off)
      }, 0.72, r1 - r0, { layer: 'cloth', tint }, undefined, true)
    }
    patch(0.001, 0.034, pal.paint[0], 0.0085)
    patch(0.034, 0.068, pal.paint[1], 0.0085)
    patch(0.068, 0.1, pal.paint[2], 0.0085)
    patch(0.1, 0.109, pal.paint[3], 0.007)
    wrap(s, 1.18, 1.44, 1.15, 0.01, rope, 0.03)
    return
  }

  // ---- plates ----
  const hide: Look = { layer: 'hide', tint: pal.hide }
  const iron: Look = { layer: 'iron', tint: pal.iron }
  const trim: Look = { layer: 'iron', tint: pal.trim }
  // a breast and a back plate over a leather coat
  s.sheet(28, 8, (u, v) => skin(-u * Math.PI * 2, lerp(1.0, 1.45, v), 0.012), 1.08, 0.45, hide, undefined, true)
  const plate = (mid: number, half: number, y0: number, y1: number, off: number, look: Look, ridge: number): void => {
    s.sheet(14, 8, (u, v) => {
      const e = lerp(-1, 1, u)
      const y = lerp(y0, y1, v)
      // (rounded off at its corners, with a ridge down the middle)
      const w = half * (1 - 0.24 * Math.abs(v - 0.5) ** 2 * 4)
      return skin(mid - e * w, y, off + ridge * Math.exp(-((e * 3) ** 2)) - 0.012 * e ** 6)
    }, half * 0.4, y1 - y0, look, (u, v) => 0.8 + 0.2 * Math.min(1, 8 * Math.min(u, 1 - u, v, 1 - v)), true)
  }
  plate(0, 1.12, 1.12, 1.44, 0.028, iron, 0.012)
  plate(Math.PI, 1.12, 1.12, 1.44, 0.028, iron, 0.004)
  // (lames over the belly, each a little over the next)
  for (let i = 0; i < 3; i++) plate(0, 1.0, 1.0 + i * 0.043, 1.058 + i * 0.043, 0.019 + i * 0.004, i % 2 ? iron : trim, 0.004)
  // skirt plates hanging from the belt
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2
    s.at(Math.sin(a) * 0.178, 0.985, Math.cos(a) * 0.128, [0, a, 0], () => {
      s.at(0, -0.085, 0.022, [-0.2, 0, 0], () => s.block(0.128, 0.17, 0.012, i % 2 ? hide : iron, 0.005))
      s.at(0, -0.15, 0.043, [-0.2, 0, 0], () => s.block(0.108, 0.014, 0.008, trim, 0.003))
    })
  }
  s.lathe([[0.152, 0.975], [0.166, 0.985], [0.166, 1.015], [0.155, 1.025]], 24, { layer: 'hide', tint: pal.hide, k: 0.7 }, { sx: WIDE, sz: FLAT * 1.08, rings: 6 })
  // shoulder guards in three lames
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < 3; i++) {
      s.at(side * (0.2 + i * 0.02), 1.452 - i * 0.05, 0, [0, 0, side * -(0.42 + i * 0.26)], () => {
        s.sheet(12, 4, (u, v) => {
          const a = lerp(-1.25, 1.25, u)
          const r = 0.112 - i * 0.002
          return [side * lerp(-0.035, 0.062, v), Math.cos(a) * r * 0.62 - 0.01 * v * v, Math.sin(a) * r]
        }, 0.24, 0.1, i === 2 ? trim : iron, (_u, v) => 0.78 + 0.22 * v, side < 0)
      })
    }
  }
  // a plain open helmet with a rim, cheek plates and the faction's crest
  s.at(0, 1.7, 0.01, [0.05, 0, 0], () => {
    s.lathe([[0.122, -0.005], [0.12, 0.03], [0.103, 0.085], [0.062, 0.13], [0.012, 0.148]], 20, iron, { rings: 10, sz: 1.08 })
    s.lathe([[0.121, -0.012], [0.142, -0.016], [0.145, -0.006], [0.122, 0.01]], 22, trim, { rings: 5, sz: 1.08 })
    s.at(0, 0.148, 0, [0, 0, 0], () => s.lathe([[0.014, 0], [0.016, 0.012], [0.006, 0.03], [0.001, 0.05]], 8, trim, { rings: 6 }))
    for (const side of [-1, 1]) s.at(side * 0.113, -0.058, 0.02, [0, side * 0.18, side * 0.12], () => s.block(0.009, 0.1, 0.07, hide, 0.004))
  })
  // the sash, tied at one side
  const sash: Look = { layer: 'cloth', tint: pal.cloth }
  s.sheet(24, 3, (u, v) => skin(-u * Math.PI * 2, 1.028 + v * 0.052 + 0.006 * Math.sin(u * 40), 0.034), 1.1, 0.06, sash, undefined, true)
  for (const k of [0, 1]) {
    s.sheet(3, 8, (u, v) => [-0.135 - k * 0.03 + (u - 0.5) * 0.07, 1.04 - v * (0.36 - k * 0.07), 0.13 + 0.02 * Math.sin(v * 7 + k) + 0.05 * v], 0.07, 0.36, sash)
    s.sheet(3, 8, (u, v) => [-0.135 - k * 0.03 + (u - 0.5) * 0.07, 1.04 - v * (0.36 - k * 0.07), 0.127 + 0.02 * Math.sin(v * 7 + k) + 0.05 * v], 0.07, 0.36, sash, undefined, true)
  }
}

function quintain(s: Shapes, faction: FactionId): void {
  const pal = PALETTES[faction]
  const wood: Look = { layer: 'wood', tint: pal.wood }
  const iron: Look = { layer: 'iron', tint: pal.iron }
  const rope: Look = { layer: 'rope' }
  // the turning head on its pin, and the beam through it
  s.lathe([[0.1, 1.24], [0.112, 1.26], [0.112, 1.46], [0.1, 1.48], [0.03, 1.5]], 14, wood, { rings: 8 })
  for (const y of [1.28, 1.44]) s.lathe([[0.113, y - 0.014], [0.118, y - 0.01], [0.118, y + 0.01], [0.113, y + 0.014]], 16, iron, { rings: 4 })
  s.lathe([[0.03, 1.49], [0.034, 1.52], [0.02, 1.56], [0.001, 1.57]], 10, iron, { rings: 6 })
  s.at(0.02, 1.36, 0, [0, 0, 0], () => s.block(1.86, 0.085, 0.075, wood, 0.012))
  for (const x of [-0.78, -0.3, 0.32, 0.8]) {
    s.at(x, 1.36, 0, [0, 0, 0], () => {
      for (let i = 0; i < 4; i++) s.bar([[i * 0.02, 0.05, 0.046], [i * 0.02 + 0.004, 0.05, -0.046], [i * 0.02 + 0.008, -0.05, -0.046], [i * 0.02 + 0.012, -0.05, 0.046], [i * 0.02 + 0.02, 0.05, 0.046]], 0.0095, 5, rope, { steps: 12 })
    })
  }
  // the shield: boards behind a painted leather face, iron rim and boss
  s.at(0.86, 1.33, 0.075, [0, 0, 0], () => {
    s.target([[0.075, iron], [0.17, { layer: 'cloth', tint: pal.paint[1] }], [0.2, { layer: 'cloth', tint: pal.paint[0] }], [0.285, { layer: 'cloth', tint: pal.paint[1], k: 0.85 }]], 28, 0.012, 0.03)
    s.at(0, 0, -0.012, [Math.PI / 2, 0, 0], () => s.lathe([[0.29, -0.014], [0.302, -0.006], [0.302, 0.012], [0.29, 0.02], [0.278, 0.014]], 28, iron, { rings: 6 }))
    s.at(0, 0, 0.036, [Math.PI / 2, 0, 0], () => s.lathe([[0.076, 0], [0.066, 0.025], [0.036, 0.046], [0.001, 0.053]], 16, { layer: 'iron', tint: pal.trim }, { rings: 8 }))
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      s.at(Math.cos(a) * 0.255, Math.sin(a) * 0.255, 0.018, [Math.PI / 2, 0, 0], () => s.lathe([[0.011, 0], [0.008, 0.007], [0.001, 0.009]], 7, iron, { rings: 3 }))
    }
    s.at(0, 0, -0.016, [0, Math.PI, 0], () => s.target([[0.285, wood]], 24, 0, 0.004))
  })
  // the counterweight: a sandbag on two ropes
  const bag: V3 = [-0.86, 0.86, 0]
  for (const x of [-0.05, 0.05]) s.bar([[bag[0] + x, 1.4, 0.0], [bag[0] + x * 1.1, 1.2, 0.004], [bag[0] + x * 0.4, 1.09, 0]], 0.012, 5, rope, { steps: 6 })
  s.at(bag[0], bag[1], bag[2], [0, 0.3, 0], () => {
    s.lathe([[0.002, -0.23], [0.1, -0.215], [0.148, -0.12], [0.142, 0.02], [0.105, 0.14], [0.045, 0.2], [0.05, 0.235], [0.075, 0.265]], 18, { layer: 'sack', tint: 0xe8dcc6 }, {
      rings: 18, out: (a, y) => 1 + 0.035 * Math.sin(a * 4 + y * 12) + 0.06 * Math.sin(a * 10) * Math.max(0, y * 3),
    })
    s.lathe([[0.05, 0.185], [0.062, 0.2], [0.05, 0.215]], 12, rope, { rings: 4 })
  })
}

/** The standing piece each faction practises its element on. */
function core(s: Shapes, faction: FactionId, seed: number): void {
  const pal = PALETTES[faction]
  const rnd = makeRng(seed * 17 + 5)
  const vein: Look = faction === 'tide' ? { layer: 'ice' } : { layer: 'vein', tint: pal.vein }
  const p = [rnd() * 6, rnd() * 6, rnd() * 6]
  if (faction === 'stone') {
    // three split boulders, the straw rope of a sacred stone round the middle one
    let y = 0.2
    for (const [r, h] of [[0.4, 0.62], [0.34, 0.54], [0.25, 0.42]] as const) {
      const k = p[y > 0.9 ? 1 : 0] + y * 5
      s.at((rnd() - 0.5) * 0.05, y + h * 0.46, (rnd() - 0.5) * 0.05, [0, rnd() * 6, (rnd() - 0.5) * 0.12], () => {
        const facet = (a: number, v: number): number => {
          // flat faces cut into it at a few angles
          let m = 1
          for (let i = 0; i < 7; i++) {
            const c = Math.cos(a - (i * 0.9 + k)) * Math.cos(v * 2.4 - (((i * 5) % 7) / 7 - 0.5) * 1.8)
            if (c > 0.78) m = Math.min(m, 0.78 / c + 0.06)
          }
          return m * (1 + 0.02 * Math.sin(a * 7 + v * 20))
        }
        s.lathe([[0.002, -h * 0.5], [r * 0.66, -h * 0.47], [r * 0.95, -h * 0.26], [r, 0], [r * 0.9, h * 0.28], [r * 0.6, h * 0.47], [0.002, h * 0.5]], 26, vein, { rings: 18, out: (a, v) => facet(a, v / h) })
      })
      y += h * 0.9
    }
    const ring: V3[] = []
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * Math.PI * 2
      ring.push([Math.sin(a) * 0.355, 1.0 + 0.03 * Math.sin(a * 2), Math.cos(a) * 0.355])
    }
    s.bar(ring, 0.034, 8, { layer: 'rope' }, { steps: 48, caps: false })
    for (let i = 0; i < 5; i++) {
      const a = -0.9 + i * 0.45
      for (let k = 0; k < 7; k++) s.bar([[Math.sin(a) * 0.375 + (k - 3) * 0.006, 0.98, Math.cos(a) * 0.375], [Math.sin(a) * 0.4 + (k - 3) * 0.014, 0.8 + (k % 2) * 0.02, Math.cos(a) * 0.4]], 0.005, 3, { layer: 'straw' }, { caps: false })
    }
    return
  }
  /** An upright prism with `n` sides and a cut or pointed top. */
  const prism = (x: number, z: number, r: number, h: number, n: number, point: number, lean: V3, twist: number, y0 = 0.18): void => {
    s.at(x, y0, z, lean, () => {
      const at = (i: number, y: number, k: number): V3 => {
        const a = (i / n) * Math.PI * 2 + twist
        const w = r * k * (1 + 0.07 * Math.sin(i * 2.4 + twist))
        return [Math.sin(a) * w, y, Math.cos(a) * w]
      }
      const apex: V3 = [r * 0.18, h + point, r * 0.1]
      for (let i = 0; i < n; i++) {
        const shade = 0.88 + 0.12 * Math.sin(i * 2 + twist)
        // (flat faces: each has corners of its own, and its own piece of the picture)
        s.slip = [i * 0.37 + x * 3, i * 0.61 + z * 5 + twist]
        s.sheet(1, 5, (u, v) => {
          const a = at(i, 0, 1)
          const b = at(i + 1, 0, 1)
          const k = lerp(1, 0.86, v) * (1 + 0.012 * Math.sin(v * 21 + i))
          return [lerp(a[0], b[0], u) * k, v * h, lerp(a[2], b[2], u) * k]
        }, r * 1.05, h, { ...vein, k: shade })
        s.sheet(1, 2, (u, v) => {
          const a = at(i, h, 0.86)
          const b = at(i + 1, h, 0.86)
          return [lerp(lerp(a[0], b[0], u), apex[0], v * 0.98), lerp(h, apex[1], v * 0.98), lerp(lerp(a[2], b[2], u), apex[2], v * 0.98)]
        }, r, r, { ...vein, k: shade * 1.12 })
      }
      s.slip = [0, 0]
    })
  }
  const hoop = (y: number, r: number, w: number): void => {
    s.lathe([[r - 0.006, y - w / 2], [r + 0.012, y - w / 2 + 0.004], [r + 0.012, y + w / 2 - 0.004], [r - 0.006, y + w / 2]], 28, { layer: 'iron', tint: pal.iron }, { rings: 6 })
  }
  if (faction === 'flame') {
    // basalt columns as they stand in the rock, bound in iron, the heat still in their seams
    prism(0, 0, 0.21, 1.42, 6, 0.03, [0, 0, 0], p[0])
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + p[0]
      prism(Math.sin(a) * 0.29, Math.cos(a) * 0.29, 0.152, 0.62 + rnd() * 0.62, 6, 0.025, [Math.cos(a) * 0.03, 0, -Math.sin(a) * 0.03], a)
    }
    hoop(0.42, 0.45, 0.07)
    hoop(0.72, 0.445, 0.05)
    return
  }
  if (faction === 'tide') {
    // a stand of clear ice, its points at all heights
    prism(0, 0, 0.2, 1.12, 6, 0.36, [0.03, 0, -0.04], p[0])
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + p[1]
      const d = 0.2 + rnd() * 0.09
      prism(Math.sin(a) * d, Math.cos(a) * d, 0.075 + rnd() * 0.06, 0.32 + rnd() * 0.58, 6, 0.2, [Math.cos(a) * 0.24, 0, -Math.sin(a) * 0.24], a * 2)
    }
    hoop(0.27, 0.43, 0.05)
    return
  }
  // gale: pale stone the wind has worn to a leaning spindle, bound in bronze where it is thinnest
  const sway = (y: number): V3 => [0.05 * Math.sin(y * 3.1 + p[2]), 0, 0.045 * Math.cos(y * 2.6 + p[0])]
  const line: readonly (readonly [number, number])[] = [[0.38, 0.18], [0.35, 0.28], [0.23, 0.44], [0.27, 0.62], [0.33, 0.78], [0.29, 0.92], [0.185, 1.06], [0.25, 1.22], [0.28, 1.38], [0.24, 1.54], [0.13, 1.66], [0.002, 1.7]]
  const curve = (a: number, t: number): V3 => {
    const k = t * (line.length - 1)
    const i = Math.min(line.length - 2, Math.floor(k))
    const f = k - i
    const e = f * f * (3 - 2 * f)
    const y = lerp(line[i][1], line[i + 1][1], f)
    // (terraced: the hard beds stand out, the soft ones are cut back)
    const r = lerp(line[i][0], line[i + 1][0], e) * (1 + 0.13 * Math.sin(a * 2 - y * 4 + p[0]) + 0.06 * Math.sin(a * 3 + y * 9 + p[1]) + 0.035 * Math.sin(y * 46 + Math.sin(a + p[2]) * 2.2))
    const o = sway(y)
    return [Math.sin(a) * r + o[0], y, Math.cos(a) * r + o[2]]
  }
  s.sheet(32, 60, (u, v) => curve(-u * Math.PI * 2, v), 1.9, 1.9, vein, (_u, v) => 0.88 + 0.12 * Math.sin(v * 78), true)
  for (const [y, r, w] of [[0.45, 0.262, 0.07], [1.06, 0.222, 0.06]] as const) {
    const o = sway(y)
    s.at(o[0], y, o[2], [0.05, p[2], 0.04], () => {
      s.lathe([[r - 0.03, -w / 2], [r + 0.006, -w / 2 + 0.004], [r + 0.01, 0], [r + 0.006, w / 2 - 0.004], [r - 0.03, w / 2]], 30, { layer: 'iron', tint: pal.trim }, { rings: 8 })
      for (let i = 0; i < 5; i++) {
        // small bronze bells, so a blow is heard
        const a = (i / 5) * Math.PI * 2
        s.at(Math.sin(a) * (r + 0.018), -w / 2 - 0.02, Math.cos(a) * (r + 0.018), [0, a, 0], () => s.lathe([[0.024, -0.05], [0.017, -0.03], [0.012, 0], [0.002, 0.012]], 9, { layer: 'iron', tint: pal.trim }, { rings: 6 }))
      }
    })
  }
}

/** A round straw boss: a coil sewn tight, painted rings on its face. The middle is at 0,0,0. */
function boss(s: Shapes, faction: FactionId, r: number, deep: number, sides: number): void {
  const pal = PALETTES[faction]
  const straw = (tint: number, k = 1): Look => ({ layer: 'straw', tint, k })
  const [gold, main, pale, dark] = pal.paint
  const face: [number, Look][] = [
    [r * 0.1, straw(gold, 1.5)], [r * 0.2, straw(gold, 1.25)], [r * 0.3, straw(main, 1.7)], [r * 0.4, straw(main, 1.4)], [r * 0.5, straw(pale, 1.25)],
    [r * 0.6, straw(pale, 1.1)], [r * 0.7, straw(dark, 1.8)], [r * 0.8, straw(dark, 1.5)], [r * 0.9, straw(0xffffff)], [r * 0.985, straw(0xf0dcb4)],
  ]
  s.target(face, sides, deep / 2, 0.012)
  s.at(0, 0, 0, [Math.PI / 2, 0, 0], () => {
    s.lathe([[r * 0.97, deep / 2], [r + 0.004, deep * 0.36], [r + 0.012, 0], [r + 0.004, -deep * 0.36], [r * 0.97, -deep / 2]].reverse() as [number, number][], sides, straw(0xe6cf9c), { rings: 8 })
    for (const y of [-deep * 0.3, 0, deep * 0.3]) s.lathe([[r + 0.004, y - 0.013], [r + 0.022, y], [r + 0.004, y + 0.013]], sides, { layer: 'rope' }, { rings: 4 })
  })
  s.at(0, 0, 0, [0, Math.PI, 0], () => s.target([[r * 0.985, straw(0xcdb88a)]], sides, deep / 2, 0.01))
}

function butt(s: Shapes, faction: FactionId): void {
  const pal = PALETTES[faction]
  const wood: Look = { layer: 'wood', tint: pal.wood }
  // a trestle: two front legs, one behind, a ledge the boss sits on
  for (const x of [-1, 1]) {
    s.bar([[x * 0.6, 0.02, 0.06], [x * 0.1, 1.98, -0.2]], (t) => 0.04 - t * 0.008, 8, wood)
    s.at(x * 0.44, 0.55, 0.04, [0.1, 0, 0], () => s.lathe([[0.022, -0.02], [0.024, 0.02]], 6, { layer: 'iron', tint: pal.iron }))
  }
  s.bar([[0, 1.9, -0.2], [0, 0.02, -0.92]], (t) => 0.036 + t * 0.006, 8, wood)
  s.at(0, 0.5, 0.04, [0, 0, 0], () => s.block(1.06, 0.07, 0.2, wood, 0.01))
  s.bar([[-0.13, 1.84, -0.12], [0.13, 1.86, -0.12], [0.12, 1.8, -0.26], [-0.12, 1.82, -0.26], [-0.13, 1.84, -0.12]], 0.016, 5, { layer: 'rope' }, { steps: 16 })
  s.at(0, FACE_Y.butt, 0, [-0.04, 0, 0], () => boss(s, faction, 0.62, 0.24, 40))
}

function runner(s: Shapes, faction: FactionId): void {
  const pal = PALETTES[faction]
  const iron: Look = { layer: 'iron', tint: pal.iron }
  // hangs from the rail by two wheels, and swings from there (`PIVOT` in yard.ts)
  for (const x of [-0.13, 0.13]) {
    s.at(x, 2.085, 0, [Math.PI / 2, 0, 0], () => s.lathe([[0.012, -0.03], [0.05, -0.028], [0.05, -0.014], [0.038, 0], [0.05, 0.014], [0.05, 0.028], [0.012, 0.03]], 14, iron, { rings: 10 }))
    s.at(x, 1.99, 0.045, [0, 0, 0], () => s.block(0.034, 0.24, 0.01, iron, 0.003))
  }
  s.at(0, 1.885, 0.03, [0, 0, 0], () => s.block(0.4, 0.06, 0.05, { layer: 'wood', tint: pal.wood }, 0.01))
  for (const x of [-0.16, 0.16]) s.bar([[x, 1.88, 0.03], [x * 1.05, 1.76, 0.01], [x * 1.1, 1.66, 0]], 0.012, 5, { layer: 'rope' }, { steps: 6 })
  s.at(0, FACE_Y.runner, 0, [0, 0, 0], () => boss(s, faction, 0.44, 0.17, 32))
  // a sandbag under it keeps it from flying up
  s.bar([[0, 0.93, 0], [0, 0.78, 0]], 0.01, 5, { layer: 'rope' })
  s.at(0, 0.66, 0, [0, 0, 0], () => s.lathe([[0.002, -0.12], [0.07, -0.1], [0.088, -0.02], [0.05, 0.08], [0.022, 0.11], [0.036, 0.135]], 14, { layer: 'sack' }, { rings: 12, out: (a) => 1 + 0.04 * Math.sin(a * 5) }))
}

/** The shape of one kind of target. */
export function targetShape(kind: TargetKind, faction: FactionId, seed: number, detail = 1): THREE.BufferGeometry {
  const s = new Shapes(detail)
  if (kind === 'dummy' || kind === 'armoured') figure(s, faction, kind === 'armoured', seed)
  else if (kind === 'quintain') quintain(s, faction)
  else if (kind === 'core') core(s, faction, seed)
  else if (kind === 'butt') butt(s, faction)
  else runner(s, faction)
  return s.build()
}

/** An arrow, its point at 0,0,0 and flying along +z. */
export function arrowShape(faction: FactionId, detail = 1): THREE.BufferGeometry {
  const pal = PALETTES[faction]
  const s = new Shapes(detail)
  s.at(0, 0, -0.045, [Math.PI / 2, 0, 0], () => s.lathe([[0.0052, -0.03], [0.0075, -0.012], [0.006, 0.02], [0.0006, 0.045]], 6, { layer: 'iron', tint: pal.iron }, { rings: 5 }))
  s.bar([[0, 0, -0.07], [0, 0, -0.8]], 0.0048, 6, { layer: 'wood', tint: 0xffe8c4, k: 1.2 })
  for (let i = 0; i < 3; i++) {
    s.at(0, 0, 0, [0, 0, (i / 3) * Math.PI * 2], () => {
      for (const flip of [false, true]) {
        s.sheet(1, 4, (u, v) => [0, 0.004 + u * 0.022 * Math.sin(Math.PI * Math.min(1, 0.25 + v * 0.8)), -0.6 - v * 0.17], 0.03, 0.17, { layer: 'cloth', tint: i === 0 ? pal.paint[0] : pal.cloth }, undefined, flip)
      }
    })
  }
  return s.build(false)
}

/** One bead of the tally, lying on a rod along x. */
export function beadShape(faction: FactionId, detail = 1): THREE.BufferGeometry {
  const s = new Shapes(detail)
  s.at(0, 0, 0, [0, 0, Math.PI / 2], () => {
    s.lathe([[0.016, -0.036], [0.05, -0.026], [0.066, 0], [0.05, 0.026], [0.016, 0.036]], 14, { layer: 'wood', tint: PALETTES[faction].paint[1], k: 1.5 }, { rings: 8 })
  })
  return s.build(false)
}
