// The one picture everything of the squads is drawn from: three banners, three shields and three rows of plain dyes.
// The shapes are the heraldry editor's; they are filled with the page's own 2D canvas, which takes a few milliseconds.
import { KIND, MOTIFS, colorGap, divisionPolys, outlineOf, type CutId, type Polys } from '../../bases/city-expansion/heraldry-editor/index.ts'
import { FACTION_HERALDRY } from '../../bases/city-expansion/heraldry-editor/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { SQUADS, colorOf, emblemColor, type Livery } from './rules.ts'

/** Pixels. `step`: from one squad's banner to the next (across), from one's shield and dyes to the next's (down). */
export const ATLAS = {
  width: 1024, height: 512,
  banner: { x: 4, y: 4, w: 216, h: 432, step: 224 },
  shield: { x: 680, y: 2, w: 138, h: 165.6, step: 170 },
  dyes: { x: 840, y: 0, w: 46, h: 170 },
} as const
/** The plain dyes of a row, from the left. */
export const PLAIN = ['trim', 'cape', 'field', 'wood'] as const
export type Plain = (typeof PLAIN)[number]
const WOOD = 0x4a3522

export type Pen = Pick<CanvasRenderingContext2D,
  'save' | 'restore' | 'beginPath' | 'moveTo' | 'lineTo' | 'closePath' | 'fill' | 'clip' | 'stroke' | 'translate' | 'scale' | 'fillRect' | 'clearRect' | 'fillStyle' | 'strokeStyle' | 'lineWidth' | 'lineJoin' | 'globalAlpha'>

const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`

function path(pen: Pen, polys: Polys, k = 1, cx = 0, cy = 0, up = false): void {
  pen.beginPath()
  for (const p of polys) {
    p.forEach(([x, y], i) => pen[i ? 'lineTo' : 'moveTo'](cx + x * k, cy + (up ? -y : y) * k))
    pen.closePath()
  }
}

const shade = (c: number, k: number): number => [16, 8, 0].reduce((o, s) => o | (Math.min(255, Math.round(((c >> s) & 255) * k)) << s), 0)

/** One banner or shield with its upper left corner at (x, y), `size` pixels wide. */
export function paintPiece(pen: Pen, kind: 'banner' | 'shield', l: Livery, faction: FactionId, x: number, y: number, size: number): void {
  const { w, h, cx, cy, r } = KIND[kind]
  const cut: CutId = FACTION_HERALDRY[faction].cuts[0]
  const outline = [outlineOf(kind, cut, kind === 'shield' ? l.shape : faction)]
  const ground = colorOf(kind === 'shield' ? l.face : l.field)
  const second = colorOf(l.second)
  const trim = colorOf(l.trim)
  const thread = emblemColor(l.trim, kind === 'shield' ? l.face : l.field)
  pen.save()
  pen.translate(x, y)
  pen.scale(size / w, size / w)
  path(pen, outline)
  pen.save()
  pen.clip()
  pen.fillStyle = css(ground)
  pen.fillRect(0, 0, w, h)
  pen.fillStyle = css(second)
  path(pen, divisionPolys(l.division, w, h, cx, cy))
  pen.fill('evenodd')
  // (a parting may pass behind the emblem in a colour it would be lost on: a round of the ground's own lies between)
  const { main, accent } = MOTIFS[l.motif]
  if (l.division !== 'plain' && colorGap(second, thread) < 34) {
    pen.fillStyle = css(ground)
    path(pen, [Array.from({ length: 32 }, (_, i) => [Math.cos(i * Math.PI / 16) * 1.32, Math.sin(i * Math.PI / 16) * 1.32] as const)], r, cx, cy)
    pen.fill()
  }
  pen.fillStyle = css(thread)
  path(pen, main, r, cx, cy, true)
  pen.fill('evenodd')
  pen.fillStyle = css(shade(thread, 0.62))
  path(pen, accent, r, cx, cy, true)
  pen.fill('evenodd')
  if (kind === 'shield') {
    // lit from the upper left, as beaten plate is
    pen.globalAlpha = 0.13
    pen.fillStyle = '#ffffff'
    path(pen, [[[0, 0], [w / 2, 0], [w / 2, h], [0, h]]])
    pen.fill()
    pen.globalAlpha = 1
  }
  // the hem or rim, half of it inside the outline
  pen.lineJoin = 'round'
  path(pen, outline)
  pen.lineWidth = kind === 'shield' ? 0.17 : 0.13
  pen.strokeStyle = css(shade(trim, 0.55))
  pen.stroke()
  pen.lineWidth = kind === 'shield' ? 0.13 : 0.1
  pen.strokeStyle = css(trim)
  pen.stroke()
  pen.restore()
  pen.restore()
}

/** All of it. `liveries` in the order of SQUADS. */
export function paintAtlas(pen: Pen, liveries: readonly Livery[], faction: FactionId): void {
  const { width, height, banner, shield, dyes } = ATLAS
  pen.clearRect(0, 0, width, height)
  SQUADS.forEach((_, i) => {
    const l = liveries[i]
    paintPiece(pen, 'banner', l, faction, banner.x + i * banner.step, banner.y, banner.w)
    paintPiece(pen, 'shield', l, faction, shield.x, shield.y + i * shield.step, shield.w)
    PLAIN.forEach((p, k) => {
      pen.fillStyle = css(p === 'wood' ? WOOD : colorOf(l[p]))
      pen.fillRect(dyes.x + k * dyes.w, dyes.y + i * dyes.h, dyes.w, dyes.h)
    })
  })
}
