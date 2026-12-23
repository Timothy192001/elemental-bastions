// The photo-scanned stone, earth and snow (public/textures/arena, Poly Haven CC0, packed by map-forge). A colour
// picture, and a grey picture twice as wide holding four maps: normal x | normal y over roughness | height.
import * as THREE from 'three'
import type { ScanId } from '../format.ts'

export interface Scan {
  size: number
  /** sRGB colour, with the height in alpha. */
  color: Uint8Array
  /** Normal x, normal y (OpenGL), roughness, hollows (0 = deep). */
  surface: Uint8Array
  /** Average colour, linear. */
  mean: [number, number, number]
}

async function pixels(url: string, size: number, signal?: AbortSignal): Promise<Uint8ClampedArray> {
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`could not load ${url} (HTTP ${res.status})`)
  const image = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('no canvas to read a texture with')
  ctx.drawImage(image, 0, 0, size, size)
  image.close()
  const data = ctx.getImageData(0, 0, size, size).data
  canvas.width = canvas.height = 0 // iPhone Safari keeps a canvas's memory until it is shrunk
  return data
}

export async function loadScan(id: ScanId, size: 512 | 1024, signal?: AbortSignal): Promise<Scan> {
  const url = (kind: string): string => new URL(`textures/arena/${id}-${size}-${kind}.webp`, document.baseURI).href
  const [col, sur] = await Promise.all([pixels(url('color'), size, signal), pixels(url('surface'), size * 2, signal)])
  const n = size * size
  const color = new Uint8Array(n * 4)
  const surface = new Uint8Array(n * 4)
  const sum = [0, 0, 0]
  const linear = new Float32Array(256)
  for (let i = 0; i < 256; i++) linear[i] = i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      const a = (y * size * 2 + x) * 4
      const down = size * size * 2 * 4
      const height = sur[a + down + size * 4]
      for (let k = 0; k < 3; k++) {
        color[i + k] = col[i + k]
        sum[k] += linear[col[i + k]]
      }
      color[i + 3] = height
      surface[i] = sur[a]
      surface[i + 1] = sur[a + size * 4]
      surface[i + 2] = sur[a + down]
      surface[i + 3] = 110 + height * 0.57
    }
  }
  return { size, color, surface, mean: [sum[0] / n, sum[1] / n, sum[2] / n] }
}

/** The scan as the maps of a stock MeshStandardMaterial (glTF layout). */
export function materialMaps(s: Scan): { size: number; albedo: Uint8Array; normal: Uint8Array; orm: Uint8Array } {
  const n = s.size * s.size * 4
  const albedo = new Uint8Array(n)
  const normal = new Uint8Array(n)
  const orm = new Uint8Array(n)
  for (let i = 0; i < n; i += 4) {
    albedo[i] = s.color[i]
    albedo[i + 1] = s.color[i + 1]
    albedo[i + 2] = s.color[i + 2]
    albedo[i + 3] = 255
    const x = s.surface[i] / 127.5 - 1
    const y = s.surface[i + 1] / 127.5 - 1
    normal[i] = s.surface[i]
    // the material's normal scale is negative in y (glTF), the scan's green is OpenGL's: rows run downwards here
    normal[i + 1] = s.surface[i + 1]
    normal[i + 2] = Math.round((Math.sqrt(Math.max(0, 1 - x * x - y * y)) * 0.5 + 0.5) * 255)
    normal[i + 3] = 255
    orm[i] = s.surface[i + 3]
    orm[i + 1] = s.surface[i + 2]
    orm[i + 2] = 0
    orm[i + 3] = 255
  }
  return { size: s.size, albedo, normal, orm }
}

/** Linear multiplier that takes a scan's average colour to `hex` (or 1, 1, 1). */
export function tintTo(mean: readonly [number, number, number], hex?: string): [number, number, number] {
  if (!hex) return [1, 1, 1]
  const c = new THREE.Color(hex)
  return [c.r / Math.max(0.01, mean[0]), c.g / Math.max(0.01, mean[1]), c.b / Math.max(0.01, mean[2])]
}

/** Several scans as one array texture (the ground reads up to four in a single draw). */
export function scanArray(scans: readonly Scan[], what: 'color' | 'surface'): THREE.DataArrayTexture {
  const size = scans[0].size
  const data = new Uint8Array(size * size * 4 * scans.length)
  scans.forEach((s, i) => data.set(s[what], i * size * size * 4))
  const t = new THREE.DataArrayTexture(data, size, size, scans.length)
  t.format = THREE.RGBAFormat
  t.type = THREE.UnsignedByteType
  t.colorSpace = what === 'color' ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}
