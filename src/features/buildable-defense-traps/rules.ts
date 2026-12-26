// The outer traps' rules: what each faction's does, where one can stand, how it is built and how it works. Pure: no DOM, no
// Three, no chance. Metres and seconds in the city's frame: the War Gate faces +z, and raiders come down the road from
// z 104 towards smaller z on six files that close in on the gate.
import type { FactionId } from '../../bases/core/index.ts'

export interface TrapSpec {
  name: string
  /** seconds: from being stepped on to going off, on, and until it is armed again */
  fuse: number
  active: number
  recharge: number
  /** seconds between two hits while it is on; 0: one, as it goes off */
  every: number
  damage: number
  /** seconds of burning a hit leaves */
  burn: number
  /** seconds of slowing a hit leaves, and the share of the speed it takes */
  slow: number
  drag: number
  /** seconds a hit holds somebody on the spot */
  hold: number
  /** m/s upwards */
  launch: number
}

/** Against raiders of 180 (blade), 140 (torch) and 1350 health (ram), who walk 3, 2.7 and 1.5 m/s. */
export const TRAPS: Readonly<Record<FactionId, Readonly<TrapSpec>>> = {
  flame: { name: 'Ember Trench', fuse: 0.35, active: 3.5, recharge: 13, every: 0.5, damage: 8, burn: 2.5, slow: 1.2, drag: 0.4, hold: 0, launch: 0 },
  tide: { name: 'Frost Spikes', fuse: 0.3, active: 1.4, recharge: 9, every: 0, damage: 80, burn: 0, slow: 4.5, drag: 0.6, hold: 0.8, launch: 0 },
  stone: { name: 'Earth Caltrops', fuse: 0.25, active: 4, recharge: 9, every: 0.8, damage: 24, burn: 0, slow: 1.6, drag: 0.55, hold: 0, launch: 0 },
  gale: { name: 'Updraft Snare', fuse: 0.25, active: 1.2, recharge: 8, every: 0, damage: 80, burn: 0, slow: 3.5, drag: 0.4, hold: 1.5, launch: 9 },
}

/** Half a trap's ground across the road and along it, and how far round it everybody is hit. */
export const GROUND = { hx: 2.2, hz: 1.3, reach: 0.45 } as const

/** Seconds on the marked ground until the trap stands, and the share of that pace at which what was begun is lost again. */
export const BUILD = { seconds: 1.4, lost: 0.5 } as const

export interface Socket {
  readonly id: string
  readonly x: number
  readonly z: number
  /** stands from the start of a raid */
  readonly ready: boolean
}

/** Three lanes, two rows, further out than any other trap on the road (`siege-tower-traps` to z 85, `combat-siege` to 70),
 *  and as far as the defenders may walk (98). Over a metre stays open between two lanes. */
export const SOCKETS: readonly Socket[] = [
  { id: 'inner-left', x: 5.6, z: 88, ready: true },
  { id: 'inner-middle', x: 0, z: 88, ready: false },
  { id: 'inner-right', x: -5.6, z: 88, ready: true },
  { id: 'outer-left', x: 5.6, z: 94.5, ready: false },
  { id: 'outer-middle', x: 0, z: 94.5, ready: false },
  { id: 'outer-right', x: -5.6, z: 94.5, ready: false },
]

export type Phase = 'empty' | 'armed' | 'fuse' | 'active' | 'recharge'

export interface LaneTrap extends Socket {
  phase: Phase
  /** seconds in this phase */
  t: number
  /** hits dealt since it last went off */
  beats: number
  /** 0-1 of the way to being built */
  built: number
}

/** One of the raid's men, as far as a trap knows them. A `Raider` fits as it is. */
export interface TrapFoe {
  readonly id: number
  x: number
  /** height of the feet: whoever is in the air passes over */
  y: number
  z: number
  r: number
  hp: number
}

/** The fields the raid's own `hurt` takes. */
export interface TrapBlow {
  damage: number
  burn: number
  slow: number
  drag: number
  stagger: number
  launch: number
}

/** built, stepped on, gone off, armed again */
export type TrapEvent = 'built' | 'stepped' | 'fired' | 'armed'

export interface TrapHost {
  hurt: (id: number, blow: TrapBlow) => void
  onEvent?: (what: TrapEvent, trap: LaneTrap) => void
}

export interface Builder {
  x: number
  y: number
  z: number
}

const LIFT = 0.6
/** The longest step at once: nobody at 3 m/s runs over a trap between two looks. */
const TICK = 0.1

const on = (t: Socket, x: number, z: number, more: number): boolean => Math.abs(x - t.x) <= GROUND.hx + more && Math.abs(z - t.z) <= GROUND.hz + more

export class LaneTraps {
  readonly spec: Readonly<TrapSpec>
  readonly traps: readonly LaneTrap[] = SOCKETS.map((s) => ({ ...s, phase: s.ready ? 'armed' : 'empty', t: 0, beats: 0, built: s.ready ? 1 : 0 }))
  private readonly host: TrapHost
  /** (told once, kept: nothing is made in a frame) */
  private readonly blow: TrapBlow

  constructor(faction: FactionId, host: TrapHost) {
    const s = (this.spec = TRAPS[faction])
    this.host = host
    this.blow = { damage: s.damage, burn: s.burn, slow: s.slow, drag: s.drag, stagger: s.hold, launch: s.launch }
  }

  /** 0 just spent .. 1 ready. */
  readiness(t: LaneTrap): number {
    return t.phase === 'armed' ? 1 : t.phase === 'recharge' ? Math.min(1, t.t / this.spec.recharge) : 0
  }

  /** `builder`: the hero, while there is quiet to build in; null otherwise. */
  update(dt: number, foes: readonly TrapFoe[], builder: Builder | null = null): void {
    if (!(dt > 0)) return
    const n = Math.ceil(dt / TICK - 1e-6)
    for (let i = 0; i < n; i++) for (const t of this.traps) t.phase === 'empty' ? this.build(t, dt / n, builder) : this.step(t, dt / n, foes)
  }

  private build(t: LaneTrap, dt: number, b: Builder | null): void {
    if (b && b.y <= LIFT && on(t, b.x, b.z, 0)) t.built = Math.min(1, t.built + dt / BUILD.seconds)
    else if (t.built > 0) t.built = Math.max(0, t.built - (dt / BUILD.seconds) * BUILD.lost)
    if (t.built < 1 - 1e-9) return
    t.built = 1
    this.enter(t, 'armed', 0)
    this.host.onEvent?.('built', t)
  }

  private step(t: LaneTrap, dt: number, foes: readonly TrapFoe[]): void {
    const { spec: s, host } = this
    t.t += dt
    if (t.phase === 'recharge' && t.t >= s.recharge) {
      this.enter(t, 'armed', 0)
      host.onEvent?.('armed', t)
    }
    if (t.phase === 'armed') {
      for (const f of foes) {
        if (f.hp <= 0 || f.y > LIFT || !on(t, f.x, f.z, 0)) continue
        this.enter(t, 'fuse', 0)
        host.onEvent?.('stepped', t)
        break
      }
    } else if (t.phase === 'fuse' && t.t >= s.fuse) {
      this.enter(t, 'active', t.t - s.fuse)
      host.onEvent?.('fired', t)
    }
    if (t.phase !== 'active') return
    const due = s.every > 0 ? Math.min(Math.round(s.active / s.every), Math.floor(t.t / s.every + 1e-6) + 1) : 1
    for (; t.beats < due; t.beats++) for (const f of foes) if (f.hp > 0 && f.y <= LIFT && on(t, f.x, f.z, GROUND.reach + f.r)) host.hurt(f.id, this.blow)
    if (t.t >= s.active) this.enter(t, 'recharge', t.t - s.active)
  }

  private enter(t: LaneTrap, phase: Phase, at: number): void {
    t.phase = phase
    t.t = at
    t.beats = 0
  }
}

/** The free place nearest to somebody; null: every trap stands. */
export function nearestFree(traps: readonly LaneTrap[], x: number, z: number): LaneTrap | null {
  let best: LaneTrap | null = null
  let far = Infinity
  for (const t of traps) {
    if (t.phase !== 'empty') continue
    const dx = t.x - x
    const dz = t.z - z
    const d = dx * dx + dz * dz
    if (d >= far) continue
    far = d
    best = t
  }
  return best
}
