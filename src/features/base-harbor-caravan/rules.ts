// The supply skiff's rules (pure): when it calls, how it flies, what it brings after a siege, and what is stored.
import { type FactionId } from '../../bases/core/index.ts'
import { SIEGE_REWARDS } from '../../bases/economy/rewards/index.ts'
import type { SiegeSide } from '../../bases/economy/rewards/index.ts'
import type { MatchResult } from '../../bases/integration/stage3/types.ts'
import { STONE } from '../one-player-loop-rewards/rules.ts'

// ---- where it stands: open ground outside the War Gate, beside the road

/** The landing's middle, how far its foot reaches, its top, and what is solid with a load on it (m). */
export const BERTH = { x: 16, z: 51.5, foot: 1.8, top: 0.35, height: 1.95 } as const
/** Its two banner poles, across the way that is seen from the gate. */
const TURN = Math.atan2(-16, -6)
export const FACING = TURN
const spread = 2.7
export const POLES = [1, -1].map((s) => ({ x: BERTH.x + s * spread * Math.cos(TURN), z: BERTH.z - s * spread * Math.sin(TURN), r: 0.22 }))

// ---- how it comes and goes

/** Metres and seconds. */
export const SKIFF = {
  /** the keel over the ground while it unloads */
  hover: 4.4,
  /** the load's foot under the keel while it is carried */
  slung: 1.8,
  in: 18, lower: 4, port: 26, out: 16,
  /** after the base opens: with something owed, and without */
  soon: 4, first: 50,
  /** between two calls */
  every: 240,
  /** the last load is carried off once nobody is this near */
  cleared: 26,
  /** it grows out of the haze, seconds */
  haze: 1.5,
} as const

type Curve = readonly [number, number, number, number]
interface Way { readonly x: Curve; readonly y: Curve; readonly z: Curve }
/** Over the quarter's roofs, across the gate road and down; then on over the side rampart. */
const IN: Way = { x: [-150, -70, -10, BERTH.x], y: [46, 32, 16, SKIFF.hover], z: [140, 70, BERTH.z, BERTH.z] }
const OUT: Way = { x: [BERTH.x, 30, 70, 160], y: [SKIFF.hover, 12, 32, 50], z: [BERTH.z, BERTH.z, 70, 150] }

// (by number, not taken apart: that would make an iterator each time)
const on = (c: Curve, t: number): number => {
  const s = 1 - t
  return s * s * s * c[0] + 3 * s * s * t * c[1] + 3 * s * t * t * c[2] + t * t * t * c[3]
}
const slope = (c: Curve, t: number): number => {
  const s = 1 - t
  return s * s * (c[1] - c[0]) + 2 * s * t * (c[2] - c[1]) + t * t * (c[3] - c[2])
}
const ease = (t: number): number => t * t * (3 - 2 * t)

export type Phase = 'away' | 'in' | 'lower' | 'port' | 'out'

/** One skiff's timetable and place. Nothing is allocated in a step. */
export class Voyage {
  phase: Phase = 'away'
  x = 0
  y = 0
  z = 0
  yaw = 0
  /** bow up */
  pitch = 0
  /** 0 to 1, out of the haze and back into it */
  size = 0
  /** how far the load has been let down, 0-1 */
  drop = 0
  load: 'none' | 'slung' | 'landed' = 'none'
  /** calls made so far */
  calls = 0
  private t = 0
  private wait: number
  private hurry = false

  constructor(owed: boolean) {
    this.wait = owed ? SKIFF.soon : SKIFF.first
  }

  /** Something is owed: the next call is brought forward. One on its way brings it along. */
  soon(): void {
    if (this.phase === 'away') this.wait = Math.min(this.wait, this.t + SKIFF.soon)
    else if (this.phase !== 'in' && this.phase !== 'lower') this.hurry = true
  }

  /** `far`: how far off the player is. True in the one step in which the load touches ground. */
  step(dt: number, far: number): boolean {
    this.t += dt
    let landed = false
    switch (this.phase) {
      case 'away':
        if (this.load === 'landed' && far > SKIFF.cleared) this.load = 'none'
        if (this.t >= this.wait) {
          this.to('in')
          this.load = 'slung'
          this.drop = 0
          this.calls++
        }
        break
      case 'in':
        if (this.t >= SKIFF.in) this.to('lower')
        break
      case 'lower':
        this.drop = ease(Math.min(1, this.t / SKIFF.lower))
        if (this.t >= SKIFF.lower) {
          this.to('port')
          this.load = 'landed'
          landed = true
        }
        break
      case 'port':
        if (this.t >= SKIFF.port) this.to('out')
        break
      case 'out':
        if (this.t >= SKIFF.out) {
          this.to('away')
          this.wait = this.hurry ? SKIFF.soon : SKIFF.every
          this.hurry = false
        }
    }
    this.place()
    return landed
  }

  private to(p: Phase): void {
    this.phase = p
    this.t = 0
  }

  private place(): void {
    const { phase, t } = this
    if (phase === 'away') {
      this.size = 0
      return
    }
    const coming = phase === 'in'
    const way = phase === 'out' ? OUT : IN
    const u = coming ? 1 - (1 - Math.min(1, t / SKIFF.in)) ** 2.2 : phase === 'out' ? Math.min(1, t / SKIFF.out) ** 2 : 1
    this.x = on(way.x, u)
    this.y = on(way.y, u)
    this.z = on(way.z, u)
    const dx = slope(way.x, u)
    const dz = slope(way.z, u)
    this.yaw = Math.atan2(dx, dz)
    // (level while it hovers)
    const level = coming ? 1 - u : phase === 'out' ? Math.min(1, u * 6) : 0
    this.pitch = Math.atan2(slope(way.y, u), Math.sqrt(dx * dx + dz * dz)) * 0.45 * Math.min(1, level * 4)
    this.size = coming ? Math.min(1, t / SKIFF.haze) : phase === 'out' ? Math.min(1, (SKIFF.out - t) / SKIFF.haze) : 1
  }
}

// ---- what it brings

export interface Bundle { gold: number; essence: number; stone: number }

/** `share` of what a base of the player's own level is worth in a siege; a siege lost, but fought out, brings `lost` of it. */
export const BUNDLE = { share: 0.1, stone: 0.2, lost: 0.5, most: 3 } as const

/** One siege's bundle. `level`: the base's own, 1-10. */
export function bundleOf(level: number, won: boolean): Bundle {
  const up = Math.min(SIEGE_REWARDS.maxLevel, Math.max(1, Math.floor(level) || 1)) - 1
  const { gold, essence, growth } = SIEGE_REWARDS.loot
  const k = won ? 1 : BUNDLE.lost
  const some = (n: number): number => Math.max(1, Math.round(n * k))
  return { gold: some(gold * growth ** up * BUNDLE.share), essence: some(essence * growth ** up * BUNDLE.share), stone: some(STONE.siege * STONE.growth ** up * BUNDLE.stone) }
}

/** Everything owed at once: one skiff carries it all. */
export function loadOf(level: number, owed: readonly boolean[]): Bundle {
  const all = { gold: 0, essence: 0, stone: 0 }
  for (const won of owed) {
    const b = bundleOf(level, won)
    all.gold += b.gold
    all.essence += b.essence
    all.stone += b.stone
  }
  return all
}

const HARBOR: Readonly<Record<FactionId, string>> = { stone: 'Stone', tide: 'Tide', flame: 'Flame', gale: 'Gale' }

/** What the note on the page says. `got`: what there was room for. */
export function words(f: FactionId, got: Bundle, asked: Bundle): { title: string; gain: string; more: string } {
  const gain = ([['gold', got.gold], ['essence', got.essence], ['stone', got.stone]] as const).filter(([, n]) => n > 0).map(([k, n]) => `+${n.toLocaleString('en-US')} ${k}`).join(' · ')
  const full = got.gold < asked.gold || got.essence < asked.essence
  return { title: `Supplies from the ${HARBOR[f]} harbor`, gain: gain || 'No room for more', more: full ? 'The vault is full.' : 'For the siege you fought. The skiff is outside the War Gate.' }
}

// ---- what is still owed, kept on the device

export type Store = Pick<Storage, 'getItem' | 'setItem'>
export const OWED_KEY = 'eb_base_harbor_v1'

/** Made safe: anything damaged is nothing owed. */
export function readOwed(raw: string | null): boolean[] {
  try {
    const v = JSON.parse(raw ?? 'null') as { version?: unknown; owed?: unknown } | null
    return v?.version === 1 && Array.isArray(v.owed) ? v.owed.filter((o): o is boolean => typeof o === 'boolean').slice(0, BUNDLE.most) : []
  } catch {
    return []
  }
}

/** Sieges whose bundle has not come yet: won (true) or lost. */
export class Ledger {
  private readonly store: Store | null
  /** the device's storage is shut or full: it lasts until the page closes */
  private kept: boolean[] | null = null

  constructor(store: Store | null) {
    this.store = store
  }

  /** Read anew each time: another open page may have been paid. */
  owed(): boolean[] {
    if (this.kept) return this.kept
    try {
      return readOwed(this.store?.getItem(OWED_KEY) ?? null)
    } catch {
      return []
    }
  }

  /** The oldest stay; no more than three wait. */
  add(won: boolean): void {
    this.write([...this.owed(), won].slice(0, BUNDLE.most))
  }

  clear(): void {
    this.write([])
  }

  private write(owed: boolean[]): void {
    try {
      if (!this.store) throw new Error('no storage')
      this.store.setItem(OWED_KEY, JSON.stringify({ version: 1, owed }))
      this.kept = null
    } catch {
      this.kept = owed
    }
  }
}

// ---- which fights count

/** The parts of a base siege that are read. */
export interface SiegeParts {
  readonly o: { readonly player: SiegeSide | null }
  readonly result: Pick<MatchResult, 'winner' | 'reason'> | null
}
/** The parts of the raid on the walkable base. */
export interface RaidParts { readonly raid: { readonly over: boolean; readonly phase: string; readonly wave: number } }

/** Tells of each siege once, as it ends: Attack and Defend at the War Gate, and the walkable base's own Defend. One that was
 *  given up brings nothing, nor does a raid lost before its first wave was beaten. */
export class SiegeWatch {
  private readonly over: (won: boolean) => void
  private siege: SiegeParts | null = null
  private raidNow: RaidParts | null = null
  private told = false

  constructor(over: (won: boolean) => void) {
    this.over = over
  }

  /** Each frame, with the siege on the field or null. */
  match(m: SiegeParts | null): void {
    if (!m?.result || m === this.siege) return
    this.siege = m
    const { player } = m.o
    if (player && m.result.reason !== 'retreat') this.over(m.result.winner === player)
  }

  /** Each frame of the walkable base, with its raid or null. */
  raid(r: RaidParts | null): void {
    if (r !== this.raidNow) {
      this.raidNow = r
      // (one that is over already was not seen)
      this.told = !r || r.raid.over
    }
    if (!r || this.told || !r.raid.over) return
    this.told = true
    const won = r.raid.phase === 'held'
    if (won || r.raid.wave > 1) this.over(won)
  }
}
