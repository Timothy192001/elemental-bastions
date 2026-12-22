/**
 * How big a dropped-in fighter's pictures stay on a device. character-forge paints for a close-up (V68: 24 pictures up to
 * 2048 pixels, about 146 MB once they are on the graphics chip); on a phone's screen the whole fighter is a few hundred
 * pixels tall, and two of them would take more memory than the rest of the game. So a touch device keeps every picture at
 * half its size (a quarter of the memory), done once as the file opens, before anything is drawn. A computer keeps them.
 */
import type { Material, Object3D, Source, Texture } from 'three'

export const PICTURES = {
  /** nothing is kept wider than this on a touch device ... */
  touch: 1024,
  /** ... every picture halves once, but none under this */
  least: 256,
}

/** The size a picture is kept at: halved (its shape kept) on a touch device. */
export function pictureSize(w: number, h: number, touch: boolean): [number, number] {
  if (!touch) return [w, h]
  let k = Math.min(w, h) / 2 >= PICTURES.least ? 0.5 : 1
  while (Math.max(w, h) * k > PICTURES.touch && Math.min(w, h) * k > 1) k /= 2
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]
}

/** Megabytes a picture takes on the graphics chip (four bytes a pixel, and a third more for its smaller copies). */
export const pictureMegabytes = (w: number, h: number): number => (w * h * 4 * 4) / 3 / 1e6

type Drawn = ImageBitmap | HTMLImageElement | HTMLCanvasElement

/** A smaller copy of a picture, or null when this browser cannot make one that keeps the colours under its see-through parts. */
async function smaller(from: Drawn, w: number, h: number, clear: boolean): Promise<Drawn | null> {
  try {
    const b = await createImageBitmap(from, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    if (b.width === w && b.height === h) return b
    b.close()
  } catch {
    // (an older browser: by hand)
  }
  if (clear) return null
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  if (!g) return null
  g.imageSmoothingQuality = 'high'
  g.drawImage(from, 0, 0, w, h)
  return c
}

/** Keep the pictures of everything under `root` at the size for this device. Returns the megabytes before and after. */
export async function fitPictures(root: Object3D, touch: boolean): Promise<{ was: number; now: number }> {
  const all = new Map<Source, { of: Texture[]; clear: boolean }>()
  root.traverse((o) => {
    for (const m of [(o as Object3D & { material?: Material | Material[] }).material ?? []].flat()) {
      for (const [name, v] of Object.entries(m) as [string, Texture | null][]) {
        if (!v?.isTexture) continue
        const had = all.get(v.source) ?? { of: [], clear: false }
        had.of.push(v)
        if ((name === 'map' && (m.transparent || m.alphaTest > 0)) || name === 'alphaMap') had.clear = true
        all.set(v.source, had)
      }
    }
  })
  let was = 0
  let now = 0
  for (const [source, { of, clear }] of all) {
    const from = source.data as Drawn | null
    if (!from?.width || !from.height) continue
    was += pictureMegabytes(from.width, from.height)
    const [w, h] = pictureSize(from.width, from.height, touch)
    const small = w === from.width && h === from.height ? null : await smaller(from, w, h, clear)
    now += small ? pictureMegabytes(w, h) : pictureMegabytes(from.width, from.height)
    if (!small) continue
    source.data = small
    for (const t of of) t.needsUpdate = true
    if ('close' in from) from.close()
  }
  return { was, now }
}
