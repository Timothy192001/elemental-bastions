// The carved face of the plaque, painted once into one canvas and again only when a record falls: planks, and letters cut
// into them. The same picture is the colour and the relief, so what is dark lies deep and the gilded numbers stand out.
import { makeRng } from '../../bases/core/index.ts'
import type { Line } from './rules.ts'

export const PICTURE = { w: 1152, h: 768 } as const
const FONT = 'Georgia, "Times New Roman", serif'
const WOOD = { plank: '#a87642', dark: '#63401f', light: '#d9ab72', cut: '#1c0e06', edge: '#e6bf8c', gold: '#ffe98f', dim: '#7a5330' } as const
const PLANKS = 5

function planks(c: CanvasRenderingContext2D): void {
  const { w, h } = PICTURE
  const rnd = makeRng(73)
  const tall = h / PLANKS
  for (let p = 0; p < PLANKS; p++) {
    const y = p * tall
    c.fillStyle = WOOD.plank
    c.fillRect(0, y, w, tall)
    c.globalAlpha = 0.05 + rnd() * 0.1
    c.fillStyle = p % 2 ? WOOD.dark : WOOD.light
    c.fillRect(0, y, w, tall)
    // the grain runs along the plank
    for (let i = 0; i < 46; i++) {
      const at = y + rnd() * tall
      const sway = 2 + rnd() * 5
      c.globalAlpha = 0.06 + rnd() * 0.16
      c.strokeStyle = rnd() < 0.7 ? WOOD.dark : WOOD.light
      c.lineWidth = 0.8 + rnd() * 2
      c.beginPath()
      c.moveTo(0, at)
      c.bezierCurveTo(w * 0.3, at - sway, w * 0.6, at + sway, w, at + (rnd() - 0.5) * sway)
      c.stroke()
    }
    c.globalAlpha = 1
    c.fillStyle = WOOD.cut
    if (p) c.fillRect(0, y - 2, w, 4)
  }
}

/** Letters cut into the wood: their far edge in shade, their near one in the light. */
function cut(c: CanvasRenderingContext2D, text: string, x: number, y: number, room: number, color: string): void {
  c.fillStyle = WOOD.edge
  c.fillText(text, x + 1.5, y + 2.5, room)
  c.fillStyle = color
  c.fillText(text, x, y, room)
}

function gilded(c: CanvasRenderingContext2D, text: string, x: number, y: number, room: number): void {
  c.fillStyle = WOOD.cut
  for (const [dx, dy] of [[-3, -2], [3, -2], [-3, 3], [3, 6]]) c.fillText(text, x + dx, y + dy, room)
  c.fillStyle = WOOD.gold
  c.fillText(text, x, y, room)
}

export function carve(c: CanvasRenderingContext2D, lines: readonly Line[]): void {
  const { w, h } = PICTURE
  planks(c)
  c.textBaseline = 'alphabetic'
  c.textAlign = 'center'
  c.font = `700 84px ${FONT}`
  cut(c, 'PERSONAL BESTS', w / 2, 104, w - 140, WOOD.cut)
  const top = 142
  const row = (h - top - 14) / lines.length
  lines.forEach((l, i) => {
    const y = top + i * row
    c.fillStyle = WOOD.edge
    c.fillRect(56, y + 3, w - 112, 3)
    c.fillStyle = WOOD.cut
    c.fillRect(56, y, w - 112, 4)
    c.textAlign = 'left'
    c.font = `700 70px ${FONT}`
    cut(c, l.name, 60, y + 72, 600, WOOD.cut)
    c.font = `700 50px ${FONT}`
    cut(c, l.note, 62, y + 128, 600, WOOD.cut)
    c.textAlign = 'right'
    c.font = `700 104px ${FONT}`
    if (l.set) gilded(c, l.value, w - 60, y + 112, 410)
    else {
      // (a groove that waits for its number)
      c.fillStyle = WOOD.dim
      c.fillRect(w - 250, y + 72, 190, 12)
    }
  })
}
