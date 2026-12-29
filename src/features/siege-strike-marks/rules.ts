// What a siege's marks on the ground say, as plain numbers (pure): how near a trebuchet's shot is, how the ground it will strike
// gives way, and how much of a place is taken. When a shot is aimed, where it lands, how wide it strikes and how a place is
// taken are the fight's own (`siege-ram-catapult/rules.ts`, `src/bases/siege/inner/`), and nothing here is read by them.
import { SHOTS, TREBUCHET, nearness, type Shot } from '../siege-ram-catapult/rules.ts'
import type { FactionId } from '../../bases/core/index.ts'

export const MARK = {
  /** Marks drawn at once: as many shots as a fight has, and more than a base has places. */
  slots: 8,
  /** The ground's own mesh under one: rings and spokes, and how far past the line it goes. */
  rings: 6,
  spokes: 28,
  over: 1.22,
  /** m over the drawn ground */
  lift: 0.06,
  /** Seconds a mark takes to come, and to go once its ground is safe again. */
  come: 0.16,
  go: 0.45,
  /** m, the ring round the middle of a place that can be taken: as wide as the siege's own was. */
  place: 3,
  /** Of its speed, what moves by itself keeps with Reduce motion. */
  calm: 0.2,
} as const

export const KINDS: readonly FactionId[] = ['flame', 'stone', 'tide', 'gale']
/** The kind after the four elements: a place to take. */
export const PLACE = KINDS.length

/** What one mark shows right now: a uniform each, so nothing is made for it. */
export interface Look {
  /** 0-1: how near the blow is, or how much of a place is taken */
  near: number
  /** 0-1: how much of the mark is there */
  there: number
  /** 0-1: the shot's shadow, or whether a place is fought over */
  dark: number
  /** 0-1: how hot the ground still is after the blow */
  hot: number
}

/** A shot's mark, `gone` seconds after its ground was safe again (0 while it is not). */
export function shotLook(s: Shot, faction: FactionId, gone: number, struck: boolean, out: Look): void {
  if (s.state === 'idle') {
    const left = Math.max(0, 1 - gone / MARK.go)
    // (a trebuchet broken before it let go leaves no broken ground)
    out.near = struck ? 1 : out.near
    out.there = left
    out.dark = 0
    out.hot = struck ? left : 0
    return
  }
  out.near = nearness(s)
  out.there = Math.min(1, s.told / MARK.come)
  // (its shadow is there once it has left the arm, and is darkest as it comes down)
  out.dark = s.state === 'air' ? Math.min(1, s.t / TREBUCHET.flight) ** 1.5 : 0
  const burns = SHOTS[faction].burns
  out.hot = s.state === 'burning' ? Math.max(0.35, 1 - (0.65 * s.t) / Math.max(0.1, burns)) : 0
}

/** Another shot than the one a mark was laid for: it is told anew. */
export const isNew = (s: Shot, was: { state: Shot['state']; told: number }): boolean =>
  s.state !== 'idle' && (was.state === 'idle' || s.told < was.told)
