// What each surface looks like, point by point: colour, height in metres, roughness, metalness and glow.
// Pure: no DOM and no three.js, so a test can read the very pixels the game draws.
import { clamp } from '../../core/index.ts'
import { Noise, smooth, type CellHit } from './noise.ts'
import { SURFACE_IDS, SURFACE_TILE, type CityThemePreset, type SurfaceId } from './types.ts'

/** One point of a surface. Colour is sRGB 0..1, height metres, the rest 0..1. */
interface Point {
  r: number
  g: number
  b: number
  h: number
  rough: number
  metal: number
  glow: number
}

type Painter = (u: number, v: number, p: Point) => void
type Rgb = readonly [number, number, number]

const rgb = (hex: number): Rgb => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]

/** Move the point's colour toward `c`. */
function toward(p: Point, c: Rgb, k: number): void {
  p.r += (c[0] - p.r) * k
  p.g += (c[1] - p.g) * k
  p.b += (c[2] - p.b) * k
}

function shade(p: Point, k: number): void {
  p.r *= k
  p.g *= k
  p.b *= k
}

function between(p: Point, a: Rgb, b: Rgb, k: number): void {
  p.r = a[0] + (b[0] - a[0]) * k
  p.g = a[1] + (b[1] - a[1]) * k
  p.b = a[2] + (b[2] - a[2]) * k
}

/** Moss, soot or salt: thickest in joints (`hollow` 1), in patches over the faces. */
function grow(n: Noise, u: number, v: number, p: Point, c: Rgb, amount: number, hollow: number): void {
  if (amount <= 0) return
  const patch = n.fbm(u, v, 4, 4, 5, 40)
  const k = smooth(0.72, 0.92, patch * 0.75 + hollow * 0.32 + amount * 0.24)
  if (k <= 0) return
  const fuzz = n.at(u, v, 128, 128, 47)
  const light = 0.7 + 0.6 * fuzz
  toward(p, [c[0] * light, c[1] * light, c[2] * light], k * 0.88)
  p.h += k * fuzz * 0.004
  p.rough += (0.96 - p.rough) * k
}

/** Lines that split a repeat into `count` uneven parts, first 0, last 1. */
function splits(n: Noise, count: number, uneven: number, row: number, k: number): number[] {
  const w: number[] = []
  let total = 0
  for (let i = 0; i < count; i++) {
    const part = 1 + (n.cell(i, row, k) - 0.5) * uneven
    w.push(part)
    total += part
  }
  const at = [0]
  let sum = 0
  for (const part of w) at.push((sum += part / total))
  at[count] = 1
  return at
}

/** Squared blocks in courses; used by the walls and by paving setts. */
function coursed(n: Noise, size: number, courses: number, blocks: number, uneven: number, radius: number) {
  const rows = splits(n, courses, uneven, 0, 60)
  const cols = rows.slice(0, courses).map((_, r) => splits(n, blocks, uneven * 1.1, r, 61))
  const shift = cols.map((_, r) => ((r % 2) * 0.5 + (n.cell(r, 3, 62) - 0.5) * 0.35 * uneven) / blocks)
  return (u: number, v: number, out: CellHit): void => {
    v -= Math.floor(v)
    let r = 0
    while (r < courses - 1 && v >= rows[r + 1]) r++
    let x = u + shift[r]
    x -= Math.floor(x)
    const line = cols[r]
    let c = 0
    while (c < blocks - 1 && x >= line[c + 1]) c++
    const ex = Math.min(x - line[c], line[c + 1] - x) * size
    const ey = Math.min(v - rows[r], rows[r + 1] - v) * size
    out.i = c
    out.j = r
    out.edge = ex < radius && ey < radius ? radius - Math.hypot(radius - ex, radius - ey) : Math.min(ex, ey)
    out.dx = (x - (line[c] + line[c + 1]) / 2) * size
    out.dy = (v - (rows[r] + rows[r + 1]) / 2) * size
  }
}

function masonry(t: CityThemePreset, n: Noise, wear: number): Painter {
  const L = t.masonryLook
  const size = SURFACE_TILE.masonry
  const [stone, alt, mortar, growth] = [t.palette.stone, t.palette.stoneAlt, t.palette.mortar, t.palette.growth].map(rgb)
  const find = coursed(n, size, L.courses, L.blocks, L.irregular, L.bevel * 1.6)
  const hit: CellHit = { i: 0, j: 0, edge: 0, dx: 0, dy: 0 }
  const warp = (0.004 + 0.016 * L.irregular) / size
  return (u, v, p) => {
    const wu = (n.fbm(u, v, 12, 12, 3, 1) - 0.5) * 2 * warp
    const wv = (n.fbm(u, v, 12, 12, 3, 2) - 0.5) * 2 * warp
    find(u + wu, v + wv, hit)
    const { i, j } = hit
    // Chipped arrises: the edge is eaten back here and there, more with the years.
    const chip = smooth(0.62, 0.85, n.fbm(u, v, 16, 16, 3, 5)) * L.bevel * 0.9 * wear * (0.4 + L.irregular)
    const edge = hit.edge - chip
    const face = smooth(L.joint, L.joint + L.bevel, edge)
    const isStone = smooth(L.joint * 0.7, L.joint * 1.3, edge)
    const coarse = n.fbm(u, v, 8, 8, 5, 8)
    const grit = n.at(u, v, 170, 170, 9)
    const speck = n.at(u, v, 240, 240, 10)
    between(p, stone, alt, clamp(n.cell(i, j, 11) * 0.75 + (coarse - 0.5) * 0.9, 0, 1))
    shade(p, 0.86 + 0.24 * n.cell(i, j, 12))
    // The grain of the stone: light and dark crystals, finer on polished faces.
    shade(p, 1 + (speck - 0.5) * 0.34 * (0.35 + L.pitting * 0.65) + (coarse - 0.5) * 0.22)
    const tilt = ((n.cell(i, j, 13) - 0.5) * hit.dx + (n.cell(i, j, 14) - 0.5) * hit.dy) * 0.05 * L.irregular
    const pit = smooth(0.66, 0.82, n.fbm(u, v, 40, 40, 2, 15)) * L.pitting
    p.h = face * L.relief * (0.72 + 0.4 * n.cell(i, j, 16)) + tilt * face
    p.h += ((coarse - 0.5) * 0.014 + (grit - 0.5) * 0.0035) * (0.2 + 0.8 * L.pitting) - pit * 0.005 * isStone
    shade(p, 1 - pit * 0.3)
    p.rough = L.rough + (coarse - 0.5) * 0.12 + pit * 0.1
    if (L.veins > 0) {
      const turn = n.cell(i, j, 17) * 0.5
      const a = Math.abs(n.fbm(u + turn, v + turn, 5, 5, 5, 18) - 0.5)
      const b = Math.abs(n.fbm(u + turn, v, 9, 7, 4, 19) - 0.5)
      const vein = Math.max(1 - smooth(0, 0.035, a), 0.55 * (1 - smooth(0, 0.02, b))) * L.veins
      toward(p, [alt[0] * 0.55, alt[1] * 0.6, alt[2] * 0.66], vein * 0.6)
    }
    // Dressed edges catch the light where the weather has rubbed them clean.
    shade(p, 1 + 0.14 * smooth(L.joint, L.joint + L.bevel * 0.6, edge) * (1 - smooth(L.joint + L.bevel * 0.6, L.joint + L.bevel * 2, edge)))
    if (isStone < 1) {
      const k = 1 - isStone
      const m = 0.8 + 0.4 * grit
      toward(p, [mortar[0] * m, mortar[1] * m, mortar[2] * m], k)
      p.rough += (0.97 - p.rough) * k
      p.h += (grit - 0.5) * 0.004 * k
    }
    const streak = smooth(0.52, 0.85, n.fbm(u, v, 22, 2, 3, 20)) * smooth(0.3, 0.7, n.at(u, v, 3, 3, 23))
    shade(p, 1 - 0.32 * streak * L.streaks * Math.min(1.4, wear))
    grow(n, u, v, p, growth, L.growth * wear, 1 - face)
  }
}

function basalt(t: CityThemePreset, n: Noise, wear: number): Painter {
  const L = t.basaltLook
  const size = SURFACE_TILE.basalt
  const [dark, alt, growth] = [t.palette.basalt, t.palette.basaltAlt, t.palette.growth].map(rgb)
  const hit: CellHit = { i: 0, j: 0, edge: 0, dx: 0, dy: 0 }
  return (u, v, p) => {
    const wu = (n.fbm(u, v, 9, 9, 3, 1) - 0.5) * 0.018
    const wv = (n.fbm(u, v, 9, 9, 3, 2) - 0.5) * 0.018
    n.stones(u + wu, v + wv, L.cells, L.cells, size, 0.8, false, hit)
    const { i, j } = hit
    const face = smooth(0.004, 0.032, hit.edge)
    const coarse = n.fbm(u, v, 10, 10, 5, 3)
    // Split faces: each stone breaks in its own few planes, glassy where the break is fresh.
    const a1 = n.cell(i, j, 4) * Math.PI * 2
    const plane = Math.abs(((hit.dx * Math.cos(a1) + hit.dy * Math.sin(a1)) * 5 + coarse * 1.4) % 1)
    const fresh = smooth(0.35, 0.65, n.cell(i, j, 5) * 0.6 + n.fbm(u, v, 14, 14, 3, 6) * 0.6)
    const bubble = smooth(0.7, 0.84, n.fbm(u, v, 60, 60, 2, 9)) * (1 - fresh * L.gloss)
    const grit = n.at(u, v, 200, 200, 10)
    between(p, dark, alt, clamp(n.cell(i, j, 7) * 0.7 + (coarse - 0.5) * 0.8, 0, 1))
    shade(p, 0.88 + 0.24 * n.cell(i, j, 8) + (grit - 0.5) * 0.22)
    shade(p, 1 - bubble * 0.35)
    p.h = face * (0.017 + 0.012 * n.cell(i, j, 11)) + plane * 0.008 * face + (coarse - 0.5) * 0.012
    p.h += (grit - 0.5) * 0.0025 * (1 - fresh * L.gloss) - bubble * 0.005
    p.rough = 0.88 - 0.62 * L.gloss * fresh * face + (coarse - 0.5) * 0.1
    if (face < 1) shade(p, 0.7 + 0.3 * face)
    if (L.ember > 0) {
      const live = smooth(0.5, 0.68, n.fbm(u, v, 3, 3, 4, 12)) * L.ember
      const seam = 1 - smooth(0.003, 0.016, hit.edge)
      p.glow = clamp(live * (seam * 0.85 + 0.1 * (1 - smooth(0.01, 0.07, hit.edge))) * (0.55 + 0.6 * n.at(u, v, 48, 48, 13)), 0, 1)
    }
    grow(n, u, v, p, growth, L.growth * wear, (1 - face) * (p.glow > 0 ? 0 : 1))
  }
}

function timber(t: CityThemePreset, n: Noise, wear: number): Painter {
  const L = t.timberLook
  const size = SURFACE_TILE.timber
  const [wood, dark] = [t.palette.timber, t.palette.timberDark].map(rgb)
  const wide = splits(n, L.boards, 0.5, 0, 60)
  const knots = wide.slice(0, L.boards).map((_, b) => ({ v: n.cell(b, 1, 30), x: 0.3 + 0.4 * n.cell(b, 2, 30), r: 0.012 + 0.012 * n.cell(b, 3, 30) }))
  return (u, v, p) => {
    u -= Math.floor(u)
    let b = 0
    while (b < L.boards - 1 && u >= wide[b + 1]) b++
    const width = wide[b + 1] - wide[b]
    const edge = Math.min(u - wide[b], wide[b + 1] - u) * size
    // The grain flows round the board's knot.
    const knot = knots[b]
    let kv = v - knot.v
    kv -= Math.round(kv)
    const kx = (u - wide[b] - knot.x * width) * size
    const kd = Math.hypot(kx, kv * size * 0.55)
    const push = Math.exp(-(kd * kd) / (knot.r * knot.r * 9))
    const wander = (n.fbm(u, v, 5, 2, 3, 3 + b * 3) - 0.5) * 0.05
    const across = (u - wide[b]) * size + wander + Math.sign(kx) * push * 0.022
    const heart = (0.2 + 0.6 * n.cell(b, 4, 31)) * width * size
    const rings = Math.abs(across - heart) * (70 + 50 * n.cell(b, 5, 31))
    const ring = kd < knot.r ? kd * 520 : rings
    const late = Math.pow(ring - Math.floor(ring), 2.2)
    const fibre = n.at(u, v, 220, 8, 5)
    const fine = n.at(u, v, 128, 24, 6)
    between(p, wood, dark, clamp(late * 0.5 + (n.cell(b, 0, 32) - 0.35) * 0.4 + (fibre - 0.5) * 0.3, 0, 1))
    const silver = L.silver * Math.min(1.25, 0.7 + 0.3 * wear) * (0.65 + 0.5 * n.fbm(u, v, 6, 2, 3, 7))
    const grey = (p.r + p.g + p.b) / 3
    toward(p, [grey * 1.16, grey * 1.14, grey * 1.08], clamp(silver, 0, 0.92))
    if (kd < knot.r * 1.25) toward(p, [dark[0] * 0.7, dark[1] * 0.7, dark[2] * 0.7], 0.75 * (1 - smooth(knot.r * 0.8, knot.r * 1.25, kd)))
    // Splits along the grain.
    const split = smooth(0.77, 0.86, n.fbm(u, v, 60, 2, 2, 8)) * L.grain * Math.min(1.2, wear)
    const board = smooth(0.002, 0.012, edge)
    shade(p, (1 - 0.6 * split) * (0.4 + 0.6 * board))
    p.h = board * 0.009 + (1 - late) * 0.0014 * L.grain + (fibre - 0.5) * 0.0018 * L.grain + (fine - 0.5) * 0.0008 - split * 0.006
    p.h += (n.cell(b, 6, 31) - 0.5) * 0.004 + (n.fbm(u, v, 6, 3, 2, 9) - 0.5) * 0.005
    p.rough = clamp(L.rough + late * 0.08 + split * 0.15 + (fine - 0.5) * 0.12, 0, 1)
  }
}

function roofTile(t: CityThemePreset, n: Noise, wear: number): Painter {
  const L = t.roofLook
  const size = SURFACE_TILE.roofTile
  const [roof, alt, growth] = [t.palette.roof, t.palette.roofAlt, t.palette.growth].map(rgb)
  const w = size / L.cols
  const len = size / L.rows
  return (u, v, p) => {
    let i: number
    let j: number
    /** 0 at the tile's lower lip, rising up the slope; below 0 is the tile underneath. */
    let along: number
    let shape: number
    let gap: number
    const y = v * L.rows
    if (L.shape === 'barrel') {
      j = Math.floor(y)
      const wob = (n.cell(0, ((j % L.rows) + L.rows) % L.rows, 33) - 0.5) * 0.05
      const x = u * L.cols + wob
      i = Math.floor(x)
      const fx = x - i
      // Two thirds of each column is the round cover tile, the rest the trough between two of them.
      const cover = Math.abs(fx - 0.5) / 0.34
      along = y - j
      if (cover < 1) {
        shape = 0.4 + 0.6 * Math.sqrt(1 - cover * cover * 0.98)
        gap = smooth(0, 0.12, 1 - cover)
      } else {
        const trough = (Math.min(fx, 1 - fx) / 0.16) * 0.9
        shape = 0.02 + 0.22 * trough * trough
        gap = smooth(0, 0.35, 1 - trough) * 0.75
        i += 100
        along = (along + 0.5) % 1
      }
    } else {
      // Staggered rows; each tile's rounded or cut lip hangs over the row below.
      const row = Math.floor(y)
      const fy = y - row
      const place = (r: number): { fx: number; i: number } => {
        const x = u * L.cols + (((r % 2) + 2) % 2) * 0.5
        const c = Math.floor(x)
        return { fx: x - c, i: c }
      }
      const lip = (r: number, fx: number, c: number): number => {
        const s = Math.abs(fx - 0.5) * 2
        if (L.shape === 'scale') return 0.62 * (1 - Math.sqrt(Math.max(0, 1 - s * s)))
        return 0.05 + 0.14 * n.cell(((c % L.cols) + L.cols) % L.cols, ((r % L.rows) + L.rows) % L.rows, 34)
      }
      let hit = place(row)
      j = row
      along = fy - lip(row, hit.fx, hit.i)
      if (along < 0) {
        j = row - 1
        hit = place(j)
        along = fy + 1 - lip(j, hit.fx, hit.i)
      }
      i = hit.i
      const side = Math.min(hit.fx, 1 - hit.fx) * w
      gap = smooth(0.001, 0.009, side)
      shape = L.shape === 'scale' ? 0.35 + 0.2 * (1 - Math.pow(Math.abs(hit.fx - 0.5) * 2, 2)) : 0.4
    }
    const ti = i >= 100 ? 100 + ((i - 100) % L.cols) : ((i % L.cols) + L.cols) % L.cols
    const tj = ((j % L.rows) + L.rows) % L.rows
    const mottle = n.fbm(u, v, 14, 14, 4, 3)
    const grit = n.at(u, v, 190, 190, 4)
    between(p, roof, alt, clamp(n.cell(ti, tj, 5) * 0.8 + (mottle - 0.5) * 0.9, 0, 1))
    shade(p, 0.84 + 0.3 * n.cell(ti, tj, 6))
    // The glaze runs thin at the lip and shows the clay; chipped tiles show more of it.
    const worn = (1 - smooth(0.02, 0.09, along)) * 0.6 + smooth(0.68, 0.8, n.fbm(u, v, 26, 26, 3, 7)) * 0.55 * wear
    toward(p, [0.5 * p.r + 0.25, 0.5 * p.g + 0.17, 0.5 * p.b + 0.12], clamp(worn, 0, 1) * 0.5)
    const lift = Math.min(w, len) * (L.shape === 'barrel' ? 0.32 : 0.1)
    p.h = shape * lift + (1 - along) * 0.02 + smooth(0, 0.05, along) * 0.006 + (mottle - 0.5) * 0.003
    p.h += (n.cell(ti, tj, 8) - 0.5) * 0.005 - (1 - gap) * 0.007
    // Each tile's foot lies in the shadow of the lip above it.
    const under = smooth(0.8, 1, along)
    shade(p, (0.5 + 0.5 * gap) * (1 - 0.42 * under))
    p.rough = clamp(0.82 - 0.6 * L.glaze * (1 - clamp(worn, 0, 1)) + (mottle - 0.5) * 0.18 + (grit - 0.5) * 0.08 + under * 0.2, 0.12, 1)
    grow(n, u, v, p, growth, L.growth * wear, (1 - gap) * 0.7 + under * 0.4)
  }
}

function paver(t: CityThemePreset, n: Noise, wear: number): Painter {
  const L = t.paverLook
  const size = SURFACE_TILE.paver
  const [stone, alt, mortar, growth] = [t.palette.paver, t.palette.paverAlt, t.palette.mortar, t.palette.growth].map(rgb)
  const hit: CellHit = { i: 0, j: 0, edge: 0, dx: 0, dy: 0 }
  const step = size / L.cells
  // Rows of a honeycomb lie closer than its columns; an even count so the shift meets itself.
  const hexRows = Math.max(2, Math.round(L.cells / 0.866 / 2) * 2)
  const setts = coursed(n, size, L.cells * 2, L.cells, 0.45, 0.03)
  const [joint, round] = { cobble: [0.008, 0.05], hex: [0.005, 0.02], sett: [0.006, 0.026], pebble: [0.006, 0.075] }[L.shape]
  return (u, v, p) => {
    const wu = (n.fbm(u, v, 14, 14, 3, 1) - 0.5) * (L.shape === 'hex' ? 0.004 : 0.014)
    const wv = (n.fbm(u, v, 14, 14, 3, 2) - 0.5) * (L.shape === 'hex' ? 0.004 : 0.014)
    if (L.shape === 'sett') setts(u + wu, v + wv, hit)
    else if (L.shape === 'hex') n.stones(u + wu, v + wv, L.cells, hexRows, size, 0.05, true, hit)
    else n.stones(u + wu, v + wv, L.cells, L.cells, size, 0.75, false, hit)
    const { i, j } = hit
    const isStone = smooth(joint * 0.6, joint * 1.5, hit.edge)
    const up = clamp((hit.edge - joint) / Math.min(round, step * 0.45), 0, 1)
    const dome = Math.sqrt(1 - (1 - up) * (1 - up))
    const coarse = n.fbm(u, v, 14, 14, 4, 3)
    const grit = n.at(u, v, 210, 210, 4)
    between(p, stone, alt, clamp(n.cell(i, j, 5) * 0.9 + (coarse - 0.5) * 0.7, 0, 1))
    shade(p, 0.82 + 0.32 * n.cell(i, j, 6) + (grit - 0.5) * 0.2)
    p.h = dome * (L.shape === 'pebble' ? 0.024 : 0.018) + (n.cell(i, j, 7) - 0.5) * 0.008 * isStone
    p.h += ((n.cell(i, j, 8) - 0.5) * hit.dx + (n.cell(i, j, 9) - 0.5) * hit.dy) * 0.07 * isStone + (coarse - 0.5) * 0.006 + (grit - 0.5) * 0.002
    // Feet have polished the crowns.
    p.rough = clamp(L.rough - 0.16 * smooth(0.6, 1, up) + (coarse - 0.5) * 0.14, 0, 1)
    if (isStone < 1) {
      const m = 0.55 + 0.4 * grit
      toward(p, [mortar[0] * m, mortar[1] * m, mortar[2] * m], 1 - isStone)
      p.rough += (0.98 - p.rough) * (1 - isStone)
    }
    grow(n, u, v, p, growth, L.growth * wear * 0.8, 1 - dome)
  }
}

function metal(t: CityThemePreset, n: Noise, wear: number): Painter {
  const L = t.metalLook
  const size = SURFACE_TILE.metal
  const [base, patina] = [t.palette.metal, t.palette.patina].map(rgb)
  const hit: CellHit = { i: 0, j: 0, edge: 0, dx: 0, dy: 0 }
  return (u, v, p) => {
    n.stones(u, v, 15, 15, size, 0.9, false, hit)
    const d = Math.hypot(hit.dx, hit.dy)
    // Shallow hammer marks, each its own depth, with low ridges between.
    const dent = (1 - smooth(0, 0.036, d)) * (0.4 + 0.6 * n.cell(hit.i, hit.j, 1)) * L.hammered
    const cloud = n.fbm(u, v, 9, 9, 4, 2)
    const fine = n.at(u, v, 150, 150, 3)
    const scratch = smooth(0.8, 0.9, n.at(u, v, 5, 180, 4)) * smooth(0.45, 0.7, n.at(u, v, 9, 9, 5))
    p.r = base[0]
    p.g = base[1]
    p.b = base[2]
    shade(p, 0.86 + 0.26 * cloud + (fine - 0.5) * 0.08 + scratch * 0.14)
    const k = smooth(0.62, 0.9, cloud * 0.85 + dent * 0.16 + L.patina * 0.24 * Math.min(1.5, wear) + (fine - 0.5) * 0.12)
    const m = 0.75 + 0.5 * fine
    toward(p, [patina[0] * m, patina[1] * m, patina[2] * m], k * 0.9)
    p.h = -dent * 0.0052 + k * (0.0006 + fine * 0.0012) - scratch * 0.0002
    p.rough = clamp(L.rough + k * 0.42 + (cloud - 0.5) * 0.16 - scratch * 0.08, 0.1, 1)
    p.metal = 1 - 0.82 * k
  }
}

/** Whether the accent thread shows at x, y (0..1 along the band, 0..1 up it). */
const MOTIFS: Readonly<Record<CityThemePreset['clothLook']['motif'], (x: number, y: number) => boolean>> = {
  // Stepped blocks, like courses of a wall.
  steps: (x, y) => {
    const s = Math.floor(Math.abs(((x * 4) % 1) - 0.5) * 6)
    const r = Math.floor(y * 6)
    return r === s * 2 || r === s * 2 + 1
  },
  // Rising points.
  chevron: (x, y) => {
    const z = Math.abs(((x * 4) % 1) - 0.5) * 0.9
    return (y + z > 0.42 && y + z < 0.62) || (y + z > 0.76 && y + z < 0.88)
  },
  // Slanted barbs on a shaft.
  feather: (x, y) => {
    const s = Math.abs(y - 0.5)
    return s < 0.045 || (s < 0.42 && (((x * 12 + s * 3.2) % 1) + 1) % 1 < 0.42)
  },
  // Two rolling lines.
  wave: (x, y) => {
    const a = 0.5 + 0.24 * Math.sin(x * Math.PI * 8)
    const b = 0.5 + 0.24 * Math.sin(x * Math.PI * 8 + 2.1)
    return Math.abs(y - a) < 0.09 || Math.abs(y - b) < 0.04
  },
}

function cloth(t: CityThemePreset, n: Noise, wear: number): Painter {
  const L = t.clothLook
  const [base, accent] = [t.palette.cloth, t.palette.clothAccent].map(rgb)
  const motif = MOTIFS[L.motif]
  /** Threads a metre: thick enough for even the smallest picture to show the weave. */
  const threads = 64
  return (u, v, p) => {
    const x = u * threads
    const y = v * threads
    const i = Math.floor(x)
    const j = Math.floor(y)
    const fx = x - i - 0.5
    const fy = y - j - 0.5
    const over = (i + j) % 2 === 0
    // Over-and-under: the thread on top is round across its width and dives under at its ends.
    const [a, b] = over ? [fx, fy] : [fy, fx]
    const crown = Math.sqrt(Math.max(0, 1 - a * a * 3.4)) * (1 - 0.55 * smooth(0.2, 0.5, Math.abs(b)))
    // The pattern is woven, so it is whole threads.
    const tu = (i + 0.5) / threads
    const tv = (j + 0.5) / threads
    let mark = false
    if (tv > 0.3 && tv < 0.5) mark = motif(tu, (tv - 0.3) / 0.2)
    else if ((tv > 0.265 && tv < 0.285) || (tv > 0.515 && tv < 0.535)) mark = true
    const c = mark ? accent : base
    p.r = c[0]
    p.g = c[1]
    p.b = c[2]
    const slub = over ? n.at(u, v, threads, 6, 1) : n.at(u, v, 6, threads, 2)
    shade(p, (0.62 + 0.42 * crown) * (0.86 + 0.28 * slub))
    // Sun-bleached and dusty in broad patches.
    const old = smooth(0.45, 0.8, n.fbm(u, v, 3, 3, 4, 3)) * L.fade * Math.min(1.4, wear)
    const grey = (p.r + p.g + p.b) / 3
    toward(p, [grey * 0.6 + 0.2, grey * 0.6 + 0.18, grey * 0.6 + 0.15], old * 0.42)
    p.h = crown * 0.0024 + (slub - 0.5) * 0.0008 + (mark ? 0.0008 : 0)
    p.rough = mark ? 0.7 : 0.88
  }
}

const PAINTERS: Readonly<Record<SurfaceId, (t: CityThemePreset, n: Noise, wear: number) => Painter>> = {
  masonry, basalt, timber, roofTile, paver, metal, cloth,
}

/** A surface's maps as RGBA bytes, `size` x `size`; the first row is the bottom edge (v = 0). */
export interface SurfaceMaps {
  size: number
  /** sRGB. */
  albedo: Uint8ClampedArray<ArrayBuffer>
  /** Tangent space, +Y up. */
  normal: Uint8ClampedArray<ArrayBuffer>
  /** Red: hollow shade (ambient occlusion), green: roughness, blue: metalness. */
  orm: Uint8ClampedArray<ArrayBuffer>
  /** Grey; null where nothing glows. */
  emissive: Uint8ClampedArray<ArrayBuffer> | null
}

/** Mean height round each point (a box `2 r + 1` wide, wrapping), for telling hollows from faces. */
function blurred(src: Float32Array, size: number, r: number): Float32Array {
  const mid = new Float32Array(src.length)
  const out = new Float32Array(src.length)
  const mask = size - 1
  const k = 1 / (2 * r + 1)
  for (let y = 0; y < size; y++) {
    let sum = 0
    for (let x = -r; x <= r; x++) sum += src[y * size + (x & mask)]
    for (let x = 0; x < size; x++) {
      mid[y * size + x] = sum * k
      sum += src[y * size + ((x + r + 1) & mask)] - src[y * size + ((x - r) & mask)]
    }
  }
  for (let x = 0; x < size; x++) {
    let sum = 0
    for (let y = -r; y <= r; y++) sum += mid[(y & mask) * size + x]
    for (let y = 0; y < size; y++) {
      out[y * size + x] = sum * k
      sum += mid[((y + r + 1) & mask) * size + x] - mid[((y - r) & mask) * size + x]
    }
  }
  return out
}

/** Paint one surface. `size` must be a power of two; the same arguments always give the same bytes. */
export function paintSurface(theme: CityThemePreset, surface: SurfaceId, seed: number, wear: number, size: number): SurfaceMaps {
  const work = paintInSteps(theme, surface, seed, wear, size)
  let step = work.next()
  while (!step.done) step = work.next()
  return step.value
}

/** The same painting, stopping every few rows so a caller can spread it over frames. */
export function* paintInSteps(theme: CityThemePreset, surface: SurfaceId, seed: number, wear: number, size: number): Generator<void, SurfaceMaps> {
  // Each surface its own noise, so a wall and its paving never share a stain.
  const noise = new Noise(Math.imul((seed >>> 0) + 1, 0x9e3779b1) + SURFACE_IDS.indexOf(surface) * 7919)
  const paint = PAINTERS[surface](theme, noise, wear)
  const count = size * size
  const albedo = new Uint8ClampedArray(count * 4)
  const normal = new Uint8ClampedArray(count * 4)
  const orm = new Uint8ClampedArray(count * 4)
  const emissive = surface === 'basalt' && theme.basaltLook.ember > 0 ? new Uint8ClampedArray(count * 4) : null
  const height = new Float32Array(count)
  const p: Point = { r: 0, g: 0, b: 0, h: 0, rough: 1, metal: 0, glow: 0 }
  for (let y = 0, i = 0; y < size; y++) {
    if (y % 4 === 3) yield
    for (let x = 0; x < size; x++, i++) {
      p.h = p.metal = p.glow = 0
      p.rough = 1
      paint((x + 0.5) / size, (y + 0.5) / size, p)
      const o = i * 4
      height[i] = p.h
      albedo[o] = p.r * 255
      albedo[o + 1] = p.g * 255
      albedo[o + 2] = p.b * 255
      albedo[o + 3] = 255
      orm[o + 1] = p.rough * 255
      orm[o + 2] = p.metal * 255
      orm[o + 3] = 255
      if (emissive) {
        emissive[o] = emissive[o + 1] = emissive[o + 2] = p.glow * 255
        emissive[o + 3] = 255
      }
    }
  }
  const metres = SURFACE_TILE[surface] / size
  const mean = blurred(height, size, Math.max(1, Math.round(size / 64)))
  let deep = 1e-6
  for (let i = 0; i < count; i++) deep = Math.max(deep, mean[i] - height[i])
  const mask = size - 1
  for (let y = 0, i = 0; y < size; y++) {
    if (y % 32 === 0) yield
    for (let x = 0; x < size; x++, i++) {
      const o = i * 4
      // Real slopes: metres of height over metres of surface.
      const sx = (height[y * size + ((x + 1) & mask)] - height[y * size + ((x - 1) & mask)]) / (2 * metres)
      const sy = (height[((y + 1) & mask) * size + x] - height[((y - 1) & mask) * size + x]) / (2 * metres)
      const l = 1 / Math.sqrt(sx * sx + sy * sy + 1)
      normal[o] = (-sx * l * 0.5 + 0.5) * 255
      normal[o + 1] = (-sy * l * 0.5 + 0.5) * 255
      normal[o + 2] = (l * 0.5 + 0.5) * 255
      normal[o + 3] = 255
      const hollow = clamp((mean[i] - height[i]) / deep, 0, 1)
      orm[o] = (1 - 0.75 * hollow) * 255
      // Some of the shade goes into the colour too: low tiers and direct sun do not see the red channel.
      const k = 1 - 0.38 * hollow
      albedo[o] *= k
      albedo[o + 1] *= k
      albedo[o + 2] *= k
    }
  }
  return { size, albedo, normal, orm, emissive }
}
