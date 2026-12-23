// The stones of Trial 2's Earth and Stone moves (bending-earth-visuals.ts draws them): shapes torn out of a meadow.
//
// Every stone starts as a box that is cut by planes (flat split faces with crisp edges, the way rock really breaks),
// then its faces are broken up by more planes and each corner is knocked about a little, so the faces are hewn and
// not smooth. On top lies what came up with it: a mat of turf with its dark soil hanging over the edge, blades of
// grass, a few roots. All of it is one triangle list per shape with the shared rock shading (`aRock`: hollow, fresh
// split face, soil) plus `aTurf` (0 = stone or soil, else how light that bit of grass is), so a stone and the
// meadow on its head cost one draw call.
//
// Shapes are drawn at their real size (metres) unless the note says otherwise. +Z is the side toward the foe, +X the
// thing's left, y = 0 the ground. Everything here runs once, while the game loads.
import * as THREE from 'three'
import { rockMaterial } from './earth-visuals.ts'
import { STONE_PARS, STONE_SHADE, stoneMineral } from './stone-shade.ts'
import { ROCK_LOOK, creaseNormals, faceUvs } from './rock-look.ts'
import { mulberry } from './bending-world.ts'
import { addSeeThrough } from './see-through.ts'
import { BEDS, PILLAR_LENGTH, STONES, bedAt } from './pillar-look.ts'
import { noise3, sculpt, solidOnly, type Crag, type RoughTri } from './bending-crag.ts'

type Vec = [number, number, number]
/** What a face is: weathered outside, a fresh split, soil-caked underside, or the meadow's own surface. */
type Skin = 'old' | 'fresh' | 'soil' | 'top'
interface Face {
  p: Vec[]
  n: Vec
  skin: Skin
}

/** A growing triangle list: 3 corners a triangle, not shared. */
interface Soup {
  pos: number[]
  rock: number[]
  turf: number[]
}

const soup = (): Soup => ({ pos: [], rock: [], turf: [] })
const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v)
const smooth = (a: number, b: number, v: number): number => {
  const u = clamp((v - a) / (b - a))
  return u * u * (3 - 2 * u)
}
const unit = (x: number, y: number, z: number): Vec => {
  const l = Math.hypot(x, y, z) || 1
  return [x / l, y / l, z / l]
}
/** A corner's name: the same for every face that meets there (to the millimetre). */
const keyOf = (p: Vec): string => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)},${Math.round(p[2] * 1000)}`

// ---- cutting ----------------------------------------------------------------------------------------------------

/** A box as six faces, corners counter-clockwise seen from outside. */
function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Face[] {
  const f = (n: Vec, skin: Skin, ...p: Vec[]): Face => ({ p, n, skin })
  return [
    f([1, 0, 0], 'old', [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]),
    f([-1, 0, 0], 'old', [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]),
    f([0, 1, 0], 'top', [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]),
    f([0, -1, 0], 'soil', [x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1]),
    f([0, 0, 1], 'old', [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]),
    f([0, 0, -1], 'old', [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]),
  ]
}

/** Where the edge a-b crosses a plane: worked out from the same end whichever way round it is asked. */
function meet(a: Vec, b: Vec, da: number, db: number): Vec {
  if (a[0] > b[0] || (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] > b[2])))) return meet(b, a, db, da)
  const u = da / (da - db)
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]
}

/** Take away everything past a plane (through `at`, facing `n`) and close the cut with a face of `skin`. */
function cut(faces: Face[], n: Vec, at: Vec, skin: Skin): Face[] {
  const m = unit(...n)
  const d = m[0] * at[0] + m[1] * at[1] + m[2] * at[2]
  const side = (p: Vec): number => {
    const v = m[0] * p[0] + m[1] * p[1] + m[2] * p[2] - d
    return Math.abs(v) < 1e-7 ? 0 : v
  }
  const out: Face[] = []
  const rim = new Map<string, Vec>()
  for (const f of faces) {
    const keep: Vec[] = []
    for (let i = 0; i < f.p.length; i++) {
      const a = f.p[i]
      const b = f.p[(i + 1) % f.p.length]
      const da = side(a)
      const db = side(b)
      if (da <= 0) keep.push(a)
      if (da === 0) rim.set(keyOf(a), a)
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        const c = meet(a, b, da, db)
        keep.push(c)
        rim.set(keyOf(c), c)
      }
    }
    if (keep.length >= 3) out.push({ p: keep, n: f.n, skin: f.skin })
  }
  if (rim.size >= 3) {
    const pts = [...rim.values()]
    const c: Vec = [0, 0, 0]
    for (const p of pts) for (let k = 0; k < 3; k++) c[k] += p[k] / pts.length
    const u = Math.abs(m[1]) < 0.9 ? unit(m[2], 0, -m[0]) : unit(0, -m[2], m[1])
    const v: Vec = [m[1] * u[2] - m[2] * u[1], m[2] * u[0] - m[0] * u[2], m[0] * u[1] - m[1] * u[0]]
    const angle = (p: Vec): number => Math.atan2(
      (p[0] - c[0]) * v[0] + (p[1] - c[1]) * v[1] + (p[2] - c[2]) * v[2],
      (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1] + (p[2] - c[2]) * u[2],
    )
    pts.sort((a, b) => angle(a) - angle(b))
    out.push({ p: pts, n: m, skin })
  }
  return out
}

/** Break every face along a plane without taking anything away (neighbours keep the same corners along an edge). */
function crackFaces(faces: Face[], n: Vec, at: Vec): Face[] {
  const m = unit(...n)
  const d = m[0] * at[0] + m[1] * at[1] + m[2] * at[2]
  const side = (p: Vec): number => m[0] * p[0] + m[1] * p[1] + m[2] * p[2] - d
  const out: Face[] = []
  for (const f of faces) {
    const a: Vec[] = []
    const b: Vec[] = []
    for (let i = 0; i < f.p.length; i++) {
      const p = f.p[i]
      const q = f.p[(i + 1) % f.p.length]
      const dp = side(p)
      const dq = side(q)
      if (dp <= 0) a.push(p)
      if (dp >= 0) b.push(p)
      if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
        const c = meet(p, q, dp, dq)
        a.push(c)
        b.push(c)
      }
    }
    if (a.length >= 3) out.push({ p: a, n: f.n, skin: f.skin })
    if (b.length >= 3) out.push({ p: b, n: f.n, skin: f.skin })
  }
  return out
}

interface Rough {
  seed: number
  /** how far a corner is knocked in or out (m) */
  grain: number
  /** how far a corner on a sharp edge may be chipped away (m) */
  chip: number
  /** soil caked at a point, 0..1 and up (1.6 = solid earth) */
  soil?: (p: Vec) => number
  /** where a point really goes when it is not to be knocked about (the tear two halves share), else null */
  hold?: (p: Vec) => Vec | null
  /** how fresh a weathered face still looks (0..1) */
  clean?: number
  /** how the weather and the ground have carved it (bending-crag.ts): ledges, gullies, a surface that is never flat */
  crag?: Crag
}

/** Knock the corners about, shade every triangle and add the lot to `out`. */
function rough(out: Soup, faces: Face[], o: Rough): void {
  const rnd = mulberry(o.seed)
  const at = new Map<string, { p: Vec; n: Vec; k: number; deep: number; held: boolean }>()
  for (const f of faces) {
    for (const p of f.p) {
      const key = keyOf(p)
      let v = at.get(key)
      if (!v) at.set(key, (v = { p, n: [0, 0, 0], k: 0, deep: 0, held: false }))
      for (let i = 0; i < 3; i++) v.n[i] += f.n[i]
      v.k++
    }
  }
  for (const v of at.values()) {
    const l = Math.hypot(...v.n)
    // 0 in the middle of a face, about 0.3 on an edge, 0.42 at a corner
    const sharp = v.k ? 1 - l / v.k : 0
    const push = (rnd() - 0.5) * 2 * o.grain - rnd() ** 2 * o.chip * Math.min(1, sharp * 3)
    const held = o.hold ? o.hold(v.p) : null
    if (held) {
      v.p = held
      v.held = true
      continue
    }
    const n = unit(...v.n)
    v.p = [v.p[0] + n[0] * push, v.p[1] + n[1] * push, v.p[2] + n[2] * push]
    v.deep = clamp(-push / (o.grain * 1.6 + 1e-6))
  }
  const soil = o.soil ?? (() => 0)
  const tris: RoughTri[] = []
  for (const f of faces) {
    // each broken bit of a face catches the light and the dirt a little differently
    const vary = rnd()
    const fresh = f.skin === 'fresh' ? 0.75 + vary * 0.5 : (o.clean ?? 0.1) * vary
    const extra = f.skin === 'soil' ? 0.5 + vary * 0.4 : f.skin === 'fresh' ? -0.35 : 0
    const k = f.p.map(keyOf)
    // from the corner that gives the fattest triangles
    const start = Math.floor(rnd() * k.length)
    for (let i = 1; i < k.length - 1; i++) {
      const [a, b, c] = [0, i, i + 1].map((j) => at.get(k[(start + j) % k.length])!)
      tris.push({ p: [a.p, b.p, c.p], deep: [a.deep * 0.75, b.deep * 0.75, c.deep * 0.75], held: [a.held, b.held, c.held], fresh, extra })
    }
  }
  for (const t of o.crag ? sculpt(tris, o.crag) : tris) {
    for (let i = 0; i < 3; i++) {
      out.pos.push(...t.p[i])
      out.rock.push(t.deep[i], t.fresh, Math.max(0, soil(t.p[i]) + t.extra))
      out.turf.push(0)
    }
  }
}

// ---- turf -------------------------------------------------------------------------------------------------------

interface Turf {
  seed: number
  /** how thick the mat is and how far it hangs over the edge (m) */
  thick: number
  over: number
  /** how far its soil reaches down over the stone (m) */
  drip: number
  /** blades of grass and how tall they are (m) */
  blades: number
  tall: number
  /** roots hanging from its edge */
  roots?: number
  /** the stone under it: its soil then clings to the stone's own sides */
  on?: Face[]
  /** where the mat stops in the middle of the stone: how ragged that torn edge is (m) */
  jag?: number
}

function tri(out: Soup, a: Vec, b: Vec, c: Vec, rock: Vec, turfA: number, turfB = turfA, turfC = turfA): void {
  out.pos.push(...a, ...b, ...c)
  for (let i = 0; i < 3; i++) out.rock.push(...rock)
  out.turf.push(turfA, turfB, turfC)
}

/** A mat of turf over the polygon `rim` (counter-clockwise seen from above): grass on top, soil down its sides. */
function turf(out: Soup, rim: Vec[], o: Turf): void {
  const rnd = mulberry(o.seed)
  const c: Vec = [0, 0, 0]
  for (const p of rim) for (let k = 0; k < 3; k++) c[k] += p[k] / rim.length
  // the ragged outline: the polygon's edges in short steps, each pushed out a little more or less
  const top: Vec[] = []
  const low: Vec[] = []
  for (let i = 0; i < rim.length; i++) {
    const a = rim[i]
    const b = rim[(i + 1) % rim.length]
    // the side of the stone below this edge: the soil runs down along it
    const ka = keyOf(a)
    const kb = keyOf(b)
    const under = o.on?.find((f) => f.p !== rim && f.p.some((p) => keyOf(p) === ka) && f.p.some((p) => keyOf(p) === kb))
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.22))
    for (let k = 0; k < n; k++) {
      const u = k / n
      const p: Vec = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]
      const d = under ? unit(under.n[0], 0, under.n[2]) : unit(p[0] - c[0], 0, p[2] - c[2])
      const w = !under && o.jag ? o.jag * (rnd() * 2 - 1) : o.over * (0.2 + rnd())
      top.push([p[0] + d[0] * w, p[1] + o.thick * (0.35 + rnd() * 0.4) - w * 0.4, p[2] + d[2] * w])
      const h = o.drip * (0.12 + rnd() ** 1.8 * (k % 2 ? 1.1 : 0.7))
      if (under) {
        const m = under.n
        const l = Math.hypot(m[0] * m[1], m[1] * m[1] - 1, m[2] * m[1]) || 1
        low.push([p[0] + (m[0] * m[1] * h) / l + m[0] * 0.03, p[1] + ((m[1] * m[1] - 1) * h) / l + m[1] * 0.03, p[2] + (m[2] * m[1] * h) / l + m[2] * 0.03])
      } else low.push([p[0] + d[0] * w * 0.4, p[1] - h, p[2] + d[2] * w * 0.4])
    }
  }
  const mid: Vec = [c[0] + (rnd() - 0.5) * 0.1, c[1] + o.thick * 1.1, c[2] + (rnd() - 0.5) * 0.1]
  const n = top.length
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const g = 0.5 + rnd() * 0.18
    tri(out, mid, top[i], top[j], [0, 0, 0], g + 0.06, g * 0.84, g * 0.84)
    const e: Vec = [rnd() * 0.5, 0, 1.5 + rnd() * 0.3]
    tri(out, top[i], low[i], low[j], e, 0)
    tri(out, top[i], low[j], top[j], e, 0)
  }
  // blades: more of them near the edge, where they stand against the sky; each one triangle, facing any way
  for (let i = 0; i < o.blades; i++) {
    const k = Math.floor(rnd() * n)
    const u = rnd()
    const e = top[k]
    const f = top[(k + 1) % n]
    const r = Math.sqrt(0.25 + rnd() * 0.75) * 0.98
    const x = mid[0] + (e[0] + (f[0] - e[0]) * u - mid[0]) * r
    const y = mid[1] + (e[1] + (f[1] - e[1]) * u - mid[1]) * r - 0.02
    const z = mid[2] + (e[2] + (f[2] - e[2]) * u - mid[2]) * r
    const a = rnd() * Math.PI * 2
    const w = 0.022 + rnd() * 0.022
    const h = o.tall * (0.5 + rnd() * 0.7)
    const out1 = unit(x - mid[0], 0, z - mid[2])
    const lean = h * (0.1 + rnd() * 0.5) * r
    const tip: Vec = [x + out1[0] * lean + (rnd() - 0.5) * 0.05, y + h, z + out1[2] * lean + (rnd() - 0.5) * 0.05]
    const g = 0.45 + rnd() * 0.2
    tri(out, [x - Math.cos(a) * w, y, z - Math.sin(a) * w], [x + Math.cos(a) * w, y, z + Math.sin(a) * w], tip, [0, 0, 0], g, g, g + 0.45 + rnd() * 0.2)
  }
  for (let i = 0; i < (o.roots ?? 0); i++) {
    const p = low[Math.floor(rnd() * n)]
    const d = unit(p[0] - c[0], 0, p[2] - c[2])
    const w = 0.012 + rnd() * 0.012
    const h = 0.14 + rnd() * 0.22
    const s = rnd() < 0.5 ? 1 : -1
    tri(out, [p[0] - d[2] * w * s, p[1] + 0.05, p[2] + d[0] * w * s], [p[0] + d[2] * w * s, p[1] + 0.05, p[2] - d[0] * w * s],
      [p[0] + d[0] * (0.05 + rnd() * 0.08), p[1] - h, p[2] + d[2] * (0.05 + rnd() * 0.08)], [0, 0.2, 1.1], 0)
  }
}

/** The outline of the meadow side of a stone (its largest `top` face before it is roughened), seen from above. */
function topRim(faces: Face[]): Vec[] {
  let best: Face | null = null
  let area = 0
  for (const f of faces) {
    if (f.skin !== 'top') continue
    let a = 0
    for (let i = 0; i < f.p.length; i++) {
      const p = f.p[i]
      const q = f.p[(i + 1) % f.p.length]
      a += p[2] * q[0] - p[0] * q[2]
    }
    if (Math.abs(a) > area) {
      area = Math.abs(a)
      best = f
    }
  }
  return best ? best.p : []
}

// ---- finishing ----------------------------------------------------------------------------------------------------

function finish(raw: Soup, crease = 24): THREE.BufferGeometry {
  // (a sliver with no area has no facing: lit, it is a white-hot dot that the bloom spreads over the picture)
  const s = solidOnly(raw)
  const geo = new THREE.BufferGeometry()
  const pos = new Float32Array(s.pos)
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(creaseNormals(pos, crease), 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(faceUvs(pos), 2))
  geo.setAttribute('aRock', new THREE.BufferAttribute(new Float32Array(s.rock), 3))
  geo.setAttribute('aTurf', new THREE.BufferAttribute(new Float32Array(s.turf), 1))
  geo.computeBoundingSphere()
  return geo
}

/** Break a stone's faces with `n` planes: mostly upright and level ones, as rock splits, none quite square. */
function shatter(faces: Face[], seed: number, n: number, x: number, y0: number, y1: number, z: number): Face[] {
  const rnd = mulberry(seed)
  for (let i = 0; i < n; i++) {
    const at: Vec = [(rnd() - 0.5) * 2 * x * 0.8, y0 + (y1 - y0) * ((i + 0.2 + rnd() * 0.6) / n), (rnd() - 0.5) * 2 * z * 0.8]
    const flat = i % 3 !== 2
    const nrm: Vec = flat
      ? [(rnd() - 0.5) * 1.1, 1, (rnd() - 0.5) * 1.1]
      : [1, (rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.9]
    faces = crackFaces(faces, nrm, at)
  }
  return faces
}

// ---- the shapes ---------------------------------------------------------------------------------------------------

/** One upright slab of the Stone Wall: about 1.1 m wide, 2.7 m tall, 0.86 m thick, 0.6 m more under the ground. */
export function slabShape(kind: 0 | 1): THREE.BufferGeometry {
  const s = soup()
  let f = box(-0.56, 0.56, -0.6, 2.7, -0.44, 0.44)
  if (kind === 0) {
    // a broad block with a flat head
    f = cut(f, [0.17, 1, 0.1], [0, 2.63, 0], 'top')
    f = cut(f, [1, 0.04, 0.2], [0.53, 1.4, 0], 'old')
    f = cut(f, [-1, 0.05, 0.24], [-0.52, 1.1, 0.05], 'old')
    f = cut(f, [0.16, 0.05, 1], [0.05, 1.5, 0.4], 'old')
    f = cut(f, [-0.62, 0.1, 1], [-0.34, 1.4, 0.32], 'fresh')
    f = cut(f, [0.8, 0.95, 0.75], [0.47, 2.36, 0.26], 'fresh')
    f = cut(f, [0.35, -0.5, 1], [0.2, 0.72, 0.36], 'fresh')
    f = cut(f, [0.14, 0.04, -1], [0, 1.6, -0.4], 'old')
    f = cut(f, [-0.8, 0.35, -1], [-0.44, 1.9, -0.32], 'fresh')
  } else {
    // a head broken to a blunt point: turf on the one slope, a bare split on the other
    f = cut(f, [-0.34, 1, 0.06], [-0.1, 2.56, 0], 'top')
    f = cut(f, [0.85, 1, 0.1], [0.33, 2.52, 0], 'fresh')
    f = cut(f, [-1, 0.05, 0.16], [-0.53, 1.3, 0], 'old')
    f = cut(f, [1, 0.03, 0.34], [0.5, 1.2, 0.12], 'old')
    f = cut(f, [-0.14, 0.06, 1], [0, 1.3, 0.39], 'old')
    f = cut(f, [0.55, 0.22, 1], [0.32, 1.5, 0.33], 'fresh')
    f = cut(f, [-0.5, -0.35, 1], [-0.26, 1.15, 0.36], 'old')
    f = cut(f, [-0.15, 0.05, -1], [0, 1.4, -0.41], 'old')
    f = cut(f, [0.7, 0.2, -1], [0.44, 1.7, -0.31], 'fresh')
  }
  const rim = topRim(f)
  const whole = f
  f = shatter(f, 31 + kind * 17, 8, 0.5, -0.1, 2.5, 0.4)
  rough(s, f, {
    seed: 71 + kind * 13, grain: 0.04, chip: 0.16, clean: 0.35, crag: { edge: 0.34, depth: 0.13, ledge: 2.3, seed: 3 + kind },
    // the topsoil under the turf runs down the stone; the foot came up through the ground
    soil: (p) => smooth(2.15, 2.6, p[1] + 0.12 * Math.sin(p[0] * 9) + 0.1 * Math.sin(p[2] * 11 + 1)) * 1.1 + smooth(0.62, -0.1, p[1] + 0.12 * Math.sin(p[0] * 7 + 2)) * 0.8,
  })
  turf(s, rim, { seed: 5 + kind, thick: 0.12, over: 0.07, drip: 0.42, blades: 46, tall: 0.2, roots: 5, on: whole })
  return finish(s)
}

/**
 * The slab of Slab Shot (1.24 m wide, 1.15 m tall, 0.6 m thick, its middle at the origin): thick, wrenched out whole,
 * the meadow still on its head, its underside a clump of soil. Its pieces and the plates of Earth Block's face too.
 */
export function blockShape(): THREE.BufferGeometry {
  const s = soup()
  let f = box(-0.64, 0.64, -0.6, 0.55, -0.31, 0.31)
  f = cut(f, [0.12, 1, 0.1], [0, 0.5, 0], 'top')
  f = cut(f, [1, 0.42, 0.2], [0.55, 0.12, 0], 'fresh')
  f = cut(f, [1, -0.5, 0.3], [0.56, -0.2, 0], 'old')
  f = cut(f, [-1, 0.3, 0.3], [-0.58, 0.1, 0], 'old')
  f = cut(f, [-1, -0.8, -0.1], [-0.5, -0.36, 0], 'old')
  f = cut(f, [0.25, 0.2, 1], [0.1, 0.1, 0.29], 'fresh')
  f = cut(f, [-0.5, -0.3, 1], [-0.3, -0.15, 0.24], 'old')
  f = cut(f, [0.2, -1, 0.35], [0, -0.52, 0], 'soil')
  f = cut(f, [-0.3, -1, -0.5], [-0.1, -0.5, -0.1], 'soil')
  f = cut(f, [0.1, 0.1, -1], [0, 0, -0.29], 'old')
  f = cut(f, [0.7, 0.4, -1], [0.42, 0.2, -0.2], 'old')
  const rim = topRim(f)
  const whole = f
  f = shatter(f, 9, 6, 0.55, -0.5, 0.45, 0.28)
  rough(s, f, {
    seed: 23, grain: 0.035, chip: 0.13, clean: 0.4, crag: { edge: 0.2, depth: 0.085, ledge: 3.4, seed: 6 },
    soil: (p) => smooth(0.1, 0.42, p[1] + 0.08 * Math.sin(p[0] * 9)) * 1.1 + smooth(-0.12, -0.5, p[1] + 0.09 * Math.sin(p[0] * 8 + 1)) * 1.1,
  })
  turf(s, rim, { seed: 12, thick: 0.1, over: 0.06, drip: 0.3, blades: 40, tall: 0.17, roots: 4, on: whole })
  clods(s, 44, 5, 0.4, -0.46, 0.13, 0.14)
  return finish(s)
}

/** Lumps of earth clinging under a stone: `n` of them round (0, y, 0), within x and z, about `r` m across. */
function clods(s: Soup, seed: number, n: number, x: number, y: number, z: number, r: number): void {
  const rnd = mulberry(seed)
  for (let i = 0; i < n; i++) {
    const cx = (n > 1 ? (i / (n - 1)) * 2 - 1 : 0) * x + (rnd() - 0.5) * 0.12
    const cz = (rnd() - 0.5) * 2 * z
    const k = r * (0.7 + rnd() * 0.7)
    let f = box(cx - k, cx + k, y - k * 1.1, y + k * 0.9, cz - k, cz + k)
    for (let c = 0; c < 4; c++) {
      const a = (c / 4) * Math.PI * 2 + rnd()
      const m: Vec = [Math.cos(a), -0.7 + rnd() * 0.5, Math.sin(a)]
      f = cut(f, m, [cx + m[0] * k * 0.8, y + m[1] * k * 0.8, cz + m[2] * k * 0.8], 'soil')
    }
    rough(s, f, { seed: seed + i * 7, grain: k * 0.12, chip: k * 0.2, soil: () => 1.5 })
  }
}

/**
 * Half of Splitstone's wedge, its middle at the origin of the half (0.6 m to its own side of the wedge's middle).
 * `side` 1 = the fighter's left half, -1 = the right. The two torn faces are the same zigzag, so together they close.
 */
export function halfShape(side: 1 | -1): THREE.BufferGeometry {
  const s = soup()
  const m = side
  // a prow: its edge stands almost upright toward the foe, its two cheeks run back from it, broad at the foot; in the
  // wedge's own frame first
  let f = box(m > 0 ? 0 : -1.34, m > 0 ? 1.34 : 0, -0.6, 2.4, -0.62, 1)
  const N = (x: number, y: number, z: number): Vec => [x * m, y, z]
  const A = N
  f = cut(f, N(0.7, 0.06, 1), A(0, 0.9, 0.86), 'old')
  f = cut(f, N(1, 0.4, 0.5), A(1.1, 0.4, 0), 'old')
  f = cut(f, N(1, 0.58, -0.1), A(0.74, 1.6, 0), 'fresh')
  f = cut(f, N(0.32, 0.5, 1), A(0, 1.95, 0.72), 'fresh')
  f = cut(f, N(0.42, 1, -0.22), A(0.05, 2.22, 0.2), 'top')
  f = cut(f, N(0.2, 0.24, -1), A(0, 1, -0.46), 'old')
  f = cut(f, N(0.9, 0.3, -1), A(0.8, 0.8, -0.34), 'old')
  f = cut(f, N(0.4, -0.5, -1), A(0.35, 0.55, -0.5), 'fresh')
  const rim = topRim(f)
  const whole = f
  f = f.map((q) => (Math.abs(q.n[0] + m) < 1e-6 ? { ...q, skin: 'fresh' as Skin } : q))
  f = shatter(f, 57, 9, 0.9, -0.3, 2.1, 0.6)
  // the tear: a jagged face, the same for both halves
  const tear = (p: Vec): Vec | null => {
    if (Math.abs(p[0]) > 1e-4) return null
    const w = 0.13 * (Math.abs(((p[1] * 1.35 + p[2] * 0.5 + 10) % 1) * 2 - 1) * 2 - 1) + 0.05 * Math.sin(p[1] * 7.3 + p[2] * 5)
    return [w, p[1], p[2]]
  }
  rough(s, f, {
    seed: 91 + m, grain: 0.04, chip: 0.16, clean: 0.35, hold: tear, crag: { edge: 0.32, depth: 0.12, ledge: 2.6, seed: 9 + m },
    soil: (p) => smooth(1.5, 2.1, p[1] + 0.1 * Math.sin(p[0] * 8)) * 1.1 + smooth(0.7, -0.1, p[1] + 0.12 * Math.sin(p[0] * 7 + p[2] * 3)) * 0.9,
  })
  if (rim.length >= 3) turf(s, rim, { seed: 18 + m, thick: 0.11, over: 0.05, drip: 0.34, blades: 34, tall: 0.18, roots: 4, on: whole })
  const geo = finish(s)
  geo.translate(-0.6 * m, 0, 0)
  geo.computeBoundingSphere()
  return geo
}

/** A lump of split stone about 1 m across, its middle at the origin: shards, rubble, chips, the plates on the fists. */
export function lumpShape(): THREE.BufferGeometry {
  const s = soup()
  let f = box(-0.5, 0.5, -0.5, 0.5, -0.5, 0.5)
  f = cut(f, [0.9, 0.5, 0.3], [0.4, 0.14, 0.1], 'fresh')
  f = cut(f, [-0.7, 0.8, 0.25], [-0.26, 0.3, 0], 'old')
  f = cut(f, [0.15, 1, -0.4], [0, 0.42, -0.1], 'old')
  f = cut(f, [-0.8, -0.5, 0.5], [-0.33, -0.2, 0.2], 'soil')
  f = cut(f, [0.35, -1, 0.3], [0, -0.42, 0], 'soil')
  f = cut(f, [0.2, 0.3, 1], [0, 0, 0.42], 'old')
  f = cut(f, [-0.45, 0.35, -1], [-0.1, 0.1, -0.38], 'fresh')
  f = cut(f, [0.8, -0.4, -0.8], [0.3, -0.1, -0.3], 'old')
  f = crackFaces(f, [0.3, 1, 0.4], [0, 0.05, 0])
  f = crackFaces(f, [1, 0.2, -0.3], [0.04, 0, 0])
  rough(s, f, { seed: 40, grain: 0.04, chip: 0.12, clean: 0.45, crag: { edge: 0.36, depth: 0.1, ledge: 2.8, seed: 12 }, soil: (p) => smooth(-0.05, -0.45, p[1]) * 0.8 })
  return finish(s)
}

/**
 * A burst of basalt, 1 m tall and about 1 m round (stretched to each spike's own size): one tall blade broken to a
 * keen slanting point, three shorter ones driven outward round its foot; four- to six-sided, uneven, narrowing all the
 * way up, their flanks split along the grain.
 */
export function columnShape(): THREE.BufferGeometry {
  const s = soup()
  const col = (x: number, z: number, r: number, h: number, sides: number, turn: number, taper: number, tips: readonly Vec[], lean: Vec, seed: number): void => {
    let f = box(x - r, x + r, -0.28, 1.12, z - r, z + r)
    for (let i = 0; i < sides; i++) {
      const a = turn + ((i + 0.2 * Math.sin(i * 5 + seed)) / sides) * Math.PI * 2
      // an even side is a machine's: each stands a little further in or out, and they close toward the tip
      const d = r * (0.78 + 0.18 * Math.sin(i * 3.7 + seed))
      f = cut(f, [Math.cos(a), taper * (0.8 + 0.4 * Math.abs(Math.sin(i * 2.3 + seed))), Math.sin(a)], [x + Math.cos(a) * d, 0.12, z + Math.sin(a) * d], 'old')
    }
    tips.forEach((t, i) => (f = cut(f, t, [x, h - i * 0.03, z], 'fresh')))
    // a flake struck off one flank, half way up
    const k = turn + 2.2
    f = cut(f, [Math.cos(k), 0.75, Math.sin(k)], [x + Math.cos(k) * r * 0.5, h * 0.62, z + Math.sin(k) * r * 0.5], 'fresh')
    f = crackFaces(f, [0.1, 1, -0.05], [x, h * 0.36, z])
    f = crackFaces(f, [-0.3, 1, 0.24], [x, h * 0.66, z])
    const from = s.pos.length
    rough(s, f, { seed, grain: r * 0.06, chip: r * 0.2, clean: 0.25, soil: (p) => smooth(0.16, -0.02, p[1]) * 1.1, crag: { edge: 0.5, depth: r * 0.17, ledge: 4.2, seed: 20 + seed } })
    for (let i = from; i < s.pos.length; i += 3) {
      const y = Math.max(0, s.pos[i + 1])
      s.pos[i] += lean[0] * y
      s.pos[i + 2] += lean[2] * y
    }
  }
  col(0, 0, 0.56, 1.02, 6, 0.3, 0.3, [[1.9, 1, 0.6], [-1.5, 1, -0.9]], [0.04, 0, 0.05], 3)
  col(0.42, -0.2, 0.32, 0.66, 5, 1.1, 0.26, [[1.8, 1, -0.6], [-1.3, 1, 0.8]], [0.34, 0, -0.16], 5)
  col(-0.42, 0.26, 0.3, 0.5, 5, 0.2, 0.3, [[-1.7, 1, 0.8], [1.2, 1, -0.6]], [-0.4, 0, 0.22], 8)
  col(0.1, 0.44, 0.24, 0.38, 4, 0.7, 0.3, [[0.8, 1, 1.6]], [0.1, 0, 0.42], 11)
  return finish(s, 16)
}

/** A crumb of soil or a splinter of stone, about 1 m across (drawn a few centimetres big): ten uneven sides. */
export function chipShape(): THREE.BufferGeometry {
  const s = soup()
  // a squat five-sided lump: a ring of corners, one above and one below, none of them quite where they should be
  const ring: Vec[] = [[0.5, 0.06, 0.02], [0.2, -0.1, 0.46], [-0.34, 0.12, 0.36], [-0.46, -0.08, -0.16], [0.1, 0.02, -0.48]]
  const top: Vec = [-0.06, 0.4, -0.04]
  const low: Vec = [0.08, -0.34, 0.05]
  for (let i = 0; i < 5; i++) {
    const j = (i + 1) % 5
    tri(s, ring[j], ring[i], top, [0.1 * (i % 2), i === 1 ? 0.7 : 0.1, 0.05], 0)
    tri(s, ring[i], ring[j], low, [0.25, 0, 0.2], 0)
  }
  return finish(s, 20)
}

/**
 * The board of Stone Ride: 1.5 m wide, 2.1 m long, its top at y = 0 and its belly 0.36 m under it, turf round the
 * edges and bare trodden stone where the feet go.
 */
export function boardShape(): THREE.BufferGeometry {
  const s = soup()
  let f = box(-0.76, 0.76, -0.38, 0, -1.06, 1.06)
  f = cut(f, [1, 0, 0.62], [0.72, 0, 0.42], 'old')
  f = cut(f, [-1, 0, 0.72], [-0.7, 0, 0.44], 'old')
  f = cut(f, [1, 0, -0.55], [0.7, 0, -0.5], 'old')
  f = cut(f, [-1, 0, -0.45], [-0.72, 0, -0.45], 'old')
  // the underside runs up to thin edges, like a piece lifted out of a dish
  f = cut(f, [0.8, -1, 0.2], [0.58, -0.22, 0], 'soil')
  f = cut(f, [-0.8, -1, 0.1], [-0.58, -0.22, 0], 'soil')
  f = cut(f, [0.1, -1, 0.75], [0, -0.22, 0.78], 'soil')
  f = cut(f, [-0.1, -1, -0.7], [0, -0.22, -0.78], 'soil')
  const whole = f
  const top = f.filter((q) => q.skin === 'top')
  f = shatter(f, 77, 6, 0.6, -0.3, -0.05, 0.9)
  f = crackFaces(f, [0.2, 0, 1], [0, 0, 0.35])
  f = crackFaces(f, [-0.25, 0, 1], [0, 0, -0.4])
  rough(s, f, {
    seed: 14, grain: 0.025, chip: 0.1, clean: 0.4, crag: { edge: 0.42, depth: 0.06, ledge: 0, seed: 15 },
    soil: (p) => smooth(-0.1, -0.34, p[1]) * 0.9 + (p[1] > -0.05 ? smooth(0.45, 0.75, Math.hypot(p[0] * 0.95, p[2] * 0.7)) * 1.1 : 0),
  })
  // the meadow is still on it at the back corner and along one side, torn off where the feet go
  const mats: readonly (readonly [Vec, Vec])[] = [[[-0.75, 0, 1], [0.12, 0, -0.6]], [[1, 0, -0.45], [-0.42, 0, 0.3]], [[-1, 0, -0.9], [0.45, 0, 0.66]]]
  mats.forEach(([n, at], i) => {
    const [mat] = cut(top, n, at, 'top')
    if (mat) turf(s, mat.p, { seed: 81 + i, thick: 0.08, over: 0.045, drip: 0.13, blades: 32, tall: 0.14, on: whole, jag: 0.1 })
  })
  clods(s, 15, 5, 0.4, -0.34, 0.5, 0.11)
  return finish(s)
}

/** A clump of turf torn loose, `r` m from its middle to its edge: a cushion of grass on its own soil. */
function sod(s: Soup, x: number, y: number, z: number, r: number, thick: number, rnd: () => number, tilt: number): void {
  const N = 5
  const a0 = rnd() * Math.PI * 2
  const lean = rnd() * Math.PI * 2
  const pts: Vec[] = []
  for (let j = 0; j < N; j++) {
    const t = a0 - (j / N) * Math.PI * 2 + (rnd() - 0.5) * 0.5
    const k = r * (0.75 + rnd() * 0.5)
    pts.push([x + Math.cos(t) * k, y + Math.cos(t - lean) * k * tilt, z + Math.sin(t) * k])
  }
  turf(s, pts, { seed: Math.floor(rnd() * 1e6), thick, over: 0.02, drip: thick, blades: 7, tall: 0.12 + r * 0.6 })
}

/**
 * Torn ground: a low broken heap of earth about 1 m from the middle to its edge with bits of turf thrown on it. Lies
 * round the foot of whatever came up, and stays a while after it has gone. Many lie about at once: kept light.
 */
export function soilShape(): THREE.BufferGeometry {
  const s = soup()
  const rnd = mulberry(29)
  const N = 11
  const ring = (r: number, y: number, jr: number, jy: number): Vec[] => Array.from({ length: N }, (_, i): Vec => {
    const a = -(i / N) * Math.PI * 2 + (rnd() - 0.5) * 0.3
    const k = r * (1 + (rnd() - 0.5) * jr)
    return [Math.cos(a) * k, y + (rnd() - 0.5) * jy, Math.sin(a) * k]
  })
  const edge = ring(0.96, -0.06, 0.45, 0)
  const heap = ring(0.6, 0.15, 0.4, 0.14)
  const mid: Vec = [0, 0.03, 0]
  const put = (a: Vec, b: Vec, c: Vec): void => tri(s, a, b, c, [rnd() * 0.7, 0, 1.35 + rnd() * 0.5], 0)
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N
    put(edge[i], edge[j], heap[i])
    put(edge[j], heap[j], heap[i])
    put(heap[i], heap[j], mid)
  }
  // clods and sods lying on it
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rnd() * 0.8
    const d = 0.6 + rnd() * 0.3
    const x = Math.cos(a) * d
    const z = Math.sin(a) * d
    const k = 0.1 + rnd() * 0.08
    let f = box(x - k, x + k, 0, 0.06 + k * 1.3, z - k * 0.8, z + k * 0.8)
    for (let j = 0; j < 3; j++) {
      const t = a * 3 + (j / 3) * Math.PI * 2 + rnd()
      f = cut(f, [Math.cos(t), 0.55 + rnd() * 0.6, Math.sin(t)], [x + Math.cos(t) * k * 0.55, 0.05 + k * 0.7, z + Math.sin(t) * k * 0.55], 'soil')
    }
    rough(s, f.filter((q) => q.n[1] > -0.9), { seed: 60 + i, grain: k * 0.14, chip: k * 0.2, soil: () => 1.4 })
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.9 + rnd() * 0.6
    const d = 0.7 + rnd() * 0.2
    sod(s, Math.cos(a) * d, 0.05 + (0.96 - d) * 0.4, Math.sin(a) * d, 0.12 + rnd() * 0.06, 0.08, rnd, 0.35)
  }
  return finish(s, 30)
}

// ---- the jump pillar (pillar-visuals.ts) ----------------------------------------------------------------------------

/** What the pillar's shader needs on every corner: the stone's own colour, and how much of the field's paint is on it. */
function paint(geo: THREE.BufferGeometry, at: (p: Vec, up: number, i: number) => { stone: readonly [number, number, number]; ground: number }): THREE.BufferGeometry {
  const pos = geo.attributes.position
  const nor = geo.attributes.normal
  const color = new Float32Array(pos.count * 3)
  const ground = new Float32Array(pos.count)
  for (let i = 0; i < pos.count; i++) {
    const c = at([pos.getX(i), pos.getY(i), pos.getZ(i)], nor.getY(i), i)
    color.set(c.stone, i * 3)
    ground[i] = clamp(c.ground)
  }
  geo.setAttribute('color', new THREE.BufferAttribute(color, 3))
  geo.setAttribute('aGround', new THREE.BufferAttribute(ground, 1))
  geo.deleteAttribute('aTurf')
  return geo
}

/**
 * The column, its foot at y = 0 (pillar-look.ts `BEDS`): every bed is a block of its own with seven to nine hewn
 * sides, standing further out or in than the one under it, so there is a broken ledge at each; joints run up through
 * several beds at once and split their faces; splinters as tall as a man still cling to its sides.
 */
export function pillarShape(): THREE.BufferGeometry {
  const s = soup()
  const rnd = mulberry(501)
  // the joints: upright planes that the whole column has split along
  const joints = Array.from({ length: 5 }, (_, i): [Vec, Vec] => {
    const a = (i / 5) * Math.PI + rnd() * 0.5
    return [[Math.cos(a), (rnd() - 0.5) * 0.12, Math.sin(a)], [(rnd() - 0.5) * 0.7, 0, (rnd() - 0.5) * 0.7]]
  })
  BEDS.forEach((b, i) => {
    const r = b.r
    const x = (rnd() - 0.5) * 0.1
    const z = (rnd() - 0.5) * 0.1
    let f = box(x - r * 1.1, x + r * 1.1, b.y0 - (i ? 0.03 : 0), b.y1 + 0.03, z - r * 1.1, z + r * 1.1).map((q) => (q.skin === 'old' ? q : { ...q, skin: 'old' as Skin }))
    const sides = 7 + (i % 3)
    const turn = i * 0.37 + rnd() * 0.4
    for (let k = 0; k < sides; k++) {
      const a = turn + ((k + (rnd() - 0.5) * 0.5) / sides) * Math.PI * 2
      const d = r * (0.8 + rnd() * 0.22)
      f = cut(f, [Math.cos(a), (rnd() - 0.42) * 0.34, Math.sin(a)], [x + Math.cos(a) * d, (b.y0 + b.y1) / 2, z + Math.sin(a) * d], rnd() < 0.3 ? 'fresh' : 'old')
    }
    // corners broken off the ledge
    for (let k = 0; k < 2; k++) {
      const a = rnd() * Math.PI * 2
      f = cut(f, [Math.cos(a), 0.8 + rnd() * 0.7, Math.sin(a)], [x + Math.cos(a) * r * 0.82, b.y1 - 0.02, z + Math.sin(a) * r * 0.82], 'fresh')
    }
    // the head is torn, not sawn
    if (i === BEDS.length - 1) {
      f = cut(f, [0.24, 1, 0.1], [0, b.y1 - 0.06, 0], 'fresh')
      f = cut(f, [-0.3, 1, -0.16], [0, b.y1 - 0.05, 0], 'fresh')
    }
    for (const [n, at] of joints) f = crackFaces(f, n, at)
    rough(s, f, {
      seed: 611 + i * 7, grain: 0.028, chip: 0.11, clean: 0.55,
      crag: { edge: 0.33, depth: b.stone === 'shale' ? 0.07 : 0.1, ledge: b.stone === 'shale' ? 9 : 4.5, seed: 31 + i },
    })
  })
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rnd() * 0.7
    const y = 0.4 + rnd() * (PILLAR_LENGTH - 2.4)
    const h = 0.9 + rnd() * 1
    const d = bedAt(y + h / 2).r * 0.9
    const w = 0.14 + rnd() * 0.1
    const cx = Math.cos(a) * d
    const cz = Math.sin(a) * d
    let f = box(cx - w, cx + w, y, y + h, cz - w, cz + w)
    for (let k = 0; k < 5; k++) {
      const t = a + (k / 5) * Math.PI * 2 + rnd() * 0.5
      f = cut(f, [Math.cos(t), (rnd() - 0.3) * 0.3, Math.sin(t)], [cx + Math.cos(t) * w * 0.7, y + h / 2, cz + Math.sin(t) * w * 0.7], k % 2 ? 'fresh' : 'old')
    }
    // a keen head, a foot broken off slanting
    f = cut(f, [Math.cos(a) * 1.6, 1, Math.sin(a) * 1.6], [cx, y + h * 0.88, cz], 'fresh')
    f = cut(f, [Math.cos(a) * 1.4, -1, Math.sin(a) * 1.4], [cx, y + h * 0.1, cz], 'fresh')
    rough(s, f, { seed: 701 + i, grain: 0.02, chip: 0.05, clean: 0.6, crag: { edge: 0.26, depth: 0.05, ledge: 5, seed: 71 + i } })
  }
  const geo = finish(s, 22)
  return paint(geo, (p) => {
    // the bed's line wanders a little round the column
    const wave = (noise3(p[0] * 2.2, 3, p[2] * 2.2, 8) - 0.5) * 0.09
    const c = STONES[bedAt(p[1] + wave).stone]
    const k = 0.86 + noise3(p[0] * 3, p[1] * 5, p[2] * 3, 5) * 0.3
    return { stone: [c[0] * k, c[1] * k, c[2] * k], ground: 0 }
  })
}

/**
 * The torn ground round its foot, about 2 m from the middle to the rim, y = 0 the field: plates of cracked crust
 * thrown up and outward with the field still on them, the heap of soil under them, boulders shouldered aside.
 */
export function collarShape(): THREE.BufferGeometry {
  const s = soup()
  const rnd = mulberry(907)
  const marks: { x: number; z: number; r: number; crust: boolean }[] = []
  // soil: a broken bank between the column and the plates
  const N = 18
  const ring = (r: number, y: number, jy: number): Vec[] => Array.from({ length: N }, (_, i): Vec => {
    const a = -(i / N) * Math.PI * 2 + (rnd() - 0.5) * 0.2
    const k = r * (0.86 + rnd() * 0.28)
    return [Math.cos(a) * k, y + (rnd() - 0.5) * jy, Math.sin(a) * k]
  })
  const rings = [ring(2.05, -0.05, 0), ring(1.55, 0.12, 0.14), ring(1.12, 0.36, 0.2), ring(0.72, 0.22, 0.1)]
  for (let k = 0; k < 3; k++) for (let i = 0; i < N; i++) {
    const j = (i + 1) % N
    const e: Vec = [rnd() * 0.6, 0, 1.2 + rnd() * 0.5]
    tri(s, rings[k][i], rings[k][j], rings[k + 1][i], e, 0)
    tri(s, rings[k][j], rings[k + 1][j], rings[k + 1][i], [rnd() * 0.6, 0, 1.2 + rnd() * 0.5], 0)
  }
  const soilEnd = s.pos.length / 3
  // crust: wedges like cake, each hinged at the rim and heaved up at the hole
  const plates = 9
  for (let i = 0; i < plates; i++) {
    const a = (i / plates) * Math.PI * 2 + rnd() * 0.25
    const wide = ((Math.PI * 2) / plates) * (0.62 + rnd() * 0.24)
    const inner = 0.95 + rnd() * 0.15
    const outer = 1.65 + rnd() * 0.5
    const thick = 0.13 + rnd() * 0.08
    let f = box(-0.7, 0.7, -thick, 0, inner, outer)
    const h = wide / 2
    f = cut(f, [Math.cos(h), 0.1, -Math.sin(h)], [0, 0, 0], 'soil')
    f = cut(f, [-Math.cos(h), 0.1, -Math.sin(h)], [0, 0, 0], 'soil')
    f = cut(f, [(rnd() - 0.5) * 1.2, 0, 1], [0, 0, outer - 0.12], 'soil')
    f = cut(f, [(rnd() - 0.5) * 1.4, 0, -1], [0, 0, inner + 0.08], 'soil')
    f = crackFaces(f, [1, 0, (rnd() - 0.5) * 0.8], [0, 0, 0])
    f = crackFaces(f, [(rnd() - 0.5) * 0.9, 0, 1], [0, 0, (inner + outer) / 2])
    const from = s.pos.length
    rough(s, f, { seed: 920 + i, grain: 0.02, chip: 0.05, soil: (p) => (p[1] > -0.04 ? 0.5 : 1.4), crag: { edge: 0.34, depth: 0.035, ledge: 0, seed: 40 + i } })
    // up on its hinge and turned to its place
    const tip = 0.35 + rnd() * 0.42
    const roll = (rnd() - 0.5) * 0.3
    for (let v = from; v < s.pos.length; v += 3) {
      const x = s.pos[v]
      const y = s.pos[v + 1] + x * roll
      const z = s.pos[v + 2] - outer
      const y2 = y * Math.cos(tip) - z * Math.sin(tip)
      const z2 = y * Math.sin(tip) + z * Math.cos(tip) + outer
      s.pos[v] = x * Math.cos(a) + z2 * Math.sin(a)
      s.pos[v + 1] = y2 + 0.02
      s.pos[v + 2] = z2 * Math.cos(a) - x * Math.sin(a)
    }
  }
  const crustEnd = s.pos.length / 3
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rnd() * 0.5
    const big = i % 3 === 0
    const k = big ? 0.27 + rnd() * 0.14 : 0.1 + rnd() * 0.1
    const d = big ? 1.1 + rnd() * 0.35 : 1.3 + rnd() * 0.85
    const x = Math.cos(a) * d
    const z = Math.sin(a) * d
    const y = big ? 0.24 + rnd() * 0.12 : 0.08 + (d < 1.7 ? 0.1 : 0)
    let f = box(x - k, x + k, y - k * 0.9, y + k * 0.9, z - k, z + k)
    for (let j = 0; j < (big ? 9 : 6); j++) {
      const t = rnd() * Math.PI * 2
      const up = rnd() * 2 - 0.9
      const m = unit(Math.cos(t), up, Math.sin(t))
      const e = k * (0.7 + rnd() * 0.24)
      f = cut(f, m, [x + m[0] * e, y + m[1] * e, z + m[2] * e], rnd() < 0.35 ? 'fresh' : 'old')
    }
    rough(s, f, { seed: 960 + i, grain: k * 0.08, chip: k * 0.2, clean: 0.45, soil: (p) => smooth(y, y - k, p[1]) * 0.9, crag: { edge: k * 0.8, depth: k * 0.16, ledge: 5, seed: 50 + i } })
    marks.push({ x, z, r: k * 1.2, crust: false })
  }
  // (facing and colour are worked out per corner: which part it is in goes along in the turf's place)
  for (let i = 0; i < s.turf.length; i++) s.turf[i] = i < soilEnd ? 0.25 : i < crustEnd ? 0.5 : 0.75
  const geo = finish(s, 26)
  const part = Float32Array.from(geo.attributes.aTurf.array as Float32Array)
  const kinds = ['grey', 'sand', 'rust', 'shale'] as const
  return paint(geo, (p, up, i) => {
    const n = noise3(p[0] * 2.4, p[1] * 2, p[2] * 2.4, 17)
    if (part[i] > 0.6) {
      // a boulder: of the same beds as the column
      const m = marks.findIndex((q) => Math.hypot(q.x - p[0], q.z - p[2]) < q.r)
      const c = STONES[kinds[(m < 0 ? 0 : m) % 4]]
      return { stone: [c[0] * 0.9, c[1] * 0.9, c[2] * 0.9], ground: smooth(0.12, -0.05, p[1]) * 0.7 }
    }
    const rim = smooth(1.45, 2, Math.hypot(p[0], p[2]))
    if (part[i] > 0.4) return { stone: [1.05, 0.92, 0.74], ground: up > 0.45 ? 0.7 + n * 0.3 : rim * 0.6 }
    return { stone: [1, 0.86, 0.68], ground: rim * (0.6 + n * 0.5) + 0.12 }
  })
}

/** The slab that carries Earth's ride (Stone Ride's board), in the pillar's colours: the turf on it is the field's own. */
export function pillarBoardShape(): THREE.BufferGeometry {
  const geo = boardShape()
  const grass = Float32Array.from(geo.attributes.aTurf.array as Float32Array)
  return paint(geo, (p, _, i) => {
    const c = STONES[p[1] > -0.1 ? 'sand' : p[1] > -0.2 ? 'shale' : 'grey']
    return { stone: c, ground: grass[i] > 0 ? 0.55 + grass[i] * 0.45 : 0 }
  })
}

/** Triangles in a shape (the test hook). */
export const triangles = (g: THREE.BufferGeometry): number => g.attributes.position.count / 3

// ---- the look -----------------------------------------------------------------------------------------------------

/**
 * Where a stone cracks: straight runs with sharp turns that branch and thin out, as rock splits. Red is how early a
 * spot opens (brightest in the middle of the oldest cracks, falling to their sides): the shader opens whatever is
 * brighter than a line that falls as the stone is hurt, so cracks widen and spread by themselves. Green is the same
 * picture moved down a little: where it shows beside a crack is the lower lip, which catches the light.
 */
function crackMap(): THREE.CanvasTexture {
  const N = 256
  const c = document.createElement('canvas')
  c.width = c.height = N
  const g = c.getContext('2d') as CanvasRenderingContext2D
  const rnd = mulberry(77)
  const lines: { x0: number; y0: number; x1: number; y1: number; v: number; w: number }[] = []
  const grow = (x: number, y: number, a: number, len: number, v: number, w: number, depth: number): void => {
    let run = 0
    let turn = rnd() < 0.5 ? 1 : -1
    while (run < len) {
      const d = 12 + rnd() * 24
      const thin = 1 - 0.65 * (run / len)
      const x1 = x + Math.cos(a) * d
      const y1 = y + Math.sin(a) * d
      lines.push({ x0: x, y0: y, x1, y1, v: v * (0.86 + 0.14 * thin), w: w * thin })
      x = x1
      y = y1
      run += d
      if (depth > 0 && rnd() < 0.36) grow(x, y, a - turn * (0.7 + rnd() * 0.6), len * (0.3 + rnd() * 0.35), v * 0.76, w * 0.62, depth - 1)
      // one way, then back the other: a crack runs on across the stone, it does not curl
      a += turn * (0.3 + rnd() * 0.65)
      turn = -turn
    }
  }
  const starts = [[0.2, 0.3], [0.7, 0.75], [0.62, 0.18], [0.1, 0.8]]
  starts.forEach(([x, y], i) => {
    const a = rnd() * Math.PI * 2
    const arms = i < 2 ? 3 : 2
    for (let k = 0; k < arms; k++) grow(x * N, y * N, a + (k / arms) * Math.PI * 2 + (rnd() - 0.5) * 0.7, 70 + rnd() * 80, i < 2 ? 1 : 0.8, 1, 2)
  })
  // from wide and dark to thin and bright: a slope down to either side of each line
  g.globalCompositeOperation = 'lighten'
  g.lineCap = 'round'
  const PASSES = 6
  for (let s = 0; s < PASSES; s++) {
    const u = s / (PASSES - 1)
    for (const [dy, red] of [[0, true], [4, false]] as const) {
      for (const l of lines) {
        const v = Math.round(255 * l.v * (0.3 + 0.7 * u))
        g.strokeStyle = red ? `rgb(${v},0,0)` : `rgb(0,${v},0)`
        g.lineWidth = Math.max(0.9, l.w * (7.5 - 6.2 * u))
        // the picture repeats: what runs off one side comes back on the other
        for (let i = 0; i < 9; i++) {
          const ox = (i % 3) * N - N
          const oy = Math.floor(i / 3) * N - N
          if (Math.max(l.x0, l.x1) + ox < -9 || Math.min(l.x0, l.x1) + ox > N + 9 || Math.max(l.y0, l.y1) + oy < -9 || Math.min(l.y0, l.y1) + oy > N + 9) continue
          g.beginPath()
          g.moveTo(l.x0 + ox, l.y0 + oy + dy)
          g.lineTo(l.x1 + ox, l.y1 + oy + dy)
          g.stroke()
        }
      }
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 2
  return t
}

const g3 = (v: number): string => v.toFixed(3)

export interface StoneLook {
  mat: THREE.MeshStandardMaterial
  /** the meadow's grass here (linear) */
  turf: { value: THREE.Color }
}

/**
 * The one material of every stone here: the game's scanned rock (the same shading as `patchRock`: hollows, fresh
 * faces, soil) plus grass, cracks that open with damage, and a shift of the grain so no two copies of a shape match.
 * Per copy, `iStone`: x how cracked (0..1), y its own shift, z 1 = the turf is on it, w extra soil (1 = a clod of
 * earth) or, below 0, dark basalt (-1).
 */
export function stoneLook(): StoneLook {
  const mat = rockMaterial().clone()
  mat.normalScale.set(2.1, 2.1)
  mat.color.setRGB(0.56, 0.535, 0.49) // paler than the game's boulders: it has not lain in the weather
  const turf = { value: new THREE.Color(0.15, 0.185, 0.042) }
  const cracks = { value: crackMap() }
  const L = ROCK_LOOK
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTurf = turf
    sh.uniforms.uCracks = cracks
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aRock;
        attribute float aTurf;
        attribute vec4 iStone;
        varying vec3 vRock;
        varying vec3 vRockP;
        varying vec3 vRockN;
        varying vec3 vStone;
        varying float vDry;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vRock = vec3(aRock.xy, aRock.z + max(0.0, iStone.w) * 1.6);
        // the grain keeps its size however a copy is stretched
        vRockP = position * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)) + iStone.y * vec3(3.1, 1.7, 2.3);
        vRockN = normal;
        vStone = vec3(iStone.x, aTurf, max(0.0, -iStone.w));
        vDry = max(0.0, iStone.w) * 0.8; // loose clods dry in the sun: paler than soil caked on stone
        // turf that has fallen off folds away to nothing
        if (aTurf > 0.0 && iStone.z < 0.5) transformed = vec3(0.0);`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uTurf;
        uniform sampler2D uCracks;
        ${STONE_PARS}
        varying vec3 vRock;
        varying vec3 vRockP;
        varying vec3 vRockN;
        varying vec3 vStone;
        varying float vDry;`)
      .replace('#include <map_fragment>', `
        vec3 rw = pow(abs(vRockN) + 1e-3, vec3(4.0));
        rw /= rw.x + rw.y + rw.z;
        vec3 rp = vRockP * ${g3(L.triScale)};
        vec4 rc = texture2D(map, rp.zy) * rw.x + texture2D(map, rp.xz + 0.37) * rw.y + texture2D(map, rp.xy + 0.71) * rw.z;
        float lum = dot(rc.rgb, vec3(0.333));
        // (the scan is a warm sandstone: most of that goes, so the soil on it stands out)
        diffuseColor.rgb *= mix(rc.rgb, vec3(lum) * vec3(1.03, 1.0, 0.94), 0.6);
        // the same scan far larger: broad stains and hollows that still read across the field, where the grain is lost
        vec3 rq = vRockP * 0.21 + 0.13;
        float wide = dot(texture2D(map, rq.zy, 1.5).rgb * rw.x + texture2D(map, rq.xz).rgb * rw.y + texture2D(map, rq.xy, 1.5).rgb * rw.z, vec3(0.333));
        diffuseColor.rgb *= clamp(0.42 + wide * 1.55, 0.55, 1.4);
        // its own dark grain bites, its light grain stands out
        diffuseColor.rgb *= mix(0.62, 1.22, smoothstep(0.18, 0.62, lum));
        // the beds it was laid down in, its fractures and quartz (stone-shade.ts); basalt has no beds to speak of
        float ebNear = ebStoneNear(vRockP);
        vec4 ebSt = ebStone(vRockP, vRockN, lum) * vec4(1.0, 1.0 - 0.55 * vStone.z, 1.0, 1.0 - 0.6 * vStone.z);
        diffuseColor.rgb *= 1.0 + ${g3(STONE_SHADE.bedTone)} * ebSt.w;
        diffuseColor.rgb *= 1.0 - 0.72 * ebSt.z * ebNear;
        // iron has bled out along some of the beds; others are cold and grey
        diffuseColor.rgb *= mix(vec3(0.86, 0.93, 1.0), vec3(1.36, 0.98, 0.66), smoothstep(-0.2, 0.9, ebSt.w + (wide - 0.35) * 1.6));
        float tone = sin(dot(vRockP, vec3(2.1, 3.7, 1.3))) * sin(dot(vRockP, vec3(-3.1, 1.9, 2.7)) + 1.3);
        diffuseColor.rgb *= 1.0 + ${g3(L.toneSwing)} * tone * vec3(1.0, 0.94, 0.86);
        diffuseColor.rgb *= 1.0 - ${g3(L.hollowDark)} * vRock.x;
        // a fresh split: paler and greyer than the weathered outside
        float fresh = clamp(vRock.y, 0.0, 1.25);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.36))) * vec3(1.02, 1.0, 0.95), 0.4 * fresh) * (1.0 + 0.42 * fresh);
        // basalt: charcoal, rusty where water has stood on it, paler where a tip has broken off
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.056, 0.053, 0.052), vec3(0.1, 0.066, 0.043), smoothstep(0.35, 0.7, wide)) * (0.3 + lum * 2.4) * (1.0 + 0.4 * tone) * (1.0 + 2.2 * fresh) * (1.0 - 0.45 * vRock.x) * (1.0 - 0.5 * ebSt.z * ebNear), vStone.z);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.4, 0.385, 0.35), ebSt.y * 0.55 * ebNear);`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // soil: patchy where it is thin, solid earth where it is thick
        float soil = clamp(vRock.z * (1.3 - lum * 1.7) + max(0.0, vRock.z - 1.0) * 1.2, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${L.soil.map(g3).join(', ')}) * (0.35 + lum * 2.0) * (1.0 - 0.45 * vRock.x) * (1.0 + vDry), soil);
        // cracks: a dark split that widens as the stone is hurt, its lower lip catching the light
        vec2 cu = rw.z > max(rw.x, rw.y) ? vRockP.xy : (rw.x > rw.y ? vRockP.zy : vRockP.xz);
        vec2 ck = texture2D(uCracks, cu * 0.46).rg;
        float th = 1.0 - vStone.x * 0.7;
        float hurt = step(0.01, vStone.x);
        float open = smoothstep(th - 0.03, th + 0.05, ck.x) * hurt;
        float lip = smoothstep(th - 0.1, th + 0.1, ck.y) * (1.0 - open) * hurt;
        diffuseColor.rgb = diffuseColor.rgb * (1.0 + 0.45 * lip) * (1.0 - 0.84 * open);
        // how much bare stone there is to see here (no soil, no turf)
        float ebBare = (1.0 - soil) * (1.0 - step(0.001, vStone.y));
        if (vStone.y > 0.0) {
          // grass: tufts lighter and darker, so a mat of it is not one flat green
          float tuft = sin(vRockP.x * 57.0 + 3.0 * sin(vRockP.z * 19.0)) * sin(vRockP.z * 43.0 + 2.0 * sin(vRockP.x * 27.0));
          diffuseColor.rgb = uTurf * (vStone.y * vStone.y * 2.15) * (0.72 + 0.8 * lum) * (1.0 + 0.24 * tuft);
        }`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        // two faces turned against each other meet in a facing of no length: lit, that is no colour at all, and the
        // bloom makes a white-hot square of it. The gloss reads the smooth facing as well, so both are put right
        vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        if (!(dot(normal, normal) > 0.25)) normal = up;
        if (!(dot(nonPerturbedNormal, nonPerturbedNormal) > 0.25)) nonPerturbedNormal = up;`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        // dull stone never outshines the sun on snow, and is never without a colour
        gl_FragColor.rgb = gl_FragColor.r + gl_FragColor.g + gl_FragColor.b < 12.0 ? gl_FragColor.rgb : diffuseColor.rgb;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        // worn and damp in some places, open and dry in others
        roughnessFactor = clamp(roughnessFactor * (0.74 + 0.5 * smoothstep(0.2, 0.6, lum * 0.6 + wide * 0.4)), 0.05, 1.0);
        roughnessFactor = mix(roughnessFactor, ${g3(STONE_SHADE.quartz)}, ebSt.y * ebNear * ebBare);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (!(dot(normal, normal) > 0.25)) normal = up;
        // the relief of beds, fractures and grain, and the damage cracks sunk into it
        normal = ebTilt(normal, -vViewPosition, (ebSt.x * (0.35 + 0.65 * ebBare) - 0.014 * open) * ebNear);
        // grass lets the sun through: a sod is as bright as the meadow round it, whichever way its blades face
        if (vStone.y > 0.0) normal = normalize(mix(normal, up, 0.8));`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        // broken stone is dull: the sky it would mirror turns its dark side blue, black basalt most of all
        material.specularColor *= mix(0.55, 0.25, vStone.z);
        material.specularF90 = mix(0.6, 0.25, vStone.z);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // A caster mostly looks toward the sun, so it is a stone's dark side the player sees. The sky alone would
        // light that side blue and flat, like ice. A bright meadow throws light back at it as well: warm, and from
        // the side away from the sun, so its split faces still tell apart.
        if (vStone.y <= 0.0) {
          vec3 fill = reflectedLight.indirectDiffuse / max(material.diffuseColor, vec3(1e-4));
          fill = dot(fill, vec3(0.2126, 0.7152, 0.0722)) * vec3(1.14, 1.11, 1.05);
          #if NUM_DIR_LIGHTS > 0
            vec3 toSun = directionalLights[0].direction;
            vec3 back = normalize(up * (dot(toSun, up) + 0.3) - toSun);
            fill += directionalLights[0].color * RECIPROCAL_PI * vec3(1.02, 1.0, 0.93) * 0.13 * max(0.0, dot(normal, back));
          #endif
          reflectedLight.indirectDiffuse = material.diffuseColor * fill;
        }
        ${stoneMineral('ebSt.y', 'vRockP', 'ebNear * ebBare')}`)
  }
  mat.customProgramCacheKey = () => 'eb-bend-stone'
  // a wall between the camera and the player is a ghost where they stand behind it, like the world's own walls
  addSeeThrough(mat)
  return { mat, turf }
}
