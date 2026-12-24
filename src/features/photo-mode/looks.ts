// The faction filters (pure). Each is the same few steps twice over: as CSS over the running picture, where the browser's
// compositor does the work, and as sums over the saved picture's pixels. (`ctx.filter` would save the second half, but
// Safari does not have it.) The steps are CSS's own filter functions, in this order, then a tint and a dark edge.
import { FACTION_COLORS, FACTION_NAMES, type FactionId } from '../../bases/core/index.ts'

export type LookId = 'none' | FactionId

export interface Look {
  readonly id: LookId
  readonly label: string
  /** the dot on its button, as CSS */
  readonly color: string
  /** 1 leaves each of these as it is, but for `sepia`, where 0 does */
  readonly brightness: number
  readonly contrast: number
  readonly saturate: number
  readonly sepia: number
  /** red, green, blue (0-255) and how much of it (0-1) */
  readonly tint: readonly [number, number, number, number]
  /** how dark the corners get (0-1) */
  readonly edge: number
}

const PLAIN = { brightness: 1, contrast: 1, saturate: 1, sepia: 0, tint: [0, 0, 0, 0], edge: 0 } as const

const GRADES: Readonly<Record<FactionId, Omit<Look, 'id' | 'label' | 'color'>>> = {
  stone: { brightness: 1.02, contrast: 1.12, saturate: 0.82, sepia: 0.22, tint: [116, 128, 66, 0.1], edge: 0.42 },
  tide: { brightness: 1.03, contrast: 1.06, saturate: 0.92, sepia: 0, tint: [28, 104, 168, 0.17], edge: 0.34 },
  flame: { brightness: 1.03, contrast: 1.12, saturate: 1.24, sepia: 0.12, tint: [226, 78, 18, 0.13], edge: 0.44 },
  gale: { brightness: 1.09, contrast: 0.94, saturate: 0.86, sepia: 0, tint: [246, 226, 178, 0.14], edge: 0.16 },
}

const ORDER: readonly FactionId[] = ['flame', 'tide', 'stone', 'gale']

export const LOOKS: readonly Look[] = [
  { id: 'none', label: 'None', color: '#cfc6b4', ...PLAIN },
  ...ORDER.map((id): Look => ({ id, label: FACTION_NAMES[id], color: `#${FACTION_COLORS[id].accent.toString(16).padStart(6, '0')}`, ...GRADES[id] })),
]

export const lookOf = (id: LookId): Look => LOOKS.find((l) => l.id === id) ?? LOOKS[0]

export const nextLook = (id: LookId): LookId => LOOKS[(LOOKS.findIndex((l) => l.id === id) + 1) % LOOKS.length].id

/** Where the dark edge begins, as a share of the way from the middle to a corner. */
const EDGE_FROM = 0.5
const EDGE_COLOR = [10, 8, 6] as const

/** For the picture's `style.filter`; empty where there is nothing to do. */
export function lookFilter(l: Look): string {
  return l.id === 'none' ? '' : `brightness(${l.brightness}) contrast(${l.contrast}) saturate(${l.saturate}) sepia(${l.sepia})`
}

/** For the `background` of the sheet over the picture. */
export function lookSheet(l: Look): string {
  if (l.id === 'none') return 'none'
  const [r, g, b, a] = l.tint
  const edge = EDGE_COLOR.join(',')
  return `radial-gradient(ellipse farthest-corner at 50% 50%,rgba(${edge},0) ${EDGE_FROM * 100}%,rgba(${edge},${l.edge}) 100%),linear-gradient(rgba(${r},${g},${b},${a}),rgba(${r},${g},${b},${a}))`
}

const clip = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : v)

/** Does to a picture's pixels (RGBA, `w` by `h`) what `lookFilter` and `lookSheet` do to it on the page. */
export function developPixels(px: Uint8ClampedArray, w: number, h: number, l: Look): void {
  if (l.id === 'none') return
  const { brightness, contrast, saturate: s, sepia, tint, edge } = l
  const lift = 127.5 * (1 - contrast)
  const p = 1 - sepia
  const [tr, tg, tb, ta] = tint
  const [er, eg, eb] = EDGE_COLOR
  for (let y = 0, i = 0; y < h; y++) {
    const v = ((y + 0.5) / h) * 2 - 1
    for (let x = 0; x < w; x++, i += 4) {
      let r = clip(clip(px[i] * brightness) * contrast + lift)
      let g = clip(clip(px[i + 1] * brightness) * contrast + lift)
      let b = clip(clip(px[i + 2] * brightness) * contrast + lift)
      const grey = (0.213 * r + 0.715 * g + 0.072 * b) * (1 - s)
      r = clip(grey + r * s)
      g = clip(grey + g * s)
      b = clip(grey + b * s)
      if (sepia > 0) {
        const r1 = r * (0.393 + 0.607 * p) + g * (0.769 - 0.769 * p) + b * (0.189 - 0.189 * p)
        const g1 = r * (0.349 - 0.349 * p) + g * (0.686 + 0.314 * p) + b * (0.168 - 0.168 * p)
        const b1 = r * (0.272 - 0.272 * p) + g * (0.534 - 0.534 * p) + b * (0.131 + 0.869 * p)
        r = clip(r1)
        g = clip(g1)
        b = clip(b1)
      }
      r += (tr - r) * ta
      g += (tg - g) * ta
      b += (tb - b) * ta
      const u = ((x + 0.5) / w) * 2 - 1
      const far = Math.sqrt((u * u + v * v) / 2)
      if (far > EDGE_FROM) {
        const k = ((far - EDGE_FROM) / (1 - EDGE_FROM)) * edge
        r += (er - r) * k
        g += (eg - g) * k
        b += (eb - b) * k
      }
      px[i] = r
      px[i + 1] = g
      px[i + 2] = b
    }
  }
}
