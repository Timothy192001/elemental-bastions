// The signposts' surfaces, painted in code from a faction and a seed: stone, timber and iron as tiles that repeat
// (colour, normal, roughness), and the sheet the boards' names are cut into. Only the lettering needs a page.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../core/index.ts'
import { NAV_THEMES } from './theme.ts'

export type SurfaceId = 'stone' | 'wood' | 'iron'

/** Metres a tile covers. */
export const TILE: Readonly<Record<SurfaceId, number>> = { stone: 0.9, wood: 0.8, iron: 0.4 }

type Rgb = readonly [number, number, number]
const rgb = (c: number): Rgb => [(c >> 16) & 255, (c >> 8) & 255, c & 255]
const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Repeating noise in 0..1: `nx` by `ny` lumps across the tile, `octaves` of them ever finer. */
function noise(size: number, nx: number, ny: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(size * size)
  const rnd = makeRng(seed)
  let weight = 0
  for (let o = 0, w = 1; o < octaves; o++, w /= 2, nx *= 2, ny *= 2) {
    const grid = Float32Array.from({ length: nx * ny }, () => rnd())
    weight += w
    for (let j = 0; j < size; j++) {
      const v = (j / size) * ny
      const j0 = Math.floor(v)
      const fv = smooth(0, 1, v - j0)
      const a = j0 * nx
      const b = ((j0 + 1) % ny) * nx
      for (let i = 0; i < size; i++) {
        const u = (i / size) * nx
        const i0 = Math.floor(u)
        const i1 = (i0 + 1) % nx
        const fu = smooth(0, 1, u - i0)
        out[j * size + i] += w * mix(mix(grid[a + i0], grid[a + i1], fu), mix(grid[b + i0], grid[b + i1], fu), fv)
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= weight
  return out
}

/** One surface as numbers: colour 0..255, height in texels, roughness 0..1. */
interface Painted {
  size: number
  colour: Float32Array
  height: Float32Array
  rough: Float32Array
}

/** Timber's grain runs along u. */
function paint(id: SurfaceId, faction: FactionId, size: number, seed: number): Painted {
  const t = NAV_THEMES[faction]
  const colour = new Float32Array(size * size * 3)
  const height = new Float32Array(size * size)
  const rough = new Float32Array(size * size)
  const lumps = noise(size, 4, 4, 5, seed + 1)
  const fine = noise(size, 32, 32, 2, seed + 2)
  const grain = id === 'wood' ? noise(size, 2, 24, 3, seed + 3) : noise(size, 7, 7, 3, seed + 3)
  const [pale, dark] = (id === 'iron' ? [t.iron, 0x5a3320] : t[id]).map((c) => rgb(c as number))
  for (let i = 0; i < height.length; i++) {
    const l = lumps[i]
    const f = fine[i]
    const n = grain[i]
    let h: number
    let k: number
    let r: number
    if (id === 'stone') {
      // Tooled stone: broad waves, pecked pits, dirt in the hollows. The Flame's basalt is smoother and pitted.
      const pit = smooth(0.62, 0.74, f) * (faction === 'flame' ? 1 : 0.7)
      h = l * 5 + n * 2.5 - pit * 2.2
      k = smooth(0.62, 0.3, l) * 0.6 + pit * 0.45 + (1 - n) * 0.2
      r = 0.86 + f * 0.1
    } else if (id === 'wood') {
      // Rings along the board, with open cracks where they are narrowest.
      const ring = Math.abs(((n * 7 + l * 1.4) % 1) * 2 - 1)
      const crack = smooth(0.13, 0.03, ring) * smooth(0.4, 0.62, l)
      h = ring * 1.1 + f * 0.5 - crack * 3.4
      k = (1 - ring) * 0.34 + crack * 0.7 + (1 - l) * 0.16
      r = 0.72 + (1 - ring) * 0.12 + crack * 0.12
    } else {
      // Hammered iron, rust gathering in the low places.
      const rust = smooth(0.56, 0.72, l * 0.7 + f * 0.3)
      h = n * 3 + rust * 0.8
      k = rust * 0.75
      r = 0.46 + rust * 0.4 + f * 0.08
    }
    const lift = id === 'iron' ? 0.9 + n * 0.25 : 0.88 + f * 0.24
    for (let c = 0; c < 3; c++) colour[i * 3 + c] = mix(pale[c], dark[c], Math.min(1, k)) * lift
    height[i] = h
    rough[i] = Math.min(1, r)
  }
  return { size, colour, height, rough }
}

const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v)))

function texture(data: Uint8Array<ArrayBuffer>, w: number, h: number, colour: boolean, repeat: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat)
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

function normals(height: Float32Array, w: number, h: number, strength: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(w * h * 4)
  for (let j = 0; j < h; j++) {
    const up = ((j + 1) % h) * w
    const down = ((j + h - 1) % h) * w
    for (let i = 0; i < w; i++) {
      const dx = (height[j * w + ((i + w - 1) % w)] - height[j * w + ((i + 1) % w)]) * strength
      const dy = (height[down + i] - height[up + i]) * strength
      const len = Math.hypot(dx, dy, 1)
      const o = (j * w + i) * 4
      out[o] = byte(((dx / len) * 0.5 + 0.5) * 255)
      out[o + 1] = byte(((dy / len) * 0.5 + 0.5) * 255)
      out[o + 2] = byte(((1 / len) * 0.5 + 0.5) * 255)
      out[o + 3] = 255
    }
  }
  return out
}

function colours(p: Painted): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(p.size * p.size * 4)
  for (let i = 0; i < p.height.length; i++) {
    for (let c = 0; c < 3; c++) out[i * 4 + c] = byte(p.colour[i * 3 + c])
    out[i * 4 + 3] = 255
  }
  return out
}

function material(p: Painted, id: SurfaceId): THREE.MeshStandardMaterial {
  const rough = new Uint8Array(p.size * p.size * 4)
  for (let i = 0; i < p.rough.length; i++) rough.set([255, byte(p.rough[i] * 255), 255, 255], i * 4)
  return new THREE.MeshStandardMaterial({
    name: `ebnv-${id}`,
    map: texture(colours(p), p.size, p.size, true, true),
    normalMap: texture(normals(p.height, p.size, p.size, 0.6), p.size, p.size, false, true),
    roughnessMap: texture(rough, p.size, p.size, false, true),
    // Not all metal: a base may have no sky to reflect, and pure metal would then be black.
    metalness: id === 'iron' ? 0.35 : 0,
  })
}

export interface PostSurfaces {
  stone: THREE.MeshStandardMaterial
  wood: THREE.MeshStandardMaterial
  iron: THREE.MeshStandardMaterial
  /** Lantern panes and coals. */
  glow: THREE.MeshStandardMaterial
  /** The painted timber the boards' sheet is made from. */
  timber: Painted
}

const kits = new Map<string, { kit: PostSurfaces; users: number }>()

function free(m: THREE.MeshStandardMaterial): void {
  m.map?.dispose()
  m.normalMap?.dispose()
  m.roughnessMap?.dispose()
  m.dispose()
}

/** A faction's surfaces, shared by all its cities; call `release` when done with them. */
export function holdSurfaces(faction: FactionId, size: number): { kit: PostSurfaces; release(): void } {
  const key = `${faction} ${size}`
  let entry = kits.get(key)
  if (!entry) {
    const t = NAV_THEMES[faction]
    const timber = paint('wood', faction, size, 40)
    entry = {
      users: 0,
      kit: {
        stone: material(paint('stone', faction, size, 20), 'stone'),
        wood: material(timber, 'wood'),
        iron: material(paint('iron', faction, size, 60), 'iron'),
        glow: new THREE.MeshStandardMaterial({ name: 'ebnv-glow', color: 0x2a2118, emissive: t.glow, emissiveIntensity: 0.95, roughness: 0.35 }),
        timber,
      },
    }
    kits.set(key, entry)
  }
  const held = entry
  held.users++
  let done = false
  return {
    kit: held.kit,
    release() {
      if (done) return
      done = true
      if (--held.users) return
      for (const m of [held.kit.stone, held.kit.wood, held.kit.iron, held.kit.glow]) free(m)
      kits.delete(key)
    },
  }
}

// ---------- the boards' names ----------

/** How the sheet is divided: a board is seven times as long as it is high, and so is its strip. */
export const SHEET = { columns: 2, rows: 14 } as const
export const SHEET_NAMES = SHEET.columns * SHEET.rows

/** Where a name's strip lies on the sheet, 0..1. */
export function sheetCell(i: number): { u: number; v: number; w: number; h: number } {
  const w = 1 / SHEET.columns
  const h = 1 / SHEET.rows
  return { u: (i % SHEET.columns) * w, v: Math.floor(i / SHEET.columns) * h, w, h }
}

/** The share of a board's length its fixing takes at the post, and its point at the other end. */
export const BOARD_ENDS = { fixing: 0.25, point: 0.1 } as const

/** How strongly each texel of the sheet is lettered, 0..1. All bare where there is no page to letter on. */
function lettering(names: readonly string[], size: number): Float32Array {
  const mask = new Float32Array(size * size)
  if (typeof document === 'undefined') return mask
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D
  const wide = size / SHEET.columns
  const high = size / SHEET.rows
  g.fillStyle = '#fff'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  names.slice(0, SHEET_NAMES).forEach((name, i) => {
    const text = name.toUpperCase()
    const room = wide * (1 - BOARD_ENDS.fixing - BOARD_ENDS.point) * 0.94
    let px = high * 0.62
    g.font = `700 ${px}px "Iowan Old Style",Palatino,Georgia,serif`
    const need = g.measureText(text).width
    if (need > room) px = Math.max(high * 0.3, (px * room) / need)
    g.font = `700 ${px}px "Iowan Old Style",Palatino,Georgia,serif`
    const cell = sheetCell(i)
    const x = cell.u * size + wide * (BOARD_ENDS.fixing + (1 - BOARD_ENDS.fixing - BOARD_ENDS.point) / 2)
    g.fillText(text, x, (cell.v + cell.h * 0.52) * size, room)
  })
  const bytes = g.getImageData(0, 0, size, size).data
  // The sheet's rows count upward, a canvas's downward.
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) mask[(size - 1 - j) * size + i] = bytes[(j * size + i) * 4 + 3] / 255
  c.width = c.height = 0
  return mask
}

/** The boards' own material: the names cut into the timber and painted. */
export function boardMaterial(names: readonly string[], faction: FactionId, timber: Painted, size: number): THREE.MeshStandardMaterial {
  const mask = lettering(names, size)
  const letter = rgb(NAV_THEMES[faction].letters)
  const colour = new Uint8Array(size * size * 4)
  const height = new Float32Array(size * size)
  // A board is about three timber tiles to the sheet's column.
  const step = (timber.size * 3 * SHEET.columns) / 2 / size
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const at = j * size + i
      const from = (Math.floor(j * step) % timber.size) * timber.size + (Math.floor(i * step) % timber.size)
      const m = mask[at]
      // Weather has taken the paint off where the grain stands out.
      const worn = m * (0.8 + 0.2 * smooth(1.2, 0.4, timber.height[from]))
      for (let c = 0; c < 3; c++) colour[at * 4 + c] = byte(mix(timber.colour[from * 3 + c], letter[c], worn))
      colour[at * 4 + 3] = 255
      height[at] = timber.height[from] - m * 1.8
    }
  }
  return new THREE.MeshStandardMaterial({
    name: 'ebnv-boards',
    map: texture(colour, size, size, true, false),
    normalMap: texture(normals(height, size, size, 0.6), size, size, false, false),
    roughness: 0.78,
    vertexColors: true,
  })
}

export const freeMaterial = free
