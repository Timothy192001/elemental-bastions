// How much memory the city's textures take on the graphics card. Shared pictures count once.
import {
  AlphaFormat, FloatType, HalfFloatType, Material, Mesh, RedFormat, RGFormat, Texture, UnsignedInt248Type, UnsignedIntType, IntType,
  type CompressedTexture, type Object3D, type ShaderMaterial,
} from 'three'

interface Picture {
  width?: number
  height?: number
  depth?: number
}

/** Bytes on the card, mip levels included; 0 while the picture is still loading. */
export function textureBytes(t: Texture): number {
  const packed = (t as CompressedTexture).isCompressedTexture ? (t.mipmaps as unknown as { data: { byteLength: number } }[]) : null
  if (packed?.length) return packed.reduce((n, m) => n + (m.data?.byteLength ?? 0), 0)
  const image = t.image as Picture | Picture[] | null | undefined
  const faces = Array.isArray(image) ? image : [image]
  let texels = 0
  for (const f of faces) texels += (f?.width ?? 0) * (f?.height ?? 0) * (f?.depth ?? 1)
  // Three-part colours are stored in four.
  const parts = t.format === RedFormat || t.format === AlphaFormat ? 1 : t.format === RGFormat ? 2 : 4
  const wide = t.type === FloatType || t.type === UnsignedIntType || t.type === IntType ? 4 : t.type === HalfFloatType ? 2 : 1
  const texel = t.type === UnsignedInt248Type ? 4 : parts * wide
  return Math.round(texels * texel * (t.generateMipmaps ? 4 / 3 : 1))
}

/** Every texture a material reads, custom shader values included. */
export function texturesOf(material: Material): Texture[] {
  const found = new Set<Texture>()
  const look = (v: unknown): void => {
    if (v instanceof Texture) found.add(v)
    else if (Array.isArray(v)) v.forEach(look)
  }
  Object.values(material).forEach(look)
  const uniforms = (material as ShaderMaterial).uniforms
  if (uniforms) for (const u of Object.values(uniforms)) look(u?.value)
  return [...found]
}

export interface TextureUse {
  name: string
  bytes: number
  width: number
  height: number
}

export class TextureMemoryTracker {
  private readonly users = new Map<Texture, number>()

  /** Count the textures of an object, a material or a texture; call the answer to stop counting them. */
  track(what: Object3D | Material | Texture): () => void {
    const own = new Set<Texture>()
    if (what instanceof Texture) own.add(what)
    else if (what instanceof Material) texturesOf(what).forEach((t) => own.add(t))
    else {
      what.traverse((o) => {
        const m = (o as Mesh).material as Material | Material[] | undefined
        if (m) for (const one of Array.isArray(m) ? m : [m]) texturesOf(one).forEach((t) => own.add(t))
      })
    }
    for (const t of own) this.users.set(t, (this.users.get(t) ?? 0) + 1)
    return () => {
      for (const t of own) {
        const n = (this.users.get(t) ?? 0) - 1
        if (n > 0) this.users.set(t, n)
        else this.users.delete(t)
      }
      own.clear()
    }
  }

  /** Largest first. */
  list(): TextureUse[] {
    const seen = new Set<string>()
    const out: TextureUse[] = []
    for (const t of this.users.keys()) {
      // Clones of a texture share one picture and one upload, unless they ask for another format.
      const key = `${t.source.uuid}/${t.format}/${t.type}/${t.colorSpace}/${t.generateMipmaps}`
      if (seen.has(key)) continue
      seen.add(key)
      const image = t.image as Picture | null
      out.push({ name: t.name || t.uuid, bytes: textureBytes(t), width: image?.width ?? 0, height: image?.height ?? 0 })
    }
    return out.sort((a, b) => b.bytes - a.bytes)
  }

  total(): { bytes: number; count: number } {
    const all = this.list()
    return { bytes: all.reduce((n, t) => n + t.bytes, 0), count: all.length }
  }

  /** The largest edge (a power of two, 64 at least) textures may have for the lot to fit; null when it fits as it is. */
  edgeFor(budget: number): number | null {
    const all = this.list()
    const at = (edge: number): number => all.reduce((n, t) => n + t.bytes * Math.min(1, edge / Math.max(1, t.width, t.height)) ** 2, 0)
    if (at(Infinity) <= budget) return null
    let edge = 4096
    while (edge > 64 && at(edge) > budget) edge /= 2
    return edge
  }

  clear(): void {
    this.users.clear()
  }
}
