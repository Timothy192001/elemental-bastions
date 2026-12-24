// The caravans' surfaces, worked out on the device (pure): grained wood, woven canvas, forged metal and combed hair. All
// tile. Three pictures each: colour, normals, and occlusion / roughness / metalness in red, green and blue.

export type SurfaceId = 'wood' | 'cloth' | 'metal' | 'hair'

export interface SurfacePixels {
  readonly size: number
  readonly color: Uint8Array<ArrayBuffer>
  readonly normal: Uint8Array<ArrayBuffer>
  readonly orm: Uint8Array<ArrayBuffer>
}

const dice = (() => {
  const t = new Float32Array(65536)
  let a = 0x1b873593
  for (let i = 0; i < t.length; i++) {
    a ^= a << 13; a ^= a >>> 17; a ^= a << 5
    t[i] = (a >>> 0) / 4294967296
  }
  return t
})()
const mod = (n: number, p: number): number => ((n % p) + p) % p
const cell = (x: number, y: number, s: number): number => dice[(x * 193 + y * 6151 + s * 4099) & 65535]
const step = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Smooth noise 0-1 over `px` by `py` cells; both ends meet. */
function noise(u: number, v: number, px: number, py: number, s: number): number {
  const x = u * px, y = v * py, xi = Math.floor(x), yi = Math.floor(y)
  const kx = step(0, 1, x - xi), ky = step(0, 1, y - yi)
  const x0 = mod(xi, px), x1 = mod(xi + 1, px), y0 = mod(yi, py), y1 = mod(yi + 1, py)
  const a = cell(x0, y0, s) * (1 - kx) + cell(x1, y0, s) * kx
  const b = cell(x0, y1, s) * (1 - kx) + cell(x1, y1, s) * kx
  return a * (1 - ky) + b * ky
}
function layers(u: number, v: number, px: number, py: number, n: number, s: number): number {
  let sum = 0, all = 0
  for (let o = 0, k = 1; o < n; o++, k /= 2) { sum += k * noise(u, v, px << o, py << o, s + o); all += k }
  return sum / all
}

interface Texel { h: number; k: number; warm: number; rough: number }
type Paint = (u: number, v: number, o: Texel) => void

const PAINT: Readonly<Record<SurfaceId, Paint>> = {
  // the grain runs along v
  wood(u, v, o) {
    const flow = layers(u, v, 3, 1, 3, 3)
    const ring = Math.sin((u * 8 + flow * 3.4) * Math.PI * 2)
    const fibre = layers(u, v, 72, 2, 3, 13)
    const split = step(0.71, 0.8, layers(u, v, 24, 1, 2, 23)) * step(0.35, 0.6, noise(u, v, 4, 5, 29))
    const age = layers(u, v, 4, 4, 3, 31)
    o.h = ring * 0.14 + fibre * 0.7 - split * 1.6
    o.k = 0.8 + ring * 0.06 + (fibre - 0.5) * 0.38 + (age - 0.5) * 0.28 - split * 0.4
    o.warm = 0.03 - (age - 0.5) * 0.12
    o.rough = 0.68 + fibre * 0.22 + split * 0.1
  },
  cloth(u, v, o) {
    const n = 56, x = u * n, y = v * n
    const over = (Math.floor(x) + Math.floor(y)) % 2 === 0
    const a = over ? mod(x, 1) - 0.5 : mod(y, 1) - 0.5, l = over ? mod(y, 1) - 0.5 : mod(x, 1) - 0.5
    const thread = Math.sqrt(Math.max(0, 1 - a * a * 3.4)) * (0.7 + 0.3 * Math.cos(l * Math.PI))
    const slub = noise(u, v, over ? n : 5, over ? 5 : n, 41)
    const dirt = layers(u, v, 3, 3, 4, 43)
    o.h = thread * (0.7 + slub * 0.6)
    o.k = 0.76 + thread * 0.12 + (slub - 0.5) * 0.14 + (dirt - 0.5) * 0.26
    o.warm = 0.02 + (0.5 - dirt) * 0.06
    o.rough = 0.9 + (1 - thread) * 0.1
  },
  metal(u, v, o) {
    const beat = layers(u, v, 10, 10, 2, 53)
    const scale = step(0.45, 0.72, layers(u, v, 5, 5, 4, 59))
    const line = step(0.82, 0.92, noise(u, v, 130, 5, 61)) + step(0.84, 0.94, noise(u, v, 6, 118, 67))
    o.h = beat * 1.3 + scale * 0.3 - line * 0.14
    o.k = 0.9 - scale * 0.34 + line * 0.09
    o.warm = scale * 0.07
    o.rough = 0.32 + scale * 0.38 + line * 0.06
  },
  // hair lies along v, in locks
  hair(u, v, o) {
    const drift = (layers(u, v, 4, 3, 2, 71) - 0.5) * 0.09
    const strand = layers(u + drift, v, 96, 6, 2, 73)
    const lock = layers(u + drift * 1.6, v, 18, 3, 3, 79)
    o.h = strand * 0.8 + lock * 1.1
    o.k = 0.72 + (strand - 0.5) * 0.36 + (lock - 0.5) * 0.5 + 0.08
    o.warm = (lock - 0.5) * 0.08
    o.rough = 0.74 + (1 - lock) * 0.2
  },
}
const RELIEF: Readonly<Record<SurfaceId, number>> = { wood: 1.6, cloth: 1.3, metal: 1.6, hair: 1.8 }
const byte = (n: number): number => Math.max(0, Math.min(255, Math.round(n * 255)))

export function surfacePixels(id: SurfaceId, size: number): SurfacePixels {
  const paint = PAINT[id]
  const make = (): Uint8Array<ArrayBuffer> => new Uint8Array(size * size * 4).fill(255)
  const color = make(), normal = make(), orm = make()
  const h = new Float32Array(size * size)
  const o: Texel = { h: 0, k: 0, warm: 0, rough: 0 }
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    paint((x + 0.5) / size, (y + 0.5) / size, o)
    h[i] = o.h
    color[i * 4] = byte(o.k * (1 + o.warm))
    color[i * 4 + 1] = byte(o.k)
    color[i * 4 + 2] = byte(o.k * (1 - o.warm))
    orm[i * 4 + 1] = byte(o.rough)
  }
  const H = (x: number, y: number): number => h[mod(y, size) * size + mod(x, size)]
  const k = (RELIEF[id] * size) / 512
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const dx = (H(x - 1, y) - H(x + 1, y)) * k, dy = (H(x, y - 1) - H(x, y + 1)) * k
    const n = 1 / Math.hypot(dx, dy, 1)
    normal[i * 4] = byte(dx * n * 0.5 + 0.5)
    normal[i * 4 + 1] = byte(dy * n * 0.5 + 0.5)
    normal[i * 4 + 2] = byte(n * 0.5 + 0.5)
    // hollows see less of the sky
    const round = (H(x - 3, y) + H(x + 3, y) + H(x, y - 3) + H(x, y + 3)) / 4
    orm[i * 4] = byte(1 - Math.max(0, round - h[i]) * 0.5)
  }
  return { size, color, normal, orm }
}
