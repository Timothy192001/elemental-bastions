// Parts every stone piece is made of: battlements, corbels, slits, doors, arches and faction ornament.
import { makeRng, type FactionId } from '../../core/index.ts'
import type { ArchShape, FortTier, MerlonShape, RoofShape } from './specs.ts'
import { Shape, type P2 } from './shape.ts'

/** `fine`: cut edges and small parts are drawn; off on phones. */
export interface Make {
  faction: FactionId
  tier: FortTier
  fine: boolean
}

const DARK = 0.035

/** One merlon standing on the origin, its outer side to +z. */
export function merlon(s: Shape, kind: MerlonShape, w: number, h: number, d: number, fine: boolean): void {
  const b = fine ? 0.05 : 0
  const x = w / 2
  if (kind === 'block') {
    s.use('masonry')
    s.box(0, 0, 0, w, h - 0.2, d, b)
    s.use('ashlar')
    s.box(0, h - 0.22, 0, w + 0.16, 0.16, d + 0.16, b)
    s.box(0, h - 0.06, 0, w * 0.72, 0.12, d * 0.72, b)
    return
  }
  let shape: P2[]
  if (kind === 'tongue') {
    shape = [[-x, 0], [x, 0], [x, h * 0.5], [x * 0.78, h * 0.74], [x * 0.3, h * 0.96], [x * 0.12, h * 1.18], [-x * 0.22, h * 0.94], [-x * 0.72, h * 0.72], [-x, h * 0.5]]
  } else if (kind === 'round') {
    const n = fine ? 8 : 5
    shape = [[-x, 0], [x, 0]]
    for (let i = 0; i <= n; i++) shape.push([Math.cos((i / n) * Math.PI) * x, h - x * 0.8 + Math.sin((i / n) * Math.PI) * x * 0.8])
  } else {
    // A swell rising to one side, its lip drawn over.
    shape = [[-x, 0], [x, 0], [x, h * 0.62], [x * 0.98, h * 0.86], [x * 0.72, h * 1.06], [x * 0.3, h * 1.1], [x * 0.5, h * 0.94], [x * 0.38, h * 0.76], [-x * 0.05, h * 0.64], [-x * 0.6, h * 0.6], [-x, h * 0.62]]
  }
  s.use('masonry')
  s.slab(shape, d / 2, d)
  if (!fine) return
  s.use('ashlar')
  s.box(0, 0, 0, w + 0.1, 0.14, d + 0.1, 0.04)
}

/** Battlements along x at the outer edge `z`, standing on height `y`: a breast wall with merlons over it. */
export function battlement(s: Shape, m: Make, kind: MerlonShape, x0: number, x1: number, y: number, z: number, height: number, count: number): void {
  const low = height * 0.5
  const d = 0.5
  s.use('masonry')
  s.drawn([[z, y - 0.02], [z, y + low]], x0, x1)
  s.drawn([[z - d, y + low], [z - d, y]], x0, x1)
  s.use('ashlar')
  s.drawn([[z, y + low - 0.02], [z + 0.07, y + low], [z + 0.07, y + low + 0.1], [z - d - 0.05, y + low + 0.1], [z - d - 0.05, y + low]], x0, x1)
  const step = (x1 - x0) / count
  for (let i = 0; i < count; i++) {
    s.at(x0 + (i + 0.5) * step, y + low + 0.1, z - d / 2, 0, () => merlon(s, kind, step * 0.58, height - low - 0.1, d, m.fine))
  }
}

/** Two stepped stones that carry an overhang of `reach` whose underside is at `y`; the wall's face is at `z`. */
export function corbel(s: Shape, x: number, y: number, z: number, reach: number, w: number, fine: boolean): void {
  s.use('ashlar')
  s.box(x, y - 0.36, z + reach / 2 - 0.05, w, 0.36, reach + 0.1, fine ? 0.05 : 0)
  s.box(x, y - 0.74, z + reach * 0.27 - 0.05, w, 0.38, reach * 0.54 + 0.1, fine ? 0.05 : 0)
  if (fine) s.box(x, y - 1.06, z + reach * 0.12 - 0.05, w * 0.86, 0.32, reach * 0.24 + 0.1, 0.04)
}

/** An arrow slit in a dressed frame, on a face at `z`. */
export function slit(s: Shape, x: number, y: number, z: number, h: number, fine: boolean): void {
  s.use('ashlar')
  const w = 0.2
  const f = 0.2
  s.box(x - w / 2 - f / 2, y, z - 0.03, f, h, 0.22, fine ? 0.04 : 0)
  s.box(x + w / 2 + f / 2, y, z - 0.03, f, h, 0.22, fine ? 0.04 : 0)
  s.box(x, y - 0.22, z - 0.01, w + f * 2 + 0.16, 0.22, 0.3, fine ? 0.04 : 0)
  s.box(x, y + h, z - 0.03, w + f * 2 + 0.08, 0.26, 0.24, fine ? 0.04 : 0)
  s.use('ashlar', DARK)
  s.face([[x - w / 2, y, z + 0.012], [x + w / 2, y, z + 0.012], [x + w / 2, y + h, z + 0.012], [x - w / 2, y + h, z + 0.012]])
}

/** The arch's line from the left springing to the right one; walk it left to right. */
export function archLine(kind: ArchShape, half: number, spring: number, crown: number, fine: boolean): P2[] {
  const rise = crown - spring
  if (rise <= 0.01) return [[-half, spring], [half, spring]]
  if (kind === 'corbel') return [[-half, spring], [-half * 0.8, spring + rise * 0.52], [-half * 0.46, crown], [half * 0.46, crown], [half * 0.8, spring + rise * 0.52], [half, spring]]
  const n = fine ? 14 : 8
  return Array.from({ length: n + 1 }, (_, i): P2 => {
    const t = i / n
    if (kind === 'pointed') {
      const u = 1 - Math.abs(t * 2 - 1)
      return [(t * 2 - 1) * half, spring + rise * Math.sin(u * Math.PI * 0.5) ** 0.8 * (0.86 + 0.14 * u)]
    }
    const a = Math.PI * (1 - t)
    const flat = kind === 'basket' ? 0.72 : 1
    return [Math.cos(a) * half, spring + rise * Math.sin(a) ** flat]
  })
}

/** A door in a frame, on a face at `z`, its sill on `y`. */
export function door(s: Shape, x: number, y: number, z: number, w: number, h: number, fine: boolean): void {
  const b = fine ? 0.05 : 0
  s.use('ashlar')
  s.box(x - w / 2 - 0.14, y, z, 0.28, h, 0.3, b)
  s.box(x + w / 2 + 0.14, y, z, 0.28, h, 0.3, b)
  s.box(x, y + h, z, w + 0.8, 0.34, 0.36, b)
  s.use('plank', 0.85)
  s.face([[x - w / 2, y, z + 0.04], [x + w / 2, y, z + 0.04], [x + w / 2, y + h, z + 0.04], [x - w / 2, y + h, z + 0.04]])
  s.use('iron')
  for (const k of [0.22, 0.74]) s.box(x, y + h * k, z + 0.05, w * 0.94, 0.1, 0.05)
}

/** How a faction's roof falls, eave to tip, as [out, up] shares of its half width and its height. */
const ROOFS: Readonly<Record<RoofShape, readonly P2[]>> = {
  hip: [[1, 0], [0.62, 0.42], [0.3, 0.78], [0.12, 1], [0, 1.02]],
  spike: [[1, 0], [0.74, 0.16], [0.46, 0.44], [0.2, 0.8], [0, 1.12]],
  cone: [[1, 0], [0.82, 0.18], [0.41, 0.6], [0, 1.05]],
  bell: [[1, 0], [0.86, 0.12], [0.66, 0.42], [0.42, 0.66], [0.16, 0.84], [0.05, 1.06], [0, 1.2]],
}

export function roofOver(s: Shape, kind: RoofShape, half: number, y: number, h: number, sides: number): void {
  const n = sides >= 12 ? 16 : sides
  const line = ROOFS[kind].map(([a, b]): P2 => [a * half, y + b * h])
  s.use('plank', 0.7)
  // The boarded underside and the eave's edge.
  s.turned([[0, y - 0.04], [half - 0.02, y - 0.16]], n, 0, 0, { round: false })
  s.turned([[half - 0.02, y - 0.16], [half, y]], n)
  s.use('roof')
  s.turned(line, n, 0, 0, { along: true })
  const top = y + (ROOFS[kind][ROOFS[kind].length - 1][1]) * h
  s.use('iron', [1.5, 1.25, 0.8])
  s.turned([[0.07, top - 0.3], [0.06, top + 0.3], [0.17, top + 0.45], [0.17, top + 0.58], [0.04, top + 0.72], [0, top + 1.5]], 6, 0, 0, { round: true })
}

/** What a faction adds to a great tower's flanks: `half` its flat's distance, up to height `h`. */
export function flankOrnament(s: Shape, m: Make, half: number, h: number, seed: number): void {
  const rnd = makeRng(seed)
  const b = m.fine ? 0.08 : 0
  const diagonals = [0.25, 0.75, 1.25, 1.75].map((k) => k * Math.PI)
  for (const a of diagonals) {
    const reach = m.faction === 'stone' ? half * 1.3 : half
    s.at(Math.sin(a) * reach, 0, Math.cos(a) * reach, a, () => {
      if (m.faction === 'stone') {
        // Stepped corner buttresses under slate caps.
        for (const [k, w, d] of [[0.34, 1.9, 1.7], [0.6, 1.5, 1.15], [0.82, 1.1, 0.7]] as const) {
          s.use('masonry')
          s.box(0, 0, d / 2 - 0.3, w, h * k, d + 0.6, b)
          s.use('ashlar')
          s.box(0, h * k, d / 2 - 0.3, w + 0.24, 0.24, d + 0.84, b)
        }
      } else if (m.faction === 'flame') {
        // Iron-caged furnace flues, open and glowing low down.
        s.use('masonry')
        s.box(0, 0, 0.3, 1.5, h * 0.8, 1.5, b)
        s.use('core')
        s.box(0, h * 0.1, 1.0, 0.8, h * 0.46, 0.12)
        s.use('iron')
        for (let i = 0; i < 6; i++) s.box(0, h * (0.1 + i * 0.092), 1.08, 1.2, 0.14, 0.16)
        for (const x of [-0.5, 0.5]) s.box(x, h * 0.07, 1.08, 0.16, h * 0.52, 0.2)
        s.use('masonry')
        s.box(0, h * 0.8, 0.25, 1.1, h * 0.1, 1.1, b)
        s.use('iron')
        s.turned([[0.4, h * 0.9], [0.3, h * 1.02], [0.42, h * 1.06]], 8, 0, 0.25, { capTop: true })
      } else if (m.faction === 'gale') {
        // Slim shafts running the whole height to open wind lanterns.
        s.use('ashlar')
        s.turned([[0.75, 0], [0.6, 0.8], [0.42, 1], [0.38, h * 1.0], [0.62, h * 1.04], [0.62, h * 1.06]], 10, 0, 0.1, { capTop: true, round: true })
        for (let i = 0; i < 4; i++) {
          const t = (i / 4) * Math.PI * 2 + 0.78
          s.pole([Math.sin(t) * 0.42, h * 1.06, 0.1 + Math.cos(t) * 0.42], [Math.sin(t) * 0.42, h * 1.06 + 1.3, 0.1 + Math.cos(t) * 0.42], 0.07)
        }
        s.use('roof')
        s.turned([[0.8, h * 1.06 + 1.3], [0.4, h * 1.06 + 1.9], [0, h * 1.06 + 2.8]], 10, 0, 0.1, { along: true })
      } else {
        // Ice that has climbed out of the foot of the wall.
        s.use('core', 0.9)
        for (let i = 0; i < (m.fine ? 7 : 4); i++) {
          const x = (rnd() - 0.5) * 2.6
          const tall = h * (0.16 + rnd() * 0.34) * (1 - Math.abs(x) * 0.22)
          const r = 0.34 + rnd() * 0.36
          s.at(x, -0.1, 0.1 + rnd() * 0.4, rnd() * 6, () => s.turned([[r * 0.8, 0], [r, tall * 0.55], [r * 0.7, tall * 0.8], [0, tall]], 6), rnd() * 0.2, (rnd() - 0.5) * 0.3)
        }
        s.use('ashlar')
        s.box(0, 0, 0.1, 1.2, h * 0.88, 0.8, b)
      }
    })
  }
}
