// The Banner Weaver's banners: looks only (pure). A banner is a few colours, a cut of the cloth and a faction's mark;
// `bannerColor` says what colour any point of it is, so the cloth in the world and the picture on the screen are the
// same thing. `NoPower` makes the compiler refuse one with a stat, gold or any other number that matters in play.

import type { NoPower } from '../../progression/cosmetics/index.ts'
import type { FactionId } from '../../core/index.ts'

export type BannerCut = 'plain' | 'pale' | 'chevron' | 'sash' | 'quarters' | 'rays'

export interface Banner extends NoPower {
  readonly id: string
  readonly faction: FactionId
  readonly name: string
  readonly note: string
  readonly shards: number
  readonly cut: BannerCut
  /** 0xrrggbb: the cloth, its second colour, and the mark with the border. */
  readonly field: number
  readonly second: number
  readonly mark: number
}

/** Bought, used and paid for in the same way everywhere: a plain one is within reach after two or three wins. */
export const BANNER_PRICES = { plain: 6, woven: 9, grand: 14 } as const
const P = BANNER_PRICES

export const BANNERS: readonly Banner[] = [
  { id: 'stone-quarryman', faction: 'stone', name: 'Quarryman', note: 'Undyed linen, moss mark.', shards: P.plain, cut: 'plain', field: 0xb5a684, second: 0xa08f6a, mark: 0x3a4a2c },
  { id: 'stone-strata', faction: 'stone', name: 'Strata', note: 'One broad vein down the middle.', shards: P.woven, cut: 'pale', field: 0x4a5a38, second: 0x6f6a52, mark: 0xd8cda8 },
  { id: 'stone-lintel', faction: 'stone', name: 'Lintel', note: 'A chevron like a gable.', shards: P.woven, cut: 'chevron', field: 0x3d3f3a, second: 0x7c6a44, mark: 0xc9b98e },
  { id: 'stone-old-hill', faction: 'stone', name: 'Old Hill', note: 'Quartered, with copper thread.', shards: P.grand, cut: 'quarters', field: 0x2e4028, second: 0x59492f, mark: 0xc78a4e },

  { id: 'flame-kiln', faction: 'flame', name: 'Kiln Cloth', note: 'Madder red, soot mark.', shards: P.plain, cut: 'plain', field: 0x8f2a20, second: 0x7a2119, mark: 0x1f1614 },
  { id: 'flame-wick', faction: 'flame', name: 'Wick', note: 'A bright seam in dark cloth.', shards: P.woven, cut: 'pale', field: 0x2a1f1d, second: 0x9a3a1c, mark: 0xe2a748 },
  { id: 'flame-forge-door', faction: 'flame', name: 'Forge Door', note: 'Rays from the mark outward.', shards: P.woven, cut: 'rays', field: 0x7c1f1a, second: 0x9c3820, mark: 0xeac27a },
  { id: 'flame-last-coal', faction: 'flame', name: 'Last Coal', note: 'Black and ember, brass border.', shards: P.grand, cut: 'chevron', field: 0x1c1716, second: 0xa8441e, mark: 0xd9a24a },

  { id: 'gale-sailcloth', faction: 'gale', name: 'Sailcloth', note: 'Bleached canvas, slate mark.', shards: P.plain, cut: 'plain', field: 0xd9d2bf, second: 0xc4bca8, mark: 0x4c5d6b },
  { id: 'gale-crosswind', faction: 'gale', name: 'Crosswind', note: 'A sash from hip to shoulder.', shards: P.woven, cut: 'sash', field: 0xc9cdcb, second: 0x6d8799, mark: 0x2f3e4a },
  { id: 'gale-high-reed', faction: 'gale', name: 'High Reed', note: 'Straw and sky.', shards: P.woven, cut: 'pale', field: 0x7f9bab, second: 0xd8c793, mark: 0xf0ead8 },
  { id: 'gale-clear-morning', faction: 'gale', name: 'Clear Morning', note: 'Rays of saffron thread.', shards: P.grand, cut: 'rays', field: 0x52687a, second: 0x6f8594, mark: 0xe0a94e },

  { id: 'tide-harbour', faction: 'tide', name: 'Harbour', note: 'Woad blue, pale mark.', shards: P.plain, cut: 'plain', field: 0x274f74, second: 0x1f4262, mark: 0xd9e4e4 },
  { id: 'tide-undertow', faction: 'tide', name: 'Undertow', note: 'A sash of green water.', shards: P.woven, cut: 'sash', field: 0x173a56, second: 0x2f7a78, mark: 0xcfe3df },
  { id: 'tide-salt-line', faction: 'tide', name: 'Salt Line', note: 'White cloth, one deep fold of blue.', shards: P.woven, cut: 'chevron', field: 0xd4dcd9, second: 0x35688c, mark: 0x173a56 },
  { id: 'tide-still-glass', faction: 'tide', name: 'Still Glass', note: 'Quartered, with silver thread.', shards: P.grand, cut: 'quarters', field: 0x123049, second: 0x2a5f80, mark: 0xb9c9cf },
]

const byId = new Map(BANNERS.map((b) => [b.id, b]))
export const bannerById = (id: string): Banner | undefined => byId.get(id)
export const bannersOf = (faction: FactionId): readonly Banner[] => BANNERS.filter((b) => b.faction === faction)

/** A banner is this much taller than it is wide. */
export const BANNER_RATIO = 1.6

/** Is a point of the mark's own square (-1..1, y up) inside the faction's mark. */
export function inMark(faction: FactionId, x: number, y: number): boolean {
  const r = Math.hypot(x, y)
  if (faction === 'stone') {
    // two peaks over a cut block
    const peak = (cx: number, top: number, w: number): boolean => y > -0.3 && y < top - Math.abs(x - cx) * w
    return (peak(-0.22, 0.85, 1.35) && !(Math.abs(y - 0.08 - (x + 0.22) * 0.5) < 0.05 && x > -0.35)) || peak(0.46, 0.38, 1.35)
      || (y < -0.42 && y > -0.8 && Math.abs(x) < 0.84 && Math.abs(x) > 0.05)
  }
  if (faction === 'flame') {
    // a tongue of flame that leans, and the hollow in it
    const t = (y + 0.9) / 1.8
    if (t < 0 || t > 1) return false
    const mid = 0.2 * Math.sin(t * 4.2) * t
    const wide = 0.66 * Math.sqrt(t * 2.6) * (1 - t) ** 0.85 * 1.25
    const inner = (y + 0.62) / 0.85
    const hollow = inner > 0 && inner < 1 && Math.abs(x - mid * 0.4) < 0.3 * Math.sqrt(inner * 2.4) * (1 - inner)
    return Math.abs(x - mid) < wide && !hollow
  }
  if (faction === 'tide') {
    // three rolling lines in a round
    if (r > 0.9) return false
    if (r > 0.78) return true
    const w = y + 0.13 * Math.sin(x * 5.6)
    return Math.abs(w) < 0.085 || Math.abs(w - 0.34) < 0.075 || Math.abs(w + 0.34) < 0.075
  }
  // gale: one line that curls in on itself, and the breath under it
  const a = Math.atan2(y - 0.12, x)
  const s = Math.hypot(x, y - 0.12)
  for (let k = 0; k < 2; k++) if (Math.abs(s - (0.14 + 0.085 * (a + Math.PI + k * Math.PI * 2) * 0.62)) < 0.062) return true
  return x > -0.75 && x < 0.62 - (y + 0.86) * 0.4 && (Math.abs(y + 0.62) < 0.06 || (Math.abs(y + 0.84) < 0.05 && x < 0.3))
}

/** Which of a banner's three colours is at `u` (0 left - 1 right), `v` (0 foot - 1 head). */
export function bannerPart(b: Pick<Banner, 'faction' | 'cut'>, u: number, v: number): 'field' | 'second' | 'mark' {
  const x = u * 2 - 1
  const y = (v * 2 - 1) * BANNER_RATIO
  const edge = Math.min(1 - Math.abs(x), BANNER_RATIO - Math.abs(y))
  if (edge > 0.07 && edge < 0.12) return 'mark'
  if (edge <= 0.07) return 'second'
  if (inMark(b.faction, x / 0.6, (y - 0.12) / 0.6)) return 'mark'
  const second =
    b.cut === 'pale' ? Math.abs(x) < 0.36
    : b.cut === 'chevron' ? y < -0.42 - Math.abs(x) * 0.6 + 0.35 && y > -1.02 - Math.abs(x) * 0.6 + 0.35
    : b.cut === 'sash' ? Math.abs(y - x * 1.45) < 0.52
    : b.cut === 'quarters' ? x > 0 !== y > 0.12
    : b.cut === 'rays' ? Math.floor(((Math.atan2(y - 0.12, x) + Math.PI) / Math.PI) * 8) % 2 === 0
    : false
  return second ? 'second' : 'field'
}

/** An RGBA picture of a banner, first row at the foot (as a texture wants it) or at the head (as a page does). */
export function bannerPixels(b: Banner, width: number, headFirst = false): { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number } {
  const height = Math.round(width * BANNER_RATIO)
  const data = new Uint8ClampedArray(width * height * 4)
  const taps = [0.25, 0.75]
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      let r = 0, g = 0, bl = 0
      for (const dy of taps) for (const dx of taps) {
        const v = (j + dy) / height
        const c = b[bannerPart(b, (i + dx) / width, headFirst ? 1 - v : v)]
        r += c >> 16
        g += (c >> 8) & 255
        bl += c & 255
      }
      const at = (j * width + i) * 4
      // (the weave: a thread over, a thread under)
      const weave = 0.25 * (1 + ((i + j) % 2 ? -0.03 : 0.02))
      data[at] = r * weave
      data[at + 1] = g * weave
      data[at + 2] = bl * weave
      data[at + 3] = 255
    }
  }
  return { data, width, height }
}
