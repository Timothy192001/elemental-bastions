// The siege traps: what each costs and does, where one can be laid, and how they work during a wave. Pure: no DOM, no
// Three, no storage, no chance. Metres and seconds, in the city's frame: the War Gate faces +z, raiders come down the road
// towards smaller z. (Seen from the wall, looking out, +x is on the left.)
import type { FactionId } from '../../bases/core/index.ts'

export type SiegeTrapKind = 'oil-trough' | 'snare-rune' | 'spike-barricade' | 'gust-vent'
export const TRAP_KINDS: readonly SiegeTrapKind[] = ['oil-trough', 'snare-rune', 'spike-barricade', 'gust-vent']

export interface SiegeTrapSpec {
  name: string
  faction: FactionId
  /** one line for the shop */
  about: string
  /** Coins */
  price: number
  /** half its ground across the road and along it: whose middle comes in here sets it off */
  hx: number
  hz: number
  /** and this far round it everybody is hit */
  reach: number
  /** seconds: from being stepped on to going off, on, and until it is armed again */
  fuse: number
  active: number
  cooldown: number
  /** seconds between two hits while it is on; 0: one, as it goes off */
  every: number
  damage: number
  /** seconds of burning a hit leaves */
  burn: number
  /** seconds a hit holds somebody on the spot */
  hold: number
  /** seconds of slowing a hit leaves, and the share of the speed it takes */
  slow: number
  drag: number
  /** m/s: up, and back along the road */
  launch: number
  knock: number
  /** share of the speed that goes just from crossing it, armed or not */
  bog: number
}

/** Against raiders of 180 (blade), 140 (torch) and 1350 health (ram), who walk 3, 2.7 and 1.5 m/s. */
export const TRAPS: Readonly<Record<SiegeTrapKind, Readonly<SiegeTrapSpec>>> = {
  'oil-trough': {
    name: 'Flame Oil Trough', faction: 'flame', about: 'Lights under their feet and burns for 5 s.', price: 60,
    hx: 2.5, hz: 0.75, reach: 0.5, fuse: 0.4, active: 5, cooldown: 12, every: 0.5,
    damage: 10, burn: 3, hold: 0, slow: 0, drag: 0, launch: 0, knock: 0, bog: 0,
  },
  'snare-rune': {
    name: 'Frost Snare Rune', faction: 'tide', about: 'Freezes a rank in place for 2 s, then slows it.', price: 50,
    hx: 2, hz: 2, reach: 0.8, fuse: 0.3, active: 1.2, cooldown: 9, every: 0,
    damage: 35, burn: 0, hold: 2, slow: 5, drag: 0.55, launch: 0, knock: 0, bog: 0,
  },
  'spike-barricade': {
    name: 'Stone Spike Barricade', faction: 'stone', about: 'Slow to climb. Spikes drive up through the climbers.', price: 60,
    hx: 2.5, hz: 1, reach: 0.4, fuse: 0.3, active: 1, cooldown: 9, every: 0,
    damage: 55, burn: 0, hold: 0.4, slow: 0, drag: 0, launch: 3, knock: 4, bog: 0.5,
  },
  'gust-vent': {
    name: 'Gale Gust Vent', faction: 'gale', about: 'Throws everyone on it away from the gate, winded.', price: 50,
    hx: 2.1, hz: 1.4, reach: 0.9, fuse: 0.2, active: 0.8, cooldown: 7, every: 0,
    damage: 45, burn: 0, hold: 1.4, slow: 4, drag: 0.35, launch: 8, knock: 24, bog: 0,
  },
}

/** What comes back when a trap is taken up. */
export const refund = (kind: SiegeTrapKind): number => Math.floor(TRAPS[kind].price / 2)

export interface TrapPad {
  id: string
  name: string
  x: number
  z: number
}
/** Two by the gate, two in the middle, two far out. Three metres stay open down the road for our own; between the rows lie
 *  the traps every raid has (`combat-siege`: z 53-71). */
export const PADS: readonly TrapPad[] = [
  { id: 'far-left', name: 'Far left', x: 4, z: 82 },
  { id: 'far-right', name: 'Far right', x: -4, z: 82 },
  { id: 'mid-left', name: 'Middle left', x: 4, z: 75 },
  { id: 'mid-right', name: 'Middle right', x: -4, z: 75 },
  { id: 'near-left', name: 'Gate left', x: 4, z: 50 },
  { id: 'near-right', name: 'Gate right', x: -4, z: 50 },
]

/** What is laid, by pad. */
export type TrapLayout = Readonly<Partial<Record<string, SiegeTrapKind>>>

export const isTrapKind = (v: unknown): v is SiegeTrapKind => typeof v === 'string' && Object.hasOwn(TRAPS, v)

/** A stored layout made safe: known traps on known pads. */
export function readLayout(raw: unknown): TrapLayout {
  const out: Partial<Record<string, SiegeTrapKind>> = {}
  if (typeof raw !== 'object' || raw === null) return out
  for (const { id } of PADS) {
    const kind = (raw as Record<string, unknown>)[id]
    if (Object.hasOwn(raw, id) && isTrapKind(kind)) out[id] = kind
  }
  return out
}

export type TrapPhase = 'armed' | 'fuse' | 'active' | 'cooldown'

export interface LaidTrap extends TrapPad {
  kind: SiegeTrapKind
  phase: TrapPhase
  /** seconds in this phase */
  t: number
  /** hits dealt since it last went off */
  beats: number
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
  burn?: number
  stagger?: number
  slow?: number
  drag?: number
  launch?: number
  knock?: number
  dirX?: number
  dirZ?: number
}

export interface TrapHost {
  hurt: (id: number, blow: TrapBlow) => void
  /** stepped on, and gone off */
  onEvent?: (what: 'triggered' | 'fired', trap: LaidTrap) => void
}

const LIFT = 0.6
/** The slowing of a barricade is given again each tick for this long (s): off it, they are quick again. */
const BOG = 0.15
/** The longest step at once: a man of 3 m/s does not run over a trap between two looks. */
const TICK = 0.1

/** 0 just spent .. 1 ready. */
export function readiness(t: Pick<LaidTrap, 'kind' | 'phase' | 't'>): number {
  return t.phase === 'armed' ? 1 : t.phase === 'cooldown' ? Math.min(1, t.t / TRAPS[t.kind].cooldown) : 0
}

export class TrapField {
  readonly traps: LaidTrap[] = []
  private live = false
  private readonly host: TrapHost
  /** (told once, kept: nothing is made in a frame) */
  private readonly bogs: Readonly<Record<SiegeTrapKind, TrapBlow>>
  private readonly blows: Readonly<Record<SiegeTrapKind, TrapBlow>>

  constructor(host: TrapHost) {
    this.host = host
    const each = (f: (s: SiegeTrapSpec) => TrapBlow): Record<SiegeTrapKind, TrapBlow> =>
      Object.fromEntries(TRAP_KINDS.map((k) => [k, f(TRAPS[k])])) as Record<SiegeTrapKind, TrapBlow>
    this.bogs = each((s) => ({ damage: 0, slow: BOG, drag: s.bog }))
    this.blows = each((s) => ({ damage: s.damage, burn: s.burn, stagger: s.hold, slow: s.slow, drag: s.drag, launch: s.launch, knock: s.knock, dirX: 0, dirZ: 1 }))
  }

  /** What stands on the pads now. Traps that stay where they were go on as they are; a new one is armed. */
  lay(layout: TrapLayout): void {
    const was = this.traps.splice(0)
    for (const pad of PADS) {
      const kind = layout[pad.id]
      if (kind) this.traps.push(was.find((t) => t.id === pad.id && t.kind === kind) ?? { ...pad, kind, phase: 'armed', t: 0, beats: 0 })
    }
  }

  /** Every trap is ready again; between waves none goes off. */
  setLive(on: boolean): void {
    if (on === this.live) return
    this.live = on
    for (const t of this.traps) enter(t, 'armed', 0)
  }

  update(dt: number, foes: readonly TrapFoe[]): void {
    if (!this.live || !(dt > 0)) return
    const n = Math.ceil(dt / TICK - 1e-6)
    for (let i = 0; i < n; i++) for (const t of this.traps) this.step(t, dt / n, foes)
  }

  private step(t: LaidTrap, dt: number, foes: readonly TrapFoe[]): void {
    const s = TRAPS[t.kind]
    t.t += dt
    if (t.phase === 'cooldown' && t.t >= s.cooldown) enter(t, 'armed', 0)
    if (t.phase === 'armed') {
      for (const f of foes) {
        if (!over(t, s, f, 0)) continue
        enter(t, 'fuse', 0)
        this.host.onEvent?.('triggered', t)
        break
      }
    } else if (t.phase === 'fuse' && t.t >= s.fuse) {
      enter(t, 'active', t.t - s.fuse)
      this.host.onEvent?.('fired', t)
    }
    if (t.phase === 'active') {
      const due = s.every > 0 ? Math.min(Math.round(s.active / s.every), Math.floor(t.t / s.every + 1e-6) + 1) : 1
      for (; t.beats < due; t.beats++) for (const f of foes) if (over(t, s, f, s.reach + f.r)) this.host.hurt(f.id, this.blows[t.kind])
      if (t.t >= s.active) enter(t, 'cooldown', t.t - s.active)
    }
    if (s.bog > 0) for (const f of foes) if (over(t, s, f, f.r)) this.host.hurt(f.id, this.bogs[t.kind])
  }
}

function over(t: LaidTrap, s: SiegeTrapSpec, f: TrapFoe, pad: number): boolean {
  return f.hp > 0 && f.y <= LIFT && Math.abs(f.x - t.x) <= s.hx + pad && Math.abs(f.z - t.z) <= s.hz + pad
}

function enter(t: LaidTrap, phase: TrapPhase, at: number): void {
  t.phase = phase
  t.t = at
  t.beats = 0
}
