// What the match is doing, read from the game's hooks (pure): nobody tells a feature that a move began or a blow was
// parried, so both are seen in numbers that change. Then the foley's own clock.
import type { ElementId } from '../../game/elements.ts'
import { FOLEY, type Foley } from './recipes.ts'

/** One side of the hook `trial2Info`, as much as is used. */
export interface Bender {
  el: ElementId
  move: string | null
  frame: number
  follow: boolean
  x: number
  z: number
}

/** Moves of the body, not of the element. */
const BODY: ReadonlySet<string> = new Set(['dodge', 'break-free'])

/** Tells when somebody begins a move, or its follow-up. */
export class CastWatch {
  private move: string | null = null
  private frame = 0
  private follow = false

  sees(b: Pick<Bender, 'move' | 'frame' | 'follow'> | null): boolean {
    const move = b?.move ?? null
    const frame = b?.frame ?? 0
    const follow = !!b?.follow
    // (the same move twice in a row: its clip begins again)
    const began = move !== null && !BODY.has(move) && (move !== this.move || frame < this.frame - 1 || (follow && !this.follow))
    this.move = move
    this.frame = frame
    this.follow = follow
    return began
  }
}

/** Tells how often one of the game's sounds was made since the last look (`mixInfo().sounds`, which only count up). */
export class CountWatch {
  private readonly key: string
  private was = -1

  constructor(key: string) {
    this.key = key
  }

  sees(sounds: Readonly<Record<string, number>>): number {
    const n = sounds[this.key] ?? 0
    const more = this.was < 0 ? 0 : Math.max(0, n - this.was)
    this.was = n
    return more
  }

  /** What was counted while nobody looked is not news. */
  forget(): void {
    this.was = -1
  }
}

/** The foe's moves: quieter, and nothing from beyond `FOE.far` metres. */
export const FOE = { gain: 0.55, near: 4, far: 30 } as const
export function foeGain(dx: number, dz: number): number {
  const k = 1 - (Math.hypot(dx, dz) - FOE.near) / (FOE.far - FOE.near)
  return Number.isFinite(k) ? FOE.gain * Math.min(1, Math.max(0, k)) : 0
}

export interface FoleyShot {
  id: Foley
  /** 0..1, -1..1, and how fast (1 = as written) */
  gain: number
  pan: number
  rate: number
}

export const STREET = { gap: [6, 15] as const, first: 3 } as const
const FOLEY_IDS = Object.keys(FOLEY) as Foley[]

/** Now and then somebody is busy in the street. */
export class Street {
  private left: number = STREET.first
  private last = -1
  private readonly rnd: () => number

  constructor(rnd: () => number = Math.random) {
    this.rnd = rnd
  }

  step(dt: number): FoleyShot | null {
    this.left -= dt
    if (this.left > 0) return null
    const { rnd } = this
    this.left = STREET.gap[0] + (STREET.gap[1] - STREET.gap[0]) * rnd()
    // any but the last one
    const n = FOLEY_IDS.length
    this.last = this.last < 0 ? Math.floor(rnd() * n) : (this.last + 1 + Math.floor(rnd() * (n - 1))) % n
    return { id: FOLEY_IDS[this.last], gain: 0.4 + 0.6 * rnd(), pan: rnd() * 1.6 - 0.8, rate: 0.92 + 0.16 * rnd() }
  }

  restart(): void {
    this.left = STREET.first
  }
}
