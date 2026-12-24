// The factions' crests as lines in a plane (pure). They are the marks cut into the Faction Picker's seals (`src/art`),
// read from their picture without the seal's rim, so the cloth, the bronze and the screens can never show different ones.
import { stampSvg } from '../../../art/faction-crests.ts'
import { FACTION_IDS, type FactionId } from '../../core/index.ts'

export interface CrestLine {
  /** -1..1, y up. */
  points: readonly (readonly [number, number])[]
  closed: boolean
}

const SEGMENTS = 7
type P = [number, number]

/** The few path commands the marks are drawn with: M L H V C S Q T Z, absolute and relative. */
export function pathLines(d: string): { points: P[]; closed: boolean }[] {
  const out: { points: P[]; closed: boolean }[] = []
  const token = /([a-zA-Z])|(-?(?:\d+\.?\d*|\.\d+))/g
  const items = [...d.matchAll(token)].map((m) => m[1] ?? Number(m[2]))
  let i = 0, cmd = '', last = '', x = 0, y = 0, cx = 0, cy = 0
  let line: { points: P[]; closed: boolean } | null = null
  const num = (): number => {
    const v = items[i++]
    if (typeof v !== 'number') throw new Error(`crest: a number is missing in "${d}"`)
    return v
  }
  const to = (nx: number, ny: number): void => { x = nx; y = ny; line?.points.push([x, y]) }
  while (i < items.length) {
    const next = items[i]
    if (typeof next === 'string') { cmd = next; i++ } else if (cmd === 'M') cmd = 'L'
    else if (cmd === 'm') cmd = 'l'
    const rel = cmd === cmd.toLowerCase()
    const ox = rel ? x : 0, oy = rel ? y : 0
    const kind = cmd.toUpperCase()
    let curve = '' // the last curve's kind: S goes on from a C or S, T from a Q or T
    if (kind === 'M') { line = { points: [], closed: false }; out.push(line); to(ox + num(), oy + num()) }
    else if (kind === 'L') to(ox + num(), oy + num())
    else if (kind === 'H') to(ox + num(), y)
    else if (kind === 'V') to(x, oy + num())
    else if (kind === 'C' || kind === 'S') {
      const x0 = x, y0 = y
      const on = last === 'C'
      const ax = kind === 'C' ? ox + num() : on ? 2 * x - cx : x, ay = kind === 'C' ? oy + num() : on ? 2 * y - cy : y
      const bx = ox + num(), by = oy + num(), ex = ox + num(), ey = oy + num()
      for (let s = 1; s <= SEGMENTS; s++) {
        const t = s / SEGMENTS, u = 1 - t
        const mix = (a: number, b: number, c: number, e: number): number => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * e
        to(mix(x0, ax, bx, ex), mix(y0, ay, by, ey))
      }
      cx = bx; cy = by
      curve = 'C'
    } else if (kind === 'Q' || kind === 'T') {
      const x0 = x, y0 = y
      const on = kind === 'T' && last === 'Q'
      const ax = kind === 'Q' ? ox + num() : on ? 2 * x - cx : x, ay = kind === 'Q' ? oy + num() : on ? 2 * y - cy : y
      const ex = ox + num(), ey = oy + num()
      for (let s = 1; s <= SEGMENTS; s++) {
        const t = s / SEGMENTS, u = 1 - t
        to(u * u * x0 + 2 * u * t * ax + t * t * ex, u * u * y0 + 2 * u * t * ay + t * t * ey)
      }
      cx = ax; cy = ay
      curve = 'Q'
    } else if (kind === 'Z') { if (line) { line.closed = true; [x, y] = line.points[0] } }
    else throw new Error(`crest: "${cmd}" is not read`)
    last = curve
  }
  return out
}

function read(f: FactionId): CrestLine[] {
  const svg = stampSvg(f)
  // (its picture is 46 wide round 32, 32)
  const unit = ([x, y]: P): P => [(x - 32) / 23, (32 - y) / 23]
  const lines: CrestLine[] = []
  const seen = new Set<string>()
  const add = (points: P[], closed: boolean): void => {
    // (the first point again at the end, and lines drawn twice for their fill)
    const p = points.filter((q, i) => i === 0 || Math.hypot(q[0] - points[i - 1][0], q[1] - points[i - 1][1]) > 1e-6)
    if (closed && p.length > 2 && Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 1e-6) p.pop()
    const id = JSON.stringify(p)
    if (p.length < 2 || seen.has(id)) return
    seen.add(id)
    lines.push({ points: p, closed })
  }
  for (const m of svg.matchAll(/ d="([^"]+)"/g)) for (const l of pathLines(m[1])) add(l.points.map(unit), l.closed)
  return lines
}

export const CRESTS: Readonly<Record<FactionId, readonly CrestLine[]>> =
  Object.fromEntries(FACTION_IDS.map((f) => [f, read(f)])) as unknown as Record<FactionId, CrestLine[]>

/** How far a point is from the crest's nearest line. */
export function crestDistance(f: FactionId, x: number, y: number): number {
  let best = Infinity
  for (const { points, closed } of CRESTS[f]) {
    for (let i = closed ? 0 : 1; i < points.length; i++) {
      const a = points[(i + points.length - 1) % points.length], b = points[i]
      const dx = b[0] - a[0], dy = b[1] - a[1]
      const l = dx * dx + dy * dy
      const t = l ? Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / l)) : 0
      const ex = x - a[0] - dx * t, ey = y - a[1] - dy * t
      best = Math.min(best, ex * ex + ey * ey)
    }
  }
  return Math.sqrt(best)
}
