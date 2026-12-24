// A base drawn small: from above at a slant for the cards, straight down for the plan. Plain 2D canvas, no Three, so
// thirteen cards cost nothing to open.
import { BASE_THEMES } from '../../layout/index.ts'
import type { FactionId } from '../../core/index.ts'
import { CELL, PLOT_HALF, footprint, type BaseLayout, type PlacedPiece } from './baseLayout.ts'
import { PIECES, type PieceKind } from './pieces.ts'

interface Look {
  ground: number
  road: number
  /** The land the plot is cut out of, and what lies round it. */
  cliff: number
  wall: number
  house: number
  roof: number
  trim: number
  glow: number
  leaf: number
}

const look = (f: FactionId, more: Omit<Look, 'ground' | 'wall' | 'trim' | 'glow'>): Look => ({ ...BASE_THEMES[f].palette, ...more })

const LOOKS: Readonly<Record<FactionId, Look>> = {
  stone: look('stone', { road: 0x99938a, cliff: 0x4b3d2c, house: 0xa38f6d, roof: 0x4c6148, leaf: 0x5f8a3c }),
  tide: look('tide', { road: 0xe4eef1, cliff: 0x2a78a8, house: 0xf0f6f8, roof: 0x2b7fb9, leaf: 0x6fb3a4 }),
  flame: look('flame', { road: 0x5b4b45, cliff: 0x8c2f18, house: 0x4a3d3b, roof: 0x8e2420, leaf: 0xb8502c }),
  gale: look('gale', { road: 0xe9e2cd, cliff: 0xb9ab8d, house: 0xf1ebdc, roof: 0x7fa3b8, leaf: 0x7f9d56 }),
}

/** 0xrrggbb made lighter (above 1) or darker, as a CSS colour. */
function css(color: number, k = 1, alpha = 1): string {
  const c = [16, 8, 0].map((s) => Math.min(255, Math.round(((color >> s) & 255) * k)))
  return `rgba(${c[0]},${c[1]},${c[2]},${alpha})`
}

function sized(canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D | null {
  const k = Math.min(2, globalThis.devicePixelRatio || 1)
  canvas.width = Math.round(width * k)
  canvas.height = Math.round(height * k)
  const g = canvas.getContext('2d')
  g?.setTransform(k, 0, 0, k, 0, 0)
  return g
}

type P3 = readonly [x: number, y: number, z: number]

/** The card's picture, `width` by `height` CSS pixels. The gate faces the lower left. */
export function drawBasePicture(canvas: HTMLCanvasElement, layout: BaseLayout, width: number, height: number): void {
  const ctx = sized(canvas, width, height)
  if (!ctx) return
  const g = ctx
  const c = LOOKS[layout.faction]
  const half = PLOT_HALF[layout.plotLevel] * CELL
  // A small plot is drawn a little smaller, so a starter city does not pass for a fortress.
  const fit = Math.max(half, 30) + 2
  const s = Math.min(width / (4 * fit * 0.866), height / (2 * fit + 20))
  const ox = width / 2
  const oy = height / 2 + 5 * s
  const at = (p: P3): [number, number] => [ox + (p[0] - p[2]) * 0.866 * s, oy + (p[0] + p[2]) * 0.5 * s - p[1] * s]

  const face = (color: string, ...pts: P3[]): void => {
    g.beginPath()
    for (const p of pts) g.lineTo(...at(p))
    g.closePath()
    g.fillStyle = color
    g.fill()
    // A hair of the same colour closes the seams between faces.
    g.strokeStyle = color
    g.lineWidth = 0.4
    g.stroke()
  }
  const box = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, color: number, top = 1.12): void => {
    face(css(color, 0.86), [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1])
    face(css(color, 0.64), [x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0])
    face(css(color, top), [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1])
  }
  /** A hipped roof: its ridge runs along the longer side, and is a point on a square. */
  const roof = (x0: number, z0: number, x1: number, z1: number, y: number, rise: number, color: number, over = 0.35): void => {
    ;[x0, z0, x1, z1] = [x0 - over, z0 - over, x1 + over, z1 + over]
    const run = Math.min(x1 - x0, z1 - z0) / 2
    const [ax, az] = [x0 + run, z0 + run]
    const [bx, bz] = [x1 - run, z1 - run]
    const top = y + rise
    face(css(color, 1.2), [x0, y, z0], [x1, y, z0], [bx, top, az], [ax, top, az])
    face(css(color, 1.12), [x0, y, z0], [x0, y, z1], [ax, top, bz], [ax, top, az])
    face(css(color, 0.72), [x1, y, z0], [x1, y, z1], [bx, top, bz], [bx, top, az])
    face(css(color, 0.95), [x0, y, z1], [x1, y, z1], [bx, top, bz], [ax, top, bz])
  }
  const disc = (x: number, y: number, z: number, r: number, color: string): void => {
    const [px, py] = at([x, y, z])
    g.beginPath()
    g.ellipse(px, py, r * 1.22 * s, r * 0.7 * s, 0, 0, Math.PI * 2)
    g.fillStyle = color
    g.fill()
  }
  const ball = (x: number, y: number, z: number, r: number, color: string): void => {
    const [px, py] = at([x, y, z])
    g.beginPath()
    g.arc(px, py, r * s, 0, Math.PI * 2)
    g.fillStyle = color
    g.fill()
  }

  // The land.
  const depth = layout.faction === 'gale' ? 9 : 4
  box(-half - 1.5, -half - 1.5, half + 1.5, half + 1.5, -depth, -0.2, c.cliff, 0.9)
  face(css(c.ground), [-half, 0, -half], [half, 0, -half], [half, 0, half], [-half, 0, half])
  face(css(c.road), [-2, 0, 0], [2, 0, 0], [2, 0, half + 1.5], [-2, 0, half + 1.5])
  face(css(c.road), [-4, 0, -4], [4, 0, -4], [4, 0, 4], [-4, 0, 4])

  const draw: Record<PieceKind, (p: PlacedPiece, x0: number, z0: number, x1: number, z1: number, up: number) => void> = {
    wall(_p, x0, z0, x1, z1, up) {
      box(x0, z0, x1, z1, 0, 4.4 * up, c.wall)
    },
    watchtower(_p, x0, z0, x1, z1, up) {
      box(x0, z0, x1, z1, 0, 7 * up, c.wall)
      if (layout.faction === 'stone') box(x0 - 0.3, z0 - 0.3, x1 + 0.3, z1 + 0.3, 7 * up, 8 * up, c.wall, 0.8)
      else roof(x0, z0, x1, z1, 7 * up, layout.faction === 'tide' ? 6 : 4, c.roof)
    },
    gatehouse(p, x0, z0, x1, z1, up) {
      box(x0, z0, x1, z1, 0, 6.2 * up, c.wall)
      const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2]
      if (p.turn === 0) face(css(0x120e0c), [mx - 2, 0, z1], [mx + 2, 0, z1], [mx + 2, 3, z1], [mx, 4.2, z1], [mx - 2, 3, z1])
      if (p.turn === 1) face(css(0x120e0c), [x1, 0, mz - 2], [x1, 0, mz + 2], [x1, 3, mz + 2], [x1, 4.2, mz], [x1, 3, mz - 2])
      const turned = p.turn % 2 === 1
      for (const [a, b] of [[0, 4], [12, 16]]) {
        const r = turned ? ([x0, z0 + a, x1, z0 + b] as const) : ([x0 + a, z0, x0 + b, z1] as const)
        box(...r, 6.2 * up, 8 * up, c.wall)
        if (layout.faction !== 'stone') roof(...r, 8 * up, 2.8, c.roof)
      }
    },
    keep(_p, x0, z0, x1, z1, up) {
      box(x0, z0, x1, z1, 0, 6 * up, c.wall)
      box(x0 + 2, z0 + 2, x1 - 2, z1 - 2, 6 * up, 11 * up, c.house)
      roof(x0 + 2, z0 + 2, x1 - 2, z1 - 2, 11 * up, 4.5, c.roof, 0.7)
      ball((x0 + x1) / 2, 11 * up + 5, (z0 + z1) / 2, 0.8, css(c.glow))
      for (const x of [x0 + 2.5, x0 + 5.5, x0 + 8.5]) face(css(c.glow, 0.95), [x, 3, z1], [x + 1, 3, z1], [x + 1, 4.8, z1], [x, 4.8, z1])
    },
    house(_p, x0, z0, x1, z1, up) {
      box(x0 + 0.7, z0 + 0.7, x1 - 0.7, z1 - 0.7, 0, 3 * up, c.house)
      roof(x0 + 0.7, z0 + 0.7, x1 - 0.7, z1 - 0.7, 3 * up, 2.4, c.roof)
    },
    hall(_p, x0, z0, x1, z1, up) {
      box(x0 + 0.6, z0 + 0.6, x1 - 0.6, z1 - 0.6, 0, 4.6 * up, c.house)
      roof(x0 + 0.6, z0 + 0.6, x1 - 0.6, z1 - 0.6, 4.6 * up, 3.4, c.trim)
    },
    workshop(_p, x0, z0, x1, z1, up) {
      box(x0 + 0.6, z0 + 0.6, x1 - 0.6, z1 - 0.6, 0, 3.4 * up, c.house)
      face(css(0xff8a3c), [x1 - 0.6, 0.4, z0 + 2.4], [x1 - 0.6, 0.4, z1 - 2.4], [x1 - 0.6, 2.4, z1 - 2.4], [x1 - 0.6, 2.4, z0 + 2.4])
      roof(x0 + 0.6, z0 + 0.6, x1 - 0.6, z1 - 0.6, 3.4 * up, 2.6, c.roof)
      box(x0 + 1.6, z0 + 1.6, x0 + 2.8, z0 + 2.8, 3.4 * up, 7.4 * up, c.wall)
      ball(x0 + 2.2, 7.4 * up + 0.6, z0 + 2.2, 0.7, css(0xff9a4c))
    },
    storehouse(_p, x0, z0, x1, z1, up) {
      box(x0 + 0.5, z0 + 0.5, x1 - 0.5, z1 - 0.5, 0, 3 * up, c.house)
      roof(x0 + 0.5, z0 + 0.5, x1 - 0.5, z1 - 0.5, 3 * up, 1.7, c.wall)
    },
    stall(_p, x0, z0, x1, z1) {
      box(x0 + 0.8, z0 + 0.8, x1 - 0.8, z1 - 0.8, 0, 1.1, 0x7a5a38)
      roof(x0 + 0.5, z0 + 0.5, x1 - 0.5, z1 - 0.5, 2.1, 1, c.trim, 0)
    },
    'training-yard'(_p, x0, z0, x1, z1) {
      box(x0 + 0.3, z0 + 0.3, x1 - 0.3, z1 - 0.3, 0, 0.25, 0xc2a06a)
      const long = x1 - x0 > z1 - z0
      for (const k of [0.2, 0.5, 0.8]) {
        const [x, z] = long ? [x0 + (x1 - x0) * k, (z0 + z1) / 2] : [(x0 + x1) / 2, z0 + (z1 - z0) * k]
        box(x - 0.35, z - 0.35, x + 0.35, z + 0.35, 0.25, 2.2, 0x6e4a2a)
      }
    },
    fountain(_p, x0, z0, x1, z1) {
      const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2]
      disc(x, 0.1, z, 2.8, css(c.wall, 0.75))
      disc(x, 0.9, z, 2.6, css(c.wall, 1.1))
      disc(x, 0.9, z, 2, css(layout.faction === 'flame' ? 0xf06a28 : 0x57b9e2))
      ball(x, 2.2, z, 0.6, css(c.glow))
    },
    monument(_p, x0, z0, x1, z1, up) {
      const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2]
      box(x0 + 0.5, z0 + 0.5, x1 - 0.5, z1 - 0.5, 0, 0.9, c.wall)
      box(x - 0.8, z - 0.8, x + 0.8, z + 0.8, 0.9, 5 * up, c.trim)
      roof(x - 0.8, z - 0.8, x + 0.8, z + 0.8, 5 * up, 1.6, c.glow, 0)
    },
    garden(p, x0, z0, x1, z1) {
      const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2]
      disc(x, 0, z, 1.4, 'rgba(0,0,0,.22)')
      box(x - 0.2, z - 0.2, x + 0.2, z + 0.2, 0, 1.8, 0x5a4430)
      ball(x, 2.9, z, 1.6, css(c.leaf, 0.8 + (p.id % 3) * 0.08))
      ball(x - 0.4, 3.4, z - 0.2, 1, css(c.leaf, 1.15))
    },
    lantern(_p, x0, z0, x1, z1) {
      const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2]
      box(x - 0.15, z - 0.15, x + 0.15, z + 0.15, 0, 2.2, c.wall)
      ball(x, 2.6, z, 1.1, css(c.glow, 1, 0.35))
      ball(x, 2.6, z, 0.5, css(c.glow, 1.1))
    },
  }
  // Far to near.
  const spots = layout.pieces.map((p) => {
    const { w, d } = footprint(p.kind, p.turn)
    return { p, x0: p.x * CELL, z0: p.z * CELL, x1: (p.x + w) * CELL, z1: (p.z + d) * CELL }
  })
  spots.sort((a, b) => a.x0 + a.x1 + a.z0 + a.z1 - (b.x0 + b.x1 + b.z0 + b.z1))
  for (const { p, x0, z0, x1, z1 } of spots) draw[p.kind](p, x0, z0, x1, z1, 0.88 + p.level * 0.06)
}

const PLAN_COLORS: Readonly<Record<PieceKind, number>> = {
  keep: 0xe8c15a, house: 0xc79a6b, hall: 0xb277d8, workshop: 0xf07f3c, storehouse: 0x9c7f5c,
  wall: 0xb9b4a6, gatehouse: 0xf3e6c8, watchtower: 0x8f897b,
  stall: 0xe46a78, 'training-yard': 0xd8c07a, fountain: 0x59bfe8, monument: 0x8de0c8, garden: 0x6fae55, lantern: 0xffe08a,
}

export const planColor = (kind: PieceKind): string => css(PLAN_COLORS[kind])

export interface PlanMarks {
  /** Drawn with a bright edge. */
  picked?: number | null
  /** A piece in hand, and whether it may stand there. */
  ghost?: Pick<PlacedPiece, 'kind' | 'x' | 'z' | 'turn'> & { ok: boolean } | null
}

/** Pixels to a cell of a plan `size` pixels square. */
export const planCell = (layout: BaseLayout, size: number): number => size / (PLOT_HALF[layout.plotLevel] * 2 + 1)

/** The plan straight from above, `size` CSS pixels square, the gate at the bottom. */
export function drawBasePlan(canvas: HTMLCanvasElement, layout: BaseLayout, size: number, marks: PlanMarks = {}): void {
  const g = sized(canvas, size, size)
  if (!g) return
  const c = LOOKS[layout.faction]
  const half = PLOT_HALF[layout.plotLevel]
  const u = planCell(layout, size)
  const o = size / 2
  g.fillStyle = css(c.ground, 0.6)
  g.fillRect(o - half * u, o - half * u, half * 2 * u, half * 2 * u)
  g.fillStyle = css(c.road, 0.8)
  g.fillRect(o - u, o, u * 2, half * u)
  g.fillRect(o - 2 * u, o - 2 * u, u * 4, u * 4)
  g.strokeStyle = 'rgba(255,255,255,.07)'
  g.lineWidth = 1
  g.beginPath()
  for (let i = -half; i <= half; i++) {
    g.moveTo(o + i * u, o - half * u)
    g.lineTo(o + i * u, o + half * u)
    g.moveTo(o - half * u, o + i * u)
    g.lineTo(o + half * u, o + i * u)
  }
  g.stroke()

  const piece = (p: Pick<PlacedPiece, 'kind' | 'x' | 'z' | 'turn'>, fill: string): void => {
    const { w, d } = footprint(p.kind, p.turn)
    const [x, y, wide, deep] = [o + p.x * u + 0.5, o + p.z * u + 0.5, w * u - 1, d * u - 1]
    g.fillStyle = fill
    g.beginPath()
    if (p.kind === 'fountain' || p.kind === 'garden' || p.kind === 'lantern') g.ellipse(x + wide / 2, y + deep / 2, wide / 2, deep / 2, 0, 0, Math.PI * 2)
    else g.rect(x, y, wide, deep)
    g.fill()
    const { passage } = PIECES[p.kind]
    g.fillStyle = 'rgba(20,16,12,.55)'
    if (passage) {
      const [from, long] = [passage[0] * u, (passage[1] - passage[0]) * u]
      if (p.turn % 2) g.fillRect(x, y + from, wide, long)
      else g.fillRect(x + from, y, long, deep)
    } else if (PIECES[p.kind].group === 'building' || p.kind === 'stall' || p.kind === 'training-yard') {
      // A dark strip along the front.
      const t = Math.max(1.5, u * 0.28)
      if (p.turn === 0) g.fillRect(x, y + deep - t, wide, t)
      else if (p.turn === 1) g.fillRect(x + wide - t, y, t, deep)
      else if (p.turn === 2) g.fillRect(x, y, wide, t)
      else g.fillRect(x, y, t, deep)
    }
  }
  const edge = (p: Pick<PlacedPiece, 'kind' | 'x' | 'z' | 'turn'>, color: string): void => {
    const { w, d } = footprint(p.kind, p.turn)
    g.strokeStyle = color
    g.lineWidth = 2.5
    g.strokeRect(o + p.x * u, o + p.z * u, w * u, d * u)
  }
  const { picked = null, ghost = null } = marks
  for (const p of layout.pieces) {
    g.globalAlpha = ghost && p.id === picked ? 0.3 : 1
    piece(p, planColor(p.kind))
  }
  g.globalAlpha = 1
  const on = layout.pieces.find((p) => p.id === picked)
  if (on) edge(on, '#fff')
  if (ghost) {
    g.globalAlpha = 0.85
    piece(ghost, ghost.ok ? planColor(ghost.kind) : '#d8463c')
    g.globalAlpha = 1
    edge(ghost, ghost.ok ? '#b6ffa8' : '#ff8a7c')
  }
}
