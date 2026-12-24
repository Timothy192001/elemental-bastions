// Files of soldiers going along paths without walking through each other: one squad at a time on a crossing, and room
// kept to the squad ahead. Pure: no DOM, no Three.
import { samplePath, zoneSpans, type CrossingZone, type PatrolPath, type ZoneSpan } from './patrolPaths.ts'

export const TRAFFIC = {
  /** Metres before a crossing where a squad asks for it, and halts without it. */
  before: 0.7,
  /** Room to the tail of the squad ahead. */
  room: 2.5,
  /** Nobody waits longer than this, whatever stands against it (seconds). */
  patience: 200,
} as const

/** A file on its way: `s` is how far its first soldier has come, `length` how far behind its last one is. */
export interface Column {
  id: string
  path: PatrolPath
  spans: readonly ZoneSpan[]
  s: number
  length: number
  /** Crossings it holds, and the `s` at which its tail has left them. */
  holds: Map<string, number>
  waited: number
  /** Others leave free what this file waits for. */
  first: boolean
}

export class Traffic {
  readonly columns: Column[] = []
  private readonly holder = new Map<string, Column>()
  /** Crossings a file that goes first is waiting for. */
  private readonly asked = new Map<string, string>()

  private readonly zones: readonly CrossingZone[]

  constructor(zones: readonly CrossingZone[]) {
    this.zones = zones
  }

  /** Puts a file on a path. On a closed one it is moved ahead until it stands on no crossing. */
  add(id: string, path: PatrolPath, s: number, length: number, first = false): Column {
    const spans = zoneSpans(path, this.zones)
    const c: Column = { id, path, spans, s, length, holds: new Map(), waited: 0, first }
    if (path.closed) for (let i = 0; i < path.length * 2 && this.standsOn(c).length > 0; i++) c.s += 0.5
    this.columns.push(c)
    return c
  }

  remove(c: Column): void {
    for (const z of [...c.holds.keys()]) this.release(c, z)
    const i = this.columns.indexOf(c)
    if (i >= 0) this.columns.splice(i, 1)
  }

  /** Takes the crossings a file stands on or is about to step onto; false if somebody else has one of them. */
  claim(c: Column): boolean {
    return this.mayGo(c, 0, Infinity)
  }

  /** Hands every crossing a file holds to another that takes its place, such as the old guard from the new one. */
  handOver(from: Column, to: Column): void {
    for (const z of [...from.holds.keys()]) {
      const span = to.spans.find((p) => p.zone === z)
      from.holds.delete(z)
      this.holder.delete(z)
      if (!span) continue
      this.holder.set(z, to)
      to.holds.set(z, span.end + to.length)
    }
  }

  holderOf(zone: string): string | null {
    return this.holder.get(zone)?.id ?? null
  }

  /** Moves a file up to `step` metres on. False when it had to stand and wait. */
  advance(c: Column, step: number, dt: number): boolean {
    for (const [z, until] of c.holds) if (c.s >= until) this.release(c, z)
    const lead = this.lead(c)
    if (lead < TRAFFIC.room + step || !this.mayGo(c, step, lead)) {
      c.waited += dt
      if (c.waited < TRAFFIC.patience) return false
    } else c.waited = 0
    c.s += step
    return true
  }

  /** Metres from a file's head to the tail of the next one on the same path. */
  private lead(c: Column): number {
    let best = Infinity
    for (const o of this.columns) {
      if (o === c || o.path !== c.path) continue
      const gap = c.path.closed ? mod(o.s - o.length - c.s, c.path.length) : o.s - o.length - c.s
      if (gap >= 0) best = Math.min(best, gap)
    }
    return best
  }

  private standsOn(c: Column): ZoneSpan[] {
    return c.spans.filter((p) => mod(c.s + TRAFFIC.before + 0.5 - p.start, c.path.length) < p.end - p.start + c.length + TRAFFIC.before + 0.5)
  }

  private mayGo(c: Column, step: number, lead: number): boolean {
    const away = (p: ZoneSpan): number => (c.path.closed ? mod(p.start - c.s, c.path.length) : p.start - c.s)
    // Every crossing the file would still stand on while it asks for the next is asked for together, all or none,
    // so nobody waits on one crossing for another.
    let reach = step + TRAFFIC.before
    const wanted: { span: ZoneSpan; end: number }[] = []
    for (const span of [...c.spans].sort((a, b) => away(a) - away(b))) {
      const d = away(span)
      // Behind it already, or held for as long as this pass needs it.
      if (d + span.end - span.start + c.length <= 0 || (c.holds.get(span.zone) ?? -Infinity) > c.s + d) continue
      if (d > reach) break
      const end = d + (span.end - span.start) + c.length
      wanted.push({ span, end })
      reach = Math.max(reach, end + TRAFFIC.before)
    }
    if (wanted.length === 0) return true
    if (c.first) for (const { span } of wanted) this.asked.set(span.zone, c.id)
    for (const { span } of wanted) {
      const h = this.holder.get(span.zone)
      if ((h && h !== c) || (this.asked.get(span.zone) ?? c.id) !== c.id) return false
    }
    // Not onto a crossing the squad ahead leaves no room to get off again.
    if (lead < Math.max(...wanted.map((w) => w.end)) - c.length + TRAFFIC.room) return false
    for (const { span, end } of wanted) {
      this.holder.set(span.zone, c)
      this.asked.delete(span.zone)
      c.holds.set(span.zone, Math.max(c.holds.get(span.zone) ?? 0, c.s + end))
    }
    return true
  }

  private release(c: Column, zone: string): void {
    c.holds.delete(zone)
    if (this.holder.get(zone) === c) this.holder.delete(zone)
  }
}

const mod = (a: number, n: number): number => ((a % n) + n) % n

/** Where the soldier `back` metres behind a file's head stands. */
export const placeIn = (c: Column, back: number, aside = 0): ReturnType<typeof samplePath> => samplePath(c.path, c.s - back, aside)
