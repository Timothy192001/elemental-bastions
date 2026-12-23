// What the character designer puts on a fighter: character-forge's own gauntlets and accessories where their file is
// there (forge-gear.ts), and else armour, gauntlets and accessories made here (no files) to the measure
// of the very body that wears them, bound to its own bones so they go with every move, and in three materials at most.
// `wearGear(cap, design, el)` dresses a body (again and again, as the choice changes); it takes the character's own
// bracers off where something else goes on the arms. gear-shape.ts has the building blocks.

import * as THREE from 'three'
import { blacken, dressGear, type Captain } from './captain.ts'
import { armsOf, designKey, isPlain, type CharacterDesign } from './character-design.ts'
import { markLoose } from './cloth-flow.ts'
import type { ElementId } from './elements.ts'
import { surfaceBody } from './fighter-surface.ts'
import { itemsOf, kitParts, makesRoom, withoutItems, type GearItem, type GearKit } from './forge-gear.ts'
import { ARM, BodyShape, GearMesh, Hull, ZC, armAt, mix, round, roundArm, shareOf, smooth, turned, type GearKind, type Hang, type Look, type P3 } from './gear-shape.ts'

interface Colours {
  plate: number
  lace: number
  cloth: number
  leather: number
  metal: number
  gold: number
}
const COLOURS: Record<ElementId | 'black', Colours> = {
  earth: { plate: 0x3b4a2c, lace: 0xc79a3c, cloth: 0x55683a, leather: 0x4a3322, metal: 0x8d8a80, gold: 0xb8893a },
  water: { plate: 0x1f3f68, lace: 0xdbe8f2, cloth: 0x2f6796, leather: 0x33404c, metal: 0xb4bec8, gold: 0xc3ccd4 },
  fire: { plate: 0x6a1613, lace: 0xe0a53c, cloth: 0x9c2417, leather: 0x3d1f18, metal: 0x77706a, gold: 0xc8963c },
  air: { plate: 0xcfc4a8, lace: 0xd9772a, cloth: 0xd08632, leather: 0x7a5636, metal: 0xb9b6ae, gold: 0xc99a45 },
  black: { plate: 0x19191c, lace: 0x8a6a2c, cloth: 0x232228, leather: 0x1f1a17, metal: 0x6d6c70, gold: 0xb8893a },
}

/** how much the clothes under it darken, so that the armour reads */
const CLOTH_K = { robes: 1, battlegear: 0.86, samurai: 0.68 } as const
/** the character's own things on the arms, and where its sleeves end when something else is worn there */
const OWN_ARMS = /^(Bracers|HandWraps|Wraps|Plates)/
const SLEEVE = /^(Coat|Tunic)/
const SLEEVE_END = 0.5
/** the end of a plain sleeve (no gauntlets), in the colour of each fighter's own; the robes of Earth and Fire differ */
const PLAIN: Record<ElementId, readonly [robes: number, outfit: number]> = {
  earth: [0xcfc6b0, 0x8a7f66], water: [0x1c2744, 0x1c2744], fire: [0x6e2329, 0x2b2829], air: [0x7f8b97, 0x6f7984],
}
const SPINE = (p: P3): Record<string, number> => {
  const y = p[1]
  const a = smooth(1.0, 1.1, y), b = smooth(1.1, 1.24, y), c = smooth(1.2, 1.36, y)
  return { pelvis: 1 - a, spine_01: a * (1 - b), spine_02: b * (1 - c), spine_03: c }
}
const upOut = (p: P3): P3 => [p[0], 0, p[2] - ZC]

interface Fit {
  body: BodyShape
  g: GearMesh
  c: Colours
  /** the trunk with all it wears, without the arms */
  trunk: Hull
  /** what already lies on the trunk (m): the cuirass, for what goes over it */
  over: number
  eye: number
}

/** One or more lames: bands round the trunk or a part of it, each lapping over the next. */
function bands(f: Fit, o: { from: number; to: number; n: number; a0: number; a1: number; lift: number; flare?: number; look: Look; hang: Hang; cols: number; hull?: Hull; lace?: number; every?: number; lap?: number; bow?: number }): void {
  const { from, to, n, a0, a1, lift, flare = 0, look, hang, cols, hull = f.trunk, lap = 0.012, bow = 0 } = o
  const h = (from - to) / n
  const loop = a1 - a0 >= 360
  for (let i = 0; i < n; i++) {
    const top = from - i * h
    const grow = (y: number): number => lift + ((from - y) / (from - to || 1)) * flare
    const R = [0, 0.12, 0.6, 1].map((k) => {
      const y = top - k * (h + (i < n - 1 ? lap : 0))
      return Array.from({ length: cols }, (_, c) => {
        const a = mix(a0, a1, c / (loop ? cols : cols - 1))
        const w = bow * Math.sin(((a - a0) / (a1 - a0)) * Math.PI)
        return turned(y - w, a, hull.r(y, a) + grow(y) + (k < 0.1 ? -0.003 : 0) + k * 0.005)
      })
    })
    f.g.plate(R, look, hang, upOut, { loop, shade: (r) => [0.62, 0.9, 1, 1.12][r] })
    if (!o.lace || i === n - 1) continue
    // the cords that hold a lame to the next one
    const every = o.every ?? 12
    const y = top - h + 0.004
    for (let a = a0 + every / 2; a < a1; a += every) {
      const at = (yy: number, da: number): P3 => turned(yy, a + da, hull.r(yy, a) + grow(yy) + 0.0095)
      const d = 0.0055 / Math.max(0.05, hull.r(y, a)) / (Math.PI / 180)
      f.g.plate([[at(y + 0.012, -d), at(y + 0.012, d)], [at(y - 0.022, -d), at(y - 0.022, d)]], { kind: 'cloth', color: o.lace }, hang, upOut, { thick: 0.003, back: false })
    }
  }
}

function cuirass(f: Fit): void {
  const { g, c, trunk } = f
  const lift = 0.013
  const plate: Look = { kind: 'plate', color: c.plate }
  // the breast and back plate: high in front and behind, cut out under the arms
  const cols = 44
  const top = (a: number): number => {
    const s = Math.abs(Math.sin((a * Math.PI) / 180))
    return mix(1.425, 1.285, smooth(0.58, 0.93, s)) - 0.02 * smooth(0.16, 0, s) * (Math.cos((a * Math.PI) / 180) > 0 ? 1 : 0)
  }
  const at = (y: number, a: number, k = 0): P3 => turned(y, a, trunk.r(y, a) + lift + k)
  const rows = 7
  g.plate(Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, i) => {
    const a = (i / cols) * 360
    return at(mix(top(a), 1.205, r / (rows - 1)), a, 0.004 * Math.sin((r / (rows - 1)) * Math.PI))
  })), plate, SPINE, upOut, { loop: true, thick: 0.008, shade: (r) => (r === 0 ? 1.25 : r === rows - 1 ? 0.8 : 1) })
  g.tube(Array.from({ length: cols }, (_, i) => at(top((i / cols) * 360), (i / cols) * 360, 0.001)), 0.0055, { kind: 'metal', color: c.gold }, SPINE, { loop: true, sides: 6 })
  bands(f, { from: 1.215, to: 1.035, n: 4, a0: 0, a1: 360, lift: lift - 0.004, flare: 0.006, look: plate, hang: SPINE, cols: 40, lace: c.lace, every: 12 })
  // the crest on the chest, and the cord with it
  const m = at(1.335, 0, 0.004)
  g.dome(m, [0, 0.12, 1], 0.031, 0.01, { kind: 'metal', color: c.gold }, SPINE, 16)
  g.dome([m[0], m[1] + 0.001, m[2] + 0.008], [0, 0.12, 1], 0.017, 0.007, { kind: 'plate', color: c.lace }, SPINE, 12)
  for (const s of [-1, 1]) {
    const a = s * 28
    g.dome(at(1.375, a, 0.003), upOut(at(1.375, a)), 0.011, 0.006, { kind: 'metal', color: c.gold }, SPINE, 8)
    // shoulder straps over to the back
    const line = Array.from({ length: 9 }, (_, i) => {
      const k = i / 8
      const ang = s * mix(33, 147, k)
      const y = mix(1.405, 1.405, k) + Math.sin(k * Math.PI) * 0.115
      const r = mix(trunk.r(1.4, ang) + lift, Math.min(trunk.r(1.49, ang), 0.155) + lift, Math.sin(k * Math.PI))
      return turned(y, ang, r)
    })
    band(g, line, 0.045, { kind: 'plate', color: c.plate }, (p) => ({ spine_03: 1 - smooth(0.13, 0.2, Math.abs(p[0])) * 0.4, [s > 0 ? 'clavicle_l' : 'clavicle_r']: smooth(0.13, 0.2, Math.abs(p[0])) * 0.4 }), 0.006)
  }
}

/** A strap of this width along a line on the body. */
function band(g: GearMesh, line: readonly P3[], width: number, look: Look, hang: Hang, thick = 0.004, out: (p: P3) => P3 = (p) => [p[0], Math.max(0, p[1] - 1.42) * 3, p[2] - ZC], loop = false): void {
  const n = line.length
  const T = new THREE.Vector3(), O = new THREE.Vector3(), W = new THREE.Vector3()
  const rows: P3[][] = [[], [], []]
  line.forEach((p, i) => {
    const a = line[loop ? (i - 1 + n) % n : Math.max(0, i - 1)], b = line[loop ? (i + 1) % n : Math.min(n - 1, i + 1)]
    T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
    O.set(...out(p)).normalize()
    W.crossVectors(T, O).normalize().multiplyScalar(width / 2)
    rows[0].push([p[0] + W.x, p[1] + W.y, p[2] + W.z])
    rows[1].push([p[0] + O.x * thick * 0.4, p[1] + O.y * thick * 0.4, p[2] + O.z * thick * 0.4])
    rows[2].push([p[0] - W.x, p[1] - W.y, p[2] - W.z])
  })
  g.plate(rows, look, hang, out, { thick, loop, shade: (r) => (r === 1 ? 1 : 0.85) })
}

/** The skirt plates below the waist. */
function skirtPlates(f: Fit, tier: 'samurai' | 'battlegear'): void {
  const { c } = f
  if (tier === 'samurai') {
    const n = 7
    for (let i = 0; i < n; i++) {
      const mid = (i + 0.5) * (360 / n) - 180
      const half = 180 / n - 1.6
      bands(f, { from: 1.03, to: 0.735, n: 4, a0: mid - half, a1: mid + half, lift: 0.016, flare: 0.016, look: { kind: 'plate', color: c.plate }, hang: 'near', cols: 7, lace: c.lace, every: half / 1.6 })
    }
    return
  }
  // leather: at the hips and behind, open in front for the kicks
  for (const mid of [-62, -112, -158, 158, 112, 62]) {
    const y0 = 1.04, y1 = Math.abs(mid) < 80 ? 0.84 : 0.8
    const half = 21
    const at = (y: number, a: number): P3 => turned(y, a, f.trunk.r(y, a) + 0.014 + (y0 - y) * 0.06)
    const cols = 7
    const grid = Array.from({ length: 5 }, (_, r) => Array.from({ length: cols }, (_, k) => {
      const u = k / (cols - 1)
      const y = mix(y0, y1 + 0.035 * Math.abs(u - 0.5) * 2, r / 4)
      return at(y, mid + (u - 0.5) * 2 * half * (1 - 0.1 * (r / 4)))
    }))
    f.g.plate(grid, { kind: 'cloth', color: c.leather }, 'near', upOut, { thick: 0.007, shade: (r, k) => (r === 4 || k === 0 || k === cols - 1 ? 0.75 : 1) })
    for (const [r, k] of [[1, 1], [1, 5], [3, 1], [3, 5], [4, 3]]) f.g.dome(grid[r][k], upOut(grid[r][k]), 0.0075, 0.006, { kind: 'metal', color: c.metal }, 'near', 6)
  }
}

function harness(f: Fit): void {
  const { g, c, trunk } = f
  const lift = 0.011
  const leather: Look = { kind: 'cloth', color: c.leather }
  const cols = 40
  const top = (a: number): number => mix(1.385, 1.27, smooth(0.62, 0.94, Math.abs(Math.sin((a * Math.PI) / 180))))
  const at = (y: number, a: number, k = 0): P3 => turned(y, a, trunk.r(y, a) + lift + k)
  g.plate(Array.from({ length: 6 }, (_, r) => Array.from({ length: cols }, (_, i) => at(mix(top((i / cols) * 360), 1.09, r / 5), (i / cols) * 360))), leather, SPINE, upOut, { loop: true, thick: 0.007, shade: (r) => [0.75, 1, 1.05, 1, 0.95, 0.75][r] })
  // ribs of thicker leather, a steel plate over the heart, buckled straps over the shoulders
  for (const y of [1.225, 1.165]) band(g, Array.from({ length: cols }, (_, i) => at(y, (i / cols) * 360, 0.003)), 0.026, { kind: 'cloth', color: new THREE.Color(c.leather).multiplyScalar(1.5).getHex() }, SPINE, 0.005, upOut, true)
  const cp = (u: number, v: number): P3 => at(1.31 + v * 0.04, u * 24, 0.009 - 0.004 * (u * u + v * v))
  g.plate([1, 0.5, 0, -0.5, -1].map((v) => [-1, -0.6, -0.2, 0.2, 0.6, 1].map((u) => cp(u * (v < -0.6 ? 0.72 : 1), v))), { kind: 'metal', color: c.metal }, SPINE, upOut, { thick: 0.006, shade: (r, k) => (r === 0 || r === 4 || k === 0 || k === 5 ? 1.2 : 0.9) })
  for (const u of [-0.82, 0.82]) for (const v of [0.72, -0.55]) g.dome(cp(u * (v < 0 ? 0.85 : 1), v), upOut(cp(u, v)), 0.006, 0.006, { kind: 'metal', color: c.gold }, SPINE, 6)
  for (const s of [-1, 1]) {
    const line = Array.from({ length: 11 }, (_, i) => {
      const k = i / 10
      const a = s * mix(30, 150, k)
      const w = Math.sin(k * Math.PI)
      return turned(1.34 + w * 0.17, a, mix(trunk.r(1.36, a), Math.min(trunk.r(1.49, a), 0.15), w) + lift + 0.002)
    })
    band(g, line, 0.034, leather, { spine_03: 1 }, 0.005)
    const b = at(1.355, s * 31, 0.008)
    g.tube([-1, 1].flatMap((u) => [1, -1].map((v): P3 => [b[0] + u * 0.018, b[1] + u * v * 0.014, b[2]])), 0.003, { kind: 'metal', color: c.gold }, { spine_03: 1 }, { loop: true, sides: 5 })
  }
  // the belt over the sash, with two pouches
  band(g, Array.from({ length: cols }, (_, i) => at(1.055, (i / cols) * 360, 0.004)), 0.036, { kind: 'cloth', color: new THREE.Color(c.leather).multiplyScalar(1.25).getHex() }, 'trunk', 0.005, upOut, true)
  const bk = at(1.055, 0, 0.011)
  g.dome(bk, [0, 0, 1], 0.026, 0.008, { kind: 'metal', color: c.gold }, 'trunk', 6)
  for (const a of [48, -72]) {
    const p = at(1.03, a, 0.012)
    const o = new THREE.Vector3(...upOut(p)).normalize()
    const t: P3 = [o.z, 0, -o.x]
    const q = (u: number, y: number, k: number): P3 => [p[0] + t[0] * u + o.x * k, p[1] + y, p[2] + t[2] * u + o.z * k]
    g.plate([[-0.03, -0.018, 0.018, 0.03].map((u) => q(u, 0.02, 0.004)), [-0.034, -0.02, 0.02, 0.034].map((u) => q(u, 0.0, Math.abs(u) > 0.03 ? 0.012 : 0.03)), [-0.034, -0.02, 0.02, 0.034].map((u) => q(u, -0.045, Math.abs(u) > 0.03 ? 0.012 : 0.03)), [-0.03, -0.018, 0.018, 0.03].map((u) => q(u, -0.06, 0.004))], leather, 'near', upOut, { thick: 0.012, shade: (r) => (r === 0 ? 1.2 : 0.95) })
    g.dome(q(0, -0.012, 0.03), [o.x, 0, o.z], 0.006, 0.005, { kind: 'metal', color: c.gold }, 'near', 6)
  }
}

/** Plates down an arm from the shoulder: a samurai's sode (long and flat), or rounded pauldrons. */
function shoulders(f: Fit, kind: 'sode' | 'pauldrons', over: number): void {
  const { g, c, body } = f
  const arm = new Hull(body.of(/^(Coat|Tunic|Hood|Shoulder)/, (s) => Math.abs(s.p[0]) > 0.1 && Math.abs(s.p[0]) < 0.52 && s.p[1] > 1.3 && s.p[1] < 1.56 && shareOf(s, /Head|hood|neck/) < 0.3), roundArm, 0.1, 0.5, 0.03, 32)
  const R = (x: number, a: number): number => Math.min(0.15, Math.max(0.06, arm.r(x, a)))
  for (const s of [-1, 1]) {
    const L = s > 0 ? '_l' : '_r'
    const hang = (p: P3): Record<string, number> => {
      const k = smooth(0.13, 0.24, Math.abs(p[0]))
      return { [`clavicle${L}`]: 1 - k, [`upperarm${L}`]: k }
    }
    const out = (p: P3): P3 => [s * 0.02, p[1] - ARM.y + 0.03, p[2] - ARM.z]
    if (kind === 'sode') {
      const n = 5
      for (let i = 0; i < n; i++) {
        const x0 = 0.185 + i * 0.044
        const cols = 11
        const line = (x: number, k: number): P3[] => Array.from({ length: cols }, (_, j) => {
          const a = mix(-68, 68, j / (cols - 1))
          // (flatter than the arm: its edges stand off)
          const r = R(x, a * 0.6) + 0.014 + k + 0.03 * Math.pow(Math.abs(a) / 68, 2) + i * 0.0035
          return armAt(s, x, a, r)
        })
        g.plate([line(x0, -0.003), line(x0 + 0.008, 0), line(x0 + 0.03, 0.003), line(x0 + 0.054, 0.006)], { kind: 'plate', color: c.plate }, hang, out, { shade: (r) => [0.6, 0.9, 1, 1.14][r] })
        if (i === n - 1) {
          g.tube(line(x0 + 0.054, 0.006), 0.004, { kind: 'metal', color: c.gold }, hang, { sides: 5 })
          break
        }
        const x = x0 + 0.044
        for (let j = 0; j < 9; j++) {
          const a = mix(-60, 60, j / 8)
          const q = (xx: number, d: number): P3 => armAt(s, xx, a + d, R(xx, a * 0.6) + 0.024 + 0.03 * Math.pow(Math.abs(a) / 68, 2) + i * 0.0035)
          g.plate([[q(x - 0.012, -2.6), q(x - 0.012, 2.6)], [q(x + 0.02, -2.6), q(x + 0.02, 2.6)]], { kind: 'cloth', color: c.lace }, hang, out, { thick: 0.003, back: false })
        }
      }
      // the crown plate that holds it at the shoulder
      const crown = [0.165, 0.18, 0.2].map((x) => Array.from({ length: 9 }, (_, j) => armAt(s, x, mix(-50, 50, j / 8), R(x, 0) + 0.02 + (x - 0.165) * 0.2)))
      g.plate(crown, { kind: 'metal', color: c.gold }, hang, out, { shade: () => 0.9 })
      continue
    }
    for (let i = 0; i < 3; i++) {
      const x0 = 0.15 + i * 0.047
      const cols = 13
      const span = 78 - i * 7
      const line = (x: number, k: number): P3[] => Array.from({ length: cols }, (_, j) => armAt(s, x, mix(-span, span, j / (cols - 1)), R(x, mix(-span, span, j / (cols - 1)) * 0.7) + over + 0.012 + k))
      const len = 0.062
      const bulge = i === 0 ? 0.014 : 0.008
      const grid = [0, 0.25, 0.6, 1].map((k) => line(x0 + k * len, bulge * Math.sin(Math.min(1, k + 0.1) * Math.PI * 0.62) + (2 - i) * 0.006 - (k === 0 && i === 0 ? 0.006 : 0)))
      g.plate(grid, { kind: 'metal', color: c.metal }, hang, out, { thick: 0.007, shade: (r) => [0.75, 0.95, 1, 1.05][r] })
      g.tube(grid[3], 0.0045, { kind: 'metal', color: c.gold }, hang, { sides: 5 })
      for (const j of [2, cols - 3]) g.dome(grid[2][j], out(grid[2][j]), 0.007, 0.006, { kind: 'metal', color: c.gold }, hang, 6)
    }
  }
}

function shins(f: Fit, tier: 'samurai' | 'battlegear'): void {
  const { g, c, body } = f
  const lx = body.joints.get('calf_l')?.[0] ?? 0.114
  const lz = -0.045
  const at = (p: P3): [number, number, number] => {
    const x = Math.abs(p[0]) - lx
    return [p[1], (Math.atan2(x, p[2] - lz) * 180) / Math.PI, Math.hypot(x, p[2] - lz)]
  }
  const leg = new Hull(body.of(/^(Boots|Trousers|ShinWraps)/, (s) => s.p[1] < 0.66 && s.p[1] > 0.08), at, 0.1, 0.64, 0.03, 32)
  // (not up under a long robe: it would come through)
  const hem = body.of(/^Coat/).reduce((n, v) => Math.min(n, v.p[1]), 1)
  for (const s of [-1, 1]) {
    const L = s > 0 ? '_l' : '_r'
    const P = (y: number, a: number, k: number): P3 => {
      const r = leg.r(y, a) + k
      return [s * (lx + Math.sin((a * Math.PI) / 180) * r), y, lz + Math.cos((a * Math.PI) / 180) * r]
    }
    const out = (p: P3): P3 => [p[0] - s * lx, 0, p[2] - lz]
    const calf: Hang = { [`calf${L}`]: 1 }
    const cols = 11
    const y0 = Math.min(0.445, hem + 0.02), y1 = 0.14
    const Y = Array.from({ length: 8 }, (_, i) => mix(y0, y1, i / 7))
    if (tier === 'samurai') {
      // splints side by side on a cloth backing
      g.plate(Y.map((y) => Array.from({ length: cols }, (_, j) => P(y, mix(-100, 100, j / (cols - 1)), 0.007))), { kind: 'cloth', color: c.cloth }, calf, out, { thick: 0.004, back: false })
      for (let j = 0; j < 7; j++) {
        const a = mix(-84, 84, j / 6)
        g.plate(Y.map((y) => mix(y0 - 0.01, y1 + 0.012, (y0 - y) / (y0 - y1))).map((y) => [-10.5, 0, 10.5].map((d) => P(y, a + d, 0.012 + (d === 0 ? 0.004 : 0)))), { kind: 'plate', color: c.plate }, calf, out, { back: false, shade: (_, k) => (k === 1 ? 1.1 : 0.85) })
      }
      for (const y of [y0 - 0.045, y0 - 0.15]) g.tube(Array.from({ length: 18 }, (_, j) => P(y, j * 20, Math.abs(j * 20 > 180 ? j * 20 - 360 : j * 20) < 100 ? 0.018 : 0.006)), 0.004, { kind: 'cloth', color: c.lace }, calf, { loop: true, sides: 5 })
    } else {
      g.plate(Y.map((y, r) => Array.from({ length: cols }, (_, j) => P(y + (r === 0 ? 0.02 * Math.cos((mix(-90, 90, j / (cols - 1)) * Math.PI) / 180) : 0), mix(-95, 95, j / (cols - 1)), 0.009 + 0.006 * Math.cos((mix(-80, 80, j / (cols - 1)) * Math.PI) / 180)))), { kind: 'cloth', color: c.leather }, calf, out, { thick: 0.007, shade: (r, k) => (r === 0 || r === 7 || k === 0 || k === cols - 1 ? 0.75 : 1) })
      g.plate(Y.slice(0, 7).map((y) => [-24, 0, 24].map((a) => P(y, a, 0.02 + (a === 0 ? 0.006 : 0)))), { kind: 'metal', color: c.metal }, calf, out, { thick: 0.005, back: false })
      for (const y of [y0 - 0.045, y0 - 0.15]) band(g, Array.from({ length: 18 }, (_, j) => P(y, j * 20, Math.abs(j * 20 > 180 ? j * 20 - 360 : j * 20) < 95 ? 0.023 : 0.008)), 0.018, { kind: 'cloth', color: new THREE.Color(c.leather).multiplyScalar(1.5).getHex() }, calf, 0.004, out, true)
    }
  }
}

/** What is on the forearms and hands. The character's own things there are off, its sleeves end at the elbow. */
function arms(f: Fit, kind: 'none' | 'wraps' | 'bracers' | 'kote'): void {
  const { g, c, body } = f
  const nominal = (x: number): number => mix(0.053, 0.037, smooth(0.46, 0.7, x))
  // the palm, without the thumb
  const palm = new Hull(body.of(/^Skin/, (s) => Math.abs(s.p[0]) > 0.69 && Math.abs(s.p[0]) < 0.85 && shareOf(s, /thumb/) < 0.3), roundArm, 0.69, 0.84, 0.02, 24, 1)
  const long = new Set(['Coat', 'Tunic'].filter((n) => body.skin.some((v) => v.part === n && Math.abs(v.p[0]) > 0.54)))
  const cut = body.skin.filter((v) => long.has(v.part) && Math.abs(v.p[0]) > 0.42 && Math.abs(v.p[0]) < 0.56)
  const cuff = cut.length > 20 ? new Hull(cut, roundArm, 0.42, 0.56, 0.02, 24, 1) : null
  const around = Array.from({ length: 16 }, (_, i) => i * 22.5)
  for (const s of [-1, 1]) {
    const L = s > 0 ? '_l' : '_r'
    const fore = (p: P3): Record<string, number> => {
      const x = Math.abs(p[0])
      const u = 1 - smooth(0.42, 0.475, x), h = smooth(0.695, 0.735, x)
      return { [`upperarm${L}`]: u, [`lowerarm${L}`]: (1 - u) * (1 - h), [`hand${L}`]: h }
    }
    const out = (p: P3): P3 => [0, p[1] - ARM.y, p[2] - ARM.z]
    const ring = (x: number, r: number, tilt = 0): P3[] => around.map((a) => armAt(s, x + tilt * Math.cos((a * Math.PI) / 180), a, r))
    // the sleeve under everything
    g.plate([0.474, 0.5, 0.55, 0.6, 0.66, 0.712].map((x) => ring(x, nominal(x))), { kind: 'cloth', color: new THREE.Color(c.cloth).multiplyScalar(0.42).getHex() }, fore, out, { loop: true, thick: 0.003, shade: (r) => (r % 2 ? 1 : 0.85) })
    // the character's own sleeves are turned up at the elbow: a cuff over the cut
    if (cuff) {
      const at = (x: number, k: number): P3[] => around.map((a) => armAt(s, x, a, Math.min(0.15, Math.max(0.078, cuff.r(x, a))) + k))
      g.plate([at(0.468, 0.003), at(0.473, 0.009), at(0.506, 0.01), at(0.512, 0.004), at(0.505, -0.006)], { kind: 'cloth', color: new THREE.Color(c.cloth).multiplyScalar(0.7).getHex() }, 'near', out, { loop: true, thick: 0.003, shade: (r) => [0.7, 1, 1, 0.85, 0.5][r] })
    }
    const hand = (x: number, a: number, k: number): P3 => armAt(s, x, a, palm.r(x, a) + k)
    if (kind === 'none') continue
    if (kind === 'wraps') {
      const linen: Look = { kind: 'cloth', color: 0xcdbf9f }
      const n = 9
      for (let i = 0; i < n; i++) {
        const x = 0.49 + i * 0.0245
        const tilt = (i % 2 ? 1 : -1) * 0.007
        g.plate([ring(x, nominal(x) + 0.004, tilt), ring(x + 0.004, nominal(x) + 0.0085, tilt), ring(x + 0.027, nominal(x + 0.027) + 0.006, tilt)], linen, fore, out, { loop: true, thick: 0.004, back: false, shade: (r, k) => [0.62, 1, 0.92][r] * (0.94 + 0.06 * Math.sin(k * 2.4 + i * 1.7)) })
      }
      for (let i = 0; i < 4; i++) {
        const x = 0.735 + i * 0.02
        const t = (i % 2 ? 1 : -1) * 0.006
        const line = (xx: number, k: number): P3[] => around.map((a) => hand(xx + t * Math.cos((a * Math.PI) / 180), a, k))
        g.plate([line(x, 0.002), line(x + 0.003, 0.006), line(x + 0.022, 0.004)], linen, fore, out, { loop: true, thick: 0.003, back: false, shade: (r) => [0.62, 1, 0.92][r] })
      }
      // the loose end
      band(g, [armAt(s, 0.52, 150, 0.062), armAt(s, 0.5, 165, 0.075), armAt(s, 0.475, 172, 0.1), armAt(s, 0.455, 176, 0.135)], 0.022, linen, { [`lowerarm${L}`]: 1 }, 0.003, () => [0, -0.3, 1])
      continue
    }
    if (kind === 'bracers') {
      const X = [0.475, 0.49, 0.52, 0.58, 0.64, 0.685, 0.7]
      const shape = [0.022, 0.016, 0.012, 0.01, 0.01, 0.0085, 0.0105]
      g.plate(X.map((x, i) => around.map((a) => armAt(s, x, a, nominal(x) + shape[i] + 0.004 * Math.max(0, Math.cos((a * Math.PI) / 180)) ** 4))), { kind: 'metal', color: c.metal }, fore, out, { loop: true, thick: 0.006, shade: (r) => [1.2, 0.8, 1, 0.95, 1, 0.8, 1.2][r] })
      for (const [x, k] of [[0.476, 0.022], [0.7, 0.0105]]) g.tube(ring(x, nominal(x) + k), 0.0045, { kind: 'metal', color: c.gold }, fore, { loop: true, sides: 6 })
      for (const x of [0.535, 0.65]) band(g, ring(x, nominal(x) + 0.0145), 0.016, { kind: 'cloth', color: c.leather }, fore, 0.004, out, true)
      // an inlaid ridge along the top, studs beside it
      g.plate([-1, 0, 1].map((u) => [0.5, 0.54, 0.6, 0.66, 0.682].map((x, i) => armAt(s, x, u * [6, 15, 17, 13, 5][i], nominal(x) + 0.0165 + (u === 0 ? 0.006 : 0)))), { kind: 'metal', color: c.gold }, fore, out, { thick: 0.004, back: false })
      for (const x of [0.51, 0.595, 0.675]) for (const a of [62, -62, 118, -118]) g.dome(armAt(s, x, a, nominal(x) + 0.012), out(armAt(s, x, a, 0.05)), 0.006, 0.006, { kind: 'metal', color: c.gold }, fore, 6)
      continue
    }
    // kote: splints laced on the sleeve, a disc at the elbow, a plate on the back of the hand
    for (let j = 0; j < 7; j++) {
      const a = mix(-108, 108, j / 6)
      const xs = [0.505, 0.54, 0.6, 0.66, 0.695]
      g.plate([-1, 0, 1].map((u) => xs.map((x) => armAt(s, x, a + u * 13.5, nominal(x) + 0.0095 + (u === 0 ? 0.003 : 0)))), { kind: 'plate', color: c.plate }, fore, out, { thick: 0.006, back: false, shade: (r, k) => (r === 1 ? 1.1 : 0.9) * (k === 0 || k === 4 ? 1.15 : 1) })
    }
    for (const x of [0.522, 0.6, 0.678]) g.tube(ring(x, nominal(x) + 0.0135), 0.0035, { kind: 'cloth', color: c.lace }, fore, { loop: true, sides: 5 })
    const el = armAt(s, 0.468, 0, 0.064)
    g.dome(el, [0, 1, 0], 0.036, 0.016, { kind: 'plate', color: c.plate }, { [`upperarm${L}`]: 0.5, [`lowerarm${L}`]: 0.5 }, 14)
    g.dome([el[0], el[1] + 0.013, el[2]], [0, 1, 0], 0.013, 0.007, { kind: 'metal', color: c.gold }, { [`upperarm${L}`]: 0.5, [`lowerarm${L}`]: 0.5 }, 8)
    const back = [0.715, 0.735, 0.765, 0.795, 0.812].map((x, i) => [-58, -34, 0, 34, 58].map((a) => hand(x, a * [0.8, 1, 1, 0.95, 0.75][i], 0.0075 + (a === 0 ? 0.003 : 0))))
    g.plate(back, { kind: 'plate', color: c.plate }, { [`hand${L}`]: 1 }, out, { thick: 0.005, shade: (r, k) => (r === 0 || r === 4 || k === 0 || k === 4 ? 1.2 : 1) })
    g.dome(back[2][2], [0, 1, 0], 0.012, 0.006, { kind: 'metal', color: c.gold }, { [`hand${L}`]: 1 }, 8)
    g.tube(around.map((a) => hand(0.772, a, 0.004)), 0.003, { kind: 'cloth', color: c.lace }, { [`hand${L}`]: 1 }, { loop: true, sides: 5 })
  }
}

const HZ = -0.012
const roundHead = (p: P3): [number, number, number] => [p[1], (Math.atan2(p[0], p[2] - HZ) * 180) / Math.PI, Math.hypot(p[0], p[2] - HZ)]
const headAt = (y: number, a: number, r: number): P3 => turned(y, a, r, HZ)
const headOut = (p: P3): P3 => [p[0], 0, p[2] - HZ]

function mask(f: Fit): void {
  const { g, c, body, eye } = f
  const face = new Hull(body.of(/^Skin/, (s) => s.p[1] > 1.47 && Math.abs(s.p[0]) < 0.12 && shareOf(s, /Head|neck/) > 0.5), roundHead, eye - 0.16, eye + 0.06, 0.012, 60, 1)
  const hang: Hang = { Head: 1 }
  const top = (a: number): number => eye - mix(0.004, 0.03, smooth(5, 26, Math.abs(a))) + 0.012 * smooth(40, 78, Math.abs(a))
  const low = (a: number): number => eye - 0.128 + 0.055 * smooth(18, 80, Math.abs(a))
  const cols = 25
  const A = Array.from({ length: cols }, (_, j) => mix(-80, 80, j / (cols - 1)))
  const at = (v: number, a: number, k = 0): P3 => {
    const y = mix(top(a), low(a), v)
    const n = Math.abs(a)
    // a hooked nose, cheeks, a jutting chin
    const nose = 0.014 * Math.exp(-((n / 9) ** 2)) * smooth(0.02, 0.3, v) * (1 - smooth(0.42, 0.5, v))
    const cheek = 0.006 * Math.exp(-(((n - 34) / 14) ** 2)) * Math.exp(-(((v - 0.35) / 0.2) ** 2))
    const chin = 0.012 * Math.exp(-((n / 20) ** 2)) * smooth(0.72, 0.95, v)
    const mouth = -0.006 * Math.exp(-((n / 24) ** 2)) * Math.exp(-(((v - 0.62) / 0.06) ** 2))
    return headAt(y, a, Math.max(0.05, face.r(y, a)) + 0.0075 + nose + cheek + chin + mouth + k)
  }
  const V = [0, 0.08, 0.2, 0.32, 0.43, 0.52, 0.62, 0.72, 0.84, 1]
  g.plate(V.map((v) => A.map((a) => at(v, a))), { kind: 'plate', color: c.plate }, hang, headOut, { thick: 0.005, shade: (r, j) => (r === 6 && Math.abs(A[j]) < 26 ? 0.25 : r === 0 || r === 9 ? 1.2 : 1) })
  const rim: Look = { kind: 'metal', color: c.gold }
  g.tube(A.map((a) => at(0, a)), 0.0028, rim, hang, { sides: 5 })
  g.tube(A.map((a) => at(1, a)), 0.003, rim, hang, { sides: 5 })
  // the snarl: folds from the nose to the jaw, and teeth in the mouth
  for (const s of [-1, 1]) {
    g.tube([[0.4, 10], [0.46, 18], [0.56, 27], [0.7, 30], [0.8, 24]].map(([v, a]) => at(v, s * a, 0.002)), (i) => [0.002, 0.004, 0.0045, 0.0035, 0.002][i], { kind: 'plate', color: c.plate }, hang, { sides: 5 })
    g.dome(at(0.35, s * 72, 0.002), headOut(at(0.35, s * 72)), 0.008, 0.005, rim, hang, 8)
    for (const [a, down] of [[14, 1], [21, -1]]) {
      const p = at(0.62, s * a, 0.004)
      g.tube([[p[0], p[1] + down * 0.009, p[2]], [p[0], p[1], p[2] + 0.003], [p[0], p[1] - down * 0.012, p[2] + 0.004]], (i) => [0.0038, 0.003, 0.0004][i], { kind: 'plate', color: 0xe8dfc8 }, hang, { sides: 5 })
    }
  }
  for (const a of [-9, -4.5, 0, 4.5, 9]) g.dome(at(0.595, a, 0.001), headOut(at(0.6, a)), 0.0042, 0.003, { kind: 'plate', color: 0xe8dfc8 }, hang, 6)
}

function headband(f: Fit): void {
  const { g, c, body, eye } = f
  const y0 = eye + 0.052
  const h = new Hull(body.of(/^(Skin|Hair|Hood)$/, (s) => s.p[1] > eye - 0.02), roundHead, eye - 0.02, eye + 0.14, 0.014, 48, 2)
  const hang: Hang = { Head: 1 }
  const n = 40
  const yAt = (a: number): number => y0 - 0.02 * (1 - Math.cos((a * Math.PI) / 180)) * 0.5
  const ring = (dy: number, k: number): P3[] => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 360
    return headAt(yAt(a) + dy, a, h.r(yAt(a) + dy, a) + k)
  })
  g.plate([ring(0.019, 0.004), ring(0.007, 0.0075), ring(-0.007, 0.0075), ring(-0.019, 0.004)], { kind: 'cloth', color: c.cloth }, hang, headOut, { loop: true, thick: 0.004, shade: (r) => [0.85, 1, 1, 0.85][r] })
  // the plate on the brow, with a crescent
  const at = (dy: number, a: number, k: number): P3 => headAt(yAt(a) + dy, a, h.r(yAt(a), a) + k)
  const brow = [0.021, 0.008, -0.008, -0.021].map((dy) => [-34, -28, -14, 0, 14, 28, 34].map((a) => at(dy * (Math.abs(a) > 30 ? 0.6 : 1), a, 0.0125)))
  g.plate(brow, { kind: 'metal', color: c.metal }, hang, headOut, { thick: 0.005, shade: (r, k) => (r === 0 || r === 3 || k === 0 || k === 6 ? 1.2 : 0.9) })
  g.tube(Array.from({ length: 9 }, (_, i) => {
    const t = mix(-2.2, 2.2, i / 8)
    return at(-0.002 - Math.cos(t) * 0.0095, Math.sin(t) * 6.2, 0.019)
  }), (i) => 0.0012 + 0.0022 * Math.sin((i / 8) * Math.PI), { kind: 'metal', color: c.gold }, hang, { sides: 5 })
  for (const a of [-27, 27]) g.dome(at(0, a, 0.0125), headOut(at(0, a, 0)), 0.0045, 0.004, { kind: 'metal', color: c.gold }, hang, 6)
  // knot and tails
  const kn = headAt(yAt(180), 180, h.r(yAt(180), 180) + 0.012)
  g.dome(kn, [0, 0, -1], 0.017, 0.014, { kind: 'cloth', color: c.cloth }, hang, 8)
  for (const s of [-1, 1]) {
    const line = Array.from({ length: 7 }, (_, i): P3 => [kn[0] + s * (0.01 + i * 0.011), kn[1] - i * 0.034 - i * i * 0.0012, kn[2] - 0.006 - i * 0.012 - Math.sin(i * 1.3) * 0.006])
    band(g, line, 0.027, { kind: 'cloth', color: c.cloth }, (p) => ({ Head: 1 - smooth(1.6, 1.46, p[1]) * 0.35, neck_01: smooth(1.6, 1.46, p[1]) * 0.35 }), 0.003, () => [0, 0, -1])
  }
}

function cloak(f: Fit): void {
  const { g, c, trunk, over } = f
  const cloth: Look = { kind: 'cloth', color: c.cloth }
  const rows = 15, cols = 31
  const y0 = 1.475, y1 = 0.42
  const span = (y: number): number => mix(84, 74, smooth(1.47, 1.1, y))
  const at = (r: number, k: number): P3 => {
    const v = r / (rows - 1)
    const y = mix(y0, y1, v)
    const u = (k / (cols - 1)) * 2 - 1
    const a = 180 + u * span(y)
    const fold = Math.sin(u * 17) * 0.013 * smooth(0.12, 0.8, v)
    const r0 = Math.min(trunk.r(Math.min(y, 1.44), a), y > 1.4 ? 0.2 : 0.4)
    return turned(y + 0.015 * smooth(0.9, 1, v) * Math.cos(u * 17), a, r0 + 0.02 + over + 0.035 * v + fold)
  }
  const grid = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, k) => at(r, k)))
  g.plate(grid, cloth, 'trunk', upOut, { thick: 0.004, shade: (r, k) => (0.86 + 0.16 * Math.sin(((k / (cols - 1)) * 2 - 1) * 17)) * (r >= rows - 2 ? 0.8 : 1) })
  // a border of the lacing's colour near the hem
  const hem = (d: number, r: number): P3[] => grid[r].map((p) => {
    const l = Math.hypot(p[0], p[2] - ZC)
    return [p[0] * (1 + 0.003 / l), p[1] + d, ZC + (p[2] - ZC) * (1 + 0.003 / l)]
  })
  g.plate([hem(0.024, rows - 2), hem(0.006, rows - 2)], { kind: 'cloth', color: c.lace }, 'trunk', upOut, { thick: 0.002, back: false })
  // the rolled collar, brooches and the chain across the chest
  const collar = Array.from({ length: 17 }, (_, i): P3 => {
    const a = mix(62, 298, i / 16)
    const w = Math.abs(Math.sin((a * Math.PI) / 180))
    return turned(1.475 + 0.03 * w, a, Math.min(0.185, trunk.r(1.44, a)) + 0.014 + over)
  })
  g.tube(collar, (i) => 0.012 + 0.012 * Math.sin((i / 16) * Math.PI), { kind: 'cloth', color: new THREE.Color(c.cloth).multiplyScalar(0.8).getHex() }, 'trunk', { sides: 8 })
  const ends = [collar[0], collar[16]]
  for (const p of ends) {
    g.dome(p, [p[0] * 0.5, 0.1, 1], 0.026, 0.016, { kind: 'metal', color: c.gold }, { spine_03: 1 }, 12)
    g.dome([p[0], p[1], p[2] + 0.012], [p[0] * 0.5, 0.1, 1], 0.012, 0.01, { kind: 'plate', color: c.lace }, { spine_03: 1 }, 8)
  }
  const n = 13
  for (let i = 0; i < n; i++) {
    const a = mix(56, -56, i / (n - 1))
    const y = 1.47 - 0.06 * Math.sin((i / (n - 1)) * Math.PI)
    g.dome(turned(y, a, trunk.r(Math.min(1.43, y), a) + 0.012 + over), upOut(turned(y, a, 1)), 0.0075, 0.007, { kind: 'metal', color: c.gold }, { spine_03: 1 }, 6)
  }
}

function warSash(f: Fit, caped: boolean): void {
  const { g, c, trunk, over } = f
  const n = 48
  const lift = 0.013 + over
  const line = Array.from({ length: n }, (_, i): P3 => {
    const a = (i / n) * 360
    // from over the left shoulder down to the right hip
    const k = (Math.sin((a * Math.PI) / 180) + 1) / 2
    const y = mix(1.05, 1.52, k ** 1.05)
    const r = trunk.r(Math.min(y, 1.45), a)
    return turned(y, a, mix(r, Math.min(r, 0.135), smooth(1.4, 1.5, y)) + lift)
  })
  // (a cape from its file lies close on the shoulder blades: there the sash goes on under it, unseen)
  const seen = caped ? line.map((_, i) => line[(i + Math.round((235 / 360) * n)) % n]).slice(0, Math.round((230 / 360) * n)) : line
  const m = seen.length, at = (i: number): P3 => seen[caped ? Math.min(m - 1, Math.max(0, i)) : (i + m) % m]
  const hang = (p: P3): Record<string, number> => SPINE(p)
  const out = (p: P3): P3 => {
    const k = smooth(1.42, 1.52, p[1])
    return [p[0] * (1 - k), 0.16 * k, (p[2] - ZC) * (1 - k)]
  }
  band(g, seen, 0.085, { kind: 'cloth', color: c.cloth }, hang, 0.005, out, !caped)
  for (const w of [0.034, -0.034]) {
    // the edging on both sides
    const T = new THREE.Vector3(), O = new THREE.Vector3(), W = new THREE.Vector3()
    g.tube(seen.map((p, i) => {
      const a = at(i - 1), b = at(i + 1)
      T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
      O.set(...out(p)).normalize()
      W.crossVectors(T, O).multiplyScalar(w).addScaledVector(O, 0.003)
      return [p[0] + W.x, p[1] + W.y, p[2] + W.z]
    }), 0.0036, { kind: 'cloth', color: c.lace }, hang, { loop: !caped, sides: 5 })
  }
  const ip = Math.round((335 / 360) * n)
  const crest = line[ip]
  g.dome(crest, upOut(crest), 0.03, 0.013, { kind: 'metal', color: c.gold }, hang, 14)
  g.dome([crest[0], crest[1], crest[2] + 0.01], upOut(crest), 0.015, 0.008, { kind: 'plate', color: c.plate }, hang, 10)
  // knotted at the hip, two ends hanging
  const kn = turned(1.05, 285, trunk.r(1.05, 285) + lift + 0.012)
  g.dome(kn, upOut(kn), 0.032, 0.026, { kind: 'cloth', color: c.cloth }, 'near', 10)
  for (const s of [-1, 1]) {
    const tail = Array.from({ length: 8 }, (_, i): P3 => {
      const y = 1.045 - i * (s > 0 ? 0.052 : 0.043)
      const a = 285 + s * (3 + i * 1.6)
      return turned(y, a, trunk.r(y, a) + lift + 0.014 + (i % 2) * 0.004)
    })
    band(g, tail, 0.055, { kind: 'cloth', color: c.cloth }, 'near', 0.004, upOut)
  }
}

// ---------------------------------------------------------------------------------------------------------------------

export interface GearInfo {
  key: string
  triangles: number
  meshes: number
  /** what of it is character-forge's */
  forge: GearItem[]
  /** the character's own parts that are off */
  hidden: string[]
  fits: boolean
}

interface Worn {
  group: THREE.SkinnedMesh[]
  info: GearInfo

}

const MATS: Record<GearKind, () => THREE.MeshStandardMaterial> = {
  plate: () => new THREE.MeshStandardMaterial({ name: 'gear_plate', vertexColors: true, roughness: 0.36, metalness: 0.12, envMapIntensity: 0.8 }),
  metal: () => new THREE.MeshStandardMaterial({ name: 'gear_metal', vertexColors: true, roughness: 0.4, metalness: 0.78 }),
  cloth: () => new THREE.MeshStandardMaterial({ name: 'gear_cloth', vertexColors: true, roughness: 0.86, metalness: 0 }),
}

/** What the design adds to a body, as plain geometry (the tests and the lab ask for it by itself). */
export function makeGear(body: BodyShape, d: CharacterDesign, el: ElementId | 'black', bare: { plates: boolean; caped?: boolean }): GearMesh {
  const g = new GearMesh()
  const eyes = body.of(/^Eyes/)
  const f: Fit = {
    body, g, c: COLOURS[el], over: 0,
    eye: eyes.length ? eyes.reduce((n, s) => n + s.p[1], 0) / eyes.length : 1.655,
    trunk: new Hull(body.of(/^(Coat|Tunic|Sash|Belt|Trousers|Hood|Pendant|Cuirass|Tassets)/, (s) => shareOf(s, /upperarm|lowerarm|sleeve|cuff/) < 0.35 && (s.p[1] < 1.46 || Math.abs(s.p[0]) < 0.19) && !(s.p[1] > 1.46 && shareOf(s, /Head|hood/) > 0.5)), round, 0.36, 1.5),
  }
  const tier = bare.plates ? d.outfit : 'robes'
  if (tier === 'samurai') {
    cuirass(f)
    skirtPlates(f, 'samurai')
    shoulders(f, 'sode', 0)
    shins(f, 'samurai')
    f.over = 0.02
  } else if (tier === 'battlegear') {
    harness(f)
    skirtPlates(f, 'battlegear')
    shins(f, 'battlegear')
    f.over = 0.016
  }
  const arm = armsOf(d)
  if (arm !== 'own' && !(arm === armsOf({ ...d, gauntlets: 'own' }) && !bare.plates)) arms(f, arm)
  for (const x of d.extras) {
    if (x === 'mask') mask(f)
    if (x === 'headband') headband(f)
    if (x === 'pauldrons') shoulders(f, 'pauldrons', tier === 'samurai' ? 0.03 : 0)
    if (x === 'cloak') cloak(f)
    if (x === 'sash') warSash(f, !!bare.caped)
  }
  return g
}

/** Dress this body as designed (and undress it first of what it wore). `plates` false: its outfit is its own (an outfit
 *  file from character-forge), only arms and accessories are added. `kit`: character-forge's gear for this fighter; it is
 *  cut to its outfits, so over built plates everything is built. Null for a body gear cannot be fitted to. */
export function wearGear(cap: Captain, d: CharacterDesign, el: ElementId | 'black', o: { plates?: boolean; kit?: GearKit | null } = {}): GearInfo | null {
  const data = cap.root.userData
  const was = data.gear as Worn | undefined
  const plates = o.plates !== false
  const kit = !plates || d.outfit === 'robes' ? (o.kit ?? null) : null
  const key = `${designKey(d)}|${el}|${plates}${kit ? `|${d.gauntlets}` : ''}`
  if (was?.info.key === key) return was.info
  const parts = cap.lod.parts()
  if (was) {
    for (const m of was.group) {
      m.removeFromParent()
      m.geometry.dispose()
    }
    cap.lod.through(null)
    data.gear = undefined
  }
  tint(cap, plates ? CLOTH_K[d.outfit] : 1)
  if (isPlain(d) || !parts.length) return null
  const shape = new BodyShape(parts)
  if (!shape.fits) return null
  const first = parts.reduce((a, b) => (b.mesh.skeleton.bones.length > a.mesh.skeleton.bones.length ? b : a)).mesh
  let items = kit ? itemsOf(d) : []
  const ready = kit && items.length ? kitParts(kit, items, d.outfit, first.skeleton, parts.some((p) => (p.geo.userData.parts as { names: string[] } | undefined)?.names.includes('HandWraps'))) : null
  if (!ready) items = []
  const built = ready ? withoutItems(d) : d
  const arm = armsOf(built)
  const asOwn = arm === 'own' || (!plates && arm === armsOf({ ...built, gauntlets: 'own' }))
  const guard = d.extras.includes('pauldrons') || (plates && d.outfit === 'samurai')
  const off = (part: string, x: number): boolean => (!asOwn && (OWN_ARMS.test(part) || (SLEEVE.test(part) && Math.abs(x) > SLEEVE_END))) || (guard && /^ShoulderGuard/.test(part)) || makesRoom(part, items)
  const gear = makeGear(shape, built, el, { plates, caped: items.includes('cape') })
  const under = shape.of(/^(Coat|Tunic|Sash|Trousers|Hood|Boots|Skin|Cuirass|Tassets)/)
  const geos = gear.build(first.skeleton.bones.map((b) => b.name), under)
  const mats = (data.gearMats ??= {}) as Partial<Record<GearKind, THREE.MeshStandardMaterial>>
  const group: THREE.SkinnedMesh[] = []
  const bones = first.skeleton.bones.map((b) => b.name)
  const put = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material): void => {
    markLoose(geo, bones)
    const m = new THREE.SkinnedMesh(geo, mat)
    m.name = name
    m.castShadow = m.receiveShadow = true
    m.frustumCulled = false
    m.position.copy(first.position)
    m.quaternion.copy(first.quaternion)
    m.scale.copy(first.scale)
    first.parent!.add(m)
    m.bind(first.skeleton, first.bindMatrix)
    group.push(m)
  }
  for (const [kind, geo] of Object.entries(geos) as [GearKind, THREE.BufferGeometry][]) {
    if (!mats[kind]) {
      mats[kind] = MATS[kind]()
      surfaceBody(cap.root, [mats[kind]!])
      dressGear(cap.root, [mats[kind]!])
    }
    put(`gear_${kind}`, geo, mats[kind]!)
  }
  let triangles = gear.triangles
  const kitMats = (data.kitMats ??= new Map()) as Map<string, THREE.MeshStandardMaterial>
  for (const { mat: from, bare, geo } of ready ?? []) {
    const own = `${from.uuid}|${bare}`
    let mat = kitMats.get(own)
    if (!mat) {
      // (the pictures are shared; each body is lit, marked and faded by itself)
      kitMats.set(own, (mat = from.clone() as THREE.MeshStandardMaterial))
      if (bare) {
        mat.color.setHex(PLAIN[el === 'black' ? 'earth' : el][d.outfit === 'robes' ? 0 : 1])
        mat.normalScale.multiplyScalar(0.35)
      }
      surfaceBody(cap.root, [mat])
      dressGear(cap.root, [mat])
      if (el === 'black') blacken(mat)
    }
    put(`gear_forge_${bare ? 'sleeve' : from.name}`, geo, mat)
    triangles += geo.index!.count / 3
  }
  const hidden = new Set<string>()
  const cache = new Map<THREE.BufferGeometry, THREE.BufferGeometry>()
  const gone = new Map<THREE.BufferGeometry, Uint8Array | null>()
  for (const { geo } of parts) {
    const p = geo.userData.parts as { names: string[]; of: Uint8Array } | undefined
    const pos = geo.getAttribute('position')
    let any = false
    const out = new Uint8Array(pos.count)
    if (p) for (let i = 0; i < pos.count; i++) if (off(p.names[p.of[i]], pos.getX(i))) {
      out[i] = 1
      any = true
      hidden.add(p.names[p.of[i]])
    }
    gone.set(geo, any ? out : null)
  }
  if (hidden.size) cap.lod.through((g, full) => {
    const out = gone.get(full)
    if (!out || !g.index) return g
    let n = cache.get(g)
    if (!n) {
      n = new THREE.BufferGeometry()
      const from = g.index.array
      const idx = new Uint32Array(from.length)
      let k = 0
      for (let i = 0; i < from.length; i += 3) {
        if (out[from[i]] + out[from[i + 1]] + out[from[i + 2]] > 0) continue
        idx[k++] = from[i]
        idx[k++] = from[i + 1]
        idx[k++] = from[i + 2]
      }
      n.setIndex(new THREE.BufferAttribute(idx.slice(0, k), 1))
      cache.set(g, n)
    }
    for (const [name, a] of Object.entries(full.attributes)) if (n.getAttribute(name) !== a) n.setAttribute(name, a)
    return n
  })
  const info: GearInfo = { key, triangles, meshes: group.length, forge: items, hidden: [...hidden], fits: true }
  data.gear = { group, info } satisfies Worn
  return info
}

/** The clothes a little darker under armour (a share of whatever colour they have: wet cloth darkens the same way). */
function tint(cap: Captain, k: number): void {
  const seen = new Set<THREE.Material>()
  for (const { mesh } of cap.lod.parts()) {
    const m = mesh.material as THREE.MeshStandardMaterial
    if (seen.has(m) || !/^(coat|under)/.test(m.name)) continue
    seen.add(m)
    m.color.multiplyScalar(k / ((m.userData.gearK as number | undefined) ?? 1))
    m.userData.gearK = k
  }
}

export const gearInfo = (cap: Captain | null | undefined): GearInfo | null => (cap?.root.userData.gear as Worn | undefined)?.info ?? null
