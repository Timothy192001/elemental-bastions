// The city's surfaces, painted in code from a seed: basalt masonry, columnar basalt, obsidian, wrought iron, silk,
// paving and lava. Bytes only, so they come out the same in the browser, in a worker and in node. All but the banner tile.
import { clamp, makeRng, type Rng } from '../../core/index.ts'
import type { FlameTheme } from './theme.ts'

export type SurfaceName = 'masonry' | 'basalt' | 'obsidian' | 'iron' | 'silk' | 'banner' | 'paver' | 'lava'

export interface SurfaceMaps {
  width: number
  height: number
  /** RGBA, sRGB. Alpha is not see-through: it is how hot the spot is, 0..255. */
  albedo: Uint8Array<ArrayBuffer>
  /** RGBA, tangent space. */
  normal: Uint8Array<ArrayBuffer>
  /** RGBA: occlusion in red, roughness in green, metalness in blue, as three.js reads them. */
  orm: Uint8Array<ArrayBuffer>
}

/** Metres one repeat covers (width, then height). The same as the city theme kits', so parts made for those fit. */
export const TILE: Readonly<Record<SurfaceName, readonly [number, number]>> = {
  masonry: [2.4, 2.4],
  basalt: [2.4, 2.4],
  obsidian: [1.6, 1.6],
  iron: [0.8, 0.8],
  silk: [1, 1],
  banner: [1.7, 4.4],
  paver: [2, 2],
  lava: [3, 3],
}

interface Texel {
  /** Metres; only its slope shows. */
  h: number
  r: number
  g: number
  b: number
  heat: number
  ao: number
  rough: number
  metal: number
}

type Painter = (u: number, v: number, out: Texel) => void
type Field = (u: number, v: number) => number

const mix = (a: number, b: number, k: number): number => a + (b - a) * k
const smooth = (a: number, b: number, v: number): number => {
  const k = clamp((v - a) / (b - a), 0, 1)
  return k * k * (3 - 2 * k)
}
const rgb = (hex: number): [number, number, number] => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]

/** Value noise in 0..1 that repeats over the unit square, `nu` by `nv` cells. */
function noise(rnd: Rng, nu: number, nv = nu): Field {
  const grid = Float32Array.from({ length: nu * nv }, () => rnd())
  return (u, v) => {
    const x = (u - Math.floor(u)) * nu
    const y = (v - Math.floor(v)) * nv
    const x0 = Math.floor(x) % nu
    const y0 = Math.floor(y) % nv
    const x1 = (x0 + 1) % nu
    const y1 = (y0 + 1) % nv
    const fx = x - Math.floor(x)
    const fy = y - Math.floor(y)
    const sx = fx * fx * (3 - 2 * fx)
    const sy = fy * fy * (3 - 2 * fy)
    return mix(mix(grid[y0 * nu + x0], grid[y0 * nu + x1], sx), mix(grid[y1 * nu + x0], grid[y1 * nu + x1], sx), sy)
  }
}

/** Four octaves of it. */
function cloudy(rnd: Rng, nu: number, nv = nu): Field {
  const a = noise(rnd, nu, nv)
  const b = noise(rnd, nu * 2, nv * 2)
  const c = noise(rnd, nu * 4, nv * 4)
  const d = noise(rnd, nu * 8, nv * 8)
  return (u, v) => a(u, v) * 0.5 + b(u, v) * 0.25 + c(u, v) * 0.15 + d(u, v) * 0.1
}

/** Cracked plates that repeat: which plate a point is in, and how far (in cells) it is from the nearest crack. */
function plates(rnd: Rng, n: number, uneven: number): (u: number, v: number) => { id: number; edge: number } {
  const px = Float32Array.from({ length: n * n }, () => 0.5 + (rnd() - 0.5) * uneven)
  const py = Float32Array.from({ length: n * n }, () => 0.5 + (rnd() - 0.5) * uneven)
  const out = { id: 0, edge: 0 }
  return (u, v) => {
    const x = (u - Math.floor(u)) * n
    const y = (v - Math.floor(v)) * n
    const cx = Math.floor(x)
    const cy = Math.floor(y)
    let near = 9
    let next = 9
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const k = ((cy + j + n) % n) * n + ((cx + i + n) % n)
        const d = Math.hypot(cx + i + px[k] - x, cy + j + py[k] - y)
        if (d < near) {
          next = near
          near = d
          out.id = k
        } else if (d < next) next = d
      }
    }
    out.edge = (next - near) / 2
    return out
  }
}

function masonry(rnd: Rng, th: FlameTheme): Painter {
  const [w, tall] = TILE.masonry
  const rows = 5
  const per = 3
  const beds = [0, 0.19, 0.41, 0.58, 0.81, 1]
  const cuts = Array.from({ length: rows }, () => {
    const parts = Array.from({ length: per }, () => 0.65 + rnd() * 0.7)
    const sum = parts.reduce((a, b) => a + b, 0)
    let at = 0
    return { shift: rnd(), at: [0, ...parts.map((p) => (at += p / sum))] }
  })
  const shade = Array.from({ length: rows * per }, () => rnd())
  const tip = Array.from({ length: rows * per }, () => [rnd() - 0.5, rnd() - 0.5])
  const face = cloudy(rnd, 6)
  const pits = noise(rnd, 90)
  const chips = noise(rnd, 22)
  const streak = cloudy(rnd, 14, 2)
  const grime = cloudy(rnd, 3)
  const hot = noise(rnd, 5)
  const dark = rgb(th.basalt)
  const pale = rgb(th.basaltPale)
  const rust = rgb(th.rust)
  return (u, v, o) => {
    let row = 0
    while (row < rows - 1 && v >= beds[row + 1]) row++
    const line = cuts[row]
    const uu = (u + line.shift) % 1
    let k = 0
    while (k < per - 1 && uu >= line.at[k + 1]) k++
    const id = row * per + k
    const chip = chips(u, v)
    const side = Math.min(uu - line.at[k], line.at[k + 1] - uu) * w
    const bed = Math.min(v - beds[row], beds[row + 1] - v) * tall
    const edge = Math.min(side, bed) - smooth(0.55, 0.95, chip) * 0.028
    const body = smooth(0.003, 0.024, edge)
    const f = face(u, v)
    const pit = smooth(0.8, 0.93, pits(u, v)) * body
    const cu = (uu - (line.at[k] + line.at[k + 1]) / 2) * w
    const cv = (v - (beds[row] + beds[row + 1]) / 2) * tall
    o.h = body * (0.03 + f * 0.016 + cu * tip[id][0] * 0.05 + cv * tip[id][1] * 0.05) - pit * 0.005
    const soot = clamp(smooth(0.42, 0.72, streak(u, v)) * th.soot * 1.1 + smooth(0.5, 0.8, grime(u, v)) * th.soot * 0.5, 0, 0.9)
    const ash = smooth(0.55, 0.8, f) * 0.35 + shade[id] * 0.45 + smooth(0.05, 0.01, edge) * body * 0.4
    const oxide = smooth(0.62, 0.85, grime(v, u)) * 0.3
    const lit = mix(0.3, 1, body) * (1 - pit * 0.5) * (1 - soot * 0.62) * (0.82 + f * 0.36)
    o.r = mix(mix(dark[0], pale[0], ash), rust[0], oxide) * lit
    o.g = mix(mix(dark[1], pale[1], ash), rust[1], oxide) * lit
    o.b = mix(mix(dark[2], pale[2], ash), rust[2], oxide) * lit
    o.ao = mix(0.35, 1, smooth(0, 0.06, edge)) * (1 - pit * 0.4)
    o.rough = clamp(0.74 + soot * 0.2 + pit * 0.1 - smooth(0.6, 0.9, f) * 0.14, 0, 1)
    o.metal = 0
    o.heat = (1 - smooth(0, 0.016, Math.min(side, bed))) * smooth(1 - th.seams * 0.62, 1.05 - th.seams * 0.4, hot(u, v))
  }
}

function basalt(rnd: Rng, th: FlameTheme): Painter {
  const joints = Array.from({ length: 3 }, (_, i) => (i + 0.15 + rnd() * 0.7) / 3)
  const wander = cloudy(rnd, 5, 3)
  const ribs = cloudy(rnd, 16, 8)
  const face = cloudy(rnd, 5)
  const pits = noise(rnd, 110)
  const hot = noise(rnd, 6, 4)
  const crack = plates(rnd, 5, 0.9)
  const dark = rgb(th.basalt)
  const pale = rgb(th.basaltPale)
  const rust = rgb(th.rust)
  return (u, v, o) => {
    const vv = v + (wander(u, v) - 0.5) * 0.05
    let near = 1
    for (const j of joints) near = Math.min(near, Math.abs(((vv - j + 1.5) % 1) - 0.5))
    const joint = 1 - smooth(0.0015, 0.008, near)
    const hair = 1 - smooth(0.002, 0.014, crack(u + wander(v, u) * 0.08, v).edge)
    const f = face(u, v)
    const rib = ribs(u, v)
    const pit = smooth(0.78, 0.92, pits(u, v))
    o.h = rib * 0.006 + f * 0.03 - joint * 0.014 - hair * 0.004 - pit * 0.005
    const ash = smooth(0.4, 0.75, f) * 0.75
    const oxide = smooth(0.6, 0.85, face(v, u)) * 0.22
    const lit = (0.84 + rib * 0.26) * (1 - joint * 0.6) * (1 - hair * 0.35) * (1 - pit * 0.35) * (1 - th.soot * 0.25)
    o.r = mix(mix(dark[0], pale[0], ash), rust[0], oxide) * lit
    o.g = mix(mix(dark[1], pale[1], ash), rust[1], oxide) * lit
    o.b = mix(mix(dark[2], pale[2], ash), rust[2], oxide) * lit
    o.ao = 1 - joint * 0.55 - hair * 0.25
    o.rough = clamp(0.88 - smooth(0.55, 0.8, rib) * 0.25, 0, 1)
    o.metal = 0
    o.heat = Math.max(joint, hair * 0.7) * smooth(1.02 - th.seams * 0.75, 1.1 - th.seams * 0.4, hot(u, v))
  }
}

function obsidian(rnd: Rng, th: FlameTheme): Painter {
  // Glass breaks in shells: ripples spreading from where each flake was struck off.
  const flakes = plates(rnd, 4, 0.95)
  const hits = Array.from({ length: 16 }, () => [rnd(), rnd(), 26 + rnd() * 30, rnd()])
  const flow = cloudy(rnd, 3, 9)
  const dust = cloudy(rnd, 6)
  const dark = rgb(th.obsidian)
  const ash = rgb(th.basaltPale)
  return (u, v, o) => {
    const p = flakes(u, v)
    const id = p.id
    const edge = p.edge
    const [cx, cy, freq, tone] = hits[id]
    const dx = Math.abs(u - cx) > 0.5 ? 1 - Math.abs(u - cx) : Math.abs(u - cx)
    const dy = Math.abs(v - cy) > 0.5 ? 1 - Math.abs(v - cy) : Math.abs(v - cy)
    const d = Math.hypot(dx, dy)
    const ripple = Math.sin(d * freq * 3)
    const settled = smooth(0.52, 0.74, dust(u, v)) * 0.55
    const band = smooth(0.45, 0.6, flow(u + d * 0.05, v))
    const lip = 1 - smooth(0, 0.05, edge)
    o.h = ripple * 0.0016 * smooth(0, 0.12, edge) - d * d * 0.12 + tone * 0.02 - lip * 0.004
    const lit = 0.8 + band * 0.9 + lip * 1.6
    o.r = mix(dark[0] * lit + band * 7, ash[0], settled * 0.6)
    o.g = mix(dark[1] * lit + band * 3, ash[1], settled * 0.6)
    o.b = mix(dark[2] * lit + band * 4, ash[2], settled * 0.6)
    o.ao = 1 - lip * 0.2
    o.rough = clamp(0.1 + settled * 0.75 + band * 0.06 + lip * 0.15, 0, 1)
    o.metal = 0
    o.heat = 0
  }
}

function iron(rnd: Rng, th: FlameTheme): Painter {
  const dents = plates(rnd, 9, 0.8)
  const tone = Float32Array.from({ length: 81 }, () => rnd())
  const scale = cloudy(rnd, 7)
  const fine = noise(rnd, 70)
  const base = rgb(th.iron)
  const rust = rgb(th.rust)
  return (u, v, o) => {
    const p = dents(u, v)
    const blow = smooth(0, 0.4, p.edge)
    const s = scale(u, v)
    const eaten = smooth(0.58, 0.74, s) * 0.8
    const f = fine(u, v)
    o.h = -blow * 0.0035 + tone[p.id] * 0.0012 + eaten * (0.0012 + f * 0.0016)
    const lit = 0.8 + tone[p.id] * 0.22 + (1 - blow) * 0.22
    const r = 0.75 + f * 0.5
    o.r = mix(base[0] * lit, rust[0] * r, eaten)
    o.g = mix(base[1] * lit, rust[1] * r, eaten)
    o.b = mix(base[2] * lit, rust[2] * r, eaten)
    o.ao = 1 - eaten * 0.15
    o.rough = clamp(0.4 + (1 - blow) * 0.1 + eaten * 0.45 + f * 0.06, 0, 1)
    o.metal = 1 - eaten * 0.85
    o.heat = 0
  }
}

/** Flame's mark, 0..1 inside: a split coal with three tongues, over the bar of the anvil. x and y about -1..1, y up. */
export function flameMark(x: number, y: number): number {
  const tongue = (cx: number, foot: number, tall: number, wide: number, sway: number): number => {
    const k = (y - foot) / tall
    if (k < 0 || k > 1) return 0
    const middle = cx + Math.sin(k * 5.2) * sway + k * k * k * sway * 1.8
    const half = wide * Math.pow(k, 0.55) * Math.pow(1 - k, 0.95) * 2.1
    return 1 - smooth(half - 0.02, half + 0.02, Math.abs(x - middle))
  }
  const whole = Math.max(tongue(0, -0.62, 1.65, 0.27, 0.12), tongue(-0.46, -0.6, 1.0, 0.15, -0.09), tongue(0.46, -0.6, 1.2, 0.16, 0.09))
  const split = 1 - smooth(0.03, 0.05, Math.abs(x - Math.sin(((y + 0.62) / 1.65) * 5.2) * 0.12) + Math.max(0, y + 0.1) * 0.35)
  const bar = (1 - smooth(0.05, 0.07, Math.abs(y + 0.8))) * (1 - smooth(0.6, 0.63, Math.abs(x) + (y + 0.8) * 1.2))
  return Math.max(whole * (1 - split), bar)
}

function silk(rnd: Rng, th: FlameTheme, banner: boolean): Painter {
  const [w, tall] = banner ? TILE.banner : TILE.silk
  const slub = noise(rnd, 6, banner ? 340 : 120)
  const fall = noise(rnd, banner ? 7 : 4, 1)
  const age = cloudy(rnd, 3, banner ? 8 : 3)
  const base = rgb(th.silk)
  const trim = rgb(th.silkTrim)
  return (u, v, o) => {
    const x = u * w
    const y = v * tall
    // Damask: a lattice of small flames woven the other way, so it shows by its shine.
    const cols = banner ? 6 : 4
    const lines = banner ? 11 : 3
    const row = Math.floor(v * lines)
    const cu = ((u * cols + (row % 2) * 0.5) % 1) * 2 - 1
    const woven = flameMark(cu * 1.3, ((v * lines) % 1) * 2.4 - 1.25)
    let gold = 0
    if (banner) {
      const edge = Math.min(x, w - x)
      gold = Math.max((1 - smooth(0.018, 0.024, Math.abs(edge - 0.1))), (1 - smooth(0.006, 0.011, Math.abs(edge - 0.155))) * 0.9)
      const mx = (x - w / 2) / 0.62
      const my = (y - tall * 0.6) / 0.62
      const ring = Math.hypot(mx, my)
      gold = Math.max(gold, flameMark(mx * 1.35, my * 1.35), 1 - smooth(0.025, 0.045, Math.abs(ring - 1)))
      const from = Math.abs(y - tall * 0.86)
      gold = Math.max(gold, (1 - smooth(0.02, 0.028, Math.abs(from - 0.07))) * (edge > 0.1 ? 1 : 0))
    }
    const thread = slub(u, v)
    const fold = fall(u, v)
    const worn = age(u, v)
    const hem = banner ? smooth(0.26, 0.02, v) * (0.45 + worn * 0.8) * th.soot : 0
    const lit = (0.7 + thread * 0.22 + fold * 0.3 + woven * 0.2 * (1 - gold)) * (1 - smooth(0.5, 0.8, worn) * 0.25) * (1 - clamp(hem, 0, 0.85))
    o.h = fold * 0.07 + thread * 0.0016 + gold * 0.003 + woven * 0.0016
    o.r = mix(base[0], trim[0], gold) * lit
    o.g = mix(base[1], trim[1], gold) * lit
    o.b = mix(base[2], trim[2], gold) * lit
    o.ao = 0.8 + fold * 0.2
    o.rough = clamp(0.5 - woven * 0.14 + thread * 0.1 + hem * 0.3 - gold * 0.12, 0, 1)
    o.metal = gold * 0.75 * (1 - clamp(hem, 0, 1))
    o.heat = 0
  }
}

function paver(rnd: Rng, th: FlameTheme): Painter {
  const flags = plates(rnd, 5, 0.7)
  const shade = Float32Array.from({ length: 25 }, () => rnd())
  const face = cloudy(rnd, 6)
  const pits = noise(rnd, 80)
  const hot = noise(rnd, 4)
  const dark = rgb(th.basalt)
  const pale = rgb(th.basaltPale)
  return (u, v, o) => {
    const p = flags(u, v)
    const f = face(u, v)
    const body = smooth(0.03, 0.1, p.edge + (f - 0.5) * 0.04)
    const pit = smooth(0.8, 0.95, pits(u, v)) * body
    const tone = shade[p.id]
    o.h = body * (0.024 + tone * 0.006 + f * 0.007) - pit * 0.003
    const ash = clamp(tone * 0.5 + (1 - body) * 0.5 + f * 0.3, 0, 1)
    const lit = (0.7 + f * 0.45) * (1 - pit * 0.4) * mix(0.45, 1, body) * (1 - th.soot * 0.25)
    o.r = mix(dark[0], pale[0], ash) * lit
    o.g = mix(dark[1], pale[1], ash) * lit
    o.b = mix(dark[2], pale[2], ash) * lit
    o.ao = mix(0.5, 1, body)
    // Boots have polished the crowns.
    o.rough = clamp(0.9 - smooth(0.2, 0.45, p.edge) * 0.3 + pit * 0.1, 0, 1)
    o.metal = 0
    o.heat = (1 - smooth(0.02, 0.055, p.edge)) * smooth(1.05 - th.seams * 0.8, 1.15 - th.seams * 0.4, hot(u, v))
  }
}

function lava(rnd: Rng): Painter {
  const big = plates(rnd, 4, 0.95)
  const small = plates(rnd, 11, 0.95)
  const warp = cloudy(rnd, 4)
  const ropes = cloudy(rnd, 5)
  const fine = noise(rnd, 60)
  return (u, v, o) => {
    const a = u + (warp(u, v) - 0.5) * 0.16
    const b = v + (warp(v, u) - 0.5) * 0.16
    const wide = big(a, b).edge
    const thin = small(a, b).edge
    const r = ropes(u, v)
    const rope = Math.sin(r * 70) * 0.5 + 0.5
    const crust = smooth(0.012, 0.13, wide + (r - 0.5) * 0.14) * mix(0.74, 1, smooth(0.01, 0.09, thin))
    o.h = crust * (0.05 + rope * 0.012 + fine(u, v) * 0.004)
    const lit = 0.55 + rope * 0.35 + fine(u, v) * 0.35
    o.r = 38 * lit
    o.g = 31 * lit
    o.b = 31 * lit
    o.ao = 1
    o.rough = mix(0.4, 0.92, crust)
    o.metal = 0
    o.heat = clamp(1 - crust * 1.04 + (1 - smooth(0, 0.06, thin)) * 0.22, 0, 1)
  }
}

const byte = (v: number): number => (v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v))

/** Paints one surface. The same seed, theme and size always give the same bytes. */
export function paintSurface(name: SurfaceName, theme: FlameTheme, seed: number, size: number): SurfaceMaps {
  const rnd = makeRng(Math.imul(seed, 131) + name.length * 17 + name.charCodeAt(0))
  const at =
    name === 'masonry' ? masonry(rnd, theme)
    : name === 'basalt' ? basalt(rnd, theme)
    : name === 'obsidian' ? obsidian(rnd, theme)
    : name === 'iron' ? iron(rnd, theme)
    : name === 'paver' ? paver(rnd, theme)
    : name === 'lava' ? lava(rnd)
    : silk(rnd, theme, name === 'banner')
  const width = size
  const height = name === 'banner' ? size * 2 : size
  const n = width * height
  const albedo = new Uint8Array(n * 4)
  const normal = new Uint8Array(n * 4)
  const orm = new Uint8Array(n * 4)
  const relief = new Float32Array(n)
  const o: Texel = { h: 0, r: 0, g: 0, b: 0, heat: 0, ao: 1, rough: 1, metal: 0 }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      at((x + 0.5) / width, (y + 0.5) / height, o)
      relief[i] = o.h
      albedo[i * 4] = byte(o.r)
      albedo[i * 4 + 1] = byte(o.g)
      albedo[i * 4 + 2] = byte(o.b)
      albedo[i * 4 + 3] = byte(o.heat * 255)
      orm[i * 4] = byte(o.ao * 255)
      orm[i * 4 + 1] = byte(o.rough * 255)
      orm[i * 4 + 2] = byte(o.metal * 255)
      orm[i * 4 + 3] = 255
    }
  }
  const stepX = (2 * TILE[name][0]) / width
  const stepY = (2 * TILE[name][1]) / height
  for (let y = 0; y < height; y++) {
    const up = ((y + 1) % height) * width
    const down = ((y + height - 1) % height) * width
    for (let x = 0; x < width; x++) {
      const row = y * width
      const dx = (relief[row + ((x + 1) % width)] - relief[row + ((x + width - 1) % width)]) / stepX
      const dy = (relief[up + x] - relief[down + x]) / stepY
      const l = 1 / Math.sqrt(dx * dx + dy * dy + 1)
      const i = (row + x) * 4
      normal[i] = byte((-dx * l * 0.5 + 0.5) * 255)
      normal[i + 1] = byte((-dy * l * 0.5 + 0.5) * 255)
      normal[i + 2] = byte((l * 0.5 + 0.5) * 255)
      normal[i + 3] = 255
    }
  }
  return { width, height, albedo, normal, orm }
}

/** A soft puff in one channel, for smoke: lumpy, and nothing at its rim. */
export function paintPuff(seed: number, size: number): Uint8Array<ArrayBuffer> {
  const lumps = cloudy(makeRng(seed), 4)
  const out = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size
      const v = (y + 0.5) / size
      const d = Math.hypot(u - 0.5, v - 0.5) * 2
      const n = lumps(u, v)
      const a = byte(smooth(1, 0.15, d + (n - 0.5) * 0.9) * smooth(1, 0.8, d) * 255)
      out.set([byte(n * 255), a, a, a], (y * size + x) * 4)
    }
  }
  return out
}
