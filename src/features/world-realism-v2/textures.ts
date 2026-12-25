// The close-up surfaces: one array picture, painted once a city from seeded noise, seamless in every layer. RG is the tilt
// of the surface (0.5 flat), B how open it lies (1 open, 0 deep in a hollow: the small ambient shade), A its tone and
// roughness (0.5 as it was). Pure numbers, no canvas.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import { KINDS, type Kind } from './looks.ts'

type Height = (u: number, v: number) => readonly [height: number, tone: number]

const TAU = Math.PI * 2
const clamp = (x: number): number => Math.max(0, Math.min(1, x))
const ease = (t: number): number => t * t * (3 - 2 * t)

/** Smooth noise 0..1 that repeats after `nx` by `ny` cells. */
function noise(rnd: () => number, nx: number, ny = nx): (u: number, v: number) => number {
  const g = Float32Array.from({ length: nx * ny }, rnd)
  return (u, v) => {
    const x = (u - Math.floor(u)) * nx
    const y = (v - Math.floor(v)) * ny
    const i = Math.floor(x)
    const j = Math.floor(y)
    const a = ease(x - i)
    const b = ease(y - j)
    const at = (p: number, q: number): number => g[(q % ny) * nx + (p % nx)]
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
  }
}

/** Distance to the nearest of `n` x `n` scattered points (cells), and to the border between two: pebbles, pits, cracks. */
function cells(rnd: () => number, n: number): (u: number, v: number) => readonly [near: number, border: number] {
  const p = Float32Array.from({ length: n * n * 2 }, rnd)
  return (u, v) => {
    const x = (u - Math.floor(u)) * n
    const y = (v - Math.floor(v)) * n
    const i = Math.floor(x)
    const j = Math.floor(y)
    let a = 9
    let b = 9
    for (let q = -1; q <= 1; q++) for (let k = -1; k <= 1; k++) {
      const c = (((j + q + n) % n) * n + ((i + k + n) % n)) * 2
      const d = Math.hypot(i + k + p[c] - x, j + q + p[c + 1] - y)
      if (d < a) {
        b = a
        a = d
      } else if (d < b) b = d
    }
    return [a, b - a]
  }
}

function painters(seed: number): Readonly<Record<Kind, Height>> {
  const r = makeRng(seed)
  const wide = noise(r, 4), mid = noise(r, 13), small = noise(r, 41), grit = noise(r, 97)
  const pits = cells(r, 17), plates = cells(r, 5), pebbles = cells(r, 23), dents = cells(r, 11)
  const fibre = noise(r, 9, 120), fibre2 = noise(r, 5, 61), checks = noise(r, 3, 37)
  const scratch = noise(r, 4, 140), scratch2 = noise(r, 150, 5), slubX = noise(r, 6, 48), slubY = noise(r, 48, 6)
  const cloudy = (u: number, v: number): number => 0.5 * wide(u, v) + 0.3 * mid(u, v) + 0.2 * small(u, v)
  return {
    // hewn grain, pits, and a hairline crack here and there
    stone: (u, v) => {
      const w = cloudy(u, v)
      const pit = clamp(1 - pits(u, v)[0] * 4.2) * clamp((mid(u + 0.3, v) - 0.55) * 3)
      const crack = clamp(1 - plates(u + 0.05 * mid(u, v), v + 0.05 * mid(v, u))[1] * 22) * clamp((wide(v, u) - 0.5) * 5)
      return [1.5 * w + 0.5 * small(u, v) + 0.34 * grit(u, v) - 0.42 * pit - 0.7 * crack, 0.24 + 0.5 * w + 0.12 * grit(u, v) - 0.1 * pit - 0.2 * crack]
    },
    // trowel strokes, sagging a little, with fine cracks
    plaster: (u, v) => {
      const s = fibre2(u + 0.07 * wide(u, v), v + 0.1 * mid(u, v))
      const crack = clamp(1 - plates(u + 0.09 * mid(u, v), v + 0.09 * mid(v, u))[1] * 34) * clamp((wide(u + 0.4, v) - 0.52) * 6)
      return [0.9 * s + 1.1 * wide(u, v) + 0.24 * grit(u, v) - 0.9 * crack, 0.3 + 0.34 * cloudy(u, v) + 0.08 * s - 0.3 * crack]
    },
    // fibres along U, split where it has dried
    timber: (u, v) => {
      const y = v + 0.025 * wide(u, v)
      const f = 0.6 * fibre(u, y) + 0.4 * fibre2(u, y)
      const split = clamp((checks(u, y) - 0.74) * 7) * clamp((fibre2(u, y + 0.4) - 0.4) * 3)
      return [1.5 * f - 1.1 * split, 0.22 + 0.5 * f + 0.14 * wide(u, v) - 0.3 * split]
    },
    // hammer dents, scratches both ways, blotches where the damp has sat
    metal: (u, v) => {
      const d = clamp(1 - dents(u, v)[0] * 1.5)
      const s = clamp((scratch(u + v, v) - 0.72) * 4) + clamp((scratch2(u, v + u) - 0.78) * 4)
      const damp = clamp((cloudy(u, v) - 0.5) * 3.2)
      return [0.9 * wide(u, v) - 1.1 * d * d - 0.3 * s + 0.1 * grit(u, v), 0.42 + 0.34 * damp - 0.12 * s + 0.08 * small(u, v)]
    },
    // a plain weave, some threads thicker, softly crumpled
    cloth: (u, v) => {
      const over = Math.cos(u * 32 * TAU) * Math.cos(v * 32 * TAU) > 0
      const t = 0.5 + 0.5 * (over ? Math.sin(u * 64 * TAU) : Math.sin(v * 64 * TAU))
      const s = 0.5 * (slubX(u, v) + slubY(u, v))
      return [0.42 * t + 0.6 * s + 1.7 * wide(u, v), 0.34 + 0.12 * t + 0.16 * s + 0.12 * wide(u, v)]
    },
    // grit and small stones trodden into it
    earth: (u, v) => {
      const [near, border] = pebbles(u, v)
      const there = clamp((small(u, v) - 0.52) * 5)
      const pebble = clamp(1 - near * 2.2) * clamp(border * 4) * there
      return [1.1 * cloudy(u, v) + 0.5 * grit(u, v) + 0.9 * pebble, 0.24 + 0.42 * cloudy(u, v) + 0.12 * grit(u, v) + 0.16 * pebble]
    },
  }
}

/** One layer, RGBA8. */
export function paintSurface(kind: Kind, size: number, seed = 29): Uint8Array<ArrayBuffer> {
  const at = painters(seed)[kind]
  const n = size * size
  const h = new Float32Array(n)
  const out = new Uint8Array(n * 4)
  const byte = (x: number): number => Math.round(255 * clamp(x))
  let tone = 0
  const tones = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const [high, t] = at((i % size) / size, Math.floor(i / size) / size)
    h[i] = high
    tone += tones[i] = t
  }
  tone /= n
  const wrap = (x: number, y: number): number => h[((y + size) % size) * size + ((x + size) % size)]
  const k = size / 256
  const reach = Math.max(1, Math.round(4 * k))
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x
    out[i * 4] = byte(0.5 - (wrap(x + 1, y) - wrap(x - 1, y)) * 1.1 * k)
    out[i * 4 + 1] = byte(0.5 - (wrap(x, y + 1) - wrap(x, y - 1)) * 1.1 * k)
    // how much lower it lies than what is round it
    let round = 0
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]] as const) {
      round += wrap(x + Math.round(dx * reach), y + Math.round(dy * reach))
    }
    out[i * 4 + 2] = byte(1 - Math.max(0, round / 8 - h[i]) * 2.6)
    // (the average is 0.5, so nothing gets lighter or darker as a whole)
    out[i * 4 + 3] = byte(0.5 + tones[i] - tone)
  }
  return out
}

/** All of them. `rest` is awaited between two, so the page goes on. The caller owns the texture. */
export async function paintSurfaces(size: number, rest: () => Promise<void> = async () => undefined): Promise<THREE.DataArrayTexture> {
  const data = new Uint8Array(size * size * 4 * KINDS.length)
  for (const [i, kind] of KINDS.entries()) {
    await rest()
    data.set(paintSurface(kind, size), i * size * size * 4)
  }
  const t = new THREE.DataArrayTexture(data, size, size, KINDS.length)
  t.name = 'world-realism-surfaces'
  t.format = THREE.RGBAFormat
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}
