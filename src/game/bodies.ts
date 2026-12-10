// Fallen fighters (MASTER_PLAN 9.4): a body lies where it fell for a few seconds, then sinks into the ground and
// is taken off the field, so a long fight or a Last Stand horde never piles up bodies. Pure; game.ts lowers the
// figure by `bodySink` and removes the fighter once `bodyGone`.

export const BODY = {
  /** seconds a body lies still before it sinks (the death fall plays first) */
  stay: 4,
  /** seconds to sink out of sight */
  sink: 1.2,
  /** metres it goes down: deeper than a lying body is thick, so nothing pokes out */
  depth: 1.4,
} as const

/** Metres below the ground a body has sunk, `deadT` seconds after it fell (eases in, so it settles first). */
export function bodySink(deadT: number): number {
  if (deadT <= BODY.stay) return 0
  const u = Math.min(1, (deadT - BODY.stay) / BODY.sink)
  return BODY.depth * u * u
}

/** The body is under the ground: take the fighter off the field. */
export function bodyGone(deadT: number): boolean {
  return deadT >= BODY.stay + BODY.sink
}
