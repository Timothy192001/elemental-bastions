// A design's pictures as textures, for the city's banners or for any other cloth, shield or sign.
import * as THREE from 'three'
import { paintBanner, type BannerPicture } from './paintBanner.ts'
import type { ClothId } from './cloths.ts'
import type { CrestDesign } from './crestGenerator.ts'

export interface BannerTexture {
  /** sRGB; its alpha is 0 past the cut of the free end (turn on `alphaTest` to use it on a plain rectangle). */
  readonly map: THREE.DataTexture
  /** The raised needlework. */
  readonly normalMap: THREE.DataTexture
  /** Paints another design into the same two textures. */
  repaint(design: CrestDesign): void
  dispose(): void
}

export interface BannerTextureOptions {
  cloth?: ClothId
  /** Pixels to the metre (96). */
  pixelsPerMetre?: number
}

function fill(p: BannerPicture, color: Uint8Array, normal: Uint8Array): void {
  const { width: w, height: h, relief } = p
  for (let y = 0; y < h; y++) {
    // textures start at the bottom, so that uv (0, 1) is the top left corner, as on any plane
    const row = h - 1 - y
    color.set(p.color.subarray(y * w * 4, (y + 1) * w * 4), row * w * 4)
    for (let x = 0; x < w; x++) {
      const at = (i: number, j: number): number => relief[Math.min(h - 1, Math.max(0, j)) * w + Math.min(w - 1, Math.max(0, i))]
      const nx = (at(x - 1, y) - at(x + 1, y)) * 0.8
      const ny = (at(x, y + 1) - at(x, y - 1)) * 0.8
      const l = 127.5 / Math.sqrt(nx * nx + ny * ny + 1)
      const o = (row * w + x) * 4
      normal[o] = 127.5 + nx * l
      normal[o + 1] = 127.5 + ny * l
      normal[o + 2] = 127.5 + l
      normal[o + 3] = 255
    }
  }
}

/** Paints a design and hands back textures ready for a material. Takes no canvas and no page. */
export function generateBannerTexture(design: CrestDesign, options: BannerTextureOptions = {}): BannerTexture {
  const { cloth = 'drape', pixelsPerMetre = 96 } = options
  const first = paintBanner(design, cloth, pixelsPerMetre)
  const make = (space: THREE.ColorSpace): THREE.DataTexture => {
    const t = new THREE.DataTexture(new Uint8Array(first.width * first.height * 4), first.width, first.height, THREE.RGBAFormat)
    t.colorSpace = space
    t.generateMipmaps = true
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.magFilter = THREE.LinearFilter
    t.anisotropy = 4
    return t
  }
  const map = make(THREE.SRGBColorSpace)
  const normalMap = make(THREE.NoColorSpace)
  const load = (p: BannerPicture): void => {
    fill(p, map.image.data as Uint8Array, normalMap.image.data as Uint8Array)
    map.needsUpdate = normalMap.needsUpdate = true
  }
  load(first)
  return {
    map,
    normalMap,
    repaint: (d) => load(paintBanner(d, cloth, pixelsPerMetre)),
    dispose() {
      map.dispose()
      normalMap.dispose()
    },
  }
}
