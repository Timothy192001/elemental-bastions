// The gate traps' rules: what each does, where on the road it comes up, and how it works. Pure: no DOM, no Three, no chance.
// Metres and seconds in the city's frame: the War Gate faces +z, raiders come down the road towards smaller z.
import type { FactionId } from '../../bases/core/index.ts'

export type TrapKind = 'frost-snare' | 'stone-spikes' | 'oil-trench' | 'push-ward'
/** In the drawer from left to right, keys 7, 8, 9, 0. */
export const KINDS: readonly TrapKind[] = ['frost-snare', 'stone-spikes', 'oil-trench', 'push-ward']

export interface TrapSpec {
  name: string
  faction: FactionId
  /** under its name in the drawer, while it can be laid */
  does: string
  /** seconds: from being stepped on to going off, on, and until another can be laid once it has gone */
  fuse: number
  active: number
  restock: number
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
}

/** Against raiders of 180 (blade), 140 (torch) and 1350 health (ram), who walk 3, 2.7 and 1.5 m/s. */
export const TRAPS: Readonly<Record<TrapKind, Readonly<TrapSpec>>> = {
  'frost-snare': { name: 'Frost Snare', faction: 'tide', does: 'Holds them', fuse: 0.3, active: 1.8, restock: 16, every: 0, damage: 45, burn: 0, hold: 1.8, slow: 5, drag: 0.6, launch: 0, knock: 0 },
  'stone-spikes': { name: 'Stone Spikes', faction: 'stone', does: 'Hits hard', fuse: 0.25, active: 1.4, restock: 18, every: 0, damage: 100, burn: 0, hold: 0.6, slow: 1.5, drag: 0.3, launch: 4, knock: 0 },
  'oil-trench': { name: 'Oil Trench', faction: 'flame', does: 'Burns 5 s', fuse: 0.4, active: 5, restock: 24, every: 0.5, damage: 10, burn: 3, hold: 0, slow: 0.8, drag: 0.35, launch: 0, knock: 0 },
  'push-ward': { name: 'Push Ward', faction: 'gale', does: 'Throws back', fuse: 0.2, active: 2.1, restock: 14, every: 0.7, damage: 22, burn: 0, hold: 0.5, slow: 0, drag: 0, launch: 3, knock: 14 },
}

/** Half a trap's ground across the road and along it, and how far round it everybody is hit. */
export const GROUND = { hx: 2.1, hz: 1.2, reach: 0.4 } as const
/** Seconds a trap takes to come up out of the road, and to go back into it. */
export const RISE = 0.7
export const SINK = 0.8

/** The gaps between the road's other traps: `combat-siege` (z 53-71), `siege-tower-traps` (z 47-53 and 72-85) and
 *  `buildable-defense-traps` (z 86-96). The test holds them apart. From the outermost in. */
export const SITES: readonly { readonly x: number; readonly z: number }[] = [
  { x: -3.2, z: 68.5 },
  { x: 5.8, z: 62 },
  { x: -5.8, z: 62 },
  { x: 0, z: 55.5 },
]

/** ready: in the drawer; then on the road, from coming up to going down; then being made anew */
export type Phase = 'ready' | 'rising' | 'armed' | 'fuse' | 'active' | 'sinking' | 'restock'

export interface GateTrap {
  readonly kind: TrapKind
  phase: Phase
  /** seconds in this phase */
  t: number
  /** hits dealt since it went off */
  beats: number
  /** its place among `SITES`, -1 while it is not on the road */
  site: number
  x: number
  z: number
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
  stagger: number
  slow: number
  drag: number
  launch: number
  knock: number
  dirX: number
  dirZ: number
}

/** laid, stepped on, each hit it deals */
export type TrapEvent = 'laid' | 'stepped' | 'fired' | 'beat'

export interface TrapHost {
  hurt: (id: number, blow: TrapBlow) => void
  onEvent?: (what: TrapEvent, trap: GateTrap) => void
}

const LIFT = 0.6
/** The longest step at once: nobody at 3 m/s runs over a trap between two looks. */
const TICK = 0.1

export const onRoad = (t: Pick<GateTrap, 'site'>): boolean => t.site >= 0

const over = (t: GateTrap, f: TrapFoe, pad: number): boolean =>
  f.hp > 0 && f.y <= LIFT && Math.abs(f.x - t.x) <= GROUND.hx + pad && Math.abs(f.z - t.z) <= GROUND.hz + pad

export class GateTraps {
  readonly traps: readonly GateTrap[] = KINDS.map((kind) => ({ kind, phase: 'ready', t: 0, beats: 0, site: -1, x: 0, z: 0 }))
  private readonly host: TrapHost
  /** (kept: nothing is made in a frame) */
  private readonly blow: TrapBlow = { damage: 0, burn: 0, stagger: 0, slow: 0, drag: 0, launch: 0, knock: 0, dirX: 0, dirZ: 1 }

  constructor(host: TrapHost) {
    this.host = host
  }

  of(kind: TrapKind): GateTrap {
    return this.traps[KINDS.indexOf(kind)]
  }

  /** The free place the most raiders still have before them; the outermost when it is all the same. */
  siteFor(foes: readonly TrapFoe[]): number {
    let best = -1
    let most = -1
    for (let i = 0; i < SITES.length; i++) {
      if (this.traps.some((t) => t.site === i)) continue
      let n = 0
      for (const f of foes) if (f.hp > 0 && f.z > SITES[i].z) n++
      if (n > most) [most, best] = [n, i]
    }
    return best
  }

  /** False: it is on the road already, or not made anew yet. */
  lay(kind: TrapKind, foes: readonly TrapFoe[]): boolean {
    const t = this.of(kind)
    if (t.phase !== 'ready') return false
    const site = this.siteFor(foes)
    if (site < 0) return false
    t.site = site
    ;({ x: t.x, z: t.z } = SITES[site])
    this.enter(t, 'rising', 0)
    this.host.onEvent?.('laid', t)
    return true
  }

  /** Whole seconds until it can be laid again; 0 unless it is being made. */
  wait(t: GateTrap): number {
    return t.phase === 'restock' ? Math.max(1, Math.ceil(TRAPS[t.kind].restock - t.t)) : 0
  }

  update(dt: number, foes: readonly TrapFoe[]): void {
    if (!(dt > 0)) return
    const n = Math.ceil(dt / TICK - 1e-6)
    for (let i = 0; i < n; i++) for (const t of this.traps) if (t.phase !== 'ready') this.step(t, dt / n, foes)
  }

  private step(t: GateTrap, dt: number, foes: readonly TrapFoe[]): void {
    const s = TRAPS[t.kind]
    t.t += dt
    if (t.phase === 'rising' && t.t >= RISE) this.enter(t, 'armed', 0)
    if (t.phase === 'armed') {
      for (const f of foes) {
        if (!over(t, f, 0)) continue
        this.enter(t, 'fuse', 0)
        this.host.onEvent?.('stepped', t)
        break
      }
    } else if (t.phase === 'fuse' && t.t >= s.fuse) {
      this.enter(t, 'active', t.t - s.fuse)
      this.host.onEvent?.('fired', t)
    } else if (t.phase === 'sinking' && t.t >= SINK) {
      t.site = -1
      this.enter(t, 'restock', 0)
    } else if (t.phase === 'restock' && t.t >= s.restock) this.enter(t, 'ready', 0)
    if (t.phase !== 'active') return
    const due = s.every > 0 ? Math.min(Math.round(s.active / s.every), Math.floor(t.t / s.every + 1e-6) + 1) : 1
    for (; t.beats < due; t.beats++) {
      this.host.onEvent?.('beat', t)
      for (const f of foes) if (over(t, f, GROUND.reach + f.r)) this.hit(t, s, f)
    }
    if (t.t >= s.active) this.enter(t, 'sinking', 0)
  }

  private hit(t: GateTrap, s: Readonly<TrapSpec>, f: TrapFoe): void {
    const { blow } = this
    blow.damage = s.damage
    blow.burn = s.burn
    blow.stagger = s.hold
    blow.slow = s.slow
    blow.drag = s.drag
    blow.launch = s.launch
    blow.knock = s.knock
    // away from the gate, and a little to the side they stand on
    const side = Math.max(-1, Math.min(1, (f.x - t.x) / GROUND.hx)) * 0.35
    const d = Math.sqrt(side * side + 1)
    blow.dirX = side / d
    blow.dirZ = 1 / d
    this.host.hurt(f.id, blow)
  }

  private enter(t: GateTrap, phase: Phase, at: number): void {
    t.phase = phase
    t.t = at
    t.beats = 0
  }
}
