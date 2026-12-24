// Pictures painted in code: feather barbs, wing scales, fish scales. DataTextures, so they need no page and no download.
import * as THREE from 'three'

type Px = readonly [number, number, number]
const { floor, min, max, abs, sin, PI, hypot, exp } = Math
const clamp01 = (x: number): number => min(1, max(0, x))
const step = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const mix = (a: Px, b: Px, k: number): Px => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
function rand(x: number, y: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
/** Smooth noise that repeats every `n` cells. */
function noise(x: number, y: number, n: number): number {
  const xi = floor(x)
  const yi = floor(y)
  const u = step(0, 1, x - xi)
  const v = step(0, 1, y - yi)
  const m = (a: number): number => ((a % n) + n) % n
  const a = rand(m(xi), m(yi)) * (1 - u) + rand(m(xi + 1), m(yi)) * u
  const b = rand(m(xi), m(yi + 1)) * (1 - u) + rand(m(xi + 1), m(yi + 1)) * u
  return a * (1 - v) + b * v
}

/** `at` gives 0..1 screen colours. */
function paint(w: number, h: number, srgb: boolean, at: (u: number, v: number, x: number, y: number) => Px): THREE.DataTexture {
  const data = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = at((x + 0.5) / w, (y + 0.5) / h, x, y)
      data.set([clamp01(c[0]) * 255, clamp01(c[1]) * 255, clamp01(c[2]) * 255, 255], (y * w + x) * 4)
    }
  const t = new THREE.DataTexture(data, w, h)
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

/** Slopes of a height field that repeats. */
function normals(n: number, strength: number, height: (u: number, v: number) => number): THREE.DataTexture {
  const e = 1 / n
  return paint(n, n, false, (u, v) => {
    const dx = (height(u + e, v) - height(u - e, v)) * strength
    const dy = (height(u, v + e) - height(u, v - e)) * strength
    const l = hypot(dx, dy, 1)
    return [0.5 - (dx / l) * 0.5, 0.5 - (dy / l) * 0.5, 0.5 + 0.5 / l]
  })
}

export interface Surface {
  map: THREE.DataTexture
  normalMap?: THREE.DataTexture
  roughnessMap?: THREE.DataTexture
  emissiveMap?: THREE.DataTexture
}

/**
 * Two pictures in one. v below 0.5: a long feather, u along the shaft and v across it, barbs slanting out from the
 * shaft. Above: a coat of small feathers, each lapping the next, that repeats along u.
 */
export function featherSurface(): Surface {
  const across = (v: number): number => abs(v * 2 - 0.5) * 2
  const barbs = (u: number, d: number): number => 0.5 + 0.5 * sin((u * 16 - d * 3) * PI * 2)
  /** How far toward its feather's rounded end a spot on the coat is, 0..1, and which feather that is. */
  const coat = (u: number, v: number): { d: number; id: number } => {
    const N = 10
    const y = (v - 0.5) * 14
    for (let r = 0; r < 3; r++) {
      const col = floor(u * N + 1) - r
      const off = (((col % 2) + 2) % 2) * 0.5
      const row = floor(y - off) + 0.5 + off
      const dx = (u * N - col + 0.1) / 1.35
      const d = hypot(dx, (y - row) / 0.66)
      if (dx > -0.08 && d < 1) return { d, id: (((col % N) + N) % N) * 16 + floor(row) }
    }
    return { d: 1, id: 0 }
  }
  const height = (u: number, v: number): number => {
    const w = ((v % 1) + 1) % 1
    if (w >= 0.5) return (1 - coat(((u % 1) + 1) % 1, w).d ** 2) * 0.35
    const d = across(w)
    const shaft = exp(-((d / 0.05) ** 2))
    return shaft * 0.8 + barbs(u, d) * 0.22 * (1 - shaft) - d * d * 0.5
  }
  return {
    map: paint(128, 256, true, (u, v, x, y) => {
      const grain = (rand(x, y) - 0.5) * 0.05 + (noise(u * 12, v * 12, 12) - 0.5) * 0.1
      let k: number
      if (v < 0.5) {
        const d = across(v)
        k = 0.86 + barbs(u, d) * 0.07 + exp(-((d / 0.045) ** 2)) * 0.09 - step(0.78, 1, d) * 0.24
      } else {
        const f = coat(u, v)
        k = 0.86 + rand(f.id, 3) * 0.08 + step(0.55, 0.85, f.d) * 0.05 - step(0.88, 1, f.d) * 0.14
      }
      k += grain
      return [k, k * 0.995, k * 0.985]
    }),
    normalMap: normals(128, 1.6, height),
  }
}

/** A carp's scales in rows, each lapping the next; wet, so the edges are what catches the light. */
export function scaleSurface(): Surface {
  const N = 8
  const cell = (u: number, v: number): { d: number; id: number } => {
    const y = v * N
    // Two rows can cover a spot; the nearer the head lies on top.
    for (let r = 0; r < 3; r++) {
      const col = floor(u * N + 1) - r
      const off = (((col % 2) + 2) % 2) * 0.5
      const cy = floor(y - off) + 0.5 + off
      const dx = u * N - col + 0.12
      const d = hypot(dx / 1.08, (y - cy) / 0.62)
      if (dx > -0.12 && d < 1) return { d, id: ((col + N) % N) * 16 + ((floor(cy) + N) % N) }
    }
    return { d: 1, id: 0 }
  }
  return {
    map: paint(128, 128, true, (u, v) => {
      const { d, id } = cell(u, v)
      const k = 0.84 + rand(id, 5) * 0.12 - step(0.72, 1, d) * 0.3 + noise(u * 4, v * 4, 4) * 0.06
      return [k, k, k * 1.01]
    }),
    normalMap: normals(128, 1.1, (u, v) => {
      const w = (x: number): number => ((x % 1) + 1) % 1
      return (1 - cell(w(u), w(v)).d ** 3) * 0.6
    }),
    roughnessMap: paint(128, 128, false, (u, v) => {
      const k = 0.55 + step(0.6, 1, cell(u, v).d) * 0.4
      return [k, k, k]
    }),
  }
}

/** The angles its veins leave the root at, 0..1 across the wing, and the cell they close round. */
const VEINS = [0.05, 0.16, 0.26, 0.35, 0.45, 0.56, 0.68, 0.82, 0.95]
function vein(u: number, k: number): number {
  let d = 1
  for (const a of VEINS) d = min(d, abs(k - a - 0.03 * sin(a * 19) * u))
  const ribs = 1 - step(0.006, 0.02, d * max(0.25, u))
  const cell = u < 0.55 ? 0 : 1 - step(0.008, 0.02, abs(u - 0.56 - 0.05 * sin(k * 9)))
  return max(ribs, cell * 0.7)
}

/**
 * Wings drawn out from the root: u is how far out, v the angle; the fore wing below 0.5, the hind above.
 * White where the insect's own colour comes through.
 */
export function wingSurface(kind: 'butterfly' | 'moth'): Surface {
  const split = (v: number): { hind: boolean; k: number } => ({ hind: v >= 0.5, k: clamp01(((v % 0.5) - 0.02) / 0.46) })
  const spot = (u: number, k: number, u0: number, k0: number, r: number): number => 1 - step(r * 0.75, r, hypot(u - u0, (k - k0) * 1.3))
  if (kind === 'butterfly')
    return {
      map: paint(128, 256, true, (u, v, x, y) => {
        const { hind, k } = split(v)
        const dust = (rand(x, y) - 0.5) * 0.07 + (noise(u * 9, v * 18, 9) - 0.5) * 0.12
        let c: Px = [0.95 + dust, 0.92 + dust, 0.88 + dust]
        c = mix(c, [0.5, 0.42, 0.36], step(0.3, 0, u) * 0.6)
        const edge = hind ? 0.83 : 0.77 - 0.14 * step(0.45, 0.12, k)
        const dark: Px = [0.085 + dust * 0.4, 0.07 + dust * 0.4, 0.065 + dust * 0.4]
        c = mix(c, dark, step(edge - 0.05, edge + 0.05, u + 0.025 * sin(k * 28)))
        c = mix(c, dark, vein(u, k) * 0.78)
        // A row of pale spots in the border, two dark ones on the fore wing.
        for (let i = 0; i < 6; i++) c = mix(c, [0.97, 0.95, 0.9], spot(u, k, 0.9, 0.12 + i * 0.155, 0.032))
        if (!hind) c = mix(c, dark, max(spot(u, k, 0.55, 0.34, 0.06), spot(u, k, 0.52, 0.66, 0.05)))
        return c
      }),
    }
  const glow = (u: number, k: number, hind: boolean): number => {
    const eye = hypot(u - 0.56, (k - (hind ? 0.5 : 0.42)) * 1.25)
    const ring = exp(-(((eye - 0.1) / 0.022) ** 2)) + exp(-((eye / 0.035) ** 2))
    const band = exp(-(((u - 0.84 - 0.025 * sin(k * 24)) / 0.03) ** 2))
    return clamp01(ring + band * 0.8 + vein(u, k) * 0.36 + step(0.22, 0.04, u) * 0.45)
  }
  return {
    map: paint(128, 256, true, (u, v, x, y) => {
      const { hind, k } = split(v)
      const dust = (rand(x, y) - 0.5) * 0.09 + (noise(u * 10, v * 20, 10) - 0.5) * 0.18
      let c: Px = [0.42 + dust, 0.29 + dust * 0.8, 0.21 + dust * 0.6]
      c = mix(c, [0.2, 0.12, 0.09], 0.7 * step(0.35, 0.6, 0.5 + 0.5 * sin(u * 26 + sin(k * 12) * 1.4)))
      c = mix(c, [0.62, 0.47, 0.35], step(0.12, 0, hypot(u - 0.56, (k - 0.45) * 1.25)) * 0.5)
      return mix(c, [0.95, 0.55, 0.22], glow(u, k, hind) * 0.6)
    }),
    emissiveMap: paint(128, 256, true, (u, v) => {
      const { hind, k } = split(v)
      const g = glow(u, k, hind)
      return [g, g * 0.42, g * 0.09]
    }),
  }
}
