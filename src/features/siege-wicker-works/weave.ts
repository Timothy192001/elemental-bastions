// One picture for all of the works, painted at the start: woven willow, brushwood and dug earth over each other, each of
// them closed from left to right. The relief is a mipmapped picture made of the same heights, so nothing glitters from afar.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'

/** From where to where up the picture each stuff lies, a little in from its neighbours. */
export const BAND = { weave: [0.01, 0.49], brush: [0.52, 0.73], earth: [0.77, 0.98] } as const
export const WEAVE = { width: 256, height: 512, stakes: 8, rows: 15 } as const

/** Height 0..1 and tone of one pixel. */
type Dab = { h: number; tone: number; hue: number }

/** Smooth noise, closed from left to right after `period` cells. */
function noise(seed: number, period: number): (x: number, y: number) => number {
  const rng = makeRng(seed)
  const grid = Float32Array.from({ length: period * 64 }, () => rng())
  const at = (x: number, y: number) => grid[(((x % period) + period) % period) + (y & 63) * period]
  return (x, y) => {
    const i = Math.floor(x), j = Math.floor(y)
    const u = (x - i) * (x - i) * (3 - 2 * (x - i)), v = (y - j) * (y - j) * (3 - 2 * (y - j))
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
  }
}

export function paint(): { color: Uint8Array<ArrayBuffer>; normal: Uint8Array<ArrayBuffer> } {
  const { width: W, height: H, stakes, rows } = WEAVE
  const rng = makeRng(4127)
  const rods = Array.from({ length: 80 }, () => rng())
  const fine = noise(11, 64), mid = noise(12, 16), broad = noise(13, 5)
  const dab = (x: number, y: number): Dab => {
    const u = x / W, v = y / H
    if (v < 0.505) {
      // each rod goes before one stake and behind the next, and the row above it the other way round
      const at = v / 0.505 * rows + (mid(u * 16, 3) - 0.5) * 0.3
      const row = Math.floor(at), across = (at - row) * 2 - 1
      const round = Math.sqrt(Math.max(0, 1 - across * across))
      const over = 0.5 + 0.5 * Math.cos((u * stakes + (row & 1)) * Math.PI)
      const post = Math.max(0, 1 - Math.abs(((u * stakes + 0.5) % 1) - 0.5) * 5.5)
      const rod = round * (0.42 + 0.58 * over)
      const h = Math.max(rod, 0.62 * Math.sqrt(post))
      const bark = fine(u * 64, at * 5)
      return { h: h * 0.94 + bark * 0.06, tone: (0.16 + 0.84 * h) * (0.66 + 0.4 * rods[row % 40] + 0.2 * (bark - 0.5)), hue: rods[(row + 40) % 80] }
    }
    if (v < 0.75) {
      // sticks lying side by side, no two of them straight
      const at = (v - 0.505) / 0.245 * 9 + (broad(u * 5, 7) - 0.5) * 1.1 + (mid(u * 16, 9) - 0.5) * 0.25
      const row = Math.floor(at), across = (at - row) * 2 - 1
      const round = Math.sqrt(Math.max(0, 1 - across * across))
      const bark = fine(u * 64, at * 6)
      return { h: round * (0.7 + 0.3 * rods[(row + 20) % 80]), tone: (0.2 + 0.8 * round) * (0.6 + 0.5 * rods[(row + 50) % 80] + 0.2 * (bark - 0.5)), hue: rods[(row + 30) % 80] }
    }
    const y2 = (v - 0.75) * H / 8
    const lump = 0.5 * mid(u * 16, y2 * 0.5) + 0.32 * fine(u * 32 * 2, y2 * 2) + 0.18 * broad(u * 5, y2 * 0.15)
    // small stones stick out of it
    const stone = Math.max(0, fine(u * 64 + 7, y2 * 2 + 31) - 0.8) * 5
    return { h: Math.min(1, lump + stone * 0.35), tone: 0.45 + 0.75 * lump + stone * 0.35, hue: stone }
  }
  const dabs: Dab[] = []
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) dabs.push(dab(x, y))
  const color = new Uint8Array(W * H * 4), normal = new Uint8Array(W * H * 4)
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, o = i * 4, d = dabs[i]
    const earth = y / H >= 0.75
    // willow from grey to tan; earth is coloured by what wears it
    const c = earth ? [205, 200 + d.hue * 5, 192 + d.hue * 14] : [196 + d.hue * 26, 168 + d.hue * 12, 128 + (1 - d.hue) * 18]
    for (let k = 0; k < 3; k++) color[o + k] = byte(c[k] * d.tone)
    const dx = dabs[y * W + (x + 1) % W].h - dabs[y * W + (x + W - 1) % W].h
    const dy = dabs[Math.min(H - 1, y + 1) * W + x].h - dabs[Math.max(0, y - 1) * W + x].h
    const k = earth ? 2.2 : 1.7
    const long = 1 / Math.sqrt(dx * dx * k * k + dy * dy * k * k + 1)
    normal[o] = byte(127.5 - dx * k * long * 127.5)
    normal[o + 1] = byte(127.5 - dy * k * long * 127.5)
    normal[o + 2] = byte(127.5 + long * 127.5)
    color[o + 3] = normal[o + 3] = 255
  }
  return { color, normal }
}

export function pictures(): { map: THREE.DataTexture; normalMap: THREE.DataTexture } {
  const { color, normal } = paint()
  const make = (data: Uint8Array<ArrayBuffer>) => {
    const t = new THREE.DataTexture(data, WEAVE.width, WEAVE.height)
    t.wrapS = THREE.RepeatWrapping
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.anisotropy = 4
    t.needsUpdate = true
    return t
  }
  const map = make(color)
  map.colorSpace = THREE.SRGBColorSpace
  return { map, normalMap: make(normal) }
}
