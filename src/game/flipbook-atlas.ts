// Realism stage 8: the particle flipbook atlas made from Kenney's CC0 sprites (public/fx/flipbook.webp, built by
// tools/assets/flipbook.py). It has the same cells as the atlas look-and-move's fx.ts draws in code (look plan
// step 58, `FLIPBOOK`: 4 x 4 cells of 128 px; 0 the soft disc, 1-7 smoke growing and breaking up, 8-15 a
// flickering flame tongue, colours white-hot root to red tips). The overlap rule: that branch owns the particle
// code, this one only supplies the picture. Hook, once both are on main (one line after fx.ts makes its texture):
//   swapFlipbookImage(this.texture)
// The image is loaded after the menu and copied into the SAME texture object (no new shader program, no
// material change: safe mid-match on a phone); until it arrives, or if it fails, the coded atlas stays.

export const FLIPBOOK_ATLAS = {
  file: './fx/flipbook.webp',
  cells: 4,
  cell: 128,
  disc: 0,
  smoke: { first: 1, frames: 7 },
  flame: { first: 8, frames: 8 },
} as const

/** Atlas size in pixels (cells x cell). */
export function atlasSize(): number {
  return FLIPBOOK_ATLAS.cells * FLIPBOOK_ATLAS.cell
}

/** The cells a kind uses, in order. */
export function atlasCells(kind: 'disc' | 'smoke' | 'flame'): number[] {
  if (kind === 'disc') return [FLIPBOOK_ATLAS.disc]
  const k = FLIPBOOK_ATLAS[kind]
  return Array.from({ length: k.frames }, (_, i) => k.first + i)
}

/** What swapFlipbookImage needs of a texture (a THREE.Texture fits; kept structural so this file has no imports). */
interface Swappable {
  image: unknown
  needsUpdate: boolean
}

let loaded: Promise<HTMLImageElement | null> | null = null

/** Load the atlas once (after the menu) and put it in `tex` when it arrives at the right size. */
export function swapFlipbookImage(tex: Swappable): Promise<boolean> {
  if (typeof Image === 'undefined') return Promise.resolve(false)
  loaded ??= new Promise((done) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => done(img.naturalWidth === atlasSize() && img.naturalHeight === atlasSize() ? img : null)
    img.onerror = () => done(null)
    img.src = FLIPBOOK_ATLAS.file
  })
  return loaded.then((img) => {
    if (!img) return false
    tex.image = img
    tex.needsUpdate = true
    return true
  })
}
