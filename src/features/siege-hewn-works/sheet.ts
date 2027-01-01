// One painted sheet for all of it: four strips above each other, each endless along u. The colour is a tint to multiply with
// (every strip has the same mean, so that far away, where the strips run together, nothing changes its colour).
// Painted with the first siege. No page needed: plain bytes.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'

export type Stuff = 'wood' | 'cloth' | 'iron' | 'rope'

export const SHEET = 512
/** Rows of the sheet, and how many of its pixels go to a metre. A strip's outer rows are only there to be blurred into. */
export const STRIP: Readonly<Record<Stuff, { from: number; rows: number; perMetre: number }>> = {
  wood: { from: 0, rows: 160, perMetre: 256 },
  cloth: { from: 160, rows: 256, perMetre: 128 },
  iron: { from: 416, rows: 64, perMetre: 256 },
  rope: { from: 480, rows: 32, perMetre: 256 },
}
export const RIM = 4
/** Mean of the tint (0..1): what a colour is divided by before it is multiplied with it. */
export const MEAN = 0.7

const clamp = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x)
const ease = (x: number): number => x * x * (3 - 2 * x)

/** Smooth noise, -1..1, `cols` cells round the sheet and `rows` cells up a strip. */
function noise(seed: number, cols: number, rows: number): (u: number, v: number) => number {
  const rng = makeRng(seed)
  const at = Float32Array.from({ length: cols * (rows + 1) }, () => rng() * 2 - 1)
  return (u, v) => {
    const x = u * cols
    const y = clamp(v) * (rows - 1e-6)
    const i = Math.floor(x)
    const j = Math.floor(y)
    const s = ease(x - i)
    const t = ease(y - j)
    const a = i % cols
    const b = (i + 1) % cols
    const low = at[j * cols + a] * (1 - s) + at[j * cols + b] * s
    const high = at[(j + 1) * cols + a] * (1 - s) + at[(j + 1) * cols + b] * s
    return low * (1 - t) + high * t
  }
}

/** One point of a stuff: red, green, blue (about 1 on the whole), height in pixels, roughness, metal. */
type Paint = (u: number, v: number, out: Float32Array) => void

/** Hewn beams: long fibres that wander, drying cracks, a knot here and there, the shallow scallops of an adze. */
function wood(): Paint {
  const wander = noise(11, 6, 5)
  const fibre = noise(12, 14, 74)
  const fine = noise(13, 40, 150)
  const split = noise(14, 5, 26)
  const cloud = noise(15, 7, 3)
  const rng = makeRng(16)
  const knots = Array.from({ length: 5 }, (_, i) => ({ u: (i + 0.2 + rng() * 0.6) / 5, v: 0.15 + rng() * 0.7, r: 0.045 + rng() * 0.035 }))
  return (u, v, out) => {
    let w = v + wander(u, v) * 0.045
    let heart = 0
    for (const k of knots) {
      const du = (((u - k.u + 1.5) % 1) - 0.5) * 3.2
      const dv = (v - k.v) * 0.8
      const d = Math.sqrt(du * du * 0.35 + dv * dv) / k.r
      // (the fibres part round it)
      w += (dv > 0 ? 1 : -1) * 0.035 * Math.exp(-d * d * 0.4)
      heart = Math.max(heart, clamp(1.25 - d))
    }
    const f = fibre(u, w) * 0.65 + fine(u, w) * 0.35
    const crack = clamp((Math.abs(split(u, w)) < 0.055 ? 1 : 0) * (0.4 + cloud(u, 1 - v)))
    const adze = Math.sin((u * 17 + wander(u, 1 - v) * 0.35) * Math.PI * 2)
    const tone = 1 + 0.3 * f + 0.14 * cloud(u, v) + 0.05 * adze - 0.42 * heart - 0.62 * crack
    // (the raised fibres have gone grey in the weather, the furrows keep their brown)
    const grey = clamp(0.5 + f * 0.9)
    out[0] = tone * (1.05 - 0.05 * grey)
    out[1] = tone * (0.96 + 0.06 * grey)
    out[2] = tone * (0.86 + 0.24 * grey)
    out[3] = 1.5 * f + 0.55 * adze - 3.2 * crack - 0.8 * heart
    out[4] = 0.84 - 0.08 * f + 0.1 * crack
    out[5] = 0
  }
}

/** Heavy canvas: a coarse weave, slack folds, water stains with a darker brim, a sewn seam every 1.3 m. */
function cloth(): Paint {
  const weave = noise(21, 256, 128)
  const warp = noise(22, 210, 24)
  const weft = noise(23, 24, 110)
  const fold = noise(24, 9, 5)
  const slack = noise(25, 5, 9)
  const stain = noise(26, 7, 5)
  const blot = noise(27, 19, 12)
  return (u, v, out) => {
    const threads = weave(u, v) * 0.4 + warp(u, v) * 0.35 + weft(u, v) * 0.35
    const folds = 1 - Math.abs(fold(u, v) + slack(u, v) * 0.5) * 1.7
    const wet = stain(u, v) + blot(u, v) * 0.35
    const brim = Math.exp(-(((wet - 0.25) / 0.07) ** 2))
    const s = Math.abs(((u * 3) % 1) - 0.5) * (SHEET / 3)
    const seam = clamp(1.6 - s * 0.8)
    const stitch = clamp(1 - Math.abs(s - 4) * 0.8) * (Math.floor(v * 90) % 2)
    const tone = 1 + 0.16 * threads + 0.1 * folds - 0.13 * clamp(wet * 1.6) - 0.12 * brim - 0.3 * seam - 0.18 * stitch
    out[0] = tone * 1.01
    out[1] = tone * (1 - 0.02 * brim)
    out[2] = tone * (0.99 - 0.07 * clamp(wet * 1.6) - 0.05 * brim)
    out[3] = 0.55 * threads + 3.4 * folds - 1.6 * seam - 0.7 * stitch
    out[4] = 0.93 + 0.05 * threads
    out[5] = 0
  }
}

/** Forged bands: hammer dents, bright scratches, rust in the hollows. */
function iron(): Paint {
  const dent = noise(31, 34, 5)
  const pit = noise(32, 130, 18)
  const rust = noise(33, 15, 3)
  const scratch = noise(34, 16, 60)
  return (u, v, out) => {
    const d = dent(u, v)
    const p = pit(u, v)
    const r = clamp((rust(u, v) + 0.45 * p - 0.12) * 1.9)
    const bright = clamp((scratch(u, v) - 0.55) * 3) * (1 - r)
    const tone = 1 + 0.16 * d + 0.14 * p + 0.45 * bright
    out[0] = tone * (1 + 0.38 * r)
    out[1] = tone * (1 - 0.16 * r)
    out[2] = tone * (1 - 0.48 * r)
    out[3] = 1.5 * d + 0.6 * p
    out[4] = clamp(0.56 + 0.3 * r + 0.08 * p - 0.1 * bright)
    // (half a metal: as a whole one it goes black wherever there is nothing bright to mirror)
    out[5] = 0.45 * (1 - r)
  }
}

/** Twisted hemp; on a sack it reads as coarse sacking. */
function rope(): Paint {
  const hair = noise(41, 170, 14)
  const wear = noise(42, 11, 2)
  return (u, v, out) => {
    const twist = Math.abs(Math.sin((u * 40 + v * 2) * Math.PI))
    const h = hair(u, v)
    const tone = 0.72 + 0.42 * twist + 0.14 * h + 0.1 * wear(u, v)
    out[0] = tone
    out[1] = tone
    out[2] = tone * 0.97
    out[3] = 2.2 * twist + 0.6 * h
    out[4] = 0.94
    out[5] = 0
  }
}

export interface Pixels { tint: Uint8Array; normal: Uint8Array; rough: Uint8Array }

/** Pure: the three pictures as RGBA bytes, row 0 at v = 0. */
export function paintSheet(): Pixels {
  const n = SHEET * SHEET
  const tint = new Uint8Array(n * 4)
  const normal = new Uint8Array(n * 4)
  const rough = new Uint8Array(n * 4)
  const byte = (x: number): number => Math.round(clamp(x) * 255)
  for (const [stuff, paint] of [['wood', wood()], ['cloth', cloth()], ['iron', iron()], ['rope', rope()]] as const) {
    const { from, rows } = STRIP[stuff]
    const rgb = new Float32Array(SHEET * rows * 3)
    const high = new Float32Array(SHEET * rows)
    const o = new Float32Array(6)
    const sum = [0, 0, 0]
    for (let y = 0; y < rows; y++) for (let x = 0; x < SHEET; x++) {
      paint((x + 0.5) / SHEET, (y + 0.5) / rows, o)
      const i = y * SHEET + x
      for (let c = 0; c < 3; c++) {
        rgb[i * 3 + c] = o[c]
        sum[c] += o[c]
      }
      high[i] = o[3]
      const p = ((from + y) * SHEET + x) * 4
      rough[p] = 255
      rough[p + 1] = byte(o[4])
      rough[p + 2] = byte(o[5])
      rough[p + 3] = 255
    }
    for (let y = 0; y < rows; y++) for (let x = 0; x < SHEET; x++) {
      const i = y * SHEET + x
      const p = ((from + y) * SHEET + x) * 4
      for (let c = 0; c < 3; c++) tint[p + c] = byte((rgb[i * 3 + c] / (sum[c] / high.length)) * MEAN)
      tint[p + 3] = 255
      const dx = (high[y * SHEET + ((x + SHEET - 1) % SHEET)] - high[y * SHEET + ((x + 1) % SHEET)]) * 0.5
      const dy = (high[Math.max(0, y - 1) * SHEET + x] - high[Math.min(rows - 1, y + 1) * SHEET + x]) * 0.5
      const k = 0.5 / Math.sqrt(1 + dx * dx + dy * dy)
      normal[p] = byte(0.5 + dx * k)
      normal[p + 1] = byte(0.5 + dy * k)
      normal[p + 2] = byte(0.5 + k)
      normal[p + 3] = 255
    }
  }
  return { tint, normal, rough }
}

export interface Sheet { map: THREE.DataTexture; normalMap: THREE.DataTexture; orm: THREE.DataTexture }

let sheet: Sheet | null = null
let worn = 0

function texture(name: string, data: Uint8Array): THREE.DataTexture {
  const t = new THREE.DataTexture(data as Uint8Array<ArrayBuffer>, SHEET, SHEET, THREE.RGBAFormat)
  t.name = name
  t.wrapS = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

/** The sheet for one more material; `giveSheet` for each, and with the last it leaves the graphics card (its bytes are kept, 3 MB,
 *  for painting it is the dear part). */
export function takeSheet(): Sheet {
  worn++
  if (!sheet) {
    const p = paintSheet()
    sheet = { map: texture('hewn-tint', p.tint), normalMap: texture('hewn-normal', p.normal), orm: texture('hewn-rough', p.rough) }
  }
  return sheet
}

export function giveSheet(): void {
  if (!worn || --worn || !sheet) return
  sheet.map.dispose()
  sheet.normalMap.dispose()
  sheet.orm.dispose()
}

export const sheetsWorn = (): number => worn
