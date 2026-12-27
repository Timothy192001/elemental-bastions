// OV-71, pure: three traps a defender lays wherever they like on open ground. Laid, one arms; an attacker on it lights the
// fuse; it goes off once, cools down where it lies and is armed again. Metres and seconds, x and z on the ground. No DOM, no
// Three, no chance, and nothing is made in a tick.
export type TrapKind = 'ember-mine' | 'frost-snare' | 'stone-spikes'
export const KINDS: readonly TrapKind[] = ['ember-mine', 'frost-snare', 'stone-spikes']

export interface TrapSpec {
  name: string
  does: string
  /** from being laid until it can go off, from being stepped on until it does, how long it stands open, until it is armed again */
  arm: number
  fuse: number
  active: number
  cool: number
  /** A body this near its middle sets it off; everybody this near is hit. */
  trigger: number
  reach: number
}

export const TRAPS: Readonly<Record<TrapKind, TrapSpec>> = {
  'ember-mine': { name: 'Ember Mine', does: 'Wide blast', arm: 1.6, fuse: 0.45, active: 0.5, cool: 14, trigger: 1.1, reach: 2.6 },
  'frost-snare': { name: 'Frost Snare', does: 'Holds, slows', arm: 1.2, fuse: 0.3, active: 1.6, cool: 12, trigger: 1.2, reach: 2.2 },
  'stone-spikes': { name: 'Stone Spikes', does: 'Hits hardest', arm: 1.4, fuse: 0.35, active: 1.2, cool: 16, trigger: 1, reach: 1.7 },
}

export const RULES = {
  /** of each kind on the ground at once; one more moves the oldest */
  each: 2,
  /** a trap's own ground: nothing solid and no other trap's ground inside this */
  pad: 1.2,
  /** between the middles of two of these */
  apart: 2.7,
  /** where it is laid: on this grid, at most so far from where it was asked for */
  grid: 0.5,
  search: 4,
  /** feet higher than this over the ground pass over */
  high: 0.8,
} as const

export type TrapPhase = 'free' | 'arming' | 'armed' | 'fuse' | 'active' | 'cooling'
export interface Trap {
  readonly slot: number
  readonly kind: TrapKind
  x: number
  z: number
  phase: TrapPhase
  /** seconds in this phase */
  t: number
  /** seconds of its cool-down still to go: it runs on while the trap is moved and arms */
  rest: number
  /** counts up with each one laid: the lowest is the oldest */
  order: number
}

/** Whoever can step on one. Height is over the ground; health left out: it is up. */
export interface Body {
  readonly id: number
  readonly x: number
  readonly z: number
  readonly y?: number
  readonly hp?: number
  readonly r?: number
  readonly radius?: number
}

/** Whether a trap may lie with its middle here, as far as the place itself goes. */
export type Open = (x: number, z: number) => boolean
export interface Spot {
  x: number
  z: number
  ok: boolean
}

export interface TrapHost {
  /** A blow: who, by which trap, and the way from its middle (0, 0 right on it). */
  hurt(trap: Trap, body: Body, dirX: number, dirZ: number): void
  /** Everybody a blast reaches; left out: those handed to `update`. */
  reached?(): readonly Body[]
  event?(what: 'laid' | 'armed' | 'stepped' | 'fired', trap: Trap): void
}

export const lies = (t: Trap): boolean => t.phase !== 'free'
const busy = (t: Trap): boolean => t.phase === 'fuse' || t.phase === 'active'

function within(t: Trap, b: Body, far: number): boolean {
  if ((b.hp ?? 1) <= 0) return false
  const dx = b.x - t.x
  const dz = b.z - t.z
  const r = far + (b.r ?? b.radius ?? 0.4)
  return dx * dx + dz * dz <= r * r
}

export class TrapField {
  readonly traps: readonly Trap[]
  /** how often one went off, and how many bodies they hit */
  fired = 0
  hits = 0
  private readonly host: TrapHost
  private laid = 0

  constructor(host: TrapHost) {
    this.host = host
    this.traps = KINDS.flatMap((kind, k) => Array.from({ length: RULES.each }, (_, i): Trap => ({ slot: k * RULES.each + i, kind, x: 0, z: 0, phase: 'free', t: 0, rest: 0, order: 0 })))
  }

  /** The one that laying another of this kind would take: a free one, else the oldest; null while they are all going off. */
  next(kind: TrapKind): Trap | null {
    let best: Trap | null = null
    for (let i = 0; i < this.traps.length; i++) {
      const t = this.traps[i]
      if (t.kind !== kind || busy(t)) continue
      if (!lies(t)) return t
      if (!best || t.order < best.order) best = t
    }
    return best
  }

  /** Not on another of these; `but` is about to be moved away. */
  private clear(x: number, z: number, but: Trap): boolean {
    for (let i = 0; i < this.traps.length; i++) {
      const t = this.traps[i]
      if (t === but || !lies(t)) continue
      const dx = t.x - x
      const dz = t.z - z
      if (dx * dx + dz * dz < RULES.apart * RULES.apart) return false
    }
    return true
  }

  /** The nearest place on the grid where one of this kind may lie, written into `out`; `ok` false: none near enough. */
  find(kind: TrapKind, x: number, z: number, open: Open, out: Spot): Spot {
    const { grid, search } = RULES
    const mine = this.next(kind)
    const n = Math.ceil(search / grid)
    const cx = Math.round(x / grid)
    const cz = Math.round(z / grid)
    let best = search * search
    out.ok = false
    out.x = x
    out.z = z
    if (!mine) return out
    // (from the middle out: where it is open, all the rest is too far to be looked at)
    for (let a = 0; a <= 2 * n; a++) {
      const px = (cx + (a % 2 ? (a + 1) / 2 : -a / 2)) * grid
      for (let b = 0; b <= 2 * n; b++) {
        const pz = (cz + (b % 2 ? (b + 1) / 2 : -b / 2)) * grid
        const d = (px - x) * (px - x) + (pz - z) * (pz - z)
        if (d >= best || !this.clear(px, pz, mine) || !open(px, pz)) continue
        best = d
        out.ok = true
        out.x = px
        out.z = pz
      }
    }
    return out
  }

  /** Laid just here (`find` says where that may be). Null: they are all going off, or another lies there. */
  lay(kind: TrapKind, x: number, z: number): Trap | null {
    const t = this.next(kind)
    if (!t || !this.clear(x, z, t)) return null
    t.x = x
    t.z = z
    t.phase = 'arming'
    t.t = 0
    t.order = ++this.laid
    this.host.event?.('laid', t)
    return t
  }

  /** One step of the fight, with whoever is on the attackers' side. */
  update(dt: number, bodies: readonly Body[]): void {
    for (let i = 0; i < this.traps.length; i++) {
      const t = this.traps[i]
      if (t.phase === 'free') continue
      const spec = TRAPS[t.kind]
      t.t += dt
      if (t.rest > 0) t.rest = Math.max(0, t.rest - dt)
      if (t.phase === 'arming' && t.t >= spec.arm) this.enter(t, t.rest > 0 ? 'cooling' : 'armed')
      else if (t.phase === 'cooling' && t.rest <= 0) this.enter(t, 'armed')
      else if (t.phase === 'armed') this.watch(t, spec, bodies)
      else if (t.phase === 'fuse' && t.t >= spec.fuse) this.fire(t, spec, this.host.reached?.() ?? bodies)
      else if (t.phase === 'active' && t.t >= spec.active) {
        t.rest = spec.cool
        this.enter(t, 'cooling')
      }
    }
  }

  private enter(t: Trap, phase: TrapPhase): void {
    t.phase = phase
    t.t = 0
    if (phase === 'armed') this.host.event?.('armed', t)
  }

  private watch(t: Trap, spec: TrapSpec, bodies: readonly Body[]): void {
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]
      if ((b.y ?? 0) > RULES.high || !within(t, b, spec.trigger)) continue
      this.enter(t, 'fuse')
      this.host.event?.('stepped', t)
      return
    }
  }

  private fire(t: Trap, spec: TrapSpec, bodies: readonly Body[]): void {
    this.enter(t, 'active')
    this.fired++
    this.host.event?.('fired', t)
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i]
      if (!within(t, b, spec.reach)) continue
      const dx = b.x - t.x
      const dz = b.z - t.z
      const d = Math.sqrt(dx * dx + dz * dz)
      this.hits++
      this.host.hurt(t, b, d > 0.05 ? dx / d : 0, d > 0.05 ? dz / d : 0)
    }
  }

  reach(t: Trap): number {
    return TRAPS[t.kind].reach
  }

  /** 0-1: how far a trap is through its phase, as it is drawn. */
  share(t: Trap): number {
    const spec = TRAPS[t.kind]
    if (t.phase === 'arming') return Math.min(1, t.t / spec.arm)
    if (t.phase === 'fuse') return Math.min(1, t.t / spec.fuse)
    if (t.phase === 'active') return Math.min(1, t.t / spec.active)
    if (t.phase === 'cooling') return 1 - t.rest / spec.cool
    return 1
  }
}
