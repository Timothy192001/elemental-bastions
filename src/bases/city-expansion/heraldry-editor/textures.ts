// Painted heraldry as three.js textures.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, SRGBColorSpace, UnsignedByteType } from 'three'
import { HeraldryPainter, type HeraldryPixels } from './paint.ts'
import type { HeraldryDesign } from './heraldry.ts'
import type { HeraldryKind } from './shapes.ts'

export interface HeraldryMaps {
  /** Colour; the cut of the cloth is in its alpha. */
  map: DataTexture
  normalMap: DataTexture
  /** Roughness in green, metalness in blue: use it as `roughnessMap` and as `metalnessMap`. */
  ormMap: DataTexture
  /** Tells the graphics card the pixels have changed. */
  refresh(): void
  dispose(): void
}

/** Texture width per kind and quality. A banner at 'high' is 512 x 1024. */
export const TEXTURE_WIDTH: Readonly<Record<'low' | 'medium' | 'high', Readonly<Record<HeraldryKind, number>>>> = {
  low: { banner: 256, flag: 320, shield: 256 },
  medium: { banner: 384, flag: 480, shield: 320 },
  high: { banner: 512, flag: 640, shield: 448 },
}
export type HeraldryQuality = keyof typeof TEXTURE_WIDTH

/** Textures over painted pixels. Several may share the same pixels (one set for the city, one for the editor's preview). */
export function wrapPixels(pixels: HeraldryPixels): HeraldryMaps {
  const make = (data: Uint8Array<ArrayBuffer>, color: boolean): DataTexture => {
    const t = new DataTexture(data, pixels.width, pixels.height, RGBAFormat, UnsignedByteType)
    t.colorSpace = color ? SRGBColorSpace : NoColorSpace
    t.generateMipmaps = true
    t.minFilter = LinearMipmapLinearFilter
    t.magFilter = LinearFilter
    t.anisotropy = 4
    t.needsUpdate = true
    return t
  }
  const all = [make(pixels.color, true), make(pixels.normal, false), make(pixels.orm, false)]
  return {
    map: all[0], normalMap: all[1], ormMap: all[2],
    refresh: () => all.forEach((t) => { t.needsUpdate = true }),
    dispose: () => all.forEach((t) => t.dispose()),
  }
}

export interface BannerTexture extends HeraldryMaps {
  readonly kind: HeraldryKind
  readonly pixels: HeraldryPixels
  /** Paints another design into the same textures. */
  update(design: HeraldryDesign): void
}

/** A banner's (or flag's, or shield's) textures, painted at once. `HeraldryEditor` does the same in the background. */
export function generateBannerTexture(design: HeraldryDesign, options: { kind?: HeraldryKind; quality?: HeraldryQuality; width?: number } = {}): BannerTexture {
  const { kind = 'banner', quality = 'medium' } = options
  const painter = new HeraldryPainter(kind, options.width ?? TEXTURE_WIDTH[quality][kind])
  const maps = wrapPixels(painter.paint(design))
  return {
    ...maps, kind, pixels: painter.pixels,
    update(next) {
      painter.paint(next)
      maps.refresh()
    },
  }
}
